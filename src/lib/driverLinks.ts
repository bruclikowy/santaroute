// Indywidualne linki Mikołajów do harmonogramu.
// - Link: <adres strony zamówień>/mikolaj#<id>.<klucz>. Klucz AES powstaje tutaj i nie trafia na serwer.
// - SantaRoute szyfruje harmonogram każdego Mikołaja i wysyła sam szyfrogram (wymaga logowania w „Zamówienia online”).
// - Linki są zapisane w tej przeglądarce osobno od danych z „Cofnij”, żeby cofnięcie zmiany nie zgubiło działającego linku.
import { useEffect, useSyncExternalStore } from 'react'
import type { AppState } from './types'
import { activePlan, store, useAppState } from './store'
import { geoUsable } from './geocode'
import { normalizeApi, OnlineError, type OnlineSession } from './online'
import { useOnline } from './onlineSync'
import { encryptSchedule, newScheduleLink, type DriverSchedule, type ScheduleLink } from './scheduleCrypto'

export type DriverLink = ScheduleLink & { createdAt: number }

const LINKS_KEY = 'santaroute:driver-links'
const SENT_KEY = 'santaroute:driver-links-sent'
const DEBOUNCE_MS = 4000

type Status = { sending: boolean; error: string | null; lastSent: number | null }

let links: Record<string, DriverLink> = read(LINKS_KEY)
let sent: Record<string, { hash: string; at: number }> = read(SENT_KEY)
let status: Status = { sending: false, error: null, lastSent: null }
let snapshot = { links, sent, status }
const listeners = new Set<() => void>()

function read<T>(key: string): Record<string, T> {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? '{}')
    return v && typeof v === 'object' ? v : {}
  } catch {
    return {}
  }
}
function emit() {
  snapshot = { links, sent, status }
  listeners.forEach((l) => l())
}
function persist() {
  localStorage.setItem(LINKS_KEY, JSON.stringify(links))
  localStorage.setItem(SENT_KEY, JSON.stringify(sent))
}

export function useDriverLinks() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => snapshot,
    () => snapshot,
  )
}

export const driverLinks = () => links

export function linkUrl(api: string, l: ScheduleLink): string {
  return `${normalizeApi(api)}/mikolaj#${l.id}.${l.key}`
}

/** Wizyty Mikołaja z aktywnego planu (albo przypisane na sztywno, gdy planu jeszcze nie ma). Bez anulowanych. */
export function buildSchedule(s: AppState, driverId: string): DriverSchedule | null {
  const d = s.drivers.find((x) => x.id === driverId)
  if (!d) return null
  const plan = activePlan(s)
  const date = plan?.date ?? s.currentDate
  const assigned = (vid: string, locked?: string) => (plan && vid in plan.assignments ? plan.assignments[vid] : locked) ?? null
  const visits = s.visits
    .filter((v) => v.date === date && v.status !== 'cancelled' && assigned(v.id, v.lockedDriverId) === driverId)
    .sort((a, b) => a.start - b.start)
    .map((v) => ({
      start: v.start,
      end: v.start + v.duration,
      customerName: v.customerName,
      street: v.street,
      postalCode: v.postalCode || undefined,
      city: v.city,
      phone: v.phone || undefined,
      ...(geoUsable(v.geo) && v.geo.location ? { lat: v.geo.location.lat, lng: v.geo.location.lng } : {}),
      notes: v.customerNotes || undefined,
      orderNumber: v.online?.number,
      completed: v.status === 'completed' || undefined,
    }))
  return { v: 1, driverName: d.name, date, generatedAt: Date.now(), visits }
}

/** Podpis treści (bez czasu wygenerowania) – wysyłamy tylko zmienione harmonogramy. */
function contentHash(d: DriverSchedule) {
  return JSON.stringify({ ...d, generatedAt: 0 })
}

async function call<T>(session: OnlineSession, path: string, body: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(session.api + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${session.token}` },
      body: JSON.stringify(body),
    })
  } catch {
    throw new OnlineError(0, 'Brak połączenia z serwerem – harmonogramy wyślą się, gdy wróci internet.')
  }
  const json = (await res.json().catch(() => ({}))) as { error?: string } & T
  if (!res.ok) throw new OnlineError(res.status, json.error ?? `Błąd serwera (${res.status}).`)
  return json
}

/** Wysyła zmienione harmonogramy (force = wszystkie). */
export async function publishSchedules(session: OnlineSession, opts: { force?: boolean; only?: string[] } = {}) {
  const s = store.get()
  const items: { id: string; iv: string; ct: string }[] = []
  const hashes: Record<string, string> = {}
  for (const [driverId, l] of Object.entries(links)) {
    if (opts.only && !opts.only.includes(driverId)) continue
    const sched = buildSchedule(s, driverId)
    if (!sched) continue
    const h = contentHash(sched)
    if (!opts.force && sent[l.id]?.hash === h) continue
    items.push(await encryptSchedule(l, sched))
    hashes[l.id] = h
  }
  if (!items.length) return 0
  status = { ...status, sending: true }
  emit()
  try {
    const r = await call<{ at: number }>(session, '/api/admin/schedules', { items })
    for (const [id, h] of Object.entries(hashes)) sent = { ...sent, [id]: { hash: h, at: r.at } }
    persist()
    status = { sending: false, error: null, lastSent: r.at }
    emit()
    return items.length
  } catch (e) {
    status = { ...status, sending: false, error: e instanceof Error ? e.message : 'Nie udało się wysłać harmonogramów.' }
    emit()
    throw e
  }
}

export async function createLink(session: OnlineSession, driverId: string): Promise<DriverLink> {
  const old = links[driverId]
  const l: DriverLink = { ...newScheduleLink(), createdAt: Date.now() }
  links = { ...links, [driverId]: l }
  persist()
  emit()
  try {
    await publishSchedules(session, { force: true, only: [driverId] })
  } catch (e) {
    links = { ...links }
    if (old) links[driverId] = old
    else delete links[driverId]
    persist()
    emit()
    throw e
  }
  if (old) await revokeIds(session, [old.id]).catch(() => undefined)
  return l
}

async function revokeIds(session: OnlineSession, ids: string[]) {
  await call(session, '/api/admin/schedules/revoke', { ids })
  sent = Object.fromEntries(Object.entries(sent).filter(([id]) => !ids.includes(id)))
  persist()
}

export async function revokeLink(session: OnlineSession, driverId: string) {
  const l = links[driverId]
  if (!l) return
  await revokeIds(session, [l.id])
  links = { ...links }
  delete links[driverId]
  persist()
  emit()
}

/** Montowane raz w układzie: po każdej zmianie wizyt / planu wysyła zmienione harmonogramy (z opóźnieniem). */
export function DriverLinkSync() {
  const s = useAppState()
  const { session } = useOnline()
  const { links: l } = useDriverLinks()
  const any = Object.keys(l).length > 0
  useEffect(() => {
    if (!session || !any) return
    const t = setTimeout(() => {
      publishSchedules(session).catch(() => undefined)
    }, DEBOUNCE_MS)
    return () => clearTimeout(t)
  }, [s.visits, s.plans, s.activePlanId, s.drivers, s.currentDate, session, any, l])
  // Ponawianie po błędzie (np. brak internetu) – co minutę; niezmienione harmonogramy nie są wysyłane.
  useEffect(() => {
    if (!session || !any) return
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') publishSchedules(session).catch(() => undefined)
    }, 60_000)
    return () => clearInterval(t)
  }, [session, any])
  return null
}

/** Do testów. */
export function _resetDriverLinks() {
  links = {}
  sent = {}
  status = { sending: false, error: null, lastSent: null }
  emit()
}

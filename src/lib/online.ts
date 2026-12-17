// Zamówienia online ze strony klienta (Cloudflare Worker + D1).
// Jedno źródło prawdy: baza zamówień. SantaRoute pobiera zamówienia, koordynator je zatwierdza
// lub odrzuca, a do tras (wizyt) trafia WYŁĄCZNIE zatwierdzona wersja zamówienia.
import type { AppState, Visit } from './types'
import { visitQuery } from './geocode'
import { uid } from './store'

export type OnlineStatus = 'pending' | 'approved' | 'rejected' | 'cancelled'

export type OnlineOrderData = {
  date: string
  timeType: 'ONTIME' | 'PERIOD'
  start: string
  end?: string
  duration: number
  street: string
  house: string
  flat?: string
  city: string
  zip?: string
  district: string
  lat: number
  lng: number
  language: 'DOMESTIC' | 'FOREIGN'
  foreignLanguage?: string
  snowflake: boolean
  title: 'Pan' | 'Pani'
  firstName: string
  lastName: string
  phone: string
  email: string
  notes?: string
  reminder?: boolean
  details?: {
    childrenCount?: number
    adultsCount?: number
    floor?: string
    staircase?: string
    childrenInfo?: string
    routeDetails?: string
  }
}

export type OnlineOrder = {
  id: string
  number: string
  status: OnlineStatus
  needsReview: boolean
  revision: number
  data: OnlineOrderData
  approvedData: OnlineOrderData | null
  approvedRevision: number | null
  price: number | null
  zone: string | null
  plannedStart: string | null
  coordinatorMessage: string | null
  createdAt: number
  updatedAt: number
  history: { at: number; actor: 'customer' | 'coordinator' | 'system'; text: string }[]
}

export const ONLINE_STATUS_LABEL: Record<OnlineStatus, string> = {
  pending: 'Oczekuje na zatwierdzenie',
  approved: 'Zatwierdzone',
  rejected: 'Odrzucone',
  cancelled: 'Anulowane',
}

// ---------- czas ----------

export function hhmmToMin(t: string | null | undefined): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t ?? '')
  return m ? Number(m[1]) * 60 + Number(m[2]) : null
}

export function minToHhmm(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
}

/** Okno godzin, w którym klient chce wizytę: [od, do] (dla gwarantowanej godziny od = do). */
export function orderWindow(d: OnlineOrderData): { from: number; to: number } {
  const from = hhmmToMin(d.start) ?? 0
  const to = d.timeType === 'PERIOD' ? hhmmToMin(d.end) ?? from : from
  return { from, to }
}

export function windowLabel(d: OnlineOrderData): string {
  return d.timeType === 'PERIOD' && d.end ? `między ${d.start} a ${d.end}` : `dokładnie o ${d.start}`
}

// ---------- zamówienie -> wizyta ----------

/** Wersja zamówienia, która ma trafić do tras – albo null, gdy zamówienie nie jest (lub już nie jest) zatwierdzone. */
export function effectiveData(o: OnlineOrder): OnlineOrderData | null {
  if (o.status === 'approved') return o.approvedData ?? o.data
  if (o.status === 'pending' && o.needsReview && o.approvedData) return o.approvedData
  return null
}

export function streetLine(d: Pick<OnlineOrderData, 'street' | 'house' | 'flat'>): string {
  return `${d.street} ${d.house}${d.flat ? '/' + d.flat : ''}`.trim()
}

export function orderNotes(o: OnlineOrder, d: OnlineOrderData): string {
  const det = d.details ?? {}
  const parts = [
    `Zamówienie online ${o.number}, klient chciał ${windowLabel(d)}`,
    d.snowflake ? 'ze Śnieżynką' : '',
    d.language === 'FOREIGN' ? `język: ${d.foreignLanguage || 'obcy'}` : '',
    det.childrenCount != null ? `dzieci: ${det.childrenCount}` : '',
    det.adultsCount != null ? `dorośli: ${det.adultsCount}` : '',
    det.floor ? `piętro ${det.floor}` : '',
    det.staircase ? `klatka ${det.staircase}` : '',
    det.childrenInfo ? `O dzieciach: ${det.childrenInfo}` : '',
    det.routeDetails ? `Dojazd/prezenty: ${det.routeDetails}` : '',
    d.notes ? `Uwagi: ${d.notes}` : '',
  ]
  return parts.filter(Boolean).join(' · ')
}

export function visitFromOrder(o: OnlineOrder, d: OnlineOrderData): Omit<Visit, 'id' | 'createdAt'> {
  const start = hhmmToMin(o.plannedStart) ?? hhmmToMin(d.start) ?? 0
  const base = { street: streetLine(d), postalCode: d.zip ?? '', city: d.city }
  return {
    date: d.date,
    customerName: `${d.firstName} ${d.lastName}`.trim(),
    ...base,
    phone: d.phone,
    start,
    duration: d.duration,
    customerNotes: orderNotes(o, d),
    geo: {
      status: 'ok',
      location: { lat: d.lat, lng: d.lng },
      formatted: `${visitQuery(base)} (${d.district}) – pinezka klienta`,
      confirmedByUser: true,
      query: visitQuery(base),
    },
    status: 'planned',
    source: 'online',
    online: { orderId: o.id, number: o.number, approvedRevision: o.approvedRevision ?? o.revision, needsReview: o.needsReview || undefined },
  }
}

export type SyncResult = { state: AppState; added: number; updated: number; cancelled: number }

/**
 * Nakłada zamówienia na stan SantaRoute (czysta funkcja – testowana).
 * - zatwierdzone: tworzy wizytę albo ją aktualizuje, gdy koordynator zatwierdził nową wersję,
 * - zmiana klienta czekająca na decyzję: wizyta zostaje wg zatwierdzonej wersji, tylko z flagą „do sprawdzenia”,
 * - anulowane / odrzucone: wizyta (jeśli była) dostaje status „anulowana” i wypada z tras,
 * - oczekujące bez wcześniejszego zatwierdzenia: nie trafiają do tras.
 * Ręczne zmiany koordynatora w wizycie (Mikołaj na sztywno, uwagi wewnętrzne) są zachowane.
 */
export function applyOrders(s: AppState, orders: OnlineOrder[], now = Date.now()): SyncResult {
  let added = 0
  let updated = 0
  let cancelled = 0
  const visits = [...s.visits]
  const byOrder = new Map<string, number>()
  visits.forEach((v, i) => v.online && byOrder.set(v.online.orderId, i))

  for (const o of orders) {
    const idx = byOrder.get(o.id)
    const cur = idx != null ? visits[idx] : undefined
    const eff = effectiveData(o)
    if (eff) {
      const apprRev = o.approvedRevision ?? o.revision
      if (!cur) {
        visits.push({ ...visitFromOrder(o, eff), id: uid('v_'), createdAt: now })
        byOrder.set(o.id, visits.length - 1)
        added++
      } else if (cur.online!.approvedRevision !== apprRev || cur.status === 'cancelled') {
        const next = visitFromOrder(o, eff)
        visits[idx!] = { ...cur, ...next, lockedDriverId: cur.lockedDriverId, internalNotes: cur.internalNotes, createdAt: now }
        updated++
      } else if (!!cur.online!.needsReview !== o.needsReview) {
        visits[idx!] = { ...cur, online: { ...cur.online!, needsReview: o.needsReview || undefined } }
        updated++
      }
    } else if ((o.status === 'cancelled' || o.status === 'rejected') && cur && cur.status !== 'cancelled') {
      visits[idx!] = { ...cur, status: 'cancelled', online: { ...cur.online!, needsReview: undefined } }
      cancelled++
    }
  }
  if (!added && !updated && !cancelled) return { state: s, added, updated, cancelled }
  return { state: { ...s, visits }, added, updated, cancelled }
}

// ---------- API ----------

const SESSION_KEY = 'santaroute:online-session'
export type OnlineSession = { api: string; token: string; expiresAt: number }

export function loadSession(api: string | undefined): OnlineSession | null {
  if (!api || typeof localStorage === 'undefined') return null
  try {
    const s = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null') as OnlineSession | null
    return s && s.api === normalizeApi(api) && s.expiresAt > Date.now() ? s : null
  } catch {
    return null
  }
}

export function saveSession(s: OnlineSession | null) {
  if (typeof localStorage === 'undefined') return
  if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s))
  else localStorage.removeItem(SESSION_KEY)
}

export function normalizeApi(url: string): string {
  return url.trim().replace(/\/+$/, '')
}

export function validApiUrl(url: string): string | null {
  const u = normalizeApi(url)
  if (!u) return 'Podaj adres.'
  try {
    const p = new URL(u)
    if (p.protocol === 'https:' || (p.protocol === 'http:' && /^(localhost|127\.0\.0\.1)$/.test(p.hostname))) return null
    return 'Adres musi zaczynać się od https:// (lokalnie: http://localhost).'
  } catch {
    return 'To nie jest poprawny adres.'
  }
}

export class OnlineError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function call<T>(api: string, path: string, init: RequestInit & { token?: string } = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(normalizeApi(api) + path, {
      ...init,
      headers: { 'content-type': 'application/json', ...(init.token ? { authorization: `Bearer ${init.token}` } : {}) },
    })
  } catch {
    throw new OnlineError(0, 'Brak połączenia z serwerem zamówień. Sprawdź internet i adres API w Ustawieniach.')
  }
  let body: { error?: string } & T
  try {
    body = await res.json()
  } catch {
    throw new OnlineError(res.status, `Serwer zamówień odpowiedział błędem (${res.status}).`)
  }
  if (!res.ok) throw new OnlineError(res.status, body.error ?? `Błąd serwera zamówień (${res.status}).`)
  return body
}

export const onlineApi = {
  async login(api: string, password: string): Promise<OnlineSession> {
    const r = await call<{ token: string; expiresAt: number }>(api, '/api/admin/login', { method: 'POST', body: JSON.stringify({ password }) })
    return { api: normalizeApi(api), token: r.token, expiresAt: r.expiresAt }
  },
  /** Czy serwer jest w trybie testowym bez hasła koordynatora. */
  async testNoPassword(api: string): Promise<boolean> {
    const r = await call<{ noPassword?: boolean }>(api, '/api/admin/mode')
    return r.noPassword === true
  },
  list(s: OnlineSession, since = 0) {
    return call<{ orders: OnlineOrder[]; serverTime: number }>(s.api, `/api/admin/orders?since=${since}`, { token: s.token })
  },
  action(s: OnlineSession, o: Pick<OnlineOrder, 'id' | 'revision'>, action: 'approve' | 'reject' | 'revert' | 'cancel', extra: { plannedStart?: string; message?: string } = {}) {
    return call<{ order: OnlineOrder }>(s.api, `/api/admin/orders/${o.id}/${action}`, {
      method: 'POST',
      token: s.token,
      body: JSON.stringify({ revision: o.revision, ...extra }),
    })
  },
}

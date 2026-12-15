// Pamięć podręczna czasów i odległości przejazdu (dane z prawdziwej sieci dróg).
// Klucz uwzględnia dostawcę, tryb korków oraz – przy korkach – datę i 15-minutowy przedział wyjazdu,
// dzięki czemu czasy zależne od godziny nie są błędnie używane ponownie.
import type { LatLng, MapProvider, TravelEntry, Visit } from '../types'
import { coordKey } from './geo'

export const TRAFFIC_TTL_MS = 24 * 3600 * 1000 // prognozy ruchu odświeżamy po dobie
export const STANDARD_TTL_MS = 30 * 24 * 3600 * 1000
const BUCKET_MIN = 15
const CACHE_KEY = 'santaroute:travel:v1'

/** Kanoniczna godzina wyjazdu dla odcinka wizyta -> cokolwiek: koniec wizyty. */
export function departFromVisit(v: Pick<Visit, 'start' | 'duration'>): number {
  return v.start + v.duration
}
/** Kanoniczna godzina wyjazdu dla odcinka dom -> wizyta (przybliżenie: 30 min przed wizytą). */
export function departToVisit(v: Pick<Visit, 'start'>): number {
  return v.start - 30
}

export type TravelMode = { provider: MapProvider; traffic: boolean; date: string }

export function travelKey(from: LatLng, to: LatLng, depart: number, mode: TravelMode): string {
  const base = `${mode.provider}|${coordKey(from)}|${coordKey(to)}`
  if (!mode.traffic) return `${base}|std`
  const bucket = Math.floor(depart / BUCKET_MIN) * BUCKET_MIN
  return `${base}|${mode.date}T${bucket}`
}

export type Lookup = (from: LatLng, to: LatLng, depart: number) => TravelEntry | undefined

export class TravelCache {
  private map = new Map<string, TravelEntry>()
  private listeners = new Set<() => void>()
  version = 0
  private persist: boolean

  constructor(persist = typeof window !== 'undefined') {
    this.persist = persist
    if (persist) {
      try {
        const raw = window.localStorage.getItem(CACHE_KEY)
        if (raw) {
          const obj = JSON.parse(raw) as Record<string, TravelEntry>
          const now = Date.now()
          for (const [k, v] of Object.entries(obj)) if (!isExpired(v, now)) this.map.set(k, v)
        }
      } catch {
        /* uszkodzona pamięć podręczna – zaczynamy od zera */
      }
    }
  }

  subscribe = (l: () => void) => {
    this.listeners.add(l)
    return () => this.listeners.delete(l)
  }
  getVersion = () => this.version

  get(key: string): TravelEntry | undefined {
    const e = this.map.get(key)
    if (!e) return undefined
    if (isExpired(e, Date.now())) {
      this.map.delete(key)
      return undefined
    }
    return e
  }

  setMany(entries: [string, TravelEntry][]) {
    for (const [k, v] of entries) this.map.set(k, v)
    this.version++
    this.save()
    this.listeners.forEach((l) => l())
  }

  clear() {
    this.map.clear()
    this.version++
    this.save()
    this.listeners.forEach((l) => l())
  }

  get size() {
    return this.map.size
  }

  lookup(mode: TravelMode): Lookup {
    return (from, to, depart) => {
      if (coordKey(from) === coordKey(to)) return { seconds: 0, meters: 0, traffic: mode.traffic, provider: mode.provider, fetchedAt: Date.now() }
      return this.get(travelKey(from, to, depart, mode))
    }
  }

  private saveTimer: ReturnType<typeof setTimeout> | null = null
  private save() {
    if (!this.persist) return
    if (this.saveTimer) clearTimeout(this.saveTimer)
    this.saveTimer = setTimeout(() => {
      try {
        window.localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(this.map)))
      } catch {
        // brak miejsca – czyścimy najstarsze wpisy
        const arr = [...this.map.entries()].sort((a, b) => a[1].fetchedAt - b[1].fetchedAt)
        this.map = new Map(arr.slice(Math.floor(arr.length / 2)))
      }
    }, 500)
  }
}

function isExpired(e: TravelEntry, now: number) {
  return now - e.fetchedAt > (e.traffic ? TRAFFIC_TTL_MS : STANDARD_TTL_MS)
}

export const travelCache = new TravelCache()

/** Zapotrzebowanie na odcinek do pobrania. */
export type ArcRequest = { from: LatLng; to: LatLng; depart: number }

// Fikcyjne dane testowe (scenariusz: Warszawa i okolice). Tylko do testów.
import type { LatLng, TravelEntry } from '../lib/types'
import type { Lookup } from '../lib/routing/travel'
import type { PDriver, PVisit, Problem } from '../lib/routing/problem'
import { haversine } from '../lib/routing/geo'

/** Deterministyczny generator liczb pseudolosowych. */
export function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

/** Syntetyczna „sieć dróg” dla testów: 1,35 × linia prosta przy 35 km/h. */
export const testLookup: Lookup = (a: LatLng, b: LatLng): TravelEntry => {
  const m = haversine(a, b) * 1.35
  return { seconds: Math.round(m / (35 / 3.6)), meters: Math.round(m), traffic: false, provider: 'osm', fetchedAt: Date.now() }
}

const WAW: LatLng = { lat: 52.2297, lng: 21.0122 }

export function randomProblem(seed: number, nVisits: number, nDrivers: number, opts: { buffer?: number } = {}): Problem {
  const r = rng(seed)
  const jitter = (k: number): LatLng => ({ lat: WAW.lat + (r() - 0.5) * k, lng: WAW.lng + (r() - 0.5) * k * 1.6 })
  const drivers: PDriver[] = Array.from({ length: nDrivers }, (_, i) => ({
    id: `d${i}`,
    name: `Mikołaj ${i + 1}`,
    depot: jitter(0.25),
    workStart: 14 * 60,
    workEnd: 22 * 60,
    breaks: [],
  }))
  const visits: PVisit[] = Array.from({ length: nVisits }, (_, i) => {
    const start = 15 * 60 + Math.floor(r() * 20) * 15 // 15:00–19:45, co 15 min
    const duration = [10, 15, 20, 30][Math.floor(r() * 4)]
    return { id: `v${i}`, loc: jitter(0.3), start, end: start + duration, duration, label: `Klient ${i + 1}` }
  })
  visits.sort((a, b) => a.start - b.start)
  return { date: '2026-12-22', visits, drivers, buffer: opts.buffer ?? 5 }
}

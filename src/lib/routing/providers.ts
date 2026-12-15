// Dostawca danych geograficznych: darmowe OpenStreetMap (OSRM – trasy, Nominatim – adresy).
// Bez kluczy i opłat. Wszystkie odległości i czasy pochodzą z prawdziwej sieci dróg.
import type { Geo, GeoCandidate, LatLng, Settings } from '../types'
import { haversine } from './geo'

export class ProviderError extends Error {
  userMessage: string
  constructor(userMessage: string, detail?: string) {
    super(detail ?? userMessage)
    this.userMessage = userMessage
  }
}

export type MatrixCell = { seconds: number; meters: number } | null

export interface RoutingProvider {
  id: 'osm'
  /** Czy dostawca podaje czasy z uwzględnieniem ruchu dla wybranej godziny wyjazdu. */
  supportsTraffic: boolean
  maxMatrix: { origins: number; destinations: number; elements: number }
  matrix(origins: LatLng[], destinations: LatLng[], departure: Date | null): Promise<MatrixCell[][]>
  route(points: LatLng[], departure: Date | null): Promise<{ path: LatLng[]; legs: { seconds: number; meters: number }[] }>
  geocode(query: string): Promise<Geo>
}

// ---------------- OpenStreetMap (OSRM + Nominatim) ----------------

const OSRM = 'https://router.project-osrm.org'
let lastNominatim = 0

export function osmProvider(): RoutingProvider {
  return {
    id: 'osm',
    supportsTraffic: false,
    maxMatrix: { origins: 50, destinations: 50, elements: 2500 },
    async matrix(origins, destinations) {
      const all = [...origins, ...destinations]
      const coords = all.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(';')
      const src = origins.map((_, i) => i).join(';')
      const dst = destinations.map((_, i) => i + origins.length).join(';')
      const url = `${OSRM}/table/v1/driving/${coords}?sources=${src}&destinations=${dst}&annotations=duration,distance`
      const res = await fetchRetry(url)
      const data = (await res.json()) as { code: string; durations?: (number | null)[][]; distances?: (number | null)[][] }
      if (data.code !== 'Ok' || !data.durations) throw new ProviderError('Serwer tras OpenStreetMap zwrócił błąd.', data.code)
      return data.durations.map((row, i) => row.map((s, j) => (s == null ? null : { seconds: s, meters: data.distances?.[i]?.[j] ?? 0 })))
    },
    async route(points) {
      const coords = points.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(';')
      const res = await fetchRetry(`${OSRM}/route/v1/driving/${coords}?overview=full&geometries=geojson`)
      const data = (await res.json()) as { code: string; routes?: { geometry: { coordinates: [number, number][] }; legs: { duration: number; distance: number }[] }[] }
      const r = data.routes?.[0]
      if (data.code !== 'Ok' || !r) throw new ProviderError('Nie udało się wyznaczyć trasy (OpenStreetMap).')
      return { path: r.geometry.coordinates.map(([lng, lat]) => ({ lat, lng })), legs: r.legs.map((l) => ({ seconds: l.duration, meters: l.distance })) }
    },
    async geocode(query) {
      // Nominatim słabo radzi sobie z prefiksami „ul.” i kodem pocztowym – próbujemy kilku wariantów zapytania
      const noPrefix = query.replace(/\b(ul|al|os|pl|aleja|ulica)\.?\s+/gi, '')
      const variants = [...new Set([query, noPrefix, noPrefix.replace(/\b\d{2}-\d{3}\b\s*/g, '')])]
      let data: { lat: string; lon: string; display_name: string; address?: Record<string, string> }[] = []
      for (const q of variants) {
        const wait = Math.max(0, lastNominatim + 1100 - Date.now())
        if (wait) await new Promise((r) => setTimeout(r, wait))
        lastNominatim = Date.now()
        const res = await fetchRetry(`https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=pl&limit=5&addressdetails=1&q=${encodeURIComponent(q)}`)
        data = await res.json()
        if (data.length) break
      }
      if (!data.length) return { status: 'not_found', query, message: 'Nie znaleziono takiego adresu.' }
      const all: GeoCandidate[] = data.map((d) => ({
        label: d.display_name,
        location: { lat: Number(d.lat), lng: Number(d.lon) },
        precise: !!d.address?.house_number,
      }))
      // wyniki leżące w promieniu 300 m traktujemy jako to samo miejsce (np. punkt adresowy i budynek)
      const distinct: GeoCandidate[] = []
      for (const c of all) if (!distinct.some((x) => haversine(x.location, c.location) < 300)) distinct.push(c)
      const precise = distinct.filter((c) => c.precise)
      if (precise.length > 1 || (!precise.length && distinct.length > 1))
        return { status: 'ambiguous', query, candidates: distinct, location: distinct[0].location, formatted: distinct[0].label, message: 'Znaleziono kilka miejsc – wybierz właściwe.' }
      const best = precise[0] ?? distinct[0]
      if (!best.precise) return { status: 'approximate', query, candidates: distinct, location: best.location, formatted: best.label, message: 'Znaleziono tylko przybliżoną lokalizację (bez numeru domu).' }
      return { status: 'ok', query, candidates: distinct, location: best.location, formatted: best.label }
    },
  }
}

async function fetchRetry(url: string, tries = 3): Promise<Response> {
  let last: unknown
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url)
      if (res.status === 429 || res.status >= 500) {
        last = new Error(String(res.status))
        await new Promise((r) => setTimeout(r, 1500 * (i + 1)))
        continue
      }
      if (!res.ok) throw new ProviderError(`Serwer map zwrócił błąd (${res.status}).`)
      return res
    } catch (e) {
      if (e instanceof ProviderError) throw e
      last = e
      await new Promise((r) => setTimeout(r, 3000 * (i + 1)))
    }
  }
  throw new ProviderError('Darmowy serwer OpenStreetMap chwilowo odmawia (zbyt wiele zapytań lub brak połączenia). Odczekaj minutę i spróbuj ponownie.', String(last))
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function getProvider(_settings?: Settings): RoutingProvider {
  return osmProvider()
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function providerReady(_settings?: Settings): boolean {
  return true
}

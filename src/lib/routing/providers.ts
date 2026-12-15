// Dostawcy danych geograficznych: Google (domyślny) i OpenStreetMap (OSRM + Nominatim, zapasowy).
// Wszystkie odległości i czasy pochodzą z prawdziwej sieci dróg dostawcy.
import { importLibrary, setOptions } from '@googlemaps/js-api-loader'
import type { Geo, GeoCandidate, LatLng, Settings } from '../types'
import { decodePolyline, haversine } from './geo'

export class ProviderError extends Error {
  userMessage: string
  constructor(userMessage: string, detail?: string) {
    super(detail ?? userMessage)
    this.userMessage = userMessage
  }
}

export type MatrixCell = { seconds: number; meters: number } | null

export interface RoutingProvider {
  id: 'google' | 'osm'
  /** Czy dostawca podaje czasy z uwzględnieniem ruchu dla wybranej godziny wyjazdu. */
  supportsTraffic: boolean
  maxMatrix: { origins: number; destinations: number; elements: number }
  matrix(origins: LatLng[], destinations: LatLng[], departure: Date | null): Promise<MatrixCell[][]>
  route(points: LatLng[], departure: Date | null): Promise<{ path: LatLng[]; legs: { seconds: number; meters: number }[] }>
  geocode(query: string): Promise<Geo>
}

// ---------------- Google ----------------

let googleKeyLoaded: string | null = null

export async function loadGoogle(key: string) {
  if (!key) throw new ProviderError('Brak klucza Google Maps. Wpisz go w Ustawieniach.')
  if (googleKeyLoaded && googleKeyLoaded !== key) {
    throw new ProviderError('Zmieniono klucz Google Maps – odśwież stronę (F5), aby go użyć.')
  }
  if (!googleKeyLoaded) {
    setOptions({ key, v: 'weekly', language: 'pl', region: 'PL' })
    googleKeyLoaded = key
  }
  return importLibrary('maps')
}

function parseDurationSec(s: string | undefined): number | null {
  if (!s) return null
  const m = s.match(/^([\d.]+)s$/)
  return m ? Number(m[1]) : null
}

async function googleFetch(url: string, key: string, fieldMask: string, body: unknown) {
  let res: Response
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': fieldMask },
      body: JSON.stringify(body),
    })
  } catch (e) {
    throw new ProviderError('Brak połączenia z Google Routes API. Sprawdź internet.', String(e))
  }
  if (!res.ok) {
    const txt = await res.text().catch(() => '')
    if (res.status === 403 || res.status === 401)
      throw new ProviderError('Google odrzucił klucz API dla Routes API. Upewnij się, że „Routes API” jest włączone, a klucz pozwala na ten adres strony.', txt)
    if (res.status === 429) throw new ProviderError('Przekroczono limit zapytań Google. Odczekaj chwilę i spróbuj ponownie.', txt)
    throw new ProviderError(`Błąd Google Routes API (${res.status}).`, txt)
  }
  return res.json()
}

export function googleProvider(settings: Settings): RoutingProvider {
  const key = settings.googleApiKey.trim()
  const toWaypoint = (p: LatLng) => ({ waypoint: { location: { latLng: { latitude: p.lat, longitude: p.lng } } } })
  return {
    id: 'google',
    supportsTraffic: true,
    maxMatrix: { origins: 25, destinations: 25, elements: 625 },
    async matrix(origins, destinations, departure) {
      const body: Record<string, unknown> = {
        origins: origins.map(toWaypoint),
        destinations: destinations.map(toWaypoint),
        travelMode: 'DRIVE',
        routingPreference: departure ? 'TRAFFIC_AWARE' : 'TRAFFIC_UNAWARE',
      }
      if (departure) body.departureTime = departure.toISOString()
      const data = (await googleFetch(
        'https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix',
        key,
        'originIndex,destinationIndex,duration,distanceMeters,status,condition',
        body,
      )) as { originIndex?: number; destinationIndex?: number; duration?: string; distanceMeters?: number; condition?: string }[]
      const out: MatrixCell[][] = origins.map(() => destinations.map(() => null))
      for (const el of data) {
        const sec = parseDurationSec(el.duration)
        if (el.condition !== 'ROUTE_EXISTS' || sec == null) continue
        out[el.originIndex ?? 0][el.destinationIndex ?? 0] = { seconds: sec, meters: el.distanceMeters ?? 0 }
      }
      return out
    },
    async route(points, departure) {
      if (points.length < 2) return { path: points, legs: [] }
      const body: Record<string, unknown> = {
        origin: toWaypoint(points[0]).waypoint,
        destination: toWaypoint(points[points.length - 1]).waypoint,
        intermediates: points.slice(1, -1).map((p) => toWaypoint(p).waypoint),
        travelMode: 'DRIVE',
        routingPreference: departure ? 'TRAFFIC_AWARE' : 'TRAFFIC_UNAWARE',
        polylineQuality: 'OVERVIEW',
      }
      if (departure) body.departureTime = departure.toISOString()
      const data = (await googleFetch('https://routes.googleapis.com/directions/v2:computeRoutes', key, 'routes.legs.duration,routes.legs.distanceMeters,routes.polyline.encodedPolyline', body)) as {
        routes?: { legs?: { duration?: string; distanceMeters?: number }[]; polyline?: { encodedPolyline?: string } }[]
      }
      const r = data.routes?.[0]
      if (!r) throw new ProviderError('Google nie znalazł trasy przejazdu dla tych punktów.')
      return {
        path: r.polyline?.encodedPolyline ? decodePolyline(r.polyline.encodedPolyline) : points,
        legs: (r.legs ?? []).map((l) => ({ seconds: parseDurationSec(l.duration) ?? 0, meters: l.distanceMeters ?? 0 })),
      }
    },
    async geocode(query) {
      await loadGoogle(key)
      const { Geocoder } = (await importLibrary('geocoding')) as google.maps.GeocodingLibrary
      const geocoder = new Geocoder()
      try {
        const res = await geocoder.geocode({ address: query, region: 'pl', componentRestrictions: { country: 'PL' } })
        return interpretGoogle(query, res.results)
      } catch (e) {
        const code = (e as { code?: string })?.code ?? String(e)
        if (code.includes('ZERO_RESULTS')) return { status: 'not_found', query, message: 'Nie znaleziono takiego adresu.' }
        if (code.includes('REQUEST_DENIED'))
          return { status: 'error', query, message: 'Google odrzucił zapytanie (włącz „Geocoding API” dla klucza).' }
        return { status: 'error', query, message: 'Błąd geokodowania. Spróbuj ponownie.' }
      }
    },
  }
}

function interpretGoogle(query: string, results: google.maps.GeocoderResult[]): Geo {
  if (!results.length) return { status: 'not_found', query, message: 'Nie znaleziono takiego adresu.' }
  const candidates: GeoCandidate[] = results.slice(0, 5).map((r) => {
    const precise = ['ROOFTOP', 'RANGE_INTERPOLATED'].includes(String(r.geometry.location_type)) || r.types.includes('street_address') || r.types.includes('premise')
    return { label: r.formatted_address, location: { lat: r.geometry.location.lat(), lng: r.geometry.location.lng() }, precise }
  })
  const best = results[0]
  const hasPostal = best.address_components.some((c) => c.types.includes('postal_code'))
  if (results.length > 1) return { status: 'ambiguous', query, candidates, location: candidates[0].location, formatted: candidates[0].label, message: 'Znaleziono kilka miejsc – wybierz właściwe.' }
  if (!candidates[0].precise || best.partial_match)
    return {
      status: 'approximate',
      query,
      candidates,
      location: candidates[0].location,
      formatted: candidates[0].label,
      message: best.partial_match ? 'Adres dopasowany tylko częściowo – sprawdź numer domu i miasto.' : 'Znaleziono tylko przybliżoną lokalizację (bez dokładnego numeru).',
    }
  return {
    status: 'ok',
    query,
    candidates,
    location: candidates[0].location,
    formatted: candidates[0].label,
    message: hasPostal ? undefined : 'Uwaga: brak kodu pocztowego w wyniku.',
  }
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
  throw new ProviderError('Darmowy serwer OpenStreetMap chwilowo odmawia (zbyt wiele zapytań lub brak połączenia). Odczekaj minutę i spróbuj ponownie – albo dodaj klucz Google Maps w Ustawieniach.', String(last))
}

export function getProvider(settings: Settings): RoutingProvider {
  if (settings.provider === 'google') {
    if (!settings.googleApiKey.trim()) throw new ProviderError('Brak klucza Google Maps. Wpisz go w Ustawieniach albo wybierz mapy OpenStreetMap.')
    return googleProvider(settings)
  }
  return osmProvider()
}

export function providerReady(settings: Settings): boolean {
  return settings.provider === 'osm' || !!settings.googleApiKey.trim()
}

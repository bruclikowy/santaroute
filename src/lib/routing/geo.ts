import type { LatLng } from '../types'

/** Odległość w linii prostej (m). Używana WYŁĄCZNIE do wstępnego wyboru par do odpytania
 *  u dostawcy tras – nigdy nie jest pokazywana jako dystans ani czas przejazdu. */
export function haversine(a: LatLng, b: LatLng): number {
  const R = 6371000
  const toRad = (x: number) => (x * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(s))
}

/** Dolne oszacowanie czasu jazdy (s) – optymistyczne, by nie odrzucić realnie możliwych par. */
export function optimisticSeconds(a: LatLng, b: LatLng): number {
  return haversine(a, b) / (90 / 3.6) // 90 km/h w linii prostej
}

export function coordKey(p: LatLng): string {
  return `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`
}

/** Dekodowanie „encoded polyline” Google. */
export function decodePolyline(str: string): LatLng[] {
  const out: LatLng[] = []
  let index = 0
  let lat = 0
  let lng = 0
  while (index < str.length) {
    let result = 0
    let shift = 0
    let b: number
    do {
      b = str.charCodeAt(index++) - 63
      result |= (b & 0x1f) << shift
      shift += 5
    } while (b >= 0x20)
    lat += result & 1 ? ~(result >> 1) : result >> 1
    result = 0
    shift = 0
    do {
      b = str.charCodeAt(index++) - 63
      result |= (b & 0x1f) << shift
      shift += 5
    } while (b >= 0x20)
    lng += result & 1 ? ~(result >> 1) : result >> 1
    out.push({ lat: lat / 1e5, lng: lng / 1e5 })
  }
  return out
}

// Linki nawigacji Google Maps dla kierowców. Google Maps w adresie URL przyjmuje
// ograniczoną liczbę punktów pośrednich (bezpiecznie: 9), więc dłuższe trasy dzielimy na odcinki.
import type { LatLng } from './types'

export const MAX_WAYPOINTS = 9

const ll = (p: LatLng) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`

export function googleNavLinks(points: LatLng[]): { url: string; from: number; to: number }[] {
  if (points.length < 2) return []
  const out: { url: string; from: number; to: number }[] = []
  const step = MAX_WAYPOINTS + 1
  for (let i = 0; i < points.length - 1; i += step) {
    const end = Math.min(i + step, points.length - 1)
    const seg = points.slice(i, end + 1)
    const params = new URLSearchParams({ api: '1', origin: ll(seg[0]), destination: ll(seg[seg.length - 1]), travelmode: 'driving' })
    if (seg.length > 2) params.set('waypoints', seg.slice(1, -1).map(ll).join('|'))
    out.push({ url: `https://www.google.com/maps/dir/?${params.toString()}`, from: i, to: end })
  }
  return out
}

// Geokodowanie adresów z pamięcią podręczną (adres -> współrzędne nie zmieniają się często).
import type { Geo, Settings, Visit } from './types'
import { getProvider, ProviderError } from './routing/providers'

const KEY = 'santaroute:geocache:v1'
const TTL = 60 * 24 * 3600 * 1000
type Entry = { geo: Geo; at: number }
let cache: Record<string, Entry> = {}
try {
  cache = JSON.parse(localStorage.getItem(KEY) ?? '{}')
} catch {
  cache = {}
}

export function visitQuery(v: Pick<Visit, 'street' | 'postalCode' | 'city'>): string {
  return [v.street, [v.postalCode, v.city].filter(Boolean).join(' ')].filter((x) => x && x.trim()).join(', ')
}

export async function geocode(settings: Settings, query: string): Promise<Geo> {
  const q = query.trim()
  if (!q) return { status: 'not_found', message: 'Brak adresu.' }
  const k = `${settings.provider}|${q.toLowerCase()}`
  const hit = cache[k]
  if (hit && Date.now() - hit.at < TTL) return hit.geo
  try {
    const geo = await getProvider(settings).geocode(q)
    if (geo.status !== 'error') {
      cache[k] = { geo, at: Date.now() }
      try {
        localStorage.setItem(KEY, JSON.stringify(cache))
      } catch {
        /* brak miejsca – pomijamy */
      }
    }
    return geo
  } catch (e) {
    return { status: 'error', query: q, message: e instanceof ProviderError ? e.userMessage : 'Błąd sprawdzania adresu.' }
  }
}

/** Czy lokalizacja nadaje się do planowania tras. */
export function geoUsable(g: Geo) {
  return !!g.location && (g.status === 'ok' || !!g.confirmedByUser)
}

export const GEO_LABEL: Record<Geo['status'], string> = {
  none: 'Adres niesprawdzony',
  ok: 'Adres potwierdzony',
  ambiguous: 'Kilka możliwych miejsc',
  approximate: 'Lokalizacja przybliżona',
  not_found: 'Nie znaleziono adresu',
  error: 'Błąd sprawdzania',
}

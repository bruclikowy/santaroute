// Pobieranie brakujących czasów przejazdu od dostawcy (z grupowaniem zapytań i pamięcią podręczną).
import type { LatLng, Settings, TravelEntry } from '../types'
import { warsawToDate } from '../time'
import { coordKey, haversine, optimisticSeconds } from './geo'
import { getProvider, type RoutingProvider } from './providers'
import type { Problem } from './problem'
import { pairKey } from '../optimizer/solve'
import { departFromVisit, departToVisit, travelCache, travelKey, type ArcRequest, type TravelCache, type TravelMode } from './travel'

/** Czy dla danej daty użyć prognozy ruchu. Google przyjmuje tylko przyszłe godziny wyjazdu,
 *  więc dla dzisiejszej daty i dni minionych używamy standardowych czasów (i tak to pokazujemy). */
export function travelModeFor(settings: Settings, date: string, now = Date.now()): TravelMode {
  const traffic = settings.provider === 'google' && settings.useTraffic && warsawToDate(date, 0).getTime() > now
  return { provider: settings.provider, traffic, date }
}

export type FetchProgress = (done: number, total: number) => void

/** Pobiera brakujące odcinki. Zwraca liczbę odcinków, których dostawca nie zdołał wyznaczyć. */
export async function ensureArcs(
  arcs: ArcRequest[],
  settings: Settings,
  mode: TravelMode,
  opts: { cache?: TravelCache; provider?: RoutingProvider; onProgress?: FetchProgress; signal?: AbortSignal } = {},
): Promise<{ fetched: number; failed: number }> {
  const cache = opts.cache ?? travelCache
  const provider = opts.provider ?? getProvider(settings)
  // tylko brakujące, bez duplikatów
  const need = new Map<string, ArcRequest>()
  for (const a of arcs) {
    if (coordKey(a.from) === coordKey(a.to)) continue
    const k = travelKey(a.from, a.to, a.depart, mode)
    if (!cache.get(k) && !need.has(k)) need.set(k, a)
  }
  if (!need.size) return { fetched: 0, failed: 0 }

  // grupowanie: (przedział wyjazdu, punkt startowy) -> cele
  type Group = { origin: LatLng; depart: number; dests: Map<string, LatLng> }
  const groups = new Map<string, Group>()
  for (const a of need.values()) {
    const bucket = mode.traffic ? Math.floor(a.depart / 15) * 15 : 0
    const gk = `${coordKey(a.from)}|${bucket}`
    let g = groups.get(gk)
    if (!g) groups.set(gk, (g = { origin: a.from, depart: bucket, dests: new Map() }))
    g.dests.set(coordKey(a.to), a.to)
  }

  // bloki zapytań w limitach dostawcy; bez ruchu łączymy kilka punktów startowych o tych samych celach
  type Block = { origins: LatLng[]; dests: LatLng[]; depart: number }
  const blocks: Block[] = []
  const { origins: maxO, destinations: maxD } = provider.maxMatrix
  if (!mode.traffic) {
    const allO = [...new Map([...groups.values()].map((g) => [coordKey(g.origin), g.origin])).values()]
    const allD = [...new Map([...need.values()].map((a) => [coordKey(a.to), a.to])).values()]
    // dla dużych zbiorów: pełne prostokąty tylko gdy są tanie (OSM), dla Google – wierszami
    if (provider.id === 'osm') {
      for (let i = 0; i < allO.length; i += maxO) for (let j = 0; j < allD.length; j += maxD) blocks.push({ origins: allO.slice(i, i + maxO), dests: allD.slice(j, j + maxD), depart: 0 })
    } else {
      for (const g of groups.values()) {
        const ds = [...g.dests.values()]
        for (let j = 0; j < ds.length; j += maxD) blocks.push({ origins: [g.origin], dests: ds.slice(j, j + maxD), depart: 0 })
      }
    }
  } else {
    for (const g of groups.values()) {
      const ds = [...g.dests.values()]
      for (let j = 0; j < ds.length; j += maxD) blocks.push({ origins: [g.origin], dests: ds.slice(j, j + maxD), depart: g.depart })
    }
  }

  let done = 0
  let failed = 0
  const concurrency = provider.id === 'osm' ? 2 : 6
  let next = 0
  const worker = async () => {
    while (next < blocks.length) {
      if (opts.signal?.aborted) throw new DOMException('Przerwano', 'AbortError')
      const b = blocks[next++]
      const departure = mode.traffic ? warsawToDate(mode.date, b.depart) : null
      const cells = await provider.matrix(b.origins, b.dests, departure)
      const now = Date.now()
      const entries: [string, TravelEntry][] = []
      b.origins.forEach((o, i) =>
        b.dests.forEach((d, j) => {
          const c = cells[i]?.[j]
          if (!c) return
          entries.push([travelKey(o, d, b.depart, mode), { seconds: c.seconds, meters: c.meters, traffic: mode.traffic, provider: mode.provider, fetchedAt: now }])
        }),
      )
      cache.setMany(entries)
      done++
      opts.onProgress?.(done, blocks.length)
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, blocks.length) }, worker))
  for (const [k] of need) if (!cache.get(k)) failed++
  return { fetched: need.size - failed, failed }
}

/** Wybór par wizyt (i -> j), dla których pobieramy prawdziwe czasy i które rozważa optymalizator.
 *  Gdy par jest niewiele (lub dostawca jest darmowy) – bierzemy wszystkie zgodne czasowo pary,
 *  co pozwala solverowi udowodnić optymalność. Dla dużych problemów z płatnym API ograniczamy
 *  się do najbliższych sąsiadów (wynik jest wtedy optymalny tylko w ramach tych połączeń). */
export function candidatePairs(problem: Problem, settings: Settings, opts: { maxAllPairs?: number; neighbors?: number } = {}) {
  const V = problem.visits
  const compatible: [number, number][] = []
  for (let i = 0; i < V.length; i++)
    for (let j = 0; j < V.length; j++) {
      if (i === j) continue
      const a = V[i]
      const b = V[j]
      if (b.start < a.end) continue
      if (b.start - a.end < optimisticSeconds(a.loc, b.loc) / 60 + problem.buffer) continue
      compatible.push([i, j])
    }
  const maxAll = opts.maxAllPairs ?? (settings.provider === 'osm' ? 40000 : 2500)
  if (compatible.length <= maxAll) {
    return { pairs: new Set(compatible.map(([i, j]) => pairKey(V[i].id, V[j].id))), complete: true, list: compatible }
  }
  const K = opts.neighbors ?? settings.candidateNeighbors
  const succ = new Map<number, [number, number][]>()
  const pred = new Map<number, [number, number][]>()
  for (const p of compatible) {
    ;(succ.get(p[0]) ?? succ.set(p[0], []).get(p[0])!).push(p)
    ;(pred.get(p[1]) ?? pred.set(p[1], []).get(p[1])!).push(p)
  }
  const chosen = new Set<string>()
  const pick = (list: [number, number][] | undefined) => {
    if (!list) return
    const byDist = [...list].sort((x, y) => haversine(V[x[0]].loc, V[x[1]].loc) - haversine(V[y[0]].loc, V[y[1]].loc))
    byDist.slice(0, K).forEach(([i, j]) => chosen.add(`${i}|${j}`))
    // plus najbliższe czasowo (by nie odciąć łańcuchów)
    const byTime = [...list].sort((x, y) => V[x[1]].start - V[y[1]].start || V[y[0]].end - V[x[0]].end)
    byTime.slice(0, 3).forEach(([i, j]) => chosen.add(`${i}|${j}`))
  }
  for (let i = 0; i < V.length; i++) {
    pick(succ.get(i))
    pick(pred.get(i))
  }
  const list = [...chosen].map((s) => s.split('|').map(Number) as [number, number])
  return { pairs: new Set(list.map(([i, j]) => pairKey(V[i].id, V[j].id))), complete: false, list }
}

/** Wszystkie odcinki potrzebne do optymalizacji (dom<->wizyty oraz wybrane pary wizyt). */
export function arcsForOptimization(problem: Problem, list: [number, number][]): ArcRequest[] {
  const arcs: ArcRequest[] = []
  for (const d of problem.drivers)
    for (const v of problem.visits) {
      arcs.push({ from: d.depot, to: v.loc, depart: departToVisit(v) })
      arcs.push({ from: v.loc, to: d.depot, depart: departFromVisit(v) })
    }
  for (const [i, j] of list) {
    const a = problem.visits[i]
    arcs.push({ from: a.loc, to: problem.visits[j].loc, depart: departFromVisit(a) })
  }
  return arcs
}

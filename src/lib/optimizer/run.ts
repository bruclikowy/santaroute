// Orkiestracja optymalizacji w przeglądarce: dane -> pobranie prawdziwych czasów -> solver w workerze.
import type { AppState, OptimizationMode, Plan, TravelEntry } from '../types'
import { buildProblem, type Problem } from '../routing/problem'
import { arcsForOptimization, candidatePairs, ensureArcs, travelModeFor } from '../routing/fetch'
import { travelCache, travelKey } from '../routing/travel'
import { coordKey } from '../routing/geo'
import { newPlan } from '../store'
import { MODES, type SolveOutput } from './solve'
import type { WorkerRequest } from './worker'
import { snapshotFor } from './pending'

export type RunProgress = { stage: 'prepare' | 'travel' | 'solve' | 'done'; message: string; fraction?: number }

export class OptimizationError extends Error {}

export type RunOptions = {
  /** Poprzedni przydział – przy przeliczaniu wizyty zmieniają Mikołaja tylko, gdy to się opłaca. */
  previous?: Record<string, string | null>
  changePenaltySec?: number
}

export async function runOptimization(
  state: AppState,
  mode: OptimizationMode,
  onProgress: (p: RunProgress) => void,
  signal?: AbortSignal,
  opts: RunOptions = {},
): Promise<{ plan: Plan; problem: Problem; skipped: { visits: number; drivers: number } }> {
  const { problem, skippedVisits, skippedDrivers } = buildProblem(state)
  if (!problem.drivers.length) throw new OptimizationError('Brak aktywnych kierowców ze sprawdzonym adresem domowym. Dodaj kierowcę i sprawdź jego adres.')
  if (!problem.visits.length) throw new OptimizationError('Brak wizyt ze sprawdzonym adresem na wybrany dzień.')

  onProgress({ stage: 'prepare', message: 'Wybieranie połączeń do sprawdzenia…' })
  const cand = candidatePairs(problem, state.settings, { neighbors: mode === 'quality' ? Math.max(20, state.settings.candidateNeighbors) : state.settings.candidateNeighbors })
  const tmode = travelModeFor(state.settings, problem.date)
  const arcs = arcsForOptimization(problem, cand.list)

  onProgress({ stage: 'travel', message: 'Pobieranie czasów przejazdu po drogach…', fraction: 0 })
  const { failed } = await ensureArcs(arcs, state.settings, tmode, {
    signal,
    onProgress: (d, t) => onProgress({ stage: 'travel', message: `Pobieranie czasów przejazdu po drogach (${d}/${t})…`, fraction: d / t }),
  })

  // przekazujemy do workera tylko potrzebne wpisy
  const entries: [string, TravelEntry][] = []
  const seen = new Set<string>()
  for (const a of arcs) {
    if (coordKey(a.from) === coordKey(a.to)) continue
    const k = travelKey(a.from, a.to, a.depart, tmode)
    if (seen.has(k)) continue
    seen.add(k)
    const e = travelCache.get(k)
    if (e) entries.push([k, e])
  }

  onProgress({ stage: 'solve', message: `Optymalizacja (${MODES[mode].label}, maks. ${MODES[mode].timeLimitSec} s)…` })
  const result = await new Promise<SolveOutput>((resolve, reject) => {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    const finish = () => worker.terminate()
    signal?.addEventListener('abort', () => {
      finish()
      reject(new DOMException('Przerwano', 'AbortError'))
    })
    worker.onmessage = (e: MessageEvent<{ type: string; message?: string; result?: SolveOutput }>) => {
      if (e.data.type === 'progress') onProgress({ stage: 'solve', message: e.data.message ?? '' })
      if (e.data.type === 'done') {
        finish()
        resolve(e.data.result!)
      }
      if (e.data.type === 'error') {
        finish()
        reject(new OptimizationError('Optymalizacja nie powiodła się. Spróbuj trybu „Szybka” lub odśwież stronę.'))
      }
    }
    worker.onerror = () => {
      finish()
      reject(new OptimizationError('Nie udało się uruchomić silnika optymalizacji w tej przeglądarce.'))
    }
    const req: WorkerRequest = { problem, entries, travelMode: tmode, pairs: cand.complete ? null : [...cand.pairs], candidateArcsOnly: !cand.complete, mode, previous: opts.previous, changePenaltySec: opts.changePenaltySec }
    worker.postMessage(req)
  })

  const plan: Plan = {
    ...newPlan(problem.date, 'optimized', `Plan zoptymalizowany – ${MODES[mode].label.toLowerCase()}`),
    assignments: result.assignments,
    snapshot: snapshotFor(problem, state.visits, state.drivers),
    meta: {
      ...result.meta,
      note: [result.meta.note, failed ? `Dla ${failed} odcinków dostawca nie wyznaczył trasy – nie były brane pod uwagę.` : null].filter(Boolean).join(' ') || undefined,
    },
  }
  onProgress({ stage: 'done', message: 'Gotowe.' })
  return { plan, problem, skipped: { visits: skippedVisits.length, drivers: skippedDrivers.length } }
}

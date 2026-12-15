// Jedno wspólne miejsce uruchamiania optymalizacji – z przycisku, z paska „nowe wizyty”
// i automatycznie po dodaniu wizyt. Pilnuje, żeby nie liczyły się dwie optymalizacje naraz.
import { useSyncExternalStore } from 'react'
import type { OptimizationMode, PlanChanges } from '../types'
import { actions, planForDate, store } from '../store'
import { buildProblem, explainUnassigned } from '../routing/problem'
import { travelCache } from '../routing/travel'
import { travelModeFor } from '../routing/fetch'
import { ProviderError } from '../routing/providers'
import { OptimizationError, runOptimization, type RunProgress } from './run'
import { diffAssignments, pendingChanges } from './pending'

export type RunKind = 'full' | 'incremental'

export type RunSummary = {
  kind: RunKind
  date: string
  assigned: number
  unassigned: number
  changes?: PlanChanges
  /** Nowe wizyty, które się nie zmieściły – z powodem (pierwszy, najbardziej obiecujący kierowca). */
  rejected: { visitId: string; label: string; reason: string }[]
  skippedVisits: number
}

type RunnerState = { running: boolean; kind: RunKind | null; progress: RunProgress | null; error: string | null; last: RunSummary | null }

let state: RunnerState = { running: false, kind: null, progress: null, error: null, last: null }
const listeners = new Set<() => void>()
let ctrl: AbortController | null = null

function set(p: Partial<RunnerState>) {
  state = { ...state, ...p }
  listeners.forEach((l) => l())
}

export const runner = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l)
    return () => listeners.delete(l)
  },
  abort() {
    ctrl?.abort()
  },
  /**
   * full – nowy plan od zera (najkrótsze trasy), zapisany jako nowa pozycja na liście planów.
   * incremental – przeliczenie aktywnego planu po nowych/zmienionych wizytach: wszystkie wizyty
   *   mogą zmienić Mikołaja, ale tylko gdy oszczędza to więcej niż ustawiony próg minut jazdy.
   */
  async start(mode: OptimizationMode, kind: RunKind): Promise<RunSummary | null> {
    if (state.running) return null
    const st = store.get()
    const prevPlan = planForDate(st)
    const { problem } = buildProblem(st)
    const pending = pendingChanges(problem, st.visits, st.drivers, prevPlan)
    const incremental = kind === 'incremental' && !!prevPlan
    ctrl = new AbortController()
    set({ running: true, kind, progress: { stage: 'prepare', message: 'Przygotowanie…' }, error: null })
    try {
      const res = await runOptimization(st, mode, (p) => set({ progress: p }), ctrl.signal, {
        previous: incremental ? prevPlan!.assignments : undefined,
        changePenaltySec: incremental ? Math.max(0, st.settings.changePenaltyMin) * 60 : 0,
      })
      const changes = prevPlan ? diffAssignments(prevPlan.assignments, res.plan.assignments, pending.added, pending.removed.length) : undefined
      const canReplace = incremental && prevPlan!.kind === 'optimized' && prevPlan!.id !== store.get().originalPlanId
      if (canReplace) actions.replacePlanResult(prevPlan!.id, { assignments: res.plan.assignments, meta: res.plan.meta, snapshot: res.plan.snapshot, changes })
      else actions.addPlan({ ...res.plan, changes, name: incremental ? 'Plan przeliczony po nowych wizytach' : res.plan.name })

      const lookup = travelCache.lookup(travelModeFor(st.settings, problem.date))
      const newSet = new Set(pending.added)
      const rejected = res.problem.visits
        .filter((v) => !res.plan.assignments[v.id] && (kind === 'full' || newSet.has(v.id)))
        .map((v) => {
          const c = explainUnassigned(lookup, res.problem, res.plan.assignments, v)
          return { visitId: v.id, label: v.label, reason: c.reasons[0] ? `${c.reasons[0].driverName}: ${c.reasons[0].message}` : 'Brak aktywnych Mikołajów.' }
        })
      const m = res.plan.meta!
      const summary: RunSummary = { kind, date: problem.date, assigned: m.assigned, unassigned: m.unassigned, changes, rejected, skippedVisits: res.skipped.visits }
      set({ last: summary })
      return summary
    } catch (e) {
      const msg =
        (e as Error).name === 'AbortError'
          ? 'Przeliczanie przerwano.'
          : e instanceof OptimizationError
            ? e.message
            : e instanceof ProviderError
              ? e.userMessage
              : 'Optymalizacja nie powiodła się. Spróbuj ponownie lub wybierz tryb „Szybka”.'
      set({ error: msg })
      return null
    } finally {
      ctrl = null
      set({ running: false, kind: null, progress: null })
    }
  },
}

export function useRunner() {
  return useSyncExternalStore(runner.subscribe, runner.get, runner.get)
}

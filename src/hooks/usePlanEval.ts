// Ocena planu z automatycznym dociąganiem brakujących czasów przejazdu.
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type { AppState, Plan } from '../lib/types'
import { buildProblem, evaluatePlan, arcsForPlan, type PlanEval, type Problem } from '../lib/routing/problem'
import { travelCache } from '../lib/routing/travel'
import { ensureArcs, travelModeFor } from '../lib/routing/fetch'
import { providerReady, ProviderError } from '../lib/routing/providers'

export function useTravelVersion() {
  return useSyncExternalStore(travelCache.subscribe, travelCache.getVersion, travelCache.getVersion)
}

export type PlanEvalState = { problem: Problem; ev: PlanEval | null; loading: boolean; error: string | null; trafficMode: boolean }

export function usePlanEval(state: AppState, plan: Plan | null | undefined): PlanEvalState {
  const version = useTravelVersion()
  const { problem } = useMemo(() => buildProblem(state), [state.visits, state.drivers, state.currentDate, state.settings.bufferMinutes]) // eslint-disable-line
  const mode = travelModeFor(state.settings, state.currentDate)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const assignments = plan?.assignments

  const ev = useMemo(() => {
    if (!assignments) return null
    return evaluatePlan(travelCache.lookup(mode), problem, assignments)
  }, [problem, assignments, version, mode.provider, mode.traffic]) // eslint-disable-line

  const missingKey = ev?.missingData ? JSON.stringify(arcsForPlan(problem, assignments ?? {}).length) + version : ''
  useEffect(() => {
    if (!ev?.missingData || !assignments || !providerReady(state.settings)) return
    let cancelled = false
    setLoading(true)
    setError(null)
    ensureArcs(arcsForPlan(problem, assignments), state.settings, mode)
      .catch((e) => !cancelled && setError(e instanceof ProviderError ? e.userMessage : 'Nie udało się pobrać czasów przejazdu.'))
      .finally(() => setLoading(false))
    return () => {
      cancelled = true
      setLoading(false)
    }
  }, [missingKey]) // eslint-disable-line

  return { problem, ev, loading, error: error ?? (ev?.missingData && !providerReady(state.settings) ? 'Brak klucza Google Maps – nie można policzyć tras. Wpisz klucz w Ustawieniach.' : null), trafficMode: mode.traffic }
}

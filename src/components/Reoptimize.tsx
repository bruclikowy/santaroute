// Pasek „nowe wizyty od ostatniego przeliczenia” + automatyczne przeliczanie tras.
import { useEffect, useMemo, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { RefreshCw, StopCircle } from 'lucide-react'
import type { AppState } from '../lib/types'
import { planForDate, useAppState } from '../lib/store'
import { buildProblem } from '../lib/routing/problem'
import { pendingChanges } from '../lib/optimizer/pending'
import { runner, useRunner, type RunSummary } from '../lib/optimizer/runner'
import { plural } from '../lib/time'
import { Button, Progress, useUi } from './ui'

const AUTO_DELAY_MS = 4000
const RECENT_MS = 3 * 60_000

export function summaryText(sum: RunSummary): string {
  const parts: string[] = []
  const ch = sum.changes
  if (sum.kind === 'incremental' && ch) {
    const placed = ch.added.length - sum.rejected.length
    if (placed > 0) parts.push(`${plural(placed, 'nowa wizyta przydzielona', 'nowe wizyty przydzielone', 'nowych wizyt przydzielonych')}`)
    if (ch.moved.length) parts.push(`${plural(ch.moved.length, 'wizyta zmieniła', 'wizyty zmieniły', 'wizyt zmieniło')} Mikołaja`)
    if (!placed && !ch.moved.length && !sum.rejected.length) parts.push('bez zmian w przydziale')
  } else {
    parts.push(`przypisano ${plural(sum.assigned, 'wizytę', 'wizyty', 'wizyt')}`)
  }
  if (sum.rejected.length === 1) parts.push(`nie mieści się: ${sum.rejected[0].label} – ${sum.rejected[0].reason}`)
  else if (sum.rejected.length > 1) parts.push(`${plural(sum.rejected.length, 'wizyta nie mieści', 'wizyty nie mieszczą', 'wizyt nie mieści')} się – zobacz wyjaśnienie`)
  return `Trasy przeliczone: ${parts.join('; ')}.`
}

function usePending(s: AppState) {
  const plan = planForDate(s)
  const problem = useMemo(() => buildProblem(s).problem, [s])
  const pending = useMemo(() => pendingChanges(problem, s.visits, s.drivers, plan), [problem, s.visits, s.drivers, plan])
  // wizyty dodane przed chwilą, których adres jest jeszcze sprawdzany – poczekaj z przeliczeniem
  const geocodingInProgress = s.visits.some((v) => v.date === s.currentDate && v.status !== 'cancelled' && v.geo.status === 'none' && Date.now() - v.createdAt < RECENT_MS)
  return { plan, pending, geocodingInProgress }
}

/** Automatyczne przeliczanie po dodaniu/zmianie wizyt (tylko gdy aktywny jest plan zoptymalizowany). */
export function AutoReoptimizer() {
  const s = useAppState()
  const r = useRunner()
  const { toast } = useUi()
  const nav = useNavigate()
  const { plan, pending, geocodingInProgress } = usePending(s)
  const failedKey = useRef<string | null>(null)
  const key = `${plan?.id}|${pending.added.join(',')}|${pending.removed.join(',')}|${pending.driversChanged}|${pending.timingChanged}`

  useEffect(() => {
    if (!s.settings.autoReoptimize || !plan || plan.kind !== 'optimized' || plan.id === s.originalPlanId) return
    if (!pending.total || r.running || geocodingInProgress || failedKey.current === key) return
    const t = setTimeout(async () => {
      const mode = s.settings.defaultMode === 'distance' ? 'quality' : s.settings.defaultMode
      const sum = await runner.start(mode, 'incremental')
      if (!sum) {
        failedKey.current = key // nie ponawiaj w kółko tego samego, aż dane się zmienią
        toast({ tone: 'error', text: runner.get().error ?? 'Nie udało się przeliczyć tras.' })
        return
      }
      toast({ tone: sum.rejected.length ? 'warn' : 'ok', text: summaryText(sum), action: { label: 'Szczegóły', run: () => nav('/optymalizacja') } })
    }, AUTO_DELAY_MS)
    return () => clearTimeout(t)
  }, [key, r.running, geocodingInProgress, s.settings.autoReoptimize, plan, s.originalPlanId]) // eslint-disable-line

  return null
}

/** Pasek u góry: ile zmian czeka na przeliczenie / postęp przeliczania. */
export function PendingBar() {
  const s = useAppState()
  const r = useRunner()
  const { toast } = useUi()
  const nav = useNavigate()
  const { plan, pending } = usePending(s)

  if (r.running) {
    return (
      <div className="no-print border-b border-line bg-navy-50 px-6 py-3">
        <div className="mx-auto flex max-w-[1400px] items-center gap-4">
          <RefreshCw className="size-5 shrink-0 animate-spin text-navy" aria-hidden />
          <div className="min-w-0 flex-1">
            <div className="truncate font-semibold">{r.kind === 'incremental' ? 'Przeliczanie tras po nowych wizytach' : 'Optymalizacja tras'} – {r.progress?.message}</div>
            <div className="mt-1.5"><Progress value={r.progress?.fraction ?? null} /></div>
          </div>
          <Button size="sm" variant="ghost" icon={<StopCircle className="size-4" />} onClick={() => runner.abort()}>Przerwij</Button>
        </div>
      </div>
    )
  }
  if (!plan || !pending.total) return null
  const parts = [
    pending.added.length ? plural(pending.added.length, 'nowa lub zmieniona wizyta', 'nowe lub zmienione wizyty', 'nowych lub zmienionych wizyt') : null,
    pending.removed.length ? plural(pending.removed.length, 'usunięta wizyta', 'usunięte wizyty', 'usuniętych wizyt') : null,
    pending.driversChanged ? plural(pending.driversChanged, 'zmiana u Mikołajów', 'zmiany u Mikołajów', 'zmian u Mikołajów') : null,
    pending.timingChanged ? 'zmiana zapasu czasu' : null,
  ].filter(Boolean)
  const auto = s.settings.autoReoptimize && plan.kind === 'optimized' && plan.id !== s.originalPlanId
  return (
    <div className="no-print border-b border-gold/30 bg-gold-50 px-6 py-3">
      <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1">
          <b>Od ostatniego przeliczenia:</b> {parts.join(', ')}.{' '}
          <span className="text-ink-2">{auto ? (r.error ? r.error : 'Trasy przeliczą się automatycznie za chwilę.') : 'Przelicz trasy, aby je uwzględnić.'}</span>
        </div>
        <Button size="sm" variant="primary" icon={<RefreshCw className="size-4" />} onClick={async () => {
          const sum = await runner.start(s.settings.defaultMode, 'incremental')
          if (sum) toast({ tone: sum.rejected.length ? 'warn' : 'ok', text: summaryText(sum), action: { label: 'Szczegóły', run: () => nav('/optymalizacja') } })
          else toast({ tone: 'error', text: runner.get().error ?? 'Nie udało się przeliczyć tras.' })
        }}>Przelicz trasy teraz</Button>
      </div>
    </div>
  )
}

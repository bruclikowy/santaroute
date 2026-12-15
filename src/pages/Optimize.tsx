import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, Clock, History, Map as MapIcon, Printer, RotateCcw, Save, Sparkles, StopCircle } from 'lucide-react'
import type { OptimizationMode, Plan } from '../lib/types'
import { actions, activeDrivers, planForDate, store, useAppState } from '../lib/store'
import { runOptimization, OptimizationError, type RunProgress } from '../lib/optimizer/run'
import { MODES } from '../lib/optimizer/solve'
import { ProviderError } from '../lib/routing/providers'
import { explainUnassigned, peakConcurrency } from '../lib/routing/problem'
import { travelCache } from '../lib/routing/travel'
import { travelModeFor } from '../lib/routing/fetch'
import { usePlanEval } from '../hooks/usePlanEval'
import { fmtDuration, fmtKm, fmtTime } from '../lib/time'
import { Badge, Button, Card, DriverDot, Notice, PageHeader, Progress, Select, useUi } from '../components/ui'
import { RoutesTable } from '../components/RoutesTable'

const MODE_HELP: Record<OptimizationMode, string> = {
  fast: 'Wynik w kilka sekund. Dobre do szybkiego podglądu.',
  balanced: 'Zalecane. Najkrótszy czas jazdy, a przy okazji unika sytuacji, w której jeden Mikołaj jeździ dużo więcej niż inni.',
  quality: 'Najdłuższe szukanie (do minuty) i więcej rozważanych połączeń. Dla dużych planów.',
  distance: 'Minimalizuje przejechane kilometry zamiast czasu jazdy.',
}

export default function Optimize() {
  const s = useAppState()
  const { toast, confirm } = useUi()
  const [mode, setMode] = useState<OptimizationMode>(s.settings.defaultMode)
  const [progress, setProgress] = useState<RunProgress | null>(null)
  const [error, setError] = useState<string | null>(null)
  const abort = useRef<AbortController | null>(null)
  const plan = planForDate(s)
  const { problem, ev, loading, error: evError, trafficMode } = usePlanEval(s, plan)
  const plans = s.plans.filter((p) => p.date === s.currentDate).sort((a, b) => b.createdAt - a.createdAt)
  const original = s.plans.find((p) => p.id === s.originalPlanId && p.date === s.currentDate)

  const peak = useMemo(() => peakConcurrency(problem.visits, problem.buffer), [problem])
  const nDrivers = activeDrivers(s).length

  const conflicts = useMemo(() => {
    if (!ev || !plan) return []
    const lookup = travelCache.lookup(travelModeFor(s.settings, s.currentDate))
    return ev.unassigned.map((v) => explainUnassigned(lookup, problem, plan.assignments, v))
  }, [ev, plan, problem, s.settings, s.currentDate])

  const start = async () => {
    setError(null)
    // zachowaj plan ręczny do porównania, zanim powstanie zoptymalizowany
    if (!original && plan && plan.kind !== 'optimized' && Object.values(plan.assignments).some(Boolean)) {
      const keep = await confirm({ title: 'Zachować obecny plan jako „oryginalny”?', message: 'Masz już ręcznie przypisane wizyty. Jeśli zapiszesz je jako plan oryginalny, będzie można porównać, ile oszczędza optymalizacja. Plan oryginalny nigdy nie jest nadpisywany automatycznie.', confirmLabel: 'Tak, zachowaj do porównania' })
      if (keep) actions.markAsOriginal(plan.id)
    }
    const ctrl = new AbortController()
    abort.current = ctrl
    setProgress({ stage: 'prepare', message: 'Przygotowanie…' })
    try {
      const res = await runOptimization(store.get(), mode, setProgress, ctrl.signal)
      actions.addPlan(res.plan)
      const m = res.plan.meta!
      toast({ tone: m.unassigned ? 'warn' : 'ok', text: m.unassigned ? `Gotowe: przypisano ${m.assigned} wizyt, ${m.unassigned} nie zmieściło się – zobacz wyjaśnienie.` : `Gotowe: wszystkie ${m.assigned} wizyt przypisane.` })
      if (res.skipped.visits || res.skipped.drivers) toast({ tone: 'warn', text: `Pominięto ${res.skipped.visits} wizyt i ${res.skipped.drivers} kierowców bez sprawdzonego adresu.` })
    } catch (e) {
      if ((e as Error).name === 'AbortError') setError('Optymalizację przerwano.')
      else setError(e instanceof OptimizationError ? e.message : e instanceof ProviderError ? e.userMessage : 'Optymalizacja nie powiodła się. Spróbuj ponownie lub wybierz tryb „Szybka”.')
    } finally {
      setProgress(null)
      abort.current = null
    }
  }

  const [params, setParams] = useSearchParams()
  const autoStarted = useRef(false)
  useEffect(() => {
    if (params.get('start') === '1' && !autoStarted.current) {
      autoStarted.current = true
      setParams({}, { replace: true })
      start()
    }
  }, []) // eslint-disable-line

  const meta = plan?.meta
  const noVisits = !problem.visits.length
  const noDrivers = !problem.drivers.length

  return (
    <div className="anim-rise">
      <PageHeader step="Krok 5" title="Optymalizacja tras" description="Aplikacja rozdziela wizyty między wszystkich Mikołajów naraz, tak aby łącznie jeździli jak najkrócej. Godziny wizyt i godziny pracy są zawsze zachowane." />

      <div className="grid gap-6 xl:grid-cols-[1.1fr_1fr]">
        <Card title="Uruchom optymalizację">
          <div className="grid gap-4 md:grid-cols-[1fr_auto] md:items-end">
            <div>
              <label htmlFor="mode" className="mb-1.5 block font-semibold">Tryb</label>
              <Select id="mode" value={mode} onChange={(e) => setMode(e.target.value as OptimizationMode)}>
                {(Object.keys(MODES) as OptimizationMode[]).map((m) => (
                  <option key={m} value={m}>{MODES[m].label}{m === 'balanced' ? ' (zalecana)' : ''}</option>
                ))}
              </Select>
              <p className="mt-1.5 text-[0.92rem] text-ink-2">{MODE_HELP[mode]}</p>
            </div>
            <Button variant="primary" size="lg" icon={<Sparkles className="size-5" />} onClick={start} loading={!!progress} disabled={noVisits || noDrivers}>
              Optymalizuj wszystkie trasy
            </Button>
          </div>
          <div className="mt-4 space-y-3">
            {noDrivers && <Notice tone="warn" title="Brak Mikołajów gotowych do pracy" action={<Link to="/kierowcy"><Button size="sm">Kierowcy</Button></Link>}>Dodaj kierowcę i sprawdź jego adres domowy.</Notice>}
            {noVisits && <Notice tone="warn" title="Brak wizyt ze sprawdzonym adresem na ten dzień" action={<Link to="/wizyty"><Button size="sm">Wizyty</Button></Link>}>Dodaj wizyty i sprawdź ich adresy.</Notice>}
            {!noVisits && peak.count > nDrivers && (
              <Notice tone="warn" title="Za mało Mikołajów na najbardziej obłożoną godzinę">
                Około {fmtTime(peak.at)} trwa jednocześnie {peak.count} wizyt (z buforem na dojście), a aktywnych Mikołajów jest {nDrivers}. Część wizyt na pewno nie zmieści się bez dodatkowego kierowcy.
              </Notice>
            )}
            <Notice tone="info">
              {trafficMode ? 'Czasy przejazdu uwzględniają prognozowany ruch drogowy (Google) dla godzin wizyt.' : s.settings.provider === 'google' ? 'Używane są standardowe czasy przejazdu bez prognozy korków (prognoza jest możliwa tylko dla przyszłych dni).' : 'Mapy OpenStreetMap: rzeczywiste drogi, ale bez informacji o korkach.'}
            </Notice>
          </div>
          {progress && (
            <div className="mt-5 rounded-xl border border-line bg-paper p-4">
              <div className="mb-2 flex items-center justify-between gap-3">
                <span className="font-semibold">{progress.message}</span>
                <Button size="sm" variant="ghost" icon={<StopCircle className="size-4" />} onClick={() => abort.current?.abort()}>Przerwij</Button>
              </div>
              <Progress value={progress.fraction ?? null} />
            </div>
          )}
          {error && <div className="mt-4"><Notice tone="error">{error}</Notice></div>}
        </Card>

        <Card title="Wynik aktywnego planu" subtitle={plan ? plan.name : 'Brak planu na ten dzień'}>
          {!plan ? (
            <p className="text-ink-2">Uruchom optymalizację albo przypisz wizyty ręcznie na liście wizyt.</p>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {ev?.feasible ? <Badge tone="ok"><CheckCircle2 className="size-4" /> Plan wykonalny</Badge> : ev?.missingData ? <Badge>Liczenie tras…</Badge> : <Badge tone="error"><AlertTriangle className="size-4" /> Plan wymaga uwagi</Badge>}
                {meta && (meta.provenOptimal ? <Badge tone="ok">{meta.candidateArcsOnly ? 'Optymalny w ramach rozważanych połączeń' : 'Optymalność udowodniona'}</Badge> : <Badge tone="warn">Najlepszy znaleziony w limicie czasu</Badge>)}
              </div>
              <dl className="grid grid-cols-2 gap-4 text-[0.95rem]">
                <div><dt className="text-muted">Łącznie km</dt><dd className="tabular text-2xl font-bold">{ev && !ev.missingData ? fmtKm(ev.meters) : '—'}</dd></div>
                <div><dt className="text-muted">Łączny czas jazdy</dt><dd className="tabular text-2xl font-bold">{ev && !ev.missingData ? fmtDuration(ev.driveSeconds / 60) : '—'}</dd></div>
                <div><dt className="text-muted">Przypisane wizyty</dt><dd className="tabular text-2xl font-bold">{problem.visits.length - (ev?.unassigned.length ?? problem.visits.length)} / {problem.visits.length}</dd></div>
                <div><dt className="text-muted">Problemy</dt><dd className={`tabular text-2xl font-bold ${ev?.issueCount ? 'text-berry' : ''}`}>{ev?.issueCount ?? '—'}</dd></div>
              </dl>
              {meta && (
                <p className="flex items-start gap-2 text-[0.9rem] text-ink-2">
                  <Clock className="mt-0.5 size-4 shrink-0" />
                  <span>
                    Tryb „{MODES[meta.mode].label}”, czas obliczeń {(meta.durationMs / 1000).toFixed(1)} s, metoda: {meta.solver === 'mip' ? 'programowanie całkowitoliczbowe (solver HiGHS)' : 'heurystyka (wstawianie + przeszukiwanie lokalne)'}.
                    {meta.candidateArcsOnly && ' Ze względu na rozmiar rozważono najbliższe sąsiednie połączenia, nie wszystkie możliwe.'} {meta.note}
                  </span>
                </p>
              )}
              {loading && <p className="text-sm text-muted">Pobieranie brakujących czasów przejazdu…</p>}
              {evError && <Notice tone="error">{evError}</Notice>}
              <div className="flex flex-wrap gap-2 pt-1">
                <Link to="/mapa"><Button size="sm" icon={<MapIcon className="size-4" />}>Pokaż na mapie</Button></Link>
                <Link to="/wydruki"><Button size="sm" icon={<Printer className="size-4" />}>Drukuj harmonogramy</Button></Link>
              </div>
            </div>
          )}
        </Card>
      </div>

      {conflicts.length > 0 && (
        <div className="mt-6">
          <Card title={`Wizyty, które się nie zmieściły (${conflicts.length})`} subtitle="Nic nie zostało usunięte – te wizyty czekają na Twoją decyzję.">
            <div className="space-y-4">
              {conflicts.map((c) => (
                <div key={c.visitId} className="rounded-xl border border-berry/20 bg-berry-50/50 p-4">
                  <div className="font-semibold">{c.label}</div>
                  <ul className="mt-2 space-y-1 text-[0.93rem]">
                    {c.reasons.map((r) => (
                      <li key={r.driverId} className="flex gap-2"><DriverDot color={s.drivers.find((d) => d.id === r.driverId)?.color ?? '#999'} className="mt-1.5" /><span><b>{r.driverName}:</b> {r.message}</span></li>
                    ))}
                  </ul>
                </div>
              ))}
              <Notice tone="info" title="Co można zrobić?">
                <ul className="mt-1 list-inside list-disc space-y-0.5">
                  <li>Dodać kolejnego Mikołaja lub włączyć nieaktywnego (Mikołaje → Dodaj).</li>
                  <li>Wydłużyć godziny pracy lub skrócić przerwy Mikołaja.</li>
                  <li>Sprawdzić adres wizyty – błędny adres może dawać nierealny czas dojazdu.</li>
                  <li>Zadzwonić do klienta i ustalić inną godzinę (zmień ją ręcznie w wizycie).</li>
                </ul>
              </Notice>
            </div>
          </Card>
        </div>
      )}

      {plan && ev && (
        <div className="mt-6">
          <Card title="Trasy poszczególnych Mikołajów" subtitle="Kolejność wynika z godzin wizyt. Aby przenieść wizytę do innego Mikołaja, użyj listy na stronie Wizyty lub Mapa.">
            <RoutesTable state={s} ev={ev} />
          </Card>
        </div>
      )}

      <div className="mt-6">
        <Card title="Plany na ten dzień" subtitle="Plan oryginalny (ręczny) jest przechowywany osobno i nigdy nie jest nadpisywany automatycznie." action={<History className="size-5 text-muted" />}>
          {!plans.length ? <p className="text-ink-2">Brak zapisanych planów.</p> : (
            <ul className="divide-y divide-line">
              {plans.map((p) => <PlanRow key={p.id} p={p} active={p.id === s.activePlanId} isOriginal={p.id === s.originalPlanId} />)}
            </ul>
          )}
          {original && (
            <div className="mt-4 border-t border-line pt-4">
              <Button icon={<RotateCcw className="size-4" />} onClick={() => { actions.restoreOriginal(); toast({ tone: 'info', text: 'Przywrócono plan oryginalny jako aktywny.' }) }}>Przywróć plan oryginalny</Button>
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}

function PlanRow({ p, active, isOriginal }: { p: Plan; active: boolean; isOriginal: boolean }) {
  const { confirm, toast } = useUi()
  const assigned = Object.values(p.assignments).filter(Boolean).length
  return (
    <li className="flex flex-wrap items-center gap-3 py-3">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2 font-semibold">
          {p.name}
          {active && <Badge tone="info">Aktywny</Badge>}
          {isOriginal && <Badge tone="warn">Oryginalny</Badge>}
        </div>
        <div className="text-sm text-muted">{new Date(p.createdAt).toLocaleString('pl-PL')} · {assigned} przypisanych wizyt</div>
      </div>
      {!active && <Button size="sm" onClick={() => actions.setActivePlan(p.id)}>Ustaw jako aktywny</Button>}
      {!isOriginal && (
        <Button size="sm" variant="ghost" icon={<Save className="size-4" />} onClick={async () => {
          if (await confirm({ title: 'Zapisać jako plan oryginalny?', message: 'Kopia tego planu stanie się planem oryginalnym do porównań (poprzedni oryginał na ten dzień zostanie zastąpiony – możesz to cofnąć).', confirmLabel: 'Zapisz jako oryginalny' })) {
            actions.markAsOriginal(p.id)
            toast({ tone: 'ok', text: 'Zapisano plan oryginalny.' })
          }
        }}>Ustaw jako oryginalny</Button>
      )}
      {!isOriginal && !active && (
        <Button size="sm" variant="ghost" className="text-berry" onClick={async () => {
          if (await confirm({ title: 'Usunąć ten plan?', message: 'Usunięty zostanie tylko ten wariant przypisań. Wizyty i kierowcy pozostaną bez zmian.', confirmLabel: 'Usuń plan', danger: true })) actions.removePlan(p.id)
        }}>Usuń</Button>
      )}
    </li>
  )
}

import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, Clock, History, Map as MapIcon, Printer, RotateCcw, Save, Sparkles, StopCircle } from 'lucide-react'
import type { AppState, OptimizationMode, Plan } from '../lib/types'
import { actions, activeDrivers, planForDate, useAppState } from '../lib/store'
import { runner, useRunner } from '../lib/optimizer/runner'
import { MODES, VISIBLE_MODES } from '../lib/optimizer/solve'
import { explainUnassigned, peakConcurrency } from '../lib/routing/problem'
import { travelCache } from '../lib/routing/travel'
import { travelModeFor } from '../lib/routing/fetch'
import { usePlanEval } from '../hooks/usePlanEval'
import { fmtDuration, fmtKm, fmtTime } from '../lib/time'
import { Badge, Button, Card, DriverDot, Notice, PageHeader, Progress, Select, useUi } from '../components/ui'
import { RoutesTable } from '../components/RoutesTable'

const MODE_HELP: Record<OptimizationMode, string> = {
  quality: 'Zalecane. Najpierw jak najwięcej wizyt w grafiku, potem jak najmniej czasu w samochodzie. Paliwo i kilometry się nie liczą. Szuka do minuty.',
  fast: 'Ten sam cel, ale wynik w kilka sekund – do szybkiego podglądu.',
  balanced: 'Wcześniejszy zalecany tryb. Też najwięcej wizyt i krótka jazda, ale dodatkowo pilnuje, żeby żaden Mikołaj nie jeździł dużo więcej niż inni (łącznie trochę więcej jazdy). Szuka do 20 s.',
  distance: 'Minimalizuje przejechane kilometry zamiast czasu jazdy.',
}

export default function Optimize() {
  const s = useAppState()
  const { toast, confirm } = useUi()
  const [mode, setMode] = useState<OptimizationMode>(s.settings.defaultMode)
  const r = useRunner()
  const progress = r.progress
  const error = r.error
  const plan = planForDate(s)
  const { problem, ev, loading, error: evError } = usePlanEval(s, plan)
  const plans = s.plans.filter((p) => p.date === s.currentDate).sort((a, b) => b.createdAt - a.createdAt)
  const original = s.plans.find((p) => p.id === s.originalPlanId && p.date === s.currentDate)

  const peak = useMemo(() => peakConcurrency(problem.visits, problem.buffer), [problem])
  const nDrivers = activeDrivers(s).length

  const conflicts = useMemo(() => {
    if (!ev || !plan) return []
    const lookup = travelCache.lookup(travelModeFor(s.settings, s.currentDate))
    // najnowsze wizyty (z ostatniego przeliczenia) na górze listy
    const fresh = new Set(plan.changes?.added ?? [])
    const list = ev.unassigned.map((v) => explainUnassigned(lookup, problem, plan.assignments, v))
    return [...list.filter((c) => fresh.has(c.visitId)), ...list.filter((c) => !fresh.has(c.visitId))]
  }, [ev, plan, problem, s.settings, s.currentDate])

  const start = async () => {
    // zachowaj plan ręczny do porównania, zanim powstanie zoptymalizowany
    if (!original && plan && plan.kind !== 'optimized' && Object.values(plan.assignments).some(Boolean)) {
      const keep = await confirm({ title: 'Zachować obecny plan jako „oryginalny”?', message: 'Masz już ręcznie przypisane wizyty. Jeśli zapiszesz je jako plan oryginalny, będzie można porównać, ile oszczędza optymalizacja. Plan oryginalny nigdy nie jest nadpisywany automatycznie.', confirmLabel: 'Tak, zachowaj do porównania' })
      if (keep) actions.markAsOriginal(plan.id)
    }
    const sum = await runner.start(mode, 'full')
    if (!sum) return
    toast({ tone: sum.unassigned ? 'warn' : 'ok', text: sum.unassigned ? `Gotowe: przypisano ${sum.assigned} wizyt, ${sum.unassigned} nie zmieściło się – zobacz wyjaśnienie.` : `Gotowe: wszystkie ${sum.assigned} wizyt przypisane.` })
    if (sum.skippedVisits) toast({ tone: 'warn', text: `Pominięto ${sum.skippedVisits} wizyt bez sprawdzonego adresu.` })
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
      <PageHeader step="Krok 5" title="Optymalizacja tras" description="Aplikacja rozdziela wizyty między wszystkich Mikołajów naraz: najpierw tak, żeby zmieściło się jak najwięcej wizyt, potem tak, żeby jak najmniej czasu spędzali w samochodzie. Godziny wizyt i godziny pracy są zawsze zachowane." />

      <div className="grid gap-6 xl:grid-cols-[1.1fr_1fr]">
        <Card title="Uruchom optymalizację">
          <div className="grid gap-4 md:grid-cols-[1fr_auto] md:items-end">
            <div>
              <label htmlFor="mode" className="mb-1.5 block font-semibold">Tryb</label>
              <Select id="mode" value={mode} onChange={(e) => setMode(e.target.value as OptimizationMode)}>
                {[...VISIBLE_MODES, ...(VISIBLE_MODES.includes(mode) ? [] : [mode])].map((m) => (
                  <option key={m} value={m}>{MODES[m].label}{m === 'quality' ? ' (zalecana)' : ''}</option>
                ))}
              </Select>
              <p className="mt-1.5 text-[0.92rem] text-ink-2">{MODE_HELP[mode]}</p>
            </div>
            <Button variant="primary" size="lg" icon={<Sparkles className="size-5" />} onClick={start} loading={r.running} disabled={noVisits || noDrivers}>
              Optymalizuj wszystkie trasy
            </Button>
          </div>
          <p className="mt-3 text-[0.92rem] text-ink-2">
            Zapas na korki: <b>{s.settings.trafficSlackPct || s.settings.trafficSlackMin ? `+${s.settings.trafficSlackPct}%${s.settings.trafficSlackMin ? ` i +${s.settings.trafficSlackMin} min` : ''} do każdego przejazdu` : 'brak'}</b>, bufor na parkowanie: {s.settings.bufferMinutes} min. <Link to="/ustawienia" className="font-semibold text-navy underline">Zmień</Link>
          </p>
          <div className="mt-4 space-y-3">
            {noDrivers && <Notice tone="warn" title="Brak Mikołajów gotowych do pracy" action={<Link to="/kierowcy"><Button size="sm">Kierowcy</Button></Link>}>Dodaj kierowcę i sprawdź jego adres domowy.</Notice>}
            {noVisits && <Notice tone="warn" title="Brak wizyt ze sprawdzonym adresem na ten dzień" action={<Link to="/wizyty"><Button size="sm">Wizyty</Button></Link>}>Dodaj wizyty i sprawdź ich adresy.</Notice>}
            {!noVisits && peak.count > nDrivers && (
              <Notice tone="warn" title="Za mało Mikołajów na najbardziej obłożoną godzinę">
                Około {fmtTime(peak.at)} trwa jednocześnie {peak.count} wizyt (z buforem na dojście), a aktywnych Mikołajów jest {nDrivers}. Część wizyt na pewno nie zmieści się bez dodatkowego kierowcy.
              </Notice>
            )}
            <Notice tone="info">
              Mapy OpenStreetMap: rzeczywiste drogi, ale bez informacji o korkach.
            </Notice>
          </div>
          {progress && (
            <div className="mt-5 rounded-xl border border-line bg-paper p-4">
              <div className="mb-2 flex items-center justify-between gap-3">
                <span className="font-semibold">{progress.message}</span>
                <Button size="sm" variant="ghost" icon={<StopCircle className="size-4" />} onClick={() => runner.abort()}>Przerwij</Button>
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

      {plan?.changes && <ChangesCard state={s} plan={plan} />}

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

function ChangesCard({ state, plan }: { state: AppState; plan: Plan }) {
  const ch = plan.changes!
  const vName = (id: string) => {
    const v = state.visits.find((x) => x.id === id)
    return v ? `${v.customerName || 'Klient'} (${fmtTime(v.start)}–${fmtTime(v.start + v.duration)})` : 'wizyta usunięta'
  }
  const dName = (id: string | null) => (id ? state.drivers.find((d) => d.id === id)?.name ?? '—' : 'nieprzypisana')
  const dColor = (id: string | null) => (id ? state.drivers.find((d) => d.id === id)?.color ?? '#999' : '#a3202c')
  const added = ch.added.filter((id) => id in plan.assignments)
  if (!added.length && !ch.moved.length && !ch.removed) return null
  return (
    <div className="mt-6">
      <Card title="Ostatnie przeliczenie – co się zmieniło" subtitle={`${new Date(ch.at).toLocaleString('pl-PL')}. Powiadom Mikołajów, których trasy się zmieniły.`}>
        <div className="grid gap-5 lg:grid-cols-2">
          {added.length > 0 && (
            <div>
              <h3 className="mb-2 font-semibold">Nowe lub zmienione wizyty ({added.length})</h3>
              <ul className="space-y-1.5 text-[0.95rem]">
                {added.map((id) => (
                  <li key={id} className="flex items-start gap-2">
                    <DriverDot color={dColor(plan.assignments[id] ?? null)} className="mt-1.5" />
                    <span>{vName(id)} → <b className={plan.assignments[id] ? '' : 'text-berry'}>{plan.assignments[id] ? dName(plan.assignments[id]) : 'nie mieści się (powód niżej)'}</b></span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {ch.moved.length > 0 && (
            <div>
              <h3 className="mb-2 font-semibold">Wizyty przeniesione do innego Mikołaja ({ch.moved.length})</h3>
              <ul className="space-y-1.5 text-[0.95rem]">
                {ch.moved.map((m) => (
                  <li key={m.visitId}>{vName(m.visitId)}: <span style={{ color: dColor(m.from) }}>●</span> {dName(m.from)} → <span style={{ color: dColor(m.to) }}>●</span> <b>{dName(m.to)}</b></li>
                ))}
              </ul>
            </div>
          )}
          {!ch.moved.length && added.length > 0 && <p className="text-ink-2">Pozostałe wizyty zostały u tych samych Mikołajów.</p>}
          {ch.removed > 0 && <p className="text-ink-2">Usunięte lub anulowane wizyty od poprzedniego planu: {ch.removed}.</p>}
        </div>
      </Card>
    </div>
  )
}

import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, Check, Sparkles } from 'lucide-react'
import clsx from 'clsx'
import { activeDrivers, planForDate, useAppState, visitsForDate } from '../lib/store'
import { usePlanEval } from '../hooks/usePlanEval'
import { computeSavings } from '../lib/savings'
import { geoUsable } from '../lib/geocode'
import { fmtDateLong, fmtDuration, fmtKm } from '../lib/time'
import { providerReady } from '../lib/routing/providers'
import { Badge, Button, Card, Notice, Stat } from '../components/ui'

export default function Dashboard() {
  const s = useAppState()
  const nav = useNavigate()
  const plan = planForDate(s)
  const visits = visitsForDate(s)
  const drivers = activeDrivers(s)
  const cur = usePlanEval(s, plan)
  const original = s.plans.find((p) => p.id === s.originalPlanId && p.date === s.currentDate)
  const orig = usePlanEval(s, original && original.id !== plan?.id ? original : null)
  const ev = cur.ev
  const assigned = plan ? visits.filter((v) => plan.assignments[v.id]).length : 0
  const unassigned = visits.length - assigned
  const badAddr = visits.filter((v) => !geoUsable(v.geo)).length + drivers.filter((d) => !geoUsable(d.geo)).length
  const savings = ev && orig.ev && !ev.missingData && !orig.ev.missingData ? computeSavings(orig.ev, ev, s.drivers, s.settings) : null

  let status: { tone: 'ok' | 'warn' | 'error' | 'info'; title: string; text: string }
  if (!drivers.length || !visits.length) status = { tone: 'info', title: 'Plan w przygotowaniu', text: 'Dodaj Mikołajów i wizyty, aby zaplanować trasy.' }
  else if (!plan) status = { tone: 'info', title: 'Gotowe do optymalizacji', text: 'Wizyty i kierowcy są wprowadzeni. Uruchom optymalizację tras.' }
  else if (ev?.feasible && plan.kind === 'optimized') status = { tone: 'ok', title: 'Plan zoptymalizowany i wykonalny', text: 'Wszystkie wizyty są przypisane, godziny i dojazdy się zgadzają. Możesz drukować harmonogramy.' }
  else if (ev?.feasible) status = { tone: 'ok', title: 'Plan wykonalny (nieoptymalizowany)', text: 'Wszystko się zgadza, ale trasy nie były jeszcze optymalizowane.' }
  else if (ev?.missingData) status = { tone: 'info', title: 'Liczenie tras…', text: cur.error ?? 'Pobieranie czasów przejazdu.' }
  else status = { tone: 'error', title: 'Plan wymaga uwagi', text: `${unassigned ? `${unassigned} wizyt bez Mikołaja. ` : ''}${ev?.issueCount ? `${ev.issueCount} konfliktów w trasach.` : ''}` }

  const steps = [
    { label: 'Dodaj Mikołajów', done: drivers.length > 0, to: '/kierowcy' },
    { label: 'Wgraj rezerwacje', done: visits.length > 0, to: '/wizyty/import' },
    { label: 'Sprawdź adresy', done: visits.length > 0 && badAddr === 0, to: '/wizyty' },
    { label: 'Optymalizuj trasy', done: plan?.kind === 'optimized', to: '/optymalizacja' },
    { label: 'Sprawdź na mapie', done: false, to: '/mapa' },
    { label: 'Drukuj i wyślij', done: false, to: '/wydruki' },
  ]

  return (
    <div className="anim-rise">
      <div className="mb-7 flex flex-wrap items-end justify-between gap-5">
        <div>
          <div className="text-sm font-semibold tracking-wider text-gold uppercase">Pulpit</div>
          <h1 className="text-[2rem] font-bold tracking-tight">Plan na {fmtDateLong(s.currentDate)}</h1>
        </div>
        <Button variant="primary" size="lg" icon={<Sparkles className="size-5" />} disabled={!visits.length || !drivers.length} onClick={() => nav('/optymalizacja?start=1')}>
          Optymalizuj wszystkie trasy
        </Button>
      </div>

      {!providerReady(s.settings) && (
        <div className="mb-5"><Notice tone="warn" title="Brak klucza Google Maps" action={<Link to="/ustawienia"><Button size="sm">Ustawienia</Button></Link>}>Bez klucza nie da się sprawdzać adresów ani liczyć tras. Instrukcja jest w Ustawieniach.</Notice></div>
      )}

      <div className="mb-6"><Notice tone={status.tone} title={status.title}>{status.text}</Notice></div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Wizyty" value={visits.length} hint={badAddr ? `${badAddr} adresów do sprawdzenia` : 'wszystkie adresy sprawdzone'} tone={badAddr ? 'warn' : undefined} />
        <Stat label="Aktywni Mikołaje" value={drivers.length} hint={`${s.drivers.length - drivers.length} nieaktywnych`} />
        <Stat label="Przypisane wizyty" value={`${assigned} / ${visits.length}`} hint={unassigned ? `${unassigned} bez Mikołaja` : 'wszystkie przypisane'} tone={unassigned && plan ? 'error' : plan ? 'ok' : undefined} />
        <Stat label="Konflikty w trasach" value={ev ? ev.issueCount : '—'} tone={ev?.issueCount ? 'error' : ev ? 'ok' : undefined} hint="nakładanie się, za mało czasu, godziny pracy" />
        <Stat label="Łącznie kilometrów" value={ev && !ev.missingData ? fmtKm(ev.meters) : '—'} hint={cur.trafficMode ? 'z prognozą ruchu' : 'standardowe czasy przejazdu'} />
        <Stat label="Łączny czas jazdy" value={ev && !ev.missingData ? fmtDuration(ev.driveSeconds / 60) : '—'} />
        <Stat label="Oszczędność km" value={savings ? fmtKm(savings.meters) : '—'} tone={savings && savings.meters > 0 ? 'ok' : undefined} hint={savings ? 'względem planu oryginalnego' : 'brak planu oryginalnego do porównania'} />
        <Stat label="Oszczędność czasu" value={savings ? fmtDuration(savings.seconds / 60) : '—'} tone={savings && savings.seconds > 0 ? 'ok' : undefined} hint={plan?.meta ? (plan.meta.provenOptimal ? 'optymalność udowodniona' : 'najlepszy znaleziony wynik') : undefined} />
      </div>

      <div className="mt-7">
        <Card title="Kolejne kroki" subtitle="Cała praca w 6 prostych krokach">
          <ol className="grid gap-3 md:grid-cols-3 xl:grid-cols-6">
            {steps.map((st, i) => (
              <li key={st.label}>
                <Link to={st.to} className={clsx('flex h-full flex-col gap-2 rounded-xl border p-4 transition-colors hover:border-navy/40 hover:bg-navy-50', st.done ? 'border-pine/30 bg-pine-50/60' : 'border-line')}>
                  <span className={clsx('grid size-8 place-items-center rounded-full text-sm font-bold', st.done ? 'bg-pine text-white' : 'bg-navy-50 text-navy')}>{st.done ? <Check className="size-4" /> : i + 1}</span>
                  <span className="font-semibold">{st.label}</span>
                  <span className="mt-auto flex items-center gap-1 text-sm text-navy">{st.done ? <Badge tone="ok">Zrobione</Badge> : <>Przejdź <ArrowRight className="size-4" /></>}</span>
                </Link>
              </li>
            ))}
          </ol>
        </Card>
      </div>
    </div>
  )
}

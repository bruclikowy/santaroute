import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Legend, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { BarChart3 } from 'lucide-react'
import { planForDate, useAppState } from '../lib/store'
import { usePlanEval } from '../hooks/usePlanEval'
import { computeSavings } from '../lib/savings'
import { fmtDuration, fmtKm, fmtMoney } from '../lib/time'
import { Button, Card, EmptyState, Notice, PageHeader, Stat } from '../components/ui'

// Paleta zweryfikowana walidatorem (kontrast, rozróżnialność przy daltonizmie)
export const C_ORIGINAL = '#c2853a'
export const C_OPTIMIZED = '#1d4ed8'

const NA = <span className="text-lg font-semibold text-muted">niedostępne</span>

const axisTick = { fill: '#5f6b80', fontSize: 13 }

export default function Stats() {
  const s = useAppState()
  const plan = planForDate(s)
  const original = s.plans.find((p) => p.id === s.originalPlanId && p.date === s.currentDate) ?? null
  const cur = usePlanEval(s, plan)
  const orig = usePlanEval(s, original && original.id !== plan?.id ? original : null)
  const [table, setTable] = useState(false)

  const ready = cur.ev && orig.ev && !cur.ev.missingData && !orig.ev.missingData
  const sav = useMemo(() => (ready ? computeSavings(orig.ev!, cur.ev!, s.drivers, s.settings) : null), [ready, orig.ev, cur.ev, s.drivers, s.settings])

  const perDriver = useMemo(() => {
    if (!sav) return []
    return sav.perDriver
      .map((p) => ({ name: s.drivers.find((d) => d.id === p.driverId)?.name ?? '?', origKm: +(p.before.meters / 1000).toFixed(1), optKm: +(p.after.meters / 1000).toFixed(1), origMin: Math.round(p.before.seconds / 60), optMin: Math.round(p.after.seconds / 60), savedKm: +((p.before.meters - p.after.meters) / 1000).toFixed(1) }))
      .filter((r) => r.origKm || r.optKm)
  }, [sav, s.drivers])

  if (!plan) return <div className="anim-rise"><PageHeader title="Statystyki" /><EmptyState icon={<BarChart3 className="size-10" />} title="Brak planu na ten dzień" action={<Link to="/optymalizacja"><Button variant="primary" size="lg">Przejdź do optymalizacji</Button></Link>}>Statystyki pojawią się po utworzeniu planu tras.</EmptyState></div>

  return (
    <div className="anim-rise">
      <PageHeader title="Statystyki i oszczędności" description="Porównanie planu oryginalnego (ręcznego) z aktywnym planem. Wszystkie wartości wynikają z rzeczywistych czasów i odległości przejazdu po drogach." />

      {!original || original.id === plan.id ? (
        <Notice tone="info" title="Brak planu oryginalnego do porównania">
          Aby zobaczyć oszczędności, przypisz wizyty tak, jak zrobiłbyś to ręcznie (strona Wizyty), a następnie na stronie Optymalizacja zapisz ten plan jako „oryginalny” i uruchom optymalizację.
        </Notice>
      ) : !ready ? (
        <Notice tone="info">{cur.error ?? orig.error ?? 'Liczenie tras obu planów…'}</Notice>
      ) : sav && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <Stat label="Zaoszczędzone kilometry" value={fmtKm(sav.meters)} tone={sav.meters >= 0 ? 'ok' : 'error'} hint={`${fmtKm(orig.ev!.meters)} → ${fmtKm(cur.ev!.meters)}`} />
            <Stat label="Zaoszczędzony czas jazdy" value={fmtDuration(sav.seconds / 60)} tone={sav.seconds >= 0 ? 'ok' : 'error'} hint={`${fmtDuration(orig.ev!.driveSeconds / 60)} → ${fmtDuration(cur.ev!.driveSeconds / 60)}`} />
            <Stat label="Paliwo (szacunek)" value={sav.liters != null ? `${sav.liters.toLocaleString('pl-PL', { maximumFractionDigits: 1 })} l` : NA} hint={sav.liters == null ? sav.fuelUnavailableReason : 'na podstawie podanego spalania'} />
            <Stat label="Pieniądze (szacunek)" value={sav.money != null ? fmtMoney(sav.money) : NA} hint={sav.money == null ? sav.fuelUnavailableReason : `cena ${fmtMoney(s.settings.fuelPrice)} / l`} />
            <Stat label="Mniej CO₂ (szacunek)" value={sav.co2kg != null ? `${sav.co2kg.toLocaleString('pl-PL', { maximumFractionDigits: 1 })} kg` : NA} hint={sav.co2kg != null ? `${s.settings.co2PerLiter} kg CO₂ na litr` : 'wymaga danych o spalaniu'} />
          </div>
          {orig.ev!.unassigned.length !== cur.ev!.unassigned.length && (
            <div className="mt-4"><Notice tone="warn" title="Plany obsługują różną liczbę wizyt">
              Plan oryginalny ma {problemCount(orig.ev!)} przypisanych wizyt, a aktywny {problemCount(cur.ev!)}. Różnica kilometrów wynika częściowo z tego – porównanie nie jest w pełni miarodajne.
            </Notice></div>
          )}
          {orig.ev!.issueCount > 0 && <div className="mt-3"><Notice tone="info">Plan oryginalny zawiera {orig.ev!.issueCount} konfliktów (np. nakładające się wizyty) – w praktyce nie dałoby się go zrealizować bez zmian.</Notice></div>}
          <p className="mt-3 text-sm text-muted">
            Kilometry i czas jazdy są obliczone z danych OpenStreetMap (bez korków) – to szacunki planu, a nie pomiar przejazdów. Paliwo, pieniądze i CO₂ są szacunkami wyliczonymi z podanego spalania i ceny.
          </p>

          <div className="mt-6 flex justify-end">
            <Button size="sm" onClick={() => setTable((x) => !x)}>{table ? 'Pokaż wykresy' : 'Pokaż jako tabelę'}</Button>
          </div>

          {table ? (
            <Card className="mt-3" title="Porównanie w tabeli">
              <table className="stack-table w-full text-left">
                <thead className="text-sm text-muted"><tr><th className="py-2">Mikołaj</th><th>Km – oryginał</th><th>Km – optymalizacja</th><th>Jazda – oryginał</th><th>Jazda – optymalizacja</th><th>Oszczędność km</th></tr></thead>
                <tbody className="tabular">
                  {perDriver.map((r) => <tr key={r.name} className="border-t border-line"><td className="py-2 font-semibold">{r.name}</td><td data-label="Km – oryginał">{r.origKm} km</td><td data-label="Km – optymalizacja">{r.optKm} km</td><td data-label="Jazda – oryginał">{fmtDuration(r.origMin)}</td><td data-label="Jazda – optymalizacja">{fmtDuration(r.optMin)}</td><td data-label="Oszczędność km">{r.savedKm} km</td></tr>)}
                  <tr className="border-t-2 border-line-strong font-bold"><td className="py-2">Razem</td><td data-label="Km – oryginał">{fmtKm(orig.ev!.meters)}</td><td data-label="Km – optymalizacja">{fmtKm(cur.ev!.meters)}</td><td data-label="Jazda – oryginał">{fmtDuration(orig.ev!.driveSeconds / 60)}</td><td data-label="Jazda – optymalizacja">{fmtDuration(cur.ev!.driveSeconds / 60)}</td><td data-label="Oszczędność km">{fmtKm(sav.meters)}</td></tr>
                </tbody>
              </table>
            </Card>
          ) : (
            <div className="mt-3 grid gap-6 lg:grid-cols-2">
              <ChartCard title="Łączny dystans (km)">
                <BarChart data={[{ name: 'Wszyscy Mikołaje', orig: +(orig.ev!.meters / 1000).toFixed(1), opt: +(cur.ev!.meters / 1000).toFixed(1) }]} barGap={2}>
                  {common(" km")}
                </BarChart>
              </ChartCard>
              <ChartCard title="Łączny czas jazdy (min)">
                <BarChart data={[{ name: 'Wszyscy Mikołaje', orig: Math.round(orig.ev!.driveSeconds / 60), opt: Math.round(cur.ev!.driveSeconds / 60) }]} barGap={2}>
                  {common(" min")}
                </BarChart>
              </ChartCard>
              <ChartCard title="Dystans na Mikołaja (km)">
                <BarChart data={perDriver.map((r) => ({ name: r.name, orig: r.origKm, opt: r.optKm }))} barGap={2}>
                  {common(" km")}
                </BarChart>
              </ChartCard>
              <ChartCard title="Czas jazdy na Mikołaja (min)">
                <BarChart data={perDriver.map((r) => ({ name: r.name, orig: r.origMin, opt: r.optMin }))} barGap={2}>
                  {common(" min")}
                </BarChart>
              </ChartCard>
              <ChartCard title="Oszczędność kilometrów na Mikołaja" note="Wartość ujemna oznacza, że Mikołaj jeździ więcej niż w planie ręcznym (bo przejął wizyty innych).">
                <BarChart data={perDriver.map((r) => ({ name: r.name, saved: r.savedKm }))}>
                  <CartesianGrid vertical={false} stroke="#ece7de" />
                  <XAxis dataKey="name" tick={axisTick} axisLine={false} tickLine={false} />
                  <YAxis tick={axisTick} axisLine={false} tickLine={false} unit=" km" width={70} />
                  <ReferenceLine y={0} stroke="#8a93a3" />
                  <Tooltip formatter={(v) => [`${v} km`, 'Oszczędność']} cursor={{ fill: 'rgb(19 40 79 / 0.05)' }} />
                  <Bar dataKey="saved" name="Oszczędność" fill={C_OPTIMIZED} radius={[4, 4, 0, 0]} maxBarSize={56} />
                </BarChart>
              </ChartCard>
            </div>
          )}
        </>
      )}
    </div>
  )
}

function common(unit: string) {
  return [
    <CartesianGrid key="g" vertical={false} stroke="#ece7de" />,
    <XAxis key="x" dataKey="name" tick={axisTick} axisLine={false} tickLine={false} />,
    <YAxis key="y" tick={axisTick} axisLine={false} tickLine={false} unit={unit} width={70} />,
    <Tooltip key="t" formatter={(v, n) => [`${v}${unit}`, n]} cursor={{ fill: 'rgb(19 40 79 / 0.05)' }} />,
    <Legend key="l" wrapperStyle={{ fontSize: 14 }} />,
    <Bar key="o" dataKey="orig" name="Plan oryginalny" fill={C_ORIGINAL} radius={[4, 4, 0, 0]} maxBarSize={56} stroke="#fff" strokeWidth={2} />,
    <Bar key="p" dataKey="opt" name="Plan zoptymalizowany" fill={C_OPTIMIZED} radius={[4, 4, 0, 0]} maxBarSize={56} stroke="#fff" strokeWidth={2} />,
  ]
}

function problemCount(ev: { routes: { visits: unknown[] }[] }) {
  return ev.routes.reduce((a, r) => a + r.visits.length, 0)
}

function ChartCard({ title, children, note }: { title: string; children: React.ReactElement; note?: string }) {
  return (
    <Card title={title} subtitle={note}>
      <div className="h-72">
        <ResponsiveContainer width="100%" height="100%">{children}</ResponsiveContainer>
      </div>
    </Card>
  )
}

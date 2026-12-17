import { forwardRef, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Download, FileDown, Image as ImageIcon, Printer, Save } from 'lucide-react'
import type { AppState, Driver } from '../lib/types'
import type { RouteEval } from '../lib/routing/problem'
import { planForDate, useAppState } from '../lib/store'
import { usePlanEval } from '../hooks/usePlanEval'
import { fmtDateLong, fmtDuration, fmtKm, fmtTime, plural } from '../lib/time'
import { download, nodesToPdf, nodeToPng, safeFilename, visitsToCsv, routeToCsv, backupJson } from '../lib/export/files'
import { googleNavLinks } from '../lib/navlinks'
import { Button, Card, DriverDot, EmptyState, Notice, PageHeader, Select, useUi } from '../components/ui'

export default function PrintPage() {
  const s = useAppState()
  const { toast } = useUi()
  const [params] = useSearchParams()
  const plan = planForDate(s)
  const { ev, error } = usePlanEval(s, plan)
  const [who, setWho] = useState<string>(params.get('kierowca') ?? 'all')
  const [busy, setBusy] = useState<string | null>(null)
  const refs = useRef<Record<string, HTMLDivElement | null>>({})

  const routes = (ev?.routes ?? []).filter((r) => r.visits.length)
  const shown = who === 'all' ? routes : routes.filter((r) => r.driverId === who)
  const nameOf = (id: string) => s.drivers.find((d) => d.id === id)?.name ?? 'Mikolaj'

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label)
    try {
      await fn()
    } catch {
      toast({ tone: 'error', text: 'Nie udało się wygenerować pliku. Spróbuj ponownie.' })
    } finally {
      setBusy(null)
    }
  }

  const exports = (
    <Card title="Eksport danych" subtitle="Kopie zapasowe i arkusze">
      <div className="flex flex-wrap gap-3">
        <Button icon={<Download className="size-4" />} onClick={() => download(`wizyty-${s.currentDate}.csv`, visitsToCsv(s.visits.filter((v) => v.date === s.currentDate), s.drivers, plan?.assignments ?? {}), 'text/csv;charset=utf-8')}>Wizyty do Excela (CSV)</Button>
        <Button icon={<Save className="size-4" />} onClick={() => download(`santaroute-kopia-${new Date().toISOString().slice(0, 10)}.json`, backupJson(s), 'application/json')}>Kopia zapasowa wszystkich danych</Button>
      </div>
    </Card>
  )

  if (!plan || !routes.length)
    return (
      <div className="anim-rise">
        <PageHeader title="Wydruki i eksport" />
        <EmptyState icon={<Printer className="size-10" />} title="Brak tras do wydruku">{error ?? 'Najpierw zaplanuj trasy (Optymalizacja) – wtedy pojawią się harmonogramy Mikołajów.'}</EmptyState>
        <div className="mt-6">{exports}</div>
      </div>
    )

  return (
    <div className="anim-rise">
      <div className="no-print">
        <PageHeader step="Krok 8–9" title="Wydruki i eksport" description="Harmonogram dla każdego Mikołaja na kartce A4, w PDF albo jako obrazek do wysłania przez WhatsApp." />
        {ev?.issueCount ? <div className="mb-4"><Notice tone="warn">Plan zawiera {ev.issueCount} konfliktów – sprawdź je przed wysłaniem harmonogramów.</Notice></div> : null}
        {ev?.unassigned.length ? <div className="mb-4"><Notice tone="warn">{ev.unassigned.length} wizyt nie ma przypisanego Mikołaja i nie pojawi się na wydrukach.</Notice></div> : null}
        <Card>
          <div className="flex flex-wrap items-end gap-4">
            <div className="w-full sm:w-72">
              <label htmlFor="who" className="mb-1.5 block font-semibold">Harmonogram dla</label>
              <Select id="who" value={who} onChange={(e) => setWho(e.target.value)}>
                <option value="all">Wszystkich Mikołajów ({routes.length})</option>
                {routes.map((r) => <option key={r.driverId} value={r.driverId}>{nameOf(r.driverId)}</option>)}
              </Select>
            </div>
            <Button variant="primary" size="lg" icon={<Printer className="size-5" />} onClick={() => window.print()}>Drukuj</Button>
            <Button size="lg" icon={<FileDown className="size-5" />} loading={busy === 'pdf'}
              onClick={() => run('pdf', () => nodesToPdf(shown.map((r) => refs.current[r.driverId]!).filter(Boolean), who === 'all' ? `harmonogramy-${s.currentDate}.pdf` : `harmonogram-${safeFilename(nameOf(who))}-${s.currentDate}.pdf`))}>
              Zapisz PDF
            </Button>
            {who !== 'all' && (
              <Button size="lg" icon={<ImageIcon className="size-5" />} loading={busy === 'png'}
                onClick={() => run('png', async () => download(`harmonogram-${safeFilename(nameOf(who))}-${s.currentDate}.png`, await (await fetch(await nodeToPng(refs.current[who]!))).blob()))}>
                Obrazek na WhatsApp
              </Button>
            )}
            {who !== 'all' && (
              <Button size="lg" icon={<Download className="size-5" />}
                onClick={() => {
                  const r = routes.find((x) => x.driverId === who)!
                  download(`trasa-${safeFilename(nameOf(who))}-${s.currentDate}.csv`, routeToCsv(r, s.drivers.find((d) => d.id === who)!, s.visits, s.currentDate), 'text/csv;charset=utf-8')
                }}>
                Trasa do Excela (CSV)
              </Button>
            )}
          </div>
          {who === 'all' && <p className="mt-3 text-sm text-muted">Aby zapisać trasę jednego Mikołaja (obrazek do WhatsApp albo Excel), wybierz go z listy.</p>}
        </Card>
        <div className="mt-6">{exports}</div>
        <h2 className="mt-8 mb-3 text-xl font-bold">Podgląd</h2>
      </div>
      <div className="space-y-8">
        {shown.map((r, i) => (
          <div key={r.driverId} className={i > 0 ? 'page-break' : ''}>
            <Schedule ref={(el) => { refs.current[r.driverId] = el }} state={s} route={r} driver={s.drivers.find((d) => d.id === r.driverId)!} />
          </div>
        ))}
      </div>
    </div>
  )
}

const Schedule = forwardRef<HTMLDivElement, { state: AppState; route: RouteEval; driver: Driver }>(function Schedule({ state, route, driver }, ref) {
  const links = driver.geo.location ? googleNavLinks([driver.geo.location, ...route.visits.map((v) => v.loc), driver.geo.location]) : []
  return (
    <div ref={ref} className="print-area mx-auto max-w-[820px] rounded-xl border border-line bg-white p-4 text-[15px] text-black shadow-card sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-navy pb-4">
        <div>
          <div className="flex items-center gap-2 text-[13px] font-semibold tracking-wider text-gold uppercase"><DriverDot color={driver.color} /> Harmonogram Mikołaja</div>
          <div className="mt-1 text-[26px] font-bold text-navy">{driver.name}</div>
          <div className="text-[16px] font-semibold">{fmtDateLong(state.currentDate)}</div>
        </div>
        <div className="text-[14px] sm:text-right">
          <div><b>{plural(route.visits.length, 'wizyta', 'wizyty', 'wizyt')}</b></div>
          <div>Jazda: <b>{route.missingData ? '—' : fmtDuration(route.driveSeconds / 60)}</b></div>
          <div>Dystans: <b>{route.missingData ? '—' : fmtKm(route.meters)}</b></div>
        </div>
      </div>
      <div className="mt-4 grid gap-4 text-[14px] sm:grid-cols-2">
        <div><div className="font-semibold text-muted">Start</div>{driver.address}<br />wyjazd ok. <b>{route.leaveHome != null ? fmtTime(Math.floor(route.leaveHome)) : '—'}</b></div>
        <div><div className="font-semibold text-muted">Koniec</div>{driver.address}<br />powrót ok. <b>{route.returnHome != null ? fmtTime(Math.ceil(route.returnHome)) : '—'}</b></div>
      </div>
      <table className="stack-table mt-5 w-full border-collapse text-left">
        <thead>
          <tr className="border-b-2 border-black/70 text-[13px]">
            <th className="py-2 pr-2">#</th>
            <th className="py-2 pr-3">Godzina</th>
            <th className="py-2 pr-3">Klient i adres</th>
            <th className="py-2">Uwagi</th>
          </tr>
        </thead>
        <tbody>
          {route.visits.map((pv, i) => {
            const v = state.visits.find((x) => x.id === pv.id)!
            const leg = route.legs.find((l) => l.toId === pv.id)
            return (
              <tr key={pv.id} className="avoid-break border-b border-black/15 align-top">
                <td className="py-2.5 pr-2 text-[18px] font-bold">{i + 1}</td>
                <td className="py-2.5 pr-3 whitespace-nowrap">
                  <div className="tabular text-[18px] font-bold">{fmtTime(v.start)}</div>
                  <div className="tabular text-[13px]">do {fmtTime(v.start + v.duration)} ({v.duration} min)</div>
                </td>
                <td className="py-2.5 pr-3">
                  <div className="text-[16px] font-bold">{v.customerName}</div>
                  <div>{v.street}, {v.postalCode} {v.city}</div>
                  {v.phone && <div>tel. <b>{v.phone}</b></div>}
                  {leg?.seconds != null && <div className="text-[12px] text-black/60">dojazd ok. {fmtDuration(leg.seconds / 60)} · {fmtKm(leg.meters)}</div>}
                </td>
                <td data-label={v.customerNotes ? "Uwagi" : undefined} className="py-2.5 text-[14px]">{v.customerNotes}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {links.length > 0 && (
        <div className="mt-4 text-[12px] text-black/70">
          Nawigacja Google Maps: {links.map((l, i) => <a key={i} href={l.url} className="mr-2 text-navy underline">{links.length > 1 ? `część ${i + 1}` : 'otwórz trasę'}</a>)}
        </div>
      )}
      <div className="mt-4 text-[11px] text-black/50">Godziny wizyt są ustalone z klientami. Czasy dojazdu są szacunkowe (OpenStreetMap, bez korków). Wygenerowano w SantaRoute.</div>
    </div>
  )
})

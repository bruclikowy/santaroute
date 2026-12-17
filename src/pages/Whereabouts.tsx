// Gdzie są Mikołaje (zakładka Mikołaje → „Gdzie są o godzinie”) – status każdego Mikołaja o wybranej godzinie, oś dnia i mapa.
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import clsx from 'clsx'
import { Car, Clock, Coffee, Home, Hourglass, Moon, Users } from 'lucide-react'
import { planForDate, useAppState } from '../lib/store'
import { usePlanEval } from '../hooks/usePlanEval'
import { fmtDateLong, fmtTime } from '../lib/time'
import { daySegments, statusAt, type Segment, type Status } from '../lib/whereabouts'
import { MapCanvas, type MapLine, type MapMarker } from '../components/MapCanvas'
import { initial } from './MapPage'
import { Button, Card, EmptyState, Select } from '../components/ui'

const ICON: Record<Status['kind'], typeof Car> = { drive: Car, visit: Users, wait: Hourglass, break: Coffee, home: Home, off: Moon }
const STATUS_TONE: Record<Status['kind'], string> = {
  drive: 'bg-navy-50 text-navy',
  visit: 'bg-pine-50 text-pine',
  wait: 'bg-gold-50 text-ink',
  break: 'bg-gold-50 text-ink',
  home: 'bg-paper text-ink-2',
  off: 'bg-paper text-muted',
}

function nowMinutes(): number {
  const parts = new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date())
  const h = Number(parts.find((p) => p.type === 'hour')?.value ?? 0)
  const m = Number(parts.find((p) => p.type === 'minute')?.value ?? 0)
  return h * 60 + m
}
function todayWarsaw(): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw' }).format(new Date())
}

/** Widok „Gdzie są Mikołaje” – osadzony w zakładce Mikołaje. */
export function WhereaboutsView() {
  const s = useAppState()
  const [params] = useSearchParams()
  const plan = planForDate(s)
  const { ev, problem } = usePlanEval(s, plan)
  const [only, setOnly] = useState<string>(params.get('kierowca') ?? 'all')

  const drivers = problem.drivers
  const dayFrom = drivers.length ? Math.min(...drivers.map((d) => d.workStart)) : 14 * 60
  const dayTo = drivers.length ? Math.max(...drivers.map((d) => d.workEnd)) : 22 * 60
  const isToday = s.currentDate === todayWarsaw()
  const [t, setT] = useState<number>(() => {
    const n = nowMinutes()
    return isToday && n >= dayFrom && n <= dayTo ? n : Math.max(dayFrom, Math.min(dayTo, 17 * 60))
  })

  const nameOf = (id: string) => s.visits.find((v) => v.id === id)?.customerName || 'klient'
  const colorOf = (id: string) => s.drivers.find((d) => d.id === id)?.color ?? '#888'
  const shown = only === 'all' ? drivers : drivers.filter((d) => d.id === only)

  const rows = useMemo(
    () =>
      shown.map((d) => {
        const route = ev?.routes.find((r) => r.driverId === d.id)
        return { d, route, segs: route ? daySegments(route, d) : [], status: statusAt(route, d, t, nameOf, fmtTime) }
      }),
    [shown, ev, t], // eslint-disable-line
  )

  const markers: MapMarker[] = []
  const lines: MapLine[] = []
  for (const { d, status } of rows) {
    const color = colorOf(d.id)
    if (status.kind === 'drive') {
      lines.push({ id: `l:${d.id}`, path: [status.fromPos, status.toPos], color, weight: 4, dashed: true, opacity: 0.9 })
      markers.push({ id: `to:${d.id}`, pos: status.toPos, color, text: initial(d.name), title: `${d.name}: ${status.text}`, kind: 'visit' })
    } else if (status.pos) {
      markers.push({ id: `at:${d.id}`, pos: status.pos, color, text: initial(d.name), title: `${d.name}: ${status.text}`, kind: status.kind === 'home' || status.kind === 'off' ? 'depot' : 'visit', dim: status.kind === 'off' })
    }
  }

  const counts = rows.reduce<Record<string, number>>((acc, r) => ((acc[r.status.kind] = (acc[r.status.kind] ?? 0) + 1), acc), {})

  if (!plan || !ev)
    return (
      <div>
        <EmptyState icon={<Clock className="size-10" />} title="Brak planu tras na ten dzień" action={<Link to="/optymalizacja?start=1"><Button variant="primary">Zaplanuj trasy</Button></Link>}>
          Najpierw zaplanuj trasy – wtedy zobaczysz, gdzie każdy Mikołaj jest o każdej godzinie.
        </EmptyState>
      </div>
    )

  const hours: number[] = []
  for (let h = Math.floor(dayFrom / 60); h <= Math.ceil(dayTo / 60); h++) hours.push(h * 60)
  const span = Math.max(60, hours[hours.length - 1] - hours[0])
  const x = (m: number) => `${((m - hours[0]) / span) * 100}%`
  const w = (a: number, b: number) => `${(Math.max(0, b - a) / span) * 100}%`

  return (
    <div>
      <p className="mb-4 text-ink-2">Według planu na {fmtDateLong(s.currentDate)}. Przesuń suwak godziny – zobaczysz, co robi każdy Mikołaj. To plan, nie śledzenie GPS.</p>

      <Card>
        <div className="flex flex-wrap items-center gap-4">
          <div className="text-4xl font-bold tabular">{fmtTime(t)}</div>
          <input type="range" aria-label="Godzina" min={dayFrom} max={dayTo} step={5} value={t} onChange={(e) => setT(Number(e.target.value))} className="h-3 w-full min-w-0 flex-1 accent-[var(--color-navy)] sm:w-auto sm:min-w-64" />
          <div className="flex gap-2">
            <Button size="sm" onClick={() => setT((x) => Math.max(dayFrom, x - 15))}>−15 min</Button>
            <Button size="sm" onClick={() => setT((x) => Math.min(dayTo, x + 15))}>+15 min</Button>
            {isToday && <Button size="sm" variant="primary" onClick={() => setT(Math.max(dayFrom, Math.min(dayTo, nowMinutes())))}>Teraz</Button>}
          </div>
          <Select aria-label="Którzy Mikołaje" value={only} onChange={(e) => setOnly(e.target.value)} className="w-full sm:w-56">
            <option value="all">Wszyscy Mikołaje ({drivers.length})</option>
            {drivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </Select>
        </div>
        <div className="mt-3 flex flex-wrap gap-2 text-[0.9rem]">
          {(['visit', 'drive', 'wait', 'break', 'home', 'off'] as Status['kind'][]).filter((k) => counts[k]).map((k) => {
            const I = ICON[k]
            const label = { visit: 'u klienta', drive: 'w drodze', wait: 'czeka', break: 'przerwa', home: 'w domu', off: 'nie pracuje' }[k]
            return <span key={k} className={clsx('inline-flex items-center gap-1.5 rounded-full px-3 py-1', STATUS_TONE[k])}><I className="size-4" />{counts[k]} {label}</span>
          })}
        </div>
      </Card>

      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card title={`O godzinie ${fmtTime(t)}`}>
          <ul className="divide-y divide-line">
            {rows.map(({ d, status }) => {
              const I = ICON[status.kind]
              return (
                <li key={d.id} className="flex items-start gap-3 py-2.5">
                  <span className="mt-1.5 size-3 shrink-0 rounded-full" style={{ background: colorOf(d.id) }} />
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">{d.name}</div>
                    <div className="text-[0.95rem] text-ink-2">{status.text}</div>
                  </div>
                  <span className={clsx('inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[0.85rem]', STATUS_TONE[status.kind])}><I className="size-4" /></span>
                </li>
              )
            })}
          </ul>
        </Card>
        <Card title="Na mapie" subtitle="W drodze: linia przerywana prowadzi do celu (bez dokładnej pozycji w trasie).">
          <MapCanvas settings={s.settings} markers={markers} lines={lines} height={460} fitKey={only + (ev?.routes.length ?? 0)} />
        </Card>
      </div>

      <Card className="mt-6" title="Dzień każdego Mikołaja" subtitle="Kliknij w oś, aby ustawić godzinę.">
        <div className="mb-3 flex flex-wrap gap-4 text-[0.88rem] text-ink-2">
          <Legend className="bg-navy/80" label="jazda" />
          <Legend className="bg-gradient-to-r from-[#2563eb] via-[#c2410c] to-[#16a34a]" label="wizyta (kolor Mikołaja)" />
          <Legend className="bg-gold/50" label="czekanie" />
          <Legend className="bg-gold" label="przerwa" />
          <Legend className="bg-line" label="godziny pracy" />
        </div>
        <div className="lg:overflow-x-auto">
          <div className="lg:min-w-[760px]">
            <div className="relative h-6 text-[0.8rem] text-muted sm:ml-44">
              {hours.map((h, i) => <span key={h} className={clsx("absolute -translate-x-1/2", i % 2 && "max-sm:hidden")} style={{ left: x(h) }}>{fmtTime(h)}</span>)}
            </div>
            {rows.map(({ d, segs }) => (
              <div key={d.id} className="flex flex-wrap items-center border-t border-line py-1.5 sm:flex-nowrap">
                <div className="w-full shrink-0 truncate pb-1 pr-3 text-[0.92rem] font-semibold sm:w-44 sm:pb-0" title={d.name}>
                  <span className="mr-2 inline-block size-2.5 rounded-full" style={{ background: colorOf(d.id) }} />{d.name}
                </div>
                <div className="relative h-8 min-w-0 flex-1 basis-full cursor-pointer rounded-md bg-paper sm:basis-auto"
                  onClick={(e) => {
                    const r = e.currentTarget.getBoundingClientRect()
                    const m = hours[0] + ((e.clientX - r.left) / r.width) * span
                    setT(Math.max(dayFrom, Math.min(dayTo, Math.round(m / 5) * 5)))
                  }}>
                  <div className="absolute inset-y-0 rounded-md bg-line/70" style={{ left: x(d.workStart), width: w(d.workStart, d.workEnd) }} title={`Godziny pracy ${fmtTime(d.workStart)}–${fmtTime(d.workEnd)}`} />
                  {segs.map((sg, i) => <Bar key={i} sg={sg} left={x(sg.from)} width={w(sg.from, sg.to)} color={colorOf(d.id)} title={segTitle(sg, nameOf)} />)}
                  <div className="pointer-events-none absolute inset-y-[-4px] w-0.5 bg-berry" style={{ left: x(t) }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </Card>
    </div>
  )
}

function segTitle(sg: Segment, nameOf: (id: string) => string) {
  const time = `${fmtTime(Math.floor(sg.from))}–${fmtTime(Math.ceil(sg.to))}`
  if (sg.kind === 'drive') return `${time} jazda ${sg.toHome ? 'do domu' : `do: ${nameOf(sg.visitId!)}`}`
  if (sg.kind === 'visit') return `${time} wizyta: ${nameOf(sg.visitId!)}`
  if (sg.kind === 'wait') return `${time} czekanie przed: ${nameOf(sg.visitId!)}`
  if (sg.kind === 'break') return `${time} przerwa`
  return time
}

function Bar({ sg, left, width, color, title }: { sg: Segment; left: string; width: string; color: string; title: string }) {
  const cls = sg.kind === 'drive' ? 'top-2.5 bottom-2.5 bg-navy/80' : sg.kind === 'wait' ? 'top-2 bottom-2 bg-gold/50' : sg.kind === 'break' ? 'top-1 bottom-1 bg-gold' : 'top-0.5 bottom-0.5'
  return <div className={clsx('absolute rounded-sm', cls)} style={{ left, width, background: sg.kind === 'visit' ? color : undefined, minWidth: 2 }} title={title} />
}

function Legend({ className, label }: { className: string; label: string }) {
  return <span className="inline-flex items-center gap-1.5"><span className={clsx('inline-block h-3 w-5 rounded-sm', className)} />{label}</span>
}

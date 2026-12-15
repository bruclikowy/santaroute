import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Clock, MapPin, Phone, StickyNote, User, X } from 'lucide-react'
import clsx from 'clsx'
import type { AppState, LatLng, Settings } from '../lib/types'
import { actions, planForDate, store, useAppState } from '../lib/store'
import { usePlanEval } from '../hooks/usePlanEval'
import { getProvider, providerReady } from '../lib/routing/providers'
import { coordKey } from '../lib/routing/geo'
import { fmtDuration, fmtKm, fmtTime } from '../lib/time'
import type { PlanEval } from '../lib/routing/problem'
import { MapCanvas, type MapLine, type MapMarker } from '../components/MapCanvas'
import { Badge, Button, Card, DriverDot, EmptyState, Notice, PageHeader, Select, useUi } from '../components/ui'
import { RouteDetail } from '../components/RoutesTable'

// Geometria tras po drogach (tylko do rysowania) – pamięć podręczna w obrębie sesji
const geomCache = new Map<string, LatLng[]>()
const MAX_POINTS = 25

async function fetchGeometry(settings: Settings, points: LatLng[]): Promise<LatLng[]> {
  const key = `${settings.provider}|${points.map(coordKey).join(';')}`
  const hit = geomCache.get(key)
  if (hit) return hit
  const provider = getProvider(settings)
  const out: LatLng[] = []
  for (let i = 0; i < points.length - 1; i += MAX_POINTS - 1) {
    const seg = points.slice(i, Math.min(points.length, i + MAX_POINTS))
    const r = await provider.route(seg, null)
    out.push(...r.path)
  }
  geomCache.set(key, out)
  return out
}

function routePoints(s: AppState, ev: PlanEval, driverId: string): LatLng[] {
  const d = s.drivers.find((x) => x.id === driverId)
  const r = ev.routes.find((x) => x.driverId === driverId)
  if (!d?.geo.location || !r || !r.visits.length) return []
  return [d.geo.location, ...r.visits.map((v) => v.loc), d.geo.location]
}

export function initial(name: string) {
  const w = name.trim().split(/\s+/)
  return (w[w.length - 1] || '?').slice(0, 1).toUpperCase()
}

export default function MapPage() {
  const s = useAppState()
  const { toast, confirm } = useUi()
  const plan = planForDate(s)
  const { ev } = usePlanEval(s, plan)
  const [focus, setFocus] = useState<string>('all')
  const [selected, setSelected] = useState<string | null>(null)
  const [compare, setCompare] = useState(false)
  const [geoms, setGeoms] = useState<Record<string, LatLng[]>>({})
  const [geomError, setGeomError] = useState<string | null>(null)
  const original = s.plans.find((p) => p.id === s.originalPlanId && p.date === s.currentDate)
  const origEv = usePlanEval(s, compare ? original : null).ev

  // pobieranie geometrii tras po drogach
  useEffect(() => {
    if (!ev || !providerReady(s.settings)) return
    let cancelled = false
    const jobs: [string, LatLng[]][] = []
    for (const r of ev.routes) jobs.push([`a:${r.driverId}`, routePoints(s, ev, r.driverId)])
    if (origEv) for (const r of origEv.routes) jobs.push([`o:${r.driverId}`, routePoints(s, origEv, r.driverId)])
    ;(async () => {
      for (const [k, pts] of jobs) {
        if (pts.length < 2) continue
        try {
          const path = await fetchGeometry(s.settings, pts)
          if (!cancelled) setGeoms((g) => ({ ...g, [k]: path }))
        } catch {
          if (!cancelled) setGeomError('Nie udało się pobrać przebiegu części tras – pokazano linie uproszczone (prosto między punktami).')
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [ev, origEv, s.settings.provider, s.settings.googleApiKey]) // eslint-disable-line

  const { markers, lines } = useMemo(() => {
    const markers: MapMarker[] = []
    const lines: MapLine[] = []
    if (!ev) return { markers, lines }
    for (const d of s.drivers) {
      if (!d.geo.location) continue
      const dim = focus !== 'all' && focus !== d.id
      markers.push({ id: `depot:${d.id}`, pos: d.geo.location, color: d.color, text: initial(d.name), title: `Dom: ${d.name}`, kind: 'depot', dim })
    }
    for (const r of ev.routes) {
      const d = s.drivers.find((x) => x.id === r.driverId)
      if (!d) continue
      const dim = focus !== 'all' && focus !== d.id
      r.visits.forEach((v, i) => markers.push({ id: v.id, pos: v.loc, color: d.color, text: String(i + 1), title: v.label, kind: 'visit', dim }))
      const pts = routePoints(s, ev, r.driverId)
      if (pts.length) lines.push({ id: `a:${d.id}`, path: geoms[`a:${d.id}`] ?? pts, color: d.color, weight: dim ? 3 : 5, opacity: dim ? 0.2 : 0.85 })
    }
    for (const v of ev.unassigned) markers.push({ id: v.id, pos: v.loc, color: '#a3202c', text: '!', title: `Nieprzypisana: ${v.label}`, kind: 'candidate' })
    if (origEv)
      for (const r of origEv.routes) {
        const d = s.drivers.find((x) => x.id === r.driverId)
        const pts = routePoints(s, origEv, r.driverId)
        if (!d || !pts.length || (focus !== 'all' && focus !== d.id)) continue
        lines.push({ id: `o:${d.id}`, path: geoms[`o:${d.id}`] ?? pts, color: '#5f6b80', weight: 3, opacity: 0.7, dashed: true })
      }
    return { markers, lines }
  }, [ev, origEv, s.drivers, focus, geoms]) // eslint-disable-line

  const sel = selected ? s.visits.find((v) => v.id === selected) : null
  const selDriverId = sel ? plan?.assignments[sel.id] ?? null : null
  const focusRoute = focus !== 'all' ? ev?.routes.find((r) => r.driverId === focus) : null

  if (!plan || !ev)
    return (
      <div className="anim-rise">
        <PageHeader title="Mapa" />
        <EmptyState icon={<MapPin className="size-10" />} title="Brak planu tras na ten dzień" action={<Link to="/optymalizacja"><Button variant="primary" size="lg">Przejdź do optymalizacji</Button></Link>}>Najpierw uruchom optymalizację albo przypisz wizyty Mikołajom.</EmptyState>
      </div>
    )

  return (
    <div className="anim-rise">
      <PageHeader title="Mapa tras" description="Kliknij wizytę, aby zobaczyć szczegóły lub przenieść ją do innego Mikołaja. Linie pokazują trasy po drogach." />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button onClick={() => setFocus('all')} className={clsx('h-10 rounded-full px-4 font-semibold', focus === 'all' ? 'bg-navy text-white' : 'border border-line-strong bg-white')}>Wszyscy</button>
        {s.drivers.filter((d) => d.active).map((d) => (
          <button key={d.id} onClick={() => setFocus(d.id)} className={clsx('flex h-10 items-center gap-2 rounded-full px-4 font-semibold', focus === d.id ? 'bg-navy text-white' : 'border border-line-strong bg-white')}>
            <DriverDot color={d.color} /> {d.name}
          </button>
        ))}
        <div className="flex-1" />
        <label className={clsx('flex items-center gap-2', !original && 'opacity-50')} title={original ? '' : 'Brak zapisanego planu oryginalnego'}>
          <input type="checkbox" className="size-5" disabled={!original} checked={compare} onChange={(e) => setCompare(e.target.checked)} />
          Pokaż plan oryginalny (linia przerywana)
        </label>
      </div>
      {geomError && <div className="mb-3"><Notice tone="warn">{geomError}</Notice></div>}
      {!providerReady(s.settings) && <div className="mb-3"><Notice tone="warn">Brak klucza Google Maps – mapa pokazuje OpenStreetMap, a trasy nie są liczone. Uzupełnij klucz w Ustawieniach.</Notice></div>}

      <div className="grid gap-5 xl:grid-cols-[1fr_400px]">
        <div className="rounded-2xl border border-line bg-surface p-2 shadow-card">
          <MapCanvas settings={s.settings} markers={markers} lines={lines} height="70vh" fitKey={focus + ev.routes.length} onMarkerClick={(id) => !id.startsWith('depot:') && setSelected(id)} />
        </div>
        <div className="space-y-5">
          {sel ? (
            <Card title={sel.customerName || 'Wizyta'} action={<Button size="sm" variant="ghost" icon={<X className="size-4" />} onClick={() => setSelected(null)}>Zamknij</Button>}>
              <ul className="space-y-2.5 text-[0.95rem]">
                <li className="flex gap-2"><MapPin className="mt-0.5 size-5 shrink-0 text-muted" />{sel.street}, {sel.postalCode} {sel.city}</li>
                <li className="flex gap-2"><Clock className="mt-0.5 size-5 shrink-0 text-muted" /><span className="tabular font-semibold">{fmtTime(sel.start)}–{fmtTime(sel.start + sel.duration)}</span> ({sel.duration} min)</li>
                {sel.phone && <li className="flex gap-2"><Phone className="mt-0.5 size-5 shrink-0 text-muted" />{sel.phone}</li>}
                {sel.customerNotes && <li className="flex gap-2"><StickyNote className="mt-0.5 size-5 shrink-0 text-muted" />{sel.customerNotes}</li>}
                <li className="flex gap-2"><User className="mt-0.5 size-5 shrink-0 text-muted" />{s.drivers.find((d) => d.id === selDriverId)?.name ?? <Badge tone="error">nieprzypisana</Badge>}</li>
                {(() => {
                  const r = ev.routes.find((x) => x.driverId === selDriverId)
                  const leg = r?.legs.find((l) => l.toId === sel.id)
                  return leg?.seconds != null ? <li className="text-ink-2">Dojazd: {fmtDuration(leg.seconds / 60)} ({fmtKm(leg.meters)}), przyjazd ok. {fmtTime(Math.floor(leg.arrive))}{leg.wait > 1 ? `, zapas ${fmtDuration(leg.wait)}` : ''}</li> : null
                })()}
              </ul>
              <div className="mt-5 border-t border-line pt-4">
                <label htmlFor="move" className="mb-1.5 block font-semibold">Przenieś do Mikołaja</label>
                <Select id="move" value={selDriverId ?? ''} onChange={async (e) => {
                  const to = e.target.value || null
                  const name = s.drivers.find((d) => d.id === to)?.name ?? 'nieprzypisanych'
                  if (!(await confirm({ title: 'Przenieść wizytę?', message: `Wizyta ${sel.customerName} (${fmtTime(sel.start)}) trafi do: ${name}. Godzina wizyty się nie zmieni. Statystyki zostaną przeliczone.`, confirmLabel: 'Przenieś' }))) return
                  actions.assign(sel.id, to)
                  toast({ tone: 'info', text: 'Przeniesiono. Sprawdź, czy trasa nadal jest wykonalna.', action: { label: 'Cofnij', run: () => store.undo() } })
                }}>
                  <option value="">— nieprzypisana —</option>
                  {s.drivers.filter((d) => d.active).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </Select>
              </div>
            </Card>
          ) : (
            <Card title="Podsumowanie">
              <ul className="space-y-2">
                {ev.routes.filter((r) => r.visits.length).map((r) => {
                  const d = s.drivers.find((x) => x.id === r.driverId)!
                  const bad = r.issues.some((i) => i.code !== 'missing')
                  return (
                    <li key={r.driverId}>
                      <button onClick={() => setFocus(r.driverId)} className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-paper">
                        <DriverDot color={d.color} className="size-4" />
                        <span className="flex-1 font-semibold">{d.name}</span>
                        <span className="tabular text-sm text-ink-2">{r.visits.length} wiz. · {r.missingData ? '—' : fmtKm(r.meters)}</span>
                        {bad && <Badge tone="error">!</Badge>}
                      </button>
                    </li>
                  )
                })}
              </ul>
              {ev.unassigned.length > 0 && <div className="mt-3"><Notice tone="warn">{ev.unassigned.length} wizyt nieprzypisanych (czerwone „!” na mapie).</Notice></div>}
            </Card>
          )}
          {focusRoute && <Card title="Kolejność wizyt"><RouteDetail state={s} r={focusRoute} /></Card>}
        </div>
      </div>
    </div>
  )
}

import { useState } from 'react'
import { ChevronDown, ChevronRight, Home, Navigation } from 'lucide-react'
import type { AppState } from '../lib/types'
import type { PlanEval, RouteEval } from '../lib/routing/problem'
import { fmtDuration, fmtKm, fmtTime, plural } from '../lib/time'
import { googleNavLinks } from '../lib/navlinks'
import { Badge, Button, DriverDot } from './ui'

export function RoutesTable({ state, ev }: { state: AppState; ev: PlanEval }) {
  const [open, setOpen] = useState<string | null>(null)
  return (
    <div className="divide-y divide-line">
      {ev.routes.map((r) => {
        const d = state.drivers.find((x) => x.id === r.driverId)
        if (!d) return null
        const isOpen = open === r.driverId
        const issues = r.issues.filter((i) => i.code !== 'missing')
        return (
          <div key={r.driverId} className="py-3">
            <button className="flex w-full flex-wrap items-center gap-x-6 gap-y-2 rounded-xl px-2 py-2 text-left hover:bg-paper" onClick={() => setOpen(isOpen ? null : r.driverId)} aria-expanded={isOpen}>
              {isOpen ? <ChevronDown className="size-5 text-muted" /> : <ChevronRight className="size-5 text-muted" />}
              <span className="flex min-w-48 items-center gap-2 text-[1.05rem] font-semibold"><DriverDot color={d.color} className="size-4" />{d.name}</span>
              <span className="tabular min-w-24 font-semibold">{plural(r.visits.length, 'wizyta', 'wizyty', 'wizyt')}</span>
              <span className="tabular min-w-28">{r.missingData ? '—' : fmtKm(r.meters)}</span>
              <span className="tabular min-w-36">{r.missingData ? '—' : `jazda ${fmtDuration(r.driveSeconds / 60)}`}</span>
              <span className="tabular text-ink-2">{r.leaveHome != null ? `wyjazd ${fmtTime(Math.floor(r.leaveHome))}` : ''}{r.returnHome != null ? ` · powrót ${fmtTime(Math.ceil(r.returnHome))}` : ''}</span>
              <span className="ml-auto">{issues.length ? <Badge tone="error">{plural(issues.length, 'problem', 'problemy', 'problemów')}</Badge> : r.visits.length ? <Badge tone="ok">OK</Badge> : <Badge>Bez wizyt</Badge>}</span>
            </button>
            {isOpen && <RouteDetail state={state} r={r} />}
          </div>
        )
      })}
    </div>
  )
}

export function RouteDetail({ state, r }: { state: AppState; r: RouteEval }) {
  const d = state.drivers.find((x) => x.id === r.driverId)!
  const issues = r.issues.filter((i) => i.code !== 'missing')
  const pts = d.geo.location ? [d.geo.location, ...r.visits.map((v) => v.loc), d.geo.location] : []
  const links = googleNavLinks(pts)
  return (
    <div className="mt-2 ml-9 rounded-xl border border-line bg-paper/60 p-4">
      {issues.length > 0 && (
        <ul className="mb-3 space-y-1 text-[0.93rem] text-berry">
          {issues.map((i, k) => <li key={k}>• {i.message}</li>)}
        </ul>
      )}
      <ol className="space-y-0">
        {r.legs.map((leg, i) => {
          const v = r.visits.find((x) => x.id === leg.toId)
          const visit = v ? state.visits.find((x) => x.id === v.id) : null
          return (
            <li key={i}>
              <div className="flex items-center gap-2 py-1 pl-2 text-[0.88rem] text-muted">
                <span className="h-5 w-px bg-line-strong" />
                {leg.seconds != null ? `jazda ${fmtDuration(leg.seconds / 60)} · ${fmtKm(leg.meters)}` : 'brak danych o przejeździe'}
                {leg.wait > 1 && ` · zapas ${fmtDuration(leg.wait)}`}
              </div>
              {leg.toId === 'depot' ? (
                <div className="flex items-center gap-2 font-semibold"><Home className="size-4" /> Powrót do domu {leg.arrive && !Number.isNaN(leg.arrive) ? `ok. ${fmtTime(Math.ceil(leg.arrive))}` : ''}</div>
              ) : (
                <>
                  {i === 0 && <div className="mb-1 flex items-center gap-2 font-semibold"><Home className="size-4" /> Wyjazd z domu {r.leaveHome != null ? `ok. ${fmtTime(Math.floor(r.leaveHome))}` : ''} – {d.address}</div>}
                  <div className="flex flex-wrap items-baseline gap-x-3 rounded-lg bg-white px-3 py-2 shadow-sm">
                    <span className="tabular font-bold">{v && `${fmtTime(v.start)}–${fmtTime(v.end)}`}</span>
                    <span className="font-semibold">{visit?.customerName}</span>
                    <span className="text-ink-2">{visit?.street}, {visit?.city}</span>
                  </div>
                </>
              )}
            </li>
          )
        })}
      </ol>
      {links.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {links.map((l, i) => (
            <a key={i} href={l.url} target="_blank" rel="noreferrer">
              <Button size="sm" icon={<Navigation className="size-4" />}>Otwórz trasę w Google Maps{links.length > 1 ? ` (część ${i + 1}/${links.length})` : ''}</Button>
            </a>
          ))}
        </div>
      )}
    </div>
  )
}

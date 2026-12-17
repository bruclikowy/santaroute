import { NavLink, Outlet, useLocation } from 'react-router-dom'
import clsx from 'clsx'
import { BarChart3, CalendarDays, LayoutDashboard, Map, Route, Settings, Undo2, Users, PhoneCall, CheckCircle2, AlertCircle, Printer, Globe } from 'lucide-react'
import { actions, store, useAppState } from '../lib/store'
import { fmtDateLong } from '../lib/time'
import { Button, useUi } from './ui'
import { AutoReoptimizer, PendingBar } from './Reoptimize'
import { OnlineSync, useOnline } from '../lib/onlineSync'

const NAV = [
  { to: '/', label: 'Pulpit', icon: LayoutDashboard },
  { to: '/wizyty', label: 'Wizyty', icon: CalendarDays },
  { to: '/sprawdz', label: 'Sprawdź wizytę', icon: PhoneCall },
  { to: '/zamowienia', label: 'Zamówienia online', icon: Globe },
  { to: '/kierowcy', label: 'Mikołaje (kierowcy)', icon: Users },
  { to: '/optymalizacja', label: 'Optymalizacja tras', icon: Route },
  { to: '/mapa', label: 'Mapa', icon: Map },
  { to: '/statystyki', label: 'Statystyki', icon: BarChart3 },
  { to: '/wydruki', label: 'Wydruki i eksport', icon: Printer },
  { to: '/ustawienia', label: 'Ustawienia', icon: Settings },
]

export function Layout() {
  const s = useAppState()
  const { toast } = useUi()
  const loc = useLocation()
  const undoLabel = store.undoLabel
  const online = useOnline()
  const toDecide = online.orders.filter((o) => o.status === 'pending').length
  const dates = [...new Set(s.visits.map((v) => v.date))].sort()

  return (
    <div className="flex min-h-screen">
      <aside className="no-print sticky top-0 flex h-screen w-72 shrink-0 flex-col bg-navy text-white">
        <div className="snow-accent border-b border-white/10 px-6 pt-7 pb-6">
          <div className="flex items-center gap-3">
            <div className="grid size-10 place-items-center rounded-xl bg-white/10 ring-1 ring-white/15">
              <svg viewBox="0 0 32 32" className="size-6" aria-hidden>
                <path d="M6 22c3-9 17-9 20 0" stroke="#e8b04a" strokeWidth="2.6" fill="none" strokeLinecap="round" />
                <circle cx="16" cy="10" r="3.2" fill="#e0505b" />
              </svg>
            </div>
            <div>
              <div className="text-xl font-bold tracking-tight">SantaRoute</div>
              <div className="text-[0.8rem] text-white/60">Planowanie tras Mikołajów</div>
            </div>
          </div>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Menu główne">
          {NAV.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                clsx(
                  'flex h-12 items-center gap-3 rounded-xl px-4 text-[1rem] font-medium transition-colors',
                  isActive || (to === '/wizyty' && loc.pathname.startsWith('/wizyty')) ? 'bg-white text-navy shadow-sm' : 'text-white/80 hover:bg-white/10 hover:text-white',
                )
              }
            >
              <Icon className="size-5 shrink-0" aria-hidden />
              {label}
              {to === '/zamowienia' && toDecide > 0 && (
                <span className="ml-auto rounded-full bg-[#e0505b] px-2 py-0.5 text-[0.8rem] font-bold text-white" aria-label={`${toDecide} do decyzji`}>
                  {toDecide}
                </span>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-white/10 px-5 py-4 text-[0.82rem] text-white/60">
          {store.saveError ? (
            <span className="flex items-start gap-2 text-[#ffb4b4]">
              <AlertCircle className="mt-0.5 size-4 shrink-0" /> {store.saveError}
            </span>
          ) : (
            <span className="flex items-center gap-2">
              <CheckCircle2 className="size-4 text-[#8fd6a8]" /> Zapisano automatycznie w tej przeglądarce
            </span>
          )}
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="no-print sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-line bg-paper/90 px-8 py-3 backdrop-blur">
          <div className="flex items-center gap-3">
            <label htmlFor="plan-date" className="text-[0.95rem] font-semibold text-ink-2">
              Dzień planu:
            </label>
            <input
              id="plan-date"
              type="date"
              value={s.currentDate}
              onChange={(e) => e.target.value && actions.setDate(e.target.value)}
              className="h-10 rounded-xl border border-line-strong bg-white px-3 font-semibold"
            />
            <span className="hidden text-ink-2 lg:inline">{fmtDateLong(s.currentDate)}</span>
            {dates.length > 1 && (
              <span className="text-sm text-muted">
                (wizyty są też w dniach: {dates.filter((d) => d !== s.currentDate).slice(0, 3).join(', ')}
                {dates.length > 4 ? '…' : ''})
              </span>
            )}
          </div>
          <Button
            size="sm"
            variant="ghost"
            disabled={!undoLabel}
            title={undoLabel ? `Cofnij: ${undoLabel}` : 'Brak zmian do cofnięcia'}
            icon={<Undo2 className="size-4" />}
            onClick={() => {
              const l = store.undo()
              if (l) toast({ tone: 'info', text: `Cofnięto: ${l}` })
            }}
          >
            Cofnij{undoLabel ? `: ${undoLabel.toLowerCase()}` : ''}
          </Button>
        </header>
        <PendingBar />
        <AutoReoptimizer />
        <OnlineSync />
        <main className="mx-auto max-w-[1400px] px-8 py-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}

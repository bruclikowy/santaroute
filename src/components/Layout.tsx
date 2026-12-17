import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import clsx from 'clsx'
import { BarChart3, CalendarDays, LayoutDashboard, Map, Route, Settings, Undo2, Users, PhoneCall, CheckCircle2, AlertCircle, Printer, Globe, Menu, X } from 'lucide-react'
import { actions, store, useAppState } from '../lib/store'
import { fmtDateLong } from '../lib/time'
import { Button, useUi } from './ui'
import { AutoReoptimizer, PendingBar } from './Reoptimize'
import { OnlineSync, useOnline } from '../lib/onlineSync'
import { DriverLinkSync } from '../lib/driverLinks'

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
  const navigate = useNavigate()
  const undoLabel = store.undoLabel
  const online = useOnline()
  const toDecide = online.orders.filter((o) => o.status === 'pending').length
  // Powiadomienie o nowych zamówieniach do zatwierdzenia (komunikat na ekranie + licznik w tytule karty).
  const seenPending = useRef<Set<string> | null>(null)
  useEffect(() => {
    const pending = online.orders.filter((o) => o.status === 'pending')
    if (seenPending.current === null) {
      if (online.lastSync) seenPending.current = new Set(pending.map((o) => o.id))
      return
    }
    const fresh = pending.filter((o) => !seenPending.current!.has(o.id))
    pending.forEach((o) => seenPending.current!.add(o.id))
    if (fresh.length) {
      const o = fresh[0]
      toast({
        tone: 'info',
        text: fresh.length === 1 ? `Nowe zamówienie ${o.number}: ${o.data.lastName}, ${o.data.city} – czeka na zatwierdzenie.` : `Nowe zamówienia online: ${fresh.length} – czekają na zatwierdzenie.`,
        action: { label: 'Pokaż', run: () => navigate('/zamowienia') },
      })
      if (document.visibilityState !== 'visible') {
        document.title = `(${pending.length}) SantaRoute — planowanie tras Mikołajów`
        if ('Notification' in window && Notification.permission === 'granted') {
          try {
            const n = new Notification('Nowe zamówienie – SantaRoute', {
              body: fresh.length === 1 ? `${o.number}: ${o.data.lastName}, ${o.data.city}. Zatwierdzić?` : `${fresh.length} nowe zamówienia czekają na zatwierdzenie.`,
              tag: 'santaroute-zamowienia',
            })
            n.onclick = () => {
              window.focus()
              navigate('/zamowienia')
              n.close()
            }
          } catch {
            /* np. telefon bez obsługi powiadomień ze strony */
          }
        }
      }
    }
  }, [online.orders, online.lastSync])
  useEffect(() => {
    const onVis = () => document.visibilityState === 'visible' && (document.title = 'SantaRoute — planowanie tras Mikołajów')
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])
  const dates = [...new Set(s.visits.map((v) => v.date))].sort()
  const [menuOpen, setMenuOpen] = useState(false)
  useEffect(() => {
    setMenuOpen(false)
  }, [loc.pathname, loc.search])
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [loc.pathname])
  useEffect(() => {
    if (!menuOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false)
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [menuOpen])

  const isActive = (to: string) => (to === '/' ? loc.pathname === '/' : loc.pathname === to || loc.pathname.startsWith(to + '/'))
  const badge = (to: string) =>
    to === '/zamowienia' && toDecide > 0 ? (
      <span className="ml-auto rounded-full bg-[#e0505b] px-2 py-0.5 text-[0.8rem] font-bold text-white" aria-label={`${toDecide} do decyzji`}>
        {toDecide}
      </span>
    ) : null

  const navList = (
    <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Menu główne">
      {NAV.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          end={to === '/'}
          className={clsx(
            'flex h-12 items-center gap-3 rounded-xl px-4 text-[1rem] font-medium transition-colors',
            isActive(to) ? 'bg-white text-navy shadow-sm' : 'text-white/80 hover:bg-white/10 hover:text-white',
          )}
        >
          <Icon className="size-5 shrink-0" aria-hidden />
          {label}
          {badge(to)}
        </NavLink>
      ))}
    </nav>
  )
  const saveInfo = (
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
  )

  return (
    <div className="flex min-h-screen">
      <aside className="no-print sticky top-0 hidden h-screen w-72 shrink-0 flex-col bg-navy text-white lg:flex">
        <div className="snow-accent border-b border-white/10 px-6 pt-7 pb-6">
          <Brand />
        </div>
        {navList}
        {saveInfo}
      </aside>

      {/* Telefon / tablet: wysuwane menu */}
      {menuOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button className="absolute inset-0 bg-ink/50" aria-label="Zamknij menu" onClick={() => setMenuOpen(false)} />
          <div className="anim-slide-in absolute inset-y-0 left-0 flex w-[min(20rem,85vw)] flex-col bg-navy text-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-5 pb-4 pt-[max(1rem,env(safe-area-inset-top))]">
              <Brand />
              <button className="grid size-11 place-items-center rounded-xl hover:bg-white/10" aria-label="Zamknij menu" onClick={() => setMenuOpen(false)}>
                <X className="size-6" />
              </button>
            </div>
            {navList}
            {saveInfo}
          </div>
        </div>
      )}

      <div className="min-w-0 flex-1 pb-[calc(4.25rem+env(safe-area-inset-bottom))] lg:pb-0">
        <header className="no-print sticky top-0 z-30 border-b border-line bg-paper/95 backdrop-blur">
          <div className="flex items-center gap-2 px-3 py-2 lg:hidden">
            <button className="grid size-11 shrink-0 place-items-center rounded-xl hover:bg-navy-50" aria-label="Otwórz menu" onClick={() => setMenuOpen(true)}>
              <Menu className="size-6" />
            </button>
            <span className="min-w-0 flex-1 truncate text-lg font-bold">{NAV.find((n) => isActive(n.to))?.label ?? 'SantaRoute'}</span>
            <Button
              size="sm"
              variant="ghost"
              disabled={!undoLabel}
              aria-label={undoLabel ? `Cofnij: ${undoLabel}` : 'Brak zmian do cofnięcia'}
              icon={<Undo2 className="size-5" />}
              onClick={() => {
                const l = store.undo()
                if (l) toast({ tone: 'info', text: `Cofnięto: ${l}` })
              }}
            >
              <span className="sr-only sm:not-sr-only">Cofnij</span>
            </Button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-line px-3 py-2 sm:px-5 lg:border-t-0 lg:px-8 lg:py-3">
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
              <label htmlFor="plan-date" className="text-[0.95rem] font-semibold text-ink-2">
                Dzień planu:
              </label>
              <input
                id="plan-date"
                type="date"
                value={s.currentDate}
                onChange={(e) => e.target.value && actions.setDate(e.target.value)}
                className="h-10 max-w-[11rem] rounded-xl border border-line-strong bg-white px-3 font-semibold"
              />
              <span className="hidden text-ink-2 lg:inline">{fmtDateLong(s.currentDate)}</span>
              {dates.length > 1 && (
                <span className="hidden text-sm text-muted sm:inline">
                  (wizyty są też w dniach: {dates.filter((d) => d !== s.currentDate).slice(0, 3).join(', ')}
                  {dates.length > 4 ? '…' : ''})
                </span>
              )}
            </div>
            <div className="hidden lg:block">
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
            </div>
          </div>
        </header>
        <PendingBar />
        <AutoReoptimizer />
        <OnlineSync />
        <DriverLinkSync />
        <main className="mx-auto max-w-[1400px] px-3 py-5 sm:px-5 lg:px-8 lg:py-8">
          <Outlet />
        </main>
      </div>

      {/* Telefon: dolny pasek z najczęstszymi zakładkami */}
      <nav className="no-print fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden" aria-label="Szybkie menu">
        {BOTTOM.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} end={to === '/'} className={clsx('relative flex h-16 flex-col items-center justify-center gap-0.5 text-[0.72rem] font-semibold', isActive(to) ? 'text-navy' : 'text-muted')}>
            <Icon className="size-6" aria-hidden />
            {label}
            {to === '/zamowienia' && toDecide > 0 && <span className="absolute right-[calc(50%-1.4rem)] top-1.5 rounded-full bg-[#e0505b] px-1.5 text-[0.7rem] font-bold text-white">{toDecide}</span>}
          </NavLink>
        ))}
        <button onClick={() => setMenuOpen(true)} className="flex h-16 flex-col items-center justify-center gap-0.5 text-[0.72rem] font-semibold text-muted">
          <Menu className="size-6" aria-hidden />
          Więcej
        </button>
      </nav>
    </div>
  )
}

const BOTTOM = [
  { to: '/', label: 'Pulpit', icon: LayoutDashboard },
  { to: '/wizyty', label: 'Wizyty', icon: CalendarDays },
  { to: '/zamowienia', label: 'Zamówienia', icon: Globe },
  { to: '/kierowcy', label: 'Mikołaje', icon: Users },
]

function Brand() {
  return (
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
  )
}

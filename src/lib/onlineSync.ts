// Pobieranie zamówień online co minutę i nakładanie ich na wizyty (gdy koordynator jest zalogowany).
import { useEffect, useSyncExternalStore } from 'react'
import { store, useAppState } from './store'
import { applyOrders, loadSession, OnlineError, onlineApi, saveSession, type OnlineOrder, type OnlineSession } from './online'

const POLL_MS = 60_000

/** Adres serwera zamówień wbudowany przy budowaniu (Cloudflare / GitHub Pages). */
export const DEFAULT_API: string = import.meta.env.VITE_DEFAULT_API || ''
const DEFAULT_APPLIED = 'santaroute:api-default'

type State = {
  session: OnlineSession | null
  orders: OnlineOrder[]
  loading: boolean
  error: string | null
  lastSync: number | null
  lastChange: string | null
  /** Serwer w trybie testowym: logowanie bez hasła. */
  testMode: boolean
}

let state: State = { session: null, orders: [], loading: false, error: null, lastSync: null, lastChange: null, testMode: false }
const listeners = new Set<() => void>()
const set = (p: Partial<State>) => {
  state = { ...state, ...p }
  listeners.forEach((l) => l())
}

export const onlineState = () => state

export function useOnline(): State {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state,
    () => state,
  )
}

function api() {
  return store.get().settings.onlineApiUrl
}

export async function onlineLogin(password: string) {
  const url = api()
  if (!url) throw new OnlineError(0, 'Najpierw wpisz adres API zamówień w Ustawieniach.')
  const session = await onlineApi.login(url, password)
  saveSession(session)
  set({ session, error: null })
  await refreshOrders()
}

export function onlineLogout() {
  saveSession(null)
  set({ session: null, orders: [], lastSync: null, error: null })
}

/** Pobiera wszystkie zamówienia i nakłada zatwierdzone na wizyty. */
export async function refreshOrders(): Promise<void> {
  const session = state.session ?? loadSession(api())
  if (!session) return
  if (state.loading) return
  set({ session, loading: true })
  try {
    const r = await onlineApi.list(session)
    mergeOrders(r.orders)
    set({ loading: false, error: null, lastSync: Date.now() })
  } catch (e) {
    if (e instanceof OnlineError && e.status === 401) {
      saveSession(null)
      set({ session: null, loading: false, error: 'Sesja wygasła – zaloguj się ponownie w „Zamówienia online”.' })
    } else set({ loading: false, error: e instanceof Error ? e.message : 'Nie udało się pobrać zamówień.' })
  }
}

/** Po akcji koordynatora (zatwierdź / odrzuć…) – podmień jedno zamówienie i od razu nałóż na wizyty. */
export function mergeOrders(orders: OnlineOrder[]) {
  const map = new Map(state.orders.map((o) => [o.id, o]))
  for (const o of orders) map.set(o.id, o)
  const all = [...map.values()].sort((a, b) => a.data.date.localeCompare(b.data.date) || a.createdAt - b.createdAt)
  set({ orders: all })
  let summary: string | null = null
  store.update((s) => {
    const r = applyOrders(s, orders)
    if (r.state !== s) {
      const parts = [r.added && `nowe: ${r.added}`, r.updated && `zmienione: ${r.updated}`, r.cancelled && `anulowane: ${r.cancelled}`].filter(Boolean)
      summary = `Wizyty z zamówień online – ${parts.join(', ')}`
    }
    return r.state
  })
  if (summary) set({ lastChange: summary })
}

/** Montowane raz w układzie strony: odświeża co minutę, gdy jest sesja. */
export function OnlineSync() {
  const s = useAppState()
  const o = useOnline()
  const url = s.settings.onlineApiUrl
  useEffect(() => {
    // Pierwsze uruchomienie: połącz się sam z serwerem zamówień (koordynator może potem zmienić adres).
    if (!url && DEFAULT_API && localStorage.getItem(DEFAULT_APPLIED) !== DEFAULT_API) {
      localStorage.setItem(DEFAULT_APPLIED, DEFAULT_API)
      store.update((st) => ({ ...st, settings: { ...st.settings, onlineApiUrl: DEFAULT_API } }))
    }
  }, [url])
  useEffect(() => {
    const sess = loadSession(url)
    set({ session: sess, ...(sess ? {} : { orders: [] }) })
    if (!sess) {
      // Tryb testowy serwera: zaloguj się samo, bez hasła.
      let off = false
      if (url) {
        onlineApi
          .testNoPassword(url)
          .then((yes) => {
            set({ testMode: yes })
            if (yes && !off) return onlineLogin('')
          })
          .catch(() => {})
      }
      return () => {
        off = true
      }
    }
    refreshOrders()
    // Odświeżaj też w tle (inna karta / zminimalizowane okno), żeby nowe zamówienie od razu dało powiadomienie.
    const t = setInterval(() => refreshOrders(), POLL_MS)
    const onVis = () => document.visibilityState === 'visible' && refreshOrders()
    document.addEventListener('visibilitychange', onVis)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [url, o.session?.token])
  return null
}

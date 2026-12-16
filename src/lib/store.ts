// Centralny stan aplikacji z automatycznym zapisem w przeglądarce (localStorage)
// i cofaniem zmian (undo). Brak serwera: dane klientów nie opuszczają urządzenia
// koordynatora, poza zapytaniami do dostawcy map / AI, które koordynator włączył.
import { useSyncExternalStore } from 'react'
import type { AppState, Driver, Plan, Settings, Visit } from './types'
import { defaultPlanDate } from './time'

export const STORAGE_KEY = 'santaroute:v1'
const UNDO_LIMIT = 40

export const DRIVER_COLORS = ['#2563eb', '#c2410c', '#15803d', '#9333ea', '#be123c', '#0e7490', '#a16207', '#4338ca', '#db2777', '#065f46']

export function defaultSettings(): Settings {
  return {
    provider: 'osm', // darmowe OpenStreetMap, bez kluczy
    fuelPrice: undefined,
    defaultConsumption: undefined,
    defaultDuration: 20,
    bufferMinutes: 5,
    defaultMode: 'quality',
    currency: 'PLN',
    timeZone: 'Europe/Warsaw',
    co2PerLiter: 2.3,
    autoReoptimize: true,
    trafficSlackPct: 0,
    trafficSlackMin: 0,
    changePenaltyMin: 3,
    candidateNeighbors: 12,
  }
}

export function emptyState(): AppState {
  return {
    version: 1,
    drivers: [],
    visits: [],
    plans: [],
    activePlanId: null,
    originalPlanId: null,
    currentDate: defaultPlanDate(), // wszystkie wizyty są 24 grudnia
    settings: defaultSettings(),
  }
}

export function uid(prefix = ''): string {
  const r = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10)
  return `${prefix}${Date.now().toString(36)}${r}`
}

/** Wczytuje i uzupełnia stan (migracja brakujących pól). */
export function hydrate(raw: unknown): AppState {
  const base = emptyState()
  if (!raw || typeof raw !== 'object') return base
  const r = raw as Partial<AppState>
  const settings = { ...base.settings, ...(r.settings ?? {}), provider: 'osm' as const }
  // pozostałości po starszej wersji (klucze API) – usuń z zapisanych danych
  for (const k of ['googleApiKey', 'claudeApiKey', 'claudeModel', 'useTraffic']) delete (settings as Record<string, unknown>)[k]
  // jednorazowo: stary domyślny czas wizyty 30 min -> nowy domyślny 20 min
  const s2 = settings as typeof settings & { settingsRev?: number }
  if ((s2.settingsRev ?? 0) < 2) {
    if (s2.defaultDuration === 30) s2.defaultDuration = 20
    s2.settingsRev = 2
  }
  // jednorazowo: nowy zalecany tryb „najwięcej wizyt, najmniej jazdy”
  if ((s2.settingsRev ?? 0) < 3) {
    if (s2.defaultMode === 'balanced' || s2.defaultMode === 'distance') s2.defaultMode = 'quality'
    s2.settingsRev = 3
  }
  const visits = Array.isArray(r.visits) ? r.visits : []
  // zapamiętany dzień bez żadnych wizyt -> wróć do 24 grudnia
  const currentDate = r.currentDate && visits.some((v) => v.date === r.currentDate) ? r.currentDate : base.currentDate
  return {
    ...base,
    ...r,
    currentDate,
    version: 1,
    drivers: Array.isArray(r.drivers) ? r.drivers : [],
    visits,
    plans: Array.isArray(r.plans) ? r.plans : [],
    settings,
  }
}

// ---------- Prosty magazyn ----------

type Listener = () => void

export type Storage = { getItem(k: string): string | null; setItem(k: string, v: string): void }

export class Store {
  private state: AppState
  private listeners = new Set<Listener>()
  private undoStack: { label: string; state: AppState }[] = []
  private saveTimer: ReturnType<typeof setTimeout> | null = null
  saveError: string | null = null
  lastSavedAt: number | null = null
  private storage: Storage | null

  constructor(storage: Storage | null) {
    this.storage = storage
    let loaded: unknown = null
    try {
      const txt = storage?.getItem(STORAGE_KEY)
      loaded = txt ? JSON.parse(txt) : null
    } catch {
      loaded = null
    }
    this.state = hydrate(loaded)
  }

  get = () => this.state

  subscribe = (l: Listener) => {
    this.listeners.add(l)
    return () => this.listeners.delete(l)
  }

  get undoLabel(): string | null {
    return this.undoStack.length ? this.undoStack[this.undoStack.length - 1].label : null
  }

  /** Zmienia stan. Gdy podano undoLabel – zmianę można cofnąć. */
  update(fn: (s: AppState) => AppState, undoLabel?: string) {
    const prev = this.state
    const next = fn(prev)
    if (next === prev) return
    if (undoLabel) {
      this.undoStack.push({ label: undoLabel, state: prev })
      if (this.undoStack.length > UNDO_LIMIT) this.undoStack.shift()
    }
    this.state = next
    this.scheduleSave()
    this.listeners.forEach((l) => l())
  }

  undo(): string | null {
    const entry = this.undoStack.pop()
    if (!entry) return null
    // ustawienia (np. klucze API) nie są cofane
    this.state = { ...entry.state, settings: this.state.settings }
    this.scheduleSave()
    this.listeners.forEach((l) => l())
    return entry.label
  }

  replaceAll(next: AppState, undoLabel = 'Wczytanie kopii zapasowej') {
    this.update(() => hydrate(next), undoLabel)
  }

  private scheduleSave() {
    if (!this.storage) return
    if (this.saveTimer) clearTimeout(this.saveTimer)
    this.saveTimer = setTimeout(() => this.saveNow(), 250)
  }

  saveNow() {
    if (!this.storage) return
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(this.state))
      this.saveError = null
      this.lastSavedAt = Date.now()
    } catch {
      this.saveError = 'Nie udało się zapisać danych w przeglądarce (brak miejsca lub tryb prywatny). Zrób kopię zapasową w Ustawieniach.'
    }
    this.listeners.forEach((l) => l())
  }
}

const browserStorage: Storage | null = typeof window !== 'undefined' && window.localStorage ? window.localStorage : null
export const store = new Store(browserStorage)

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', () => store.saveNow())
  // synchronizacja między kartami przeglądarki
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY && e.newValue) {
      try {
        store.update(() => hydrate(JSON.parse(e.newValue!)))
      } catch {
        /* ignoruj */
      }
    }
  })
}

export function useAppState(): AppState {
  return useSyncExternalStore(store.subscribe, store.get, store.get)
}

// ---------- Selektory ----------

export function activePlan(s: AppState): Plan | null {
  return s.plans.find((p) => p.id === s.activePlanId) ?? null
}

export function visitsForDate(s: AppState, date = s.currentDate): Visit[] {
  return s.visits.filter((v) => v.date === date && v.status !== 'cancelled').sort((a, b) => a.start - b.start)
}

export function activeDrivers(s: AppState): Driver[] {
  return s.drivers.filter((d) => d.active)
}

/** Plan aktywny dla bieżącej daty (tworzy pusty roboczy, jeśli brak). */
export function planForDate(s: AppState, date = s.currentDate): Plan | null {
  const p = activePlan(s)
  return p && p.date === date ? p : null
}

// ---------- Akcje ----------

export const actions = {
  /** Dane testowe w jednym kroku (jedno „Cofnij”). replace = usuń wcześniejsze dane testowe i plany tego dnia. */
  loadTestData(drivers: Omit<Driver, 'id' | 'color'>[], visits: Omit<Visit, 'id' | 'createdAt'>[], replaceAll: boolean) {
    store.update((s) => {
      const base = replaceAll ? { ...s, drivers: [], visits: [], plans: [], activePlanId: null, originalPlanId: null } : s
      const now = Date.now() - 10 * 60_000 // „stare” – nie blokują automatycznego przeliczania
      const newDrivers = drivers.map((d, i) => ({ ...d, id: uid('d_'), color: DRIVER_COLORS[(base.drivers.length + i) % DRIVER_COLORS.length] }))
      const newVisits = visits.map((v) => ({ ...v, id: uid('v_'), createdAt: now }))
      return { ...base, drivers: [...base.drivers, ...newDrivers], visits: [...base.visits, ...newVisits] }
    }, 'Dane testowe')
  },
  removeTestData(isDriver: (d: Driver) => boolean, isVisit: (v: Visit) => boolean) {
    store.update((s) => {
      const drivers = s.drivers.filter((d) => !isDriver(d))
      const visits = s.visits.filter((v) => !isVisit(v))
      const ids = new Set(visits.map((v) => v.id))
      const dIds = new Set(drivers.map((d) => d.id))
      const plans = s.plans.map((p) => ({ ...p, assignments: Object.fromEntries(Object.entries(p.assignments).filter(([v, d]) => ids.has(v) && (!d || dIds.has(d)))) }))
      return { ...s, drivers, visits, plans }
    }, 'Usunięcie danych testowych')
  },
  addDriver(d: Omit<Driver, 'id' | 'color'> & { color?: string }) {
    store.update((s) => {
      const color = d.color ?? DRIVER_COLORS[s.drivers.length % DRIVER_COLORS.length]
      return { ...s, drivers: [...s.drivers, { ...d, id: uid('d_'), color }] }
    }, 'Dodanie kierowcy')
  },
  updateDriver(id: string, patch: Partial<Driver>) {
    store.update((s) => ({ ...s, drivers: s.drivers.map((d) => (d.id === id ? { ...d, ...patch } : d)) }), 'Edycja kierowcy')
  },
  removeDriver(id: string) {
    store.update(
      (s) => ({
        ...s,
        drivers: s.drivers.filter((d) => d.id !== id),
        visits: s.visits.map((v) => (v.lockedDriverId === id ? { ...v, lockedDriverId: undefined } : v)),
        plans: s.plans.map((p) => ({
          ...p,
          assignments: Object.fromEntries(Object.entries(p.assignments).map(([k, v]) => [k, v === id ? null : v])),
        })),
      }),
      'Usunięcie kierowcy',
    )
  },
  addVisits(visits: Omit<Visit, 'id' | 'createdAt'>[], label = 'Dodanie wizyt') {
    const now = Date.now()
    store.update((s) => ({ ...s, visits: [...s.visits, ...visits.map((v) => ({ ...v, id: uid('v_'), createdAt: now }))] }), label)
  },
  /** Dopisanie wizyty z rozmowy telefonicznej od razu do Mikołaja (opcjonalnie z przeniesieniem jednej wizyty). */
  bookVisit(visit: Omit<Visit, 'id' | 'createdAt'>, driverId: string, move?: { visitId: string; toDriverId: string }): string {
    const id = uid('v_')
    store.update((s) => {
      const withVisit = { ...s, visits: [...s.visits, { ...visit, id, createdAt: Date.now() }] }
      const plan = planForDate(withVisit)
      if (!plan) return withVisit
      const assignments = { ...plan.assignments, [id]: driverId, ...(move ? { [move.visitId]: move.toDriverId } : {}) }
      return { ...withVisit, plans: withVisit.plans.map((p) => (p.id === plan.id ? { ...p, assignments, updatedAt: Date.now() } : p)) }
    }, 'Dodanie wizyty z rozmowy')
    return id
  },
  updateVisit(id: string, patch: Partial<Visit>) {
    store.update((s) => ({ ...s, visits: s.visits.map((v) => (v.id === id ? { ...v, ...patch } : v)) }), 'Edycja wizyty')
  },
  removeVisits(ids: string[]) {
    const set = new Set(ids)
    store.update(
      (s) => ({
        ...s,
        visits: s.visits.filter((v) => !set.has(v.id)),
        plans: s.plans.map((p) => ({ ...p, assignments: Object.fromEntries(Object.entries(p.assignments).filter(([k]) => !set.has(k))) })),
      }),
      ids.length > 1 ? `Usunięcie ${ids.length} wizyt` : 'Usunięcie wizyty',
    )
  },
  setDate(date: string) {
    store.update((s) => {
      // przełącz aktywny plan na najnowszy dla danej daty
      const plans = s.plans.filter((p) => p.date === date).sort((a, b) => b.updatedAt - a.updatedAt)
      const orig = plans.find((p) => p.kind === 'original')
      return { ...s, currentDate: date, activePlanId: plans[0]?.id ?? null, originalPlanId: orig?.id ?? null }
    })
  },
  /** Przypisuje wizytę do kierowcy w aktywnym planie (tworzy plan roboczy, jeśli trzeba). */
  assign(visitId: string, driverId: string | null) {
    store.update((s) => {
      let plan = planForDate(s)
      let plans = s.plans
      if (!plan) {
        plan = newPlan(s.currentDate, 'manual', 'Plan roboczy')
        plans = [...plans, plan]
      }
      const updated: Plan = { ...plan, updatedAt: Date.now(), assignments: { ...plan.assignments, [visitId]: driverId } }
      return { ...s, plans: plans.map((p) => (p.id === updated.id ? updated : p)), activePlanId: updated.id }
    }, 'Zmiana przypisania')
  },
  addPlan(plan: Plan, makeActive = true) {
    store.update(
      (s) => ({
        ...s,
        plans: [...s.plans, plan],
        activePlanId: makeActive ? plan.id : s.activePlanId,
        originalPlanId: plan.kind === 'original' ? plan.id : s.originalPlanId,
      }),
      plan.kind === 'optimized' ? 'Optymalizacja tras' : 'Nowy plan',
    )
  },
  /** Podmienia wynik planu (przeliczenie po nowych wizytach) – zachowuje id i nazwę planu. */
  replacePlanResult(id: string, next: Pick<Plan, 'assignments' | 'meta' | 'snapshot' | 'changes'>, label = 'Przeliczenie tras') {
    store.update(
      (s) => ({ ...s, plans: s.plans.map((p) => (p.id === id ? { ...p, ...next, updatedAt: Date.now() } : p)), activePlanId: id }),
      label,
    )
  },
  setActivePlan(id: string) {
    store.update((s) => ({ ...s, activePlanId: id }), 'Zmiana aktywnego planu')
  },
  renamePlan(id: string, name: string) {
    store.update((s) => ({ ...s, plans: s.plans.map((p) => (p.id === id ? { ...p, name } : p)) }))
  },
  removePlan(id: string) {
    store.update(
      (s) => ({
        ...s,
        plans: s.plans.filter((p) => p.id !== id),
        activePlanId: s.activePlanId === id ? null : s.activePlanId,
        originalPlanId: s.originalPlanId === id ? null : s.originalPlanId,
      }),
      'Usunięcie planu',
    )
  },
  /** Zapisuje kopię wskazanego planu jako „plan oryginalny” (ręczny koordynatora). */
  markAsOriginal(id: string) {
    store.update((s) => {
      const src = s.plans.find((p) => p.id === id)
      if (!src) return s
      const copy: Plan = { ...newPlan(src.date, 'original', 'Plan oryginalny (ręczny)'), assignments: { ...src.assignments } }
      const plans = s.plans.filter((p) => !(p.kind === 'original' && p.date === src.date))
      return { ...s, plans: [...plans, copy], originalPlanId: copy.id }
    }, 'Zapis planu oryginalnego')
  },
  /** Przywraca plan oryginalny jako aktywny plan roboczy (oryginał pozostaje nietknięty). */
  restoreOriginal() {
    store.update((s) => {
      const orig = s.plans.find((p) => p.id === s.originalPlanId)
      if (!orig) return s
      const copy: Plan = { ...newPlan(orig.date, 'manual', 'Przywrócony plan oryginalny'), assignments: { ...orig.assignments } }
      return { ...s, plans: [...s.plans, copy], activePlanId: copy.id }
    }, 'Przywrócenie planu oryginalnego')
  },
  updateSettings(patch: Partial<Settings>) {
    store.update((s) => ({ ...s, settings: { ...s.settings, ...patch } }))
  },
}

export function newPlan(date: string, kind: Plan['kind'], name: string): Plan {
  const now = Date.now()
  return { id: uid('p_'), name, kind, date, createdAt: now, updatedAt: now, assignments: {} }
}

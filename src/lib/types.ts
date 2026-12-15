// Wspólne typy domenowe SantaRoute.
// Czas w ciągu dnia przechowujemy jako minuty od północy (czas lokalny Europe/Warsaw).
// Data planu: 'YYYY-MM-DD'.

export type LatLng = { lat: number; lng: number }

export type GeoStatus =
  | 'none' // jeszcze nie sprawdzono
  | 'ok' // jednoznaczny, dokładny wynik
  | 'ambiguous' // kilka możliwych lokalizacji – wymaga potwierdzenia
  | 'approximate' // wynik przybliżony (np. tylko ulica / miasto)
  | 'not_found'
  | 'error'

export type GeoCandidate = { label: string; location: LatLng; precise: boolean }

export type Geo = {
  status: GeoStatus
  location?: LatLng
  formatted?: string
  candidates?: GeoCandidate[]
  message?: string
  confirmedByUser?: boolean
  query?: string // adres, dla którego wykonano geokodowanie
}

export type BreakPeriod = { start: number; end: number }

export type Driver = {
  id: string
  name: string
  address: string
  geo: Geo
  workStart: number
  workEnd: number
  breaks: BreakPeriod[]
  active: boolean
  color: string
  vehicle?: string
  fuelConsumption?: number // l/100 km (opcjonalnie)
  notes?: string
  phone?: string
}

export type VisitStatus = 'planned' | 'completed' | 'cancelled'

export type Visit = {
  id: string
  date: string
  customerName: string
  street: string
  postalCode: string
  city: string
  phone?: string
  start: number
  duration: number // minuty; koniec = start + duration
  customerNotes?: string
  internalNotes?: string
  geo: Geo
  status: VisitStatus
  lockedDriverId?: string // kierowca przypisany na sztywno przez koordynatora
  source?: 'manual' | 'screenshot' | 'import'
  createdAt: number
}

export type PlanKind = 'original' | 'optimized' | 'manual'

export type OptimizationMeta = {
  mode: OptimizationMode
  durationMs: number
  solver: 'mip' | 'heuristic'
  provenOptimal: boolean
  gap?: number
  candidateArcsOnly: boolean
  assigned: number
  unassigned: number
  objective?: number
  trafficUsed: boolean
  note?: string
}

export type Plan = {
  id: string
  name: string
  kind: PlanKind
  date: string
  createdAt: number
  updatedAt: number
  /** visitId -> driverId (brak klucza / null = nieprzypisana) */
  assignments: Record<string, string | null>
  meta?: OptimizationMeta
}

export type OptimizationMode = 'fast' | 'balanced' | 'quality' | 'distance'

export type MapProvider = 'google' | 'osm'

export type Settings = {
  provider: MapProvider
  googleApiKey: string
  claudeApiKey: string
  claudeModel: string
  useTraffic: boolean
  fuelPrice?: number // PLN / l
  defaultConsumption?: number // l/100km
  defaultDuration: number
  bufferMinutes: number // parkowanie + dojście
  defaultMode: OptimizationMode
  currency: 'PLN'
  timeZone: 'Europe/Warsaw'
  co2PerLiter: number // kg CO2 / l paliwa (szacunek)
  candidateNeighbors: number
}

/** Wpis macierzy przejazdów (prawdziwe dane z dostawcy tras). */
export type TravelEntry = {
  seconds: number
  meters: number
  traffic: boolean
  provider: MapProvider
  fetchedAt: number
}

export type AppState = {
  version: 1
  drivers: Driver[]
  visits: Visit[]
  plans: Plan[]
  activePlanId: string | null
  originalPlanId: string | null
  currentDate: string
  settings: Settings
}

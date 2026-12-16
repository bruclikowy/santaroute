// Wykrywanie zmian od ostatniego przeliczenia: nowe, zmienione i usunięte wizyty oraz zmiany kierowców.
// Dzięki temu, gdy do 24 grudnia spływają kolejne rezerwacje, aplikacja wie, że trzeba przeliczyć trasy.
import type { Driver, Plan, PlanChanges, PlanSnapshot, Visit } from '../types'
import { timingSig, type Problem } from '../routing/problem'

const ll = (p?: { lat: number; lng: number }) => (p ? `${p.lat.toFixed(5)},${p.lng.toFixed(5)}` : '-')

export function visitSig(v: Pick<Visit, 'date' | 'start' | 'duration' | 'status' | 'lockedDriverId'> & { geo: { location?: { lat: number; lng: number } } }): string {
  return `${v.date}|${v.start}|${v.duration}|${v.status}|${v.lockedDriverId ?? ''}|${ll(v.geo.location)}`
}

export function driverSig(d: Pick<Driver, 'active' | 'workStart' | 'workEnd' | 'breaks'> & { geo: { location?: { lat: number; lng: number } } }): string {
  return `${d.active}|${d.workStart}-${d.workEnd}|${(d.breaks ?? []).map((b) => `${b.start}-${b.end}`).join(',')}|${ll(d.geo.location)}`
}

/** Podpis danych, z których powstał plan (tylko wizyty i kierowcy faktycznie użyci w obliczeniu). */
export function snapshotFor(problem: Problem, visits: Visit[], drivers: Driver[]): PlanSnapshot {
  const vIds = new Set(problem.visits.map((v) => v.id))
  const dIds = new Set(problem.drivers.map((d) => d.id))
  return {
    visits: Object.fromEntries(visits.filter((v) => vIds.has(v.id)).map((v) => [v.id, visitSig(v)])),
    drivers: Object.fromEntries(drivers.filter((d) => dIds.has(d.id)).map((d) => [d.id, driverSig(d)])),
    timing: timingSig(problem),
  }
}

export type Pending = {
  /** Wizyty nowe lub zmienione (godzina, czas trwania, adres, przypisanie na sztywno) – gotowe do przeliczenia. */
  added: string[]
  /** Wizyty z planu, których już nie ma (usunięte, anulowane, przeniesione na inny dzień). */
  removed: string[]
  /** Kierowcy dodani, usunięci, wyłączeni albo ze zmienionymi godzinami/adresem. */
  driversChanged: number
  /** Zmieniono bufor albo zapas na korki. */
  timingChanged: boolean
  total: number
}

/** Co zmieniło się od chwili policzenia planu. Liczy tylko dane gotowe do optymalizacji (ze sprawdzonym adresem). */
export function pendingChanges(problem: Problem, visits: Visit[], drivers: Driver[], plan: Plan | null): Pending {
  const none: Pending = { added: [], removed: [], driversChanged: 0, timingChanged: false, total: 0 }
  if (!plan) return none
  const byId = new Map(visits.map((v) => [v.id, v]))
  const current = problem.visits.map((v) => v.id)
  let added: string[]
  let removed: string[]
  let driversChanged = 0
  let timingChanged = false
  if (plan.snapshot) {
    const snap = plan.snapshot
    added = current.filter((id) => snap.visits[id] !== visitSig(byId.get(id)!))
    const cur = new Set(current)
    removed = Object.keys(snap.visits).filter((id) => !cur.has(id))
    const dById = new Map(drivers.map((d) => [d.id, d]))
    const curD = new Set(problem.drivers.map((d) => d.id))
    driversChanged =
      problem.drivers.filter((d) => snap.drivers[d.id] !== driverSig(dById.get(d.id)!)).length +
      Object.keys(snap.drivers).filter((id) => !curD.has(id)).length
    timingChanged = !!snap.timing && snap.timing !== timingSig(problem)
  } else {
    // plan ręczny bez podpisu: nowe = wizyty, których plan w ogóle nie zna
    added = current.filter((id) => !(id in plan.assignments))
    removed = []
  }
  return { added, removed, driversChanged, timingChanged, total: added.length + removed.length + driversChanged + (timingChanged ? 1 : 0) }
}

/** Porównanie dwóch przydziałów: które wizyty zmieniły Mikołaja. */
export function diffAssignments(prev: Record<string, string | null> | undefined, next: Record<string, string | null>, added: string[], removedCount: number): PlanChanges {
  const isNew = new Set(added)
  const moved: PlanChanges['moved'] = []
  if (prev) {
    for (const [visitId, to] of Object.entries(next)) {
      if (isNew.has(visitId) && !(visitId in prev)) continue
      const from = prev[visitId] ?? null
      if (from !== (to ?? null)) moved.push({ visitId, from, to: to ?? null })
    }
  }
  return { at: Date.now(), added, moved, removed: removedCount }
}

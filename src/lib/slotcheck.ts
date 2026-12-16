// „Sprawdź wizytę”: czy nową wizytę (adres jest stały, godzina do uzgodnienia) da się dopisać
// do istniejącego grafiku – bez przesuwania godzin innych wizyt. Gdy nie pasuje o wybranej godzinie,
// szukamy innych godzin tego dnia oraz prostej zamiany (jedna wizyta przechodzi do innego Mikołaja).
import type { LatLng } from './types'
import type { ArcRequest, Lookup } from './routing/travel'
import { departFromVisit, departToVisit } from './routing/travel'
import { evaluateRoute, visitAllowed, type PDriver, type Problem, type PVisit } from './routing/problem'
import { fmtTime } from './time'

export const NEW_ID = '__nowa__'

export type SlotFit = {
  driverId: string
  driverName: string
  start: number
  /** Ile sekund jazdy dochodzi trasie tego Mikołaja. */
  extraSeconds: number
  /** Gdy trzeba przenieść jedną wizytę do innego Mikołaja, żeby zrobić miejsce. */
  move?: { visitId: string; label: string; toDriverId: string; toDriverName: string; extraSeconds: number }
}

export type CheckResult = {
  /** Dopasowania o wybranej godzinie (najlepsze pierwsze). */
  fits: SlotFit[]
  /** Dlaczego nie pasuje u poszczególnych Mikołajów (o wybranej godzinie). */
  reasons: { driverId: string; driverName: string; message: string }[]
  /** Inne godziny tego dnia, które pasują bez zmian u innych (najbliższe wybranej pierwsze). */
  alternatives: SlotFit[]
}

function newVisit(loc: LatLng, start: number, duration: number): PVisit {
  return { id: NEW_ID, loc, start, end: start + duration, duration, label: `Nowa wizyta (${fmtTime(start)})` }
}

function routeOf(problem: Problem, assignments: Record<string, string | null>, driverId: string, without?: string) {
  return problem.visits.filter((v) => assignments[v.id] === driverId && v.id !== without)
}

/** Ocena: czy po dodaniu wizyty v trasa kierowcy d nie ma nowych problemów. Zwraca dodatkową jazdę albo powód. */
export function tryInsert(lookup: Lookup, problem: Problem, d: PDriver, route: PVisit[], v: PVisit): { ok: true; extra: number } | { ok: false; message: string } {
  const base = visitAllowed(lookup, d, v, problem.buffer, problem.slack)
  if (base) return { ok: false, message: base.message }
  const before = evaluateRoute(lookup, d, route, problem.buffer, problem.slack)
  const after = evaluateRoute(lookup, d, [...route, v], problem.buffer, problem.slack)
  const known = new Set(before.issues.map((i) => `${i.code}|${i.visitIds.join(',')}`))
  const fresh = after.issues.filter((i) => !known.has(`${i.code}|${i.visitIds.join(',')}`))
  if (fresh.length) {
    const mine = fresh.find((i) => i.visitIds.includes(v.id)) ?? fresh[0]
    return { ok: false, message: mine.message }
  }
  return { ok: true, extra: after.driveSeconds - before.driveSeconds }
}

/** Odcinki potrzebne do sprawdzenia: nowy punkt <-> wszystkie wizyty dnia i domy Mikołajów. */
export function arcsForNewPoint(problem: Problem, loc: LatLng): ArcRequest[] {
  const out: ArcRequest[] = []
  for (const v of problem.visits) {
    out.push({ from: loc, to: v.loc, depart: departFromVisit(v) })
    out.push({ from: v.loc, to: loc, depart: departFromVisit(v) })
  }
  for (const d of problem.drivers) {
    out.push({ from: d.depot, to: loc, depart: departToVisit({ start: 0 }) })
    out.push({ from: loc, to: d.depot, depart: 0 })
  }
  return out
}

/** Odcinki do sprawdzenia zamian: wizyty kolidujące <-> wizyty i domy pozostałych Mikołajów. */
export function arcsForMoves(problem: Problem, visitIds: string[]): ArcRequest[] {
  const out: ArcRequest[] = []
  const movers = problem.visits.filter((v) => visitIds.includes(v.id))
  for (const m of movers) {
    for (const v of problem.visits) {
      if (v.id === m.id) continue
      out.push({ from: m.loc, to: v.loc, depart: departFromVisit(m) })
      out.push({ from: v.loc, to: m.loc, depart: departFromVisit(v) })
    }
    for (const d of problem.drivers) {
      out.push({ from: d.depot, to: m.loc, depart: departToVisit(m) })
      out.push({ from: m.loc, to: d.depot, depart: departFromVisit(m) })
    }
  }
  return out
}

function directFits(lookup: Lookup, problem: Problem, assignments: Record<string, string | null>, v: PVisit) {
  const fits: SlotFit[] = []
  const reasons: CheckResult['reasons'] = []
  for (const d of problem.drivers) {
    const r = tryInsert(lookup, problem, d, routeOf(problem, assignments, d.id), v)
    if (r.ok) fits.push({ driverId: d.id, driverName: d.name, start: v.start, extraSeconds: r.extra })
    else reasons.push({ driverId: d.id, driverName: d.name, message: r.message })
  }
  return { fits: fits.sort((a, b) => a.extraSeconds - b.extraSeconds), reasons }
}

/** Wizyty kierowcy d, które kolidują z nową wizytą w czasie (z zapasem na dojazd). */
export function blockingVisits(problem: Problem, assignments: Record<string, string | null>, d: PDriver, v: PVisit, slackMin = 45): PVisit[] {
  return routeOf(problem, assignments, d.id).filter((x) => x.start < v.end + slackMin && x.end > v.start - slackMin && !x.lockedDriverId)
}

/** Zamiana: jedna wizyta kierowcy d przechodzi do innego kierowcy, a nowa wizyta wchodzi na jej miejsce. */
function moveFits(lookup: Lookup, problem: Problem, assignments: Record<string, string | null>, v: PVisit): SlotFit[] {
  const out: SlotFit[] = []
  for (const d of problem.drivers) {
    for (const m of blockingVisits(problem, assignments, d, v)) {
      const r = tryInsert(lookup, problem, d, routeOf(problem, assignments, d.id, m.id), v)
      if (!r.ok) continue
      for (const e of problem.drivers) {
        if (e.id === d.id) continue
        const r2 = tryInsert(lookup, problem, e, routeOf(problem, assignments, e.id), m)
        if (!r2.ok) continue
        const freed = evaluateRoute(lookup, d, routeOf(problem, assignments, d.id), problem.buffer, problem.slack).driveSeconds
        const withNew = evaluateRoute(lookup, d, [...routeOf(problem, assignments, d.id, m.id), v], problem.buffer, problem.slack).driveSeconds
        out.push({
          driverId: d.id,
          driverName: d.name,
          start: v.start,
          extraSeconds: withNew - freed + r2.extra,
          move: { visitId: m.id, label: m.label, toDriverId: e.id, toDriverName: e.name, extraSeconds: r2.extra },
        })
      }
    }
  }
  return out.sort((a, b) => a.extraSeconds - b.extraSeconds)
}

/** Godziny do sprawdzenia: co 15 min w godzinach pracy Mikołajów. */
export function candidateStarts(problem: Problem, duration: number, step = 15): number[] {
  if (!problem.drivers.length) return []
  const from = Math.min(...problem.drivers.map((d) => d.workStart))
  const to = Math.max(...problem.drivers.map((d) => d.workEnd)) - duration
  const out: number[] = []
  for (let t = Math.ceil(from / step) * step; t <= to; t += step) out.push(t)
  return out
}

export function checkSlot(lookup: Lookup, problem: Problem, assignments: Record<string, string | null>, loc: LatLng, start: number, duration: number): CheckResult {
  const v = newVisit(loc, start, duration)
  const { fits, reasons } = directFits(lookup, problem, assignments, v)
  const alternatives: SlotFit[] = []
  for (const t of candidateStarts(problem, duration)) {
    if (t === start) continue
    const best = directFits(lookup, problem, assignments, newVisit(loc, t, duration)).fits[0]
    if (best) alternatives.push(best)
  }
  alternatives.sort((a, b) => Math.abs(a.start - start) - Math.abs(b.start - start) || a.start - b.start)
  return { fits, reasons, alternatives }
}

/** Zamiany o wybranej godzinie (liczone osobno, bo potrzebują dodatkowych odcinków). */
export function checkMoves(lookup: Lookup, problem: Problem, assignments: Record<string, string | null>, loc: LatLng, start: number, duration: number): SlotFit[] {
  return moveFits(lookup, problem, assignments, newVisit(loc, start, duration))
}

export function movesNeeded(problem: Problem, assignments: Record<string, string | null>, loc: LatLng, start: number, duration: number): string[] {
  const v = newVisit(loc, start, duration)
  return [...new Set(problem.drivers.flatMap((d) => blockingVisits(problem, assignments, d, v).map((x) => x.id)))]
}

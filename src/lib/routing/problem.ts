// Model problemu planowania i ocena wykonalności tras.
// Kluczowa zasada: godziny wizyt są STAŁE. Kolejność wizyt kierowcy wynika więc z godzin;
// optymalizacja decyduje, KTÓRY kierowca obsługuje którą wizytę.
import type { AppState, BreakPeriod, Driver, LatLng, Visit } from '../types'
import { fmtTime, overlaps } from '../time'
import type { Lookup } from './travel'
import { departFromVisit, departToVisit } from './travel'

export type PVisit = { id: string; loc: LatLng; start: number; end: number; duration: number; lockedDriverId?: string; label: string }
export type PDriver = { id: string; name: string; depot: LatLng; workStart: number; workEnd: number; breaks: BreakPeriod[] }
/** Zapas na korki: każdy przejazd liczony jako czas × (1 + pct/100) + min minut. */
export type Slack = { pct: number; min: number }
export type Problem = { date: string; visits: PVisit[]; drivers: PDriver[]; buffer: number; slack?: Slack }

/** Czas przejazdu w minutach z zapasem na korki (do sprawdzania, czy Mikołaj zdąży). */
export function padMin(seconds: number, slack?: Slack): number {
  const m = seconds / 60
  if (!slack || seconds <= 0) return m
  return m * (1 + Math.max(0, slack.pct) / 100) + Math.max(0, slack.min)
}

export function timingSig(p: Pick<Problem, 'buffer' | 'slack'>): string {
  return `${p.buffer}|${p.slack?.pct ?? 0}|${p.slack?.min ?? 0}`
}

export function buildProblem(s: AppState, date = s.currentDate): { problem: Problem; skippedVisits: Visit[]; skippedDrivers: Driver[] } {
  const skippedVisits: Visit[] = []
  const skippedDrivers: Driver[] = []
  const visits: PVisit[] = []
  for (const v of s.visits) {
    if (v.date !== date || v.status === 'cancelled') continue
    if (!v.geo.location || !(v.geo.status === 'ok' || v.geo.confirmedByUser)) {
      skippedVisits.push(v)
      continue
    }
    visits.push(toPVisit(v))
  }
  const drivers: PDriver[] = []
  for (const d of s.drivers) {
    if (!d.active) continue
    if (!d.geo.location || !(d.geo.status === 'ok' || d.geo.confirmedByUser)) {
      skippedDrivers.push(d)
      continue
    }
    drivers.push(toPDriver(d))
  }
  visits.sort((a, b) => a.start - b.start)
  const slack = { pct: s.settings.trafficSlackPct ?? 0, min: s.settings.trafficSlackMin ?? 0 }
  return { problem: { date, visits, drivers, buffer: s.settings.bufferMinutes, slack }, skippedVisits, skippedDrivers }
}

export function toPVisit(v: Visit): PVisit {
  return {
    id: v.id,
    loc: v.geo.location!,
    start: v.start,
    end: v.start + v.duration,
    duration: v.duration,
    lockedDriverId: v.lockedDriverId,
    label: `${v.customerName || 'Klient'} (${fmtTime(v.start)})`,
  }
}
export function toPDriver(d: Driver): PDriver {
  return { id: d.id, name: d.name, depot: d.geo.location!, workStart: d.workStart, workEnd: d.workEnd, breaks: d.breaks ?? [] }
}

// ---------- Czasy przejazdu (minuty) ----------

export function travelVV(lookup: Lookup, a: PVisit, b: PVisit) {
  return lookup(a.loc, b.loc, departFromVisit(a))
}
export function travelDV(lookup: Lookup, d: PDriver, v: PVisit) {
  return lookup(d.depot, v.loc, departToVisit(v))
}
export function travelVD(lookup: Lookup, v: PVisit, d: PDriver) {
  return lookup(v.loc, d.depot, departFromVisit(v))
}

/** Łączny czas przerw kierowcy zawartych całkowicie w przedziale [a, b]. */
export function breakMinutesWithin(d: PDriver, a: number, b: number): number {
  let t = 0
  for (const br of d.breaks) if (br.start >= a && br.end <= b) t += br.end - br.start
  return t
}

export type Reason = { code: 'locked' | 'break' | 'work_start' | 'work_end' | 'missing' | 'overlap' | 'travel'; message: string }

/** Czy kierowca w ogóle może obsłużyć wizytę (godziny pracy, przerwy, przypisanie na sztywno). */
export function visitAllowed(lookup: Lookup, d: PDriver, v: PVisit, buffer: number, slack?: Slack): Reason | null {
  if (v.lockedDriverId && v.lockedDriverId !== d.id) return { code: 'locked', message: `Wizyta przypisana na sztywno do innego kierowcy.` }
  for (const br of d.breaks)
    if (overlaps(v.start, v.end, br.start, br.end)) return { code: 'break', message: `Koliduje z przerwą kierowcy ${fmtTime(br.start)}–${fmtTime(br.end)}.` }
  const to = travelDV(lookup, d, v)
  const back = travelVD(lookup, v, d)
  if (!to || !back) return { code: 'missing', message: 'Brak danych o przejeździe z/do domu kierowcy.' }
  const leave = v.start - padMin(to.seconds, slack) - buffer
  if (leave < d.workStart - 1e-6)
    return { code: 'work_start', message: `Musiałby wyjechać z domu o ${fmtTime(Math.floor(leave))}, a zaczyna pracę o ${fmtTime(d.workStart)}.` }
  const ret = v.end + padMin(back.seconds, slack)
  if (ret > d.workEnd + 1e-6) return { code: 'work_end', message: `Wróciłby do domu o ${fmtTime(Math.ceil(ret))}, a kończy pracę o ${fmtTime(d.workEnd)}.` }
  return null
}

/** Czy ten sam kierowca może po wizycie a zdążyć na wizytę b. */
export function arcReason(lookup: Lookup, d: PDriver, a: PVisit, b: PVisit, buffer: number, slack?: Slack): Reason | null {
  if (b.start < a.end) return { code: 'overlap', message: `${a.label} i ${b.label} nakładają się w czasie.` }
  const t = travelVV(lookup, a, b)
  if (!t) return { code: 'missing', message: `Brak danych o przejeździe między ${a.label} a ${b.label}.` }
  const available = b.start - a.end - breakMinutesWithin(d, a.end, b.start)
  const need = padMin(t.seconds, slack) + buffer
  if (need > available + 1e-6)
    return {
      code: 'travel',
      message: `Za mało czasu na dojazd z ${a.label} do ${b.label}: potrzeba ok. ${Math.ceil(need)} min (z buforem${slack && (slack.pct || slack.min) ? ' i zapasem na korki' : ''}), dostępne ${Math.floor(available)} min.`,
    }
  return null
}

// ---------- Ocena trasy ----------

export type Leg = {
  fromId: string // id wizyty lub 'depot'
  toId: string
  depart: number // minuty
  arrive: number
  seconds: number | null
  meters: number | null
  wait: number // minuty oczekiwania przed wizytą (po buforze)
}

export type RouteIssue = Reason & { visitIds: string[] }

export type RouteEval = {
  driverId: string
  visits: PVisit[]
  legs: Leg[]
  driveSeconds: number
  meters: number
  leaveHome: number | null
  returnHome: number | null
  issues: RouteIssue[]
  missingData: boolean
  traffic: boolean
}

export function evaluateRoute(lookup: Lookup, d: PDriver, visitsIn: PVisit[], buffer: number, slack?: Slack): RouteEval {
  const visits = [...visitsIn].sort((a, b) => a.start - b.start)
  const legs: Leg[] = []
  const issues: RouteIssue[] = []
  let drive = 0
  let meters = 0
  let missing = false
  let traffic = true
  if (!visits.length)
    return { driverId: d.id, visits, legs, driveSeconds: 0, meters: 0, leaveHome: null, returnHome: null, issues, missingData: false, traffic: false }

  for (const v of visits) {
    if (v.lockedDriverId && v.lockedDriverId !== d.id) issues.push({ code: 'locked', message: `${v.label}: przypisana na sztywno do innego kierowcy.`, visitIds: [v.id] })
    for (const br of d.breaks)
      if (overlaps(v.start, v.end, br.start, br.end))
        issues.push({ code: 'break', message: `${v.label} koliduje z przerwą ${fmtTime(br.start)}–${fmtTime(br.end)}.`, visitIds: [v.id] })
  }

  // dom -> pierwsza wizyta
  const first = visits[0]
  const t0 = travelDV(lookup, d, first)
  let leaveHome: number | null = null
  if (t0) {
    leaveHome = first.start - buffer - padMin(t0.seconds, slack)
    legs.push({ fromId: 'depot', toId: first.id, depart: leaveHome, arrive: first.start - buffer, seconds: t0.seconds, meters: t0.meters, wait: 0 })
    drive += t0.seconds
    meters += t0.meters
    traffic &&= t0.traffic
    if (leaveHome < d.workStart - 1e-6)
      issues.push({
        code: 'work_start',
        message: `Wyjazd z domu o ${fmtTime(Math.floor(leaveHome))} – przed początkiem pracy (${fmtTime(d.workStart)}).`,
        visitIds: [first.id],
      })
  } else {
    missing = true
    legs.push({ fromId: 'depot', toId: first.id, depart: NaN, arrive: NaN, seconds: null, meters: null, wait: 0 })
  }

  for (let i = 0; i + 1 < visits.length; i++) {
    const a = visits[i]
    const b = visits[i + 1]
    const t = travelVV(lookup, a, b)
    if (!t) {
      missing = true
      legs.push({ fromId: a.id, toId: b.id, depart: a.end, arrive: NaN, seconds: null, meters: null, wait: 0 })
      if (b.start < a.end) issues.push({ code: 'overlap', message: `${a.label} i ${b.label} nakładają się w czasie.`, visitIds: [a.id, b.id] })
      continue
    }
    drive += t.seconds
    meters += t.meters
    traffic &&= t.traffic
    const arrive = a.end + padMin(t.seconds, slack)
    const brk = breakMinutesWithin(d, a.end, b.start)
    legs.push({ fromId: a.id, toId: b.id, depart: a.end, arrive, seconds: t.seconds, meters: t.meters, wait: Math.max(0, b.start - buffer - arrive - brk) })
    const r = arcReason(lookup, d, a, b, buffer, slack)
    if (r) issues.push({ ...r, visitIds: [a.id, b.id] })
  }

  const last = visits[visits.length - 1]
  const tb = travelVD(lookup, last, d)
  let returnHome: number | null = null
  if (tb) {
    returnHome = last.end + padMin(tb.seconds, slack)
    legs.push({ fromId: last.id, toId: 'depot', depart: last.end, arrive: returnHome, seconds: tb.seconds, meters: tb.meters, wait: 0 })
    drive += tb.seconds
    meters += tb.meters
    traffic &&= tb.traffic
    if (returnHome > d.workEnd + 1e-6)
      issues.push({ code: 'work_end', message: `Powrót do domu o ${fmtTime(Math.ceil(returnHome))} – po końcu pracy (${fmtTime(d.workEnd)}).`, visitIds: [last.id] })
  } else {
    missing = true
    legs.push({ fromId: last.id, toId: 'depot', depart: last.end, arrive: NaN, seconds: null, meters: null, wait: 0 })
  }
  if (missing) issues.push({ code: 'missing', message: 'Brak części danych o przejazdach – trasa nie jest jeszcze w pełni policzona.', visitIds: [] })

  return { driverId: d.id, visits, legs, driveSeconds: drive, meters, leaveHome, returnHome, issues, missingData: missing, traffic }
}

export type PlanEval = {
  routes: RouteEval[]
  unassigned: PVisit[]
  driveSeconds: number
  meters: number
  feasible: boolean
  missingData: boolean
  traffic: boolean
  issueCount: number
}

export function evaluatePlan(lookup: Lookup, problem: Problem, assignments: Record<string, string | null>): PlanEval {
  const byDriver = new Map<string, PVisit[]>(problem.drivers.map((d) => [d.id, []]))
  const unassigned: PVisit[] = []
  for (const v of problem.visits) {
    const did = assignments[v.id]
    if (did && byDriver.has(did)) byDriver.get(did)!.push(v)
    else unassigned.push(v)
  }
  const routes = problem.drivers.map((d) => evaluateRoute(lookup, d, byDriver.get(d.id)!, problem.buffer, problem.slack))
  const driveSeconds = routes.reduce((a, r) => a + r.driveSeconds, 0)
  const meters = routes.reduce((a, r) => a + r.meters, 0)
  const issueCount = routes.reduce((a, r) => a + r.issues.filter((i) => i.code !== 'missing').length, 0)
  const missingData = routes.some((r) => r.missingData)
  const used = routes.filter((r) => r.visits.length)
  return {
    routes,
    unassigned,
    driveSeconds,
    meters,
    feasible: issueCount === 0 && unassigned.length === 0 && !missingData,
    missingData,
    traffic: used.length > 0 && used.every((r) => r.traffic),
    issueCount,
  }
}

/** Odcinki potrzebne do oceny planu (do pobrania od dostawcy tras). */
export function arcsForPlan(problem: Problem, assignments: Record<string, string | null>) {
  const arcs: { from: LatLng; to: LatLng; depart: number }[] = []
  for (const d of problem.drivers) {
    const vs = problem.visits.filter((v) => assignments[v.id] === d.id).sort((a, b) => a.start - b.start)
    if (!vs.length) continue
    arcs.push({ from: d.depot, to: vs[0].loc, depart: departToVisit(vs[0]) })
    for (let i = 0; i + 1 < vs.length; i++) arcs.push({ from: vs[i].loc, to: vs[i + 1].loc, depart: departFromVisit(vs[i]) })
    arcs.push({ from: vs[vs.length - 1].loc, to: d.depot, depart: departFromVisit(vs[vs.length - 1]) })
  }
  return arcs
}

// ---------- Diagnoza konfliktów ----------

export type Conflict = { visitId: string; label: string; reasons: { driverId: string; driverName: string; message: string }[] }

/** Największa liczba wizyt trwających jednocześnie (z buforem) – dolne ograniczenie liczby kierowców. */
export function peakConcurrency(visits: PVisit[], buffer: number): { count: number; at: number } {
  const ev: [number, number][] = []
  for (const v of visits) {
    ev.push([v.start - buffer, 1])
    ev.push([v.end, -1])
  }
  ev.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  let cur = 0
  let best = 0
  let at = 0
  for (const [t, d] of ev) {
    cur += d
    if (cur > best) {
      best = cur
      at = t
    }
  }
  return { count: best, at }
}

/** Wyjaśnia, dlaczego wizyta nie zmieściła się u żadnego kierowcy przy danym przypisaniu pozostałych. */
export function explainUnassigned(lookup: Lookup, problem: Problem, assignments: Record<string, string | null>, v: PVisit): Conflict {
  const reasons: Conflict['reasons'] = []
  for (const d of problem.drivers) {
    const base = visitAllowed(lookup, d, v, problem.buffer, problem.slack)
    if (base) {
      reasons.push({ driverId: d.id, driverName: d.name, message: base.message })
      continue
    }
    const route = problem.visits.filter((x) => assignments[x.id] === d.id).sort((a, b) => a.start - b.start)
    const prev = [...route].reverse().find((x) => x.start <= v.start)
    const next = route.find((x) => x.start > v.start || (x.start === v.start && x.id !== prev?.id))
    let msg: string | null = null
    if (prev) msg = arcReason(lookup, d, prev, v, problem.buffer, problem.slack)?.message ?? null
    if (!msg && next) msg = arcReason(lookup, d, v, next, problem.buffer, problem.slack)?.message ?? null
    reasons.push({ driverId: d.id, driverName: d.name, message: msg ?? 'Pasowałaby po przesunięciu innych wizyt tego kierowcy – spróbuj ponownej optymalizacji.' })
  }
  return { visitId: v.id, label: v.label, reasons }
}

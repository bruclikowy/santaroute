// Silnik optymalizacji SantaRoute.
//
// Problem: wielopojazdowe planowanie tras z oknami czasowymi (VRPTW) z wieloma bazami
// (każdy kierowca startuje i kończy we własnym domu). Ponieważ godzina każdej wizyty jest
// STAŁA, kolejność wizyt kierowcy wynika z czasu, a problem sprowadza się do wyboru, który
// kierowca obsługuje które wizyty (tzw. Multi-Depot Vehicle Scheduling Problem).
//
// Model MIP (rozwiązywany solverem HiGHS):
//   x[k,i,j] ∈ {0,1}  – kierowca k jedzie bezpośrednio z wizyty i do wizyty j
//   s[k,j]   ∈ {0,1}  – kierowca k jedzie z domu do wizyty j (pierwsza wizyta)
//   t[k,i]   ∈ {0,1}  – kierowca k wraca z wizyty i do domu (ostatnia wizyta)
//   u[j]     ∈ {0,1}  – wizyta j nieprzypisana (ogromna kara – tylko gdy nie da się inaczej)
//   ∀j: Σk (s[k,j] + Σi x[k,i,j]) + u[j] = 1                 (każda wizyta dokładnie raz)
//   ∀k,j: s[k,j] + Σi x[k,i,j] − t[k,j] − Σl x[k,j,l] = 0     (ciągłość trasy kierowcy)
//   ∀k: Σj s[k,j] ≤ 1                                         (jedna trasa na kierowcę)
//   Łuki x istnieją tylko, gdy po wizycie i kierowca realnie zdąży na j (czas jazdy + bufor,
//   z uwzględnieniem przerw), a s/t tylko, gdy mieści się w godzinach pracy. Dzięki temu
//   każde rozwiązanie z definicji spełnia wszystkie twarde ograniczenia.
//   Cel: min Σ koszt(łuk)·zmienna + M·Σ u  (+ λ·z dla trybu zrównoważonego, z ≥ czas jazdy k)
//        (+ kara P za każdą wizytę przeniesioną do innego kierowcy niż w poprzednim planie –
//         przy przeliczaniu po dodaniu wizyt Mikołaj zmienia się tylko, gdy to się opłaca).
import type { OptimizationMeta, OptimizationMode } from '../types'
import type { Lookup } from '../routing/travel'
import type { PDriver, PVisit, Problem } from '../routing/problem'
import { arcReason, travelDV, travelVD, travelVV, visitAllowed } from '../routing/problem'

export type ModeConfig = { timeLimitSec: number; timeWeight: number; distWeight: number; balanceWeight: number; label: string }

export const MODES: Record<OptimizationMode, ModeConfig> = {
  // Cel nadrzędny zawsze ten sam: jak najwięcej wizyt (ogromna kara za nieprzypisanie).
  // Potem: jak najmniej czasu jazdy. Kilometry/paliwo nie mają znaczenia (distWeight 0).
  quality: { timeLimitSec: 60, timeWeight: 1, distWeight: 0, balanceWeight: 0, label: 'Najwięcej wizyt, najmniej jazdy' },
  fast: { timeLimitSec: 5, timeWeight: 1, distWeight: 0, balanceWeight: 0, label: 'Szybki podgląd' },
  balanced: { timeLimitSec: 20, timeWeight: 1, distWeight: 0, balanceWeight: 0.15, label: 'Zrównoważona (poprzednio zalecana) – równo pracy dla Mikołajów' },
  /** Stary tryb – ukryty w wyborze, zostaje tylko dla zgodności z zapisanymi planami. */
  distance: { timeLimitSec: 20, timeWeight: 0.05, distWeight: 1, balanceWeight: 0, label: 'Najkrótszy dystans' },
}

/** Tryby do wyboru w aplikacji (zalecany pierwszy). */
export const VISIBLE_MODES: OptimizationMode[] = ['quality', 'balanced', 'fast']

const UNASSIGNED_PENALTY = 10_000_000

export type SolveInput = {
  problem: Problem
  lookup: Lookup
  /** Pary wizyt (i->j), które wolno łączyć. Brak = wszystkie zgodne czasowo pary z danymi. */
  candidatePairs?: Set<string>
  candidateArcsOnly: boolean
  mode: OptimizationMode
  traffic: boolean
  timeLimitSec?: number
  highs?: HighsLike | null
  onProgress?: (msg: string) => void
  /** Poprzedni przydział (visitId -> driverId) – do kary za zmianę Mikołaja. */
  previous?: Record<string, string | null>
  /** Kara w sekundach jazdy za przeniesienie wizyty do innego Mikołaja (0 = czysty optymalny wynik). */
  changePenaltySec?: number
}

/** Kara za nieprzypisanie: wizyta, która miała już Mikołaja, ma pierwszeństwo przed nową
 *  (nowa rezerwacja nie może „wypchnąć” wcześniej przyjętej). */
export function unassignedCost(inp: SolveInput, visitId: string): number {
  return inp.previous?.[visitId] ? 2 * UNASSIGNED_PENALTY : UNASSIGNED_PENALTY
}

/** Kara za przypisanie wizyty v do kierowcy driverId, gdy wcześniej miał ją inny kierowca. */
export function changeCost(inp: SolveInput, visitId: string, driverId: string): number {
  const p = inp.changePenaltySec ?? 0
  if (!p || !inp.previous) return 0
  const prev = inp.previous[visitId]
  return prev && prev !== driverId ? p : 0
}

export type SolveOutput = { assignments: Record<string, string | null>; meta: OptimizationMeta }

export type HighsLike = { solve(lp: string, opts?: Record<string, unknown>): HighsResult }
export type HighsResult = { Status: string; ObjectiveValue?: number; Columns: Record<string, { Primal?: number }> }

type Arc = { k: number; i: number; j: number; sec: number; m: number }

export function pairKey(a: string, b: string) {
  return `${a}>${b}`
}

function arcCost(cfg: ModeConfig, sec: number, m: number) {
  return Math.round(cfg.timeWeight * sec + cfg.distWeight * m)
}

/** Buduje zbiór dopuszczalnych łuków dla każdego kierowcy. */
export function buildGraph(inp: SolveInput) {
  const { problem, lookup } = inp
  const V = problem.visits
  const K = problem.drivers
  const allowed: boolean[][] = K.map((d) => V.map((v) => visitAllowed(lookup, d, v, problem.buffer, problem.slack) === null))
  const starts: Arc[] = []
  const ends: Arc[] = []
  const mids: Arc[] = []
  K.forEach((d, k) => {
    V.forEach((v, j) => {
      if (!allowed[k][j]) return
      const a = travelDV(lookup, d, v)!
      const b = travelVD(lookup, v, d)!
      starts.push({ k, i: -1, j, sec: a.seconds, m: a.meters })
      ends.push({ k, i: j, j: -1, sec: b.seconds, m: b.meters })
    })
  })
  for (let i = 0; i < V.length; i++) {
    for (let j = 0; j < V.length; j++) {
      if (i === j) continue
      const a = V[i]
      const b = V[j]
      if (b.start < a.end) continue
      if (inp.candidatePairs && !inp.candidatePairs.has(pairKey(a.id, b.id))) continue
      const t = travelVV(lookup, a, b)
      if (!t) continue
      K.forEach((d, k) => {
        if (!allowed[k][i] || !allowed[k][j]) return
        if (arcReason(lookup, d, a, b, problem.buffer, problem.slack)) return
        mids.push({ k, i, j, sec: t.seconds, m: t.meters })
      })
    }
  }
  return { allowed, starts, ends, mids }
}

export function buildLp(inp: SolveInput, g: ReturnType<typeof buildGraph>): string {
  const cfg = MODES[inp.mode]
  const V = inp.problem.visits
  const K = inp.problem.drivers
  const obj: string[] = []
  const name = {
    s: (a: Arc) => `s${a.k}_${a.j}`,
    t: (a: Arc) => `t${a.k}_${a.i}`,
    x: (a: Arc) => `x${a.k}_${a.i}_${a.j}`,
  }
  const cc = (a: Arc) => Math.round(changeCost(inp, V[a.j].id, K[a.k].id) * cfg.timeWeight)
  for (const a of g.starts) obj.push(`${arcCost(cfg, a.sec, a.m) + cc(a)} ${name.s(a)}`)
  for (const a of g.ends) obj.push(`${arcCost(cfg, a.sec, a.m)} ${name.t(a)}`)
  for (const a of g.mids) obj.push(`${arcCost(cfg, a.sec, a.m) + cc(a)} ${name.x(a)}`)
  V.forEach((v, j) => obj.push(`${unassignedCost(inp, v.id)} u${j}`))
  const useBalance = cfg.balanceWeight > 0 && K.length > 1
  if (useBalance) obj.push(`${cfg.balanceWeight} z`)

  const inArcs = new Map<string, string[]>()
  const outArcs = new Map<string, string[]>()
  const push = (m: Map<string, string[]>, key: string, v: string) => {
    const l = m.get(key)
    if (l) l.push(v)
    else m.set(key, [v])
  }
  for (const a of g.starts) push(inArcs, `${a.k}_${a.j}`, name.s(a))
  for (const a of g.ends) push(outArcs, `${a.k}_${a.i}`, name.t(a))
  for (const a of g.mids) {
    push(inArcs, `${a.k}_${a.j}`, name.x(a))
    push(outArcs, `${a.k}_${a.i}`, name.x(a))
  }

  const rows: string[] = []
  V.forEach((_, j) => {
    const terms: string[] = []
    K.forEach((_d, k) => terms.push(...(inArcs.get(`${k}_${j}`) ?? [])))
    terms.push(`u${j}`)
    rows.push(` cov${j}: ${terms.join(' + ')} = 1`)
  })
  K.forEach((_d, k) => {
    V.forEach((_v, j) => {
      if (!g.allowed[k][j]) return
      const ins = inArcs.get(`${k}_${j}`) ?? []
      const outs = outArcs.get(`${k}_${j}`) ?? []
      if (!ins.length && !outs.length) return
      const terms = [...ins.map((v) => `+ ${v}`), ...outs.map((v) => `- ${v}`)]
      rows.push(` flow${k}_${j}: ${terms.join(' ').replace(/^\+ /, '')} = 0`)
    })
    const st = g.starts.filter((a) => a.k === k).map(name.s)
    if (st.length) rows.push(` one${k}: ${st.join(' + ')} <= 1`)
    if (useBalance) {
      const terms = [
        ...g.starts.filter((a) => a.k === k).map((a) => `${Math.round(a.sec)} ${name.s(a)}`),
        ...g.ends.filter((a) => a.k === k).map((a) => `${Math.round(a.sec)} ${name.t(a)}`),
        ...g.mids.filter((a) => a.k === k).map((a) => `${Math.round(a.sec)} ${name.x(a)}`),
      ]
      if (terms.length) rows.push(` bal${k}: z - ${terms.join(' - ')} >= 0`)
    }
  })

  const binaries = [...g.starts.map(name.s), ...g.ends.map(name.t), ...g.mids.map(name.x), ...V.map((_, j) => `u${j}`)]
  return [
    'Minimize',
    ` obj: ${obj.join('\n + ') || '0 u0'}`,
    'Subject To',
    ...rows,
    'Bounds',
    ...(useBalance ? [' z >= 0'] : []),
    'Binary',
    ...chunk(binaries, 20).map((c) => ` ${c.join(' ')}`),
    'End',
  ].join('\n')
}

function chunk<T>(arr: T[], n: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n))
  return out
}

/** Odczyt przypisań z rozwiązania MIP. */
function readSolution(inp: SolveInput, g: ReturnType<typeof buildGraph>, cols: HighsResult['Columns']) {
  const V = inp.problem.visits
  const K = inp.problem.drivers
  const val = (n: string) => (cols[n]?.Primal ?? 0) > 0.5
  const assignments: Record<string, string | null> = {}
  V.forEach((v) => (assignments[v.id] = null))
  for (const a of g.starts) if (val(`s${a.k}_${a.j}`)) assignments[V[a.j].id] = K[a.k].id
  for (const a of g.mids) if (val(`x${a.k}_${a.i}_${a.j}`)) assignments[V[a.j].id] = K[a.k].id
  return assignments
}

// ---------- Heurystyka (zapas i tryb awaryjny) ----------

/** Zachłanne wstawianie + przeszukiwanie lokalne (przeniesienia i zamiany między kierowcami). */
export function heuristicSolve(inp: SolveInput, deadlineMs: number): Record<string, string | null> {
  const { problem, lookup } = inp
  const V = problem.visits
  const K = problem.drivers
  const cfg = MODES[inp.mode]
  const allowedPair = (a: PVisit, b: PVisit) => !inp.candidatePairs || inp.candidatePairs.has(pairKey(a.id, b.id))
  const routes: PVisit[][] = K.map(() => [])

  const legCost = (d: PDriver, a: PVisit | null, b: PVisit | null): number | null => {
    if (!a && !b) return 0
    const t = !a ? travelDV(lookup, d, b!) : !b ? travelVD(lookup, a, d) : allowedPair(a, b) ? travelVV(lookup, a, b) : undefined
    if (!t) return null
    if (a && b && arcReason(lookup, d, a, b, problem.buffer, problem.slack)) return null
    return cfg.timeWeight * t.seconds + cfg.distWeight * t.meters
  }
  const routeCost = (k: number, r: PVisit[]): number | null => {
    const d = K[k]
    let c = 0
    for (const v of r) c += changeCost(inp, v.id, d.id) * cfg.timeWeight
    for (let i = 0; i <= r.length; i++) {
      if (r.length === 0) return 0
      const lc = legCost(d, i === 0 ? null : r[i - 1], i === r.length ? null : r[i])
      if (lc == null) return null
      c += lc
    }
    return c
  }
  const insertSorted = (r: PVisit[], v: PVisit) => {
    const out = [...r, v]
    out.sort((a, b) => a.start - b.start)
    return out
  }
  const allowedFor = K.map((d) => V.map((v) => visitAllowed(lookup, d, v, problem.buffer, problem.slack) === null))
  const idx = new Map(V.map((v, i) => [v.id, i]))
  const costs = K.map(() => 0 as number)

  const tryInsert = (v: PVisit): { k: number; delta: number } | null => {
    let best: { k: number; delta: number } | null = null
    K.forEach((_d, k) => {
      if (!allowedFor[k][idx.get(v.id)!]) return
      const nr = insertSorted(routes[k], v)
      const c = routeCost(k, nr)
      if (c == null) return
      const delta = c - costs[k]
      if (!best || delta < best.delta) best = { k, delta }
    })
    return best
  }

  // kolejność: najpierw wizyty z najmniejszą liczbą możliwych kierowców
  const order = [...V].sort((a, b) => {
    // wizyty, które już miały Mikołaja, wstawiamy najpierw (pierwszeństwo przed nowymi)
    const pa = inp.previous?.[a.id] ? 0 : 1
    const pb = inp.previous?.[b.id] ? 0 : 1
    if (pa !== pb) return pa - pb
    const fa = K.filter((_d, k) => allowedFor[k][idx.get(a.id)!]).length
    const fb = K.filter((_d, k) => allowedFor[k][idx.get(b.id)!]).length
    return fa - fb || a.start - b.start
  })
  const unassigned: PVisit[] = []
  for (const v of order) {
    const b = tryInsert(v)
    if (b) {
      routes[b.k] = insertSorted(routes[b.k], v)
      costs[b.k] = routeCost(b.k, routes[b.k])!
    } else unassigned.push(v)
  }

  // przeszukiwanie lokalne
  let improved = true
  while (improved && Date.now() < deadlineMs) {
    improved = false
    // przeniesienie wizyty do innego kierowcy
    for (let k = 0; k < K.length && Date.now() < deadlineMs; k++) {
      for (const v of [...routes[k]]) {
        const without = routes[k].filter((x) => x !== v)
        const cw = routeCost(k, without)
        if (cw == null) continue
        for (let k2 = 0; k2 < K.length; k2++) {
          if (k2 === k || !allowedFor[k2][idx.get(v.id)!]) continue
          const nr = insertSorted(routes[k2], v)
          const c2 = routeCost(k2, nr)
          if (c2 == null) continue
          if (cw + c2 < costs[k] + costs[k2] - 1e-6) {
            routes[k] = without
            routes[k2] = nr
            costs[k] = cw
            costs[k2] = c2
            improved = true
            break
          }
        }
      }
    }
    // zamiana dwóch wizyt między kierowcami
    for (let k = 0; k < K.length && Date.now() < deadlineMs; k++) {
      for (let k2 = k + 1; k2 < K.length; k2++) {
        for (const a of [...routes[k]]) {
          for (const b of [...routes[k2]]) {
            if (!allowedFor[k2][idx.get(a.id)!] || !allowedFor[k][idx.get(b.id)!]) continue
            if (!routes[k].includes(a) || !routes[k2].includes(b)) continue
            const r1 = insertSorted(routes[k].filter((x) => x !== a), b)
            const r2 = insertSorted(routes[k2].filter((x) => x !== b), a)
            const c1 = routeCost(k, r1)
            const c2 = routeCost(k2, r2)
            if (c1 == null || c2 == null) continue
            if (c1 + c2 < costs[k] + costs[k2] - 1e-6) {
              routes[k] = r1
              routes[k2] = r2
              costs[k] = c1
              costs[k2] = c2
              improved = true
            }
          }
        }
      }
    }
    // ponowna próba wstawienia nieprzypisanych (z przeniesieniem blokującej wizyty)
    for (const v of [...unassigned]) {
      const b = tryInsert(v)
      if (b) {
        routes[b.k] = insertSorted(routes[b.k], v)
        costs[b.k] = routeCost(b.k, routes[b.k])!
        unassigned.splice(unassigned.indexOf(v), 1)
        improved = true
        continue
      }
      let done = false
      for (let k = 0; k < K.length && !done; k++) {
        if (!allowedFor[k][idx.get(v.id)!]) continue
        for (const blocker of routes[k]) {
          const r = insertSorted(routes[k].filter((x) => x !== blocker), v)
          const c = routeCost(k, r)
          if (c == null) continue
          const save = routes[k]
          const saveCost = costs[k]
          routes[k] = r
          costs[k] = c
          const alt = tryInsert(blocker)
          if (alt && alt.k !== k) {
            routes[alt.k] = insertSorted(routes[alt.k], blocker)
            costs[alt.k] = routeCost(alt.k, routes[alt.k])!
            unassigned.splice(unassigned.indexOf(v), 1)
            improved = true
            done = true
            break
          }
          routes[k] = save
          costs[k] = saveCost
        }
      }
    }
  }

  const assignments: Record<string, string | null> = {}
  V.forEach((v) => (assignments[v.id] = null))
  routes.forEach((r, k) => r.forEach((v) => (assignments[v.id] = K[k].id)))
  return assignments
}

function objectiveOf(inp: SolveInput, assignments: Record<string, string | null>): number {
  const cfg = MODES[inp.mode]
  const { problem, lookup } = inp
  let total = 0
  let maxDrive = 0
  for (const d of problem.drivers) {
    const r = problem.visits.filter((v) => assignments[v.id] === d.id).sort((a, b) => a.start - b.start)
    if (!r.length) continue
    let drive = 0
    const legs = [travelDV(lookup, d, r[0]), ...r.slice(1).map((v, i) => travelVV(lookup, r[i], v)), travelVD(lookup, r[r.length - 1], d)]
    for (const t of legs) {
      if (!t) return Infinity
      total += cfg.timeWeight * t.seconds + cfg.distWeight * t.meters
      drive += t.seconds
    }
    for (const v of r) total += changeCost(inp, v.id, d.id) * cfg.timeWeight
    maxDrive = Math.max(maxDrive, drive)
  }
  const un = problem.visits.filter((v) => !assignments[v.id]).reduce((a, v) => a + unassignedCost(inp, v.id), 0)
  return total + un + (cfg.balanceWeight > 0 ? cfg.balanceWeight * maxDrive : 0)
}

export function solve(inp: SolveInput): SolveOutput {
  const t0 = Date.now()
  const cfg = MODES[inp.mode]
  const limit = inp.timeLimitSec ?? cfg.timeLimitSec
  const V = inp.problem.visits
  if (!V.length || !inp.problem.drivers.length) {
    const assignments: Record<string, string | null> = {}
    V.forEach((v) => (assignments[v.id] = null))
    return {
      assignments,
      meta: { mode: inp.mode, durationMs: 0, solver: 'heuristic', provenOptimal: false, candidateArcsOnly: inp.candidateArcsOnly, assigned: 0, unassigned: V.length, trafficUsed: inp.traffic },
    }
  }

  inp.onProgress?.('Budowanie modelu…')
  const g = buildGraph(inp)
  let assignments: Record<string, string | null> | null = null
  let solver: 'mip' | 'heuristic' = 'heuristic'
  let provenOptimal = false
  let note: string | undefined

  if (inp.highs) {
    try {
      inp.onProgress?.(`Solver MIP: ${g.starts.length + g.ends.length + g.mids.length} możliwych połączeń…`)
      const lp = buildLp(inp, g)
      const res = inp.highs.solve(lp, { time_limit: limit, mip_rel_gap: 1e-6, output_flag: false, presolve: 'on' })
      if (res.Columns && Object.keys(res.Columns).length) {
        assignments = readSolution(inp, g, res.Columns)
        solver = 'mip'
        provenOptimal = res.Status === 'Optimal'
        if (!provenOptimal) note = 'Osiągnięto limit czasu – to najlepsze rozwiązanie znalezione w dostępnym czasie.'
      }
    } catch (e) {
      note = `Solver MIP niedostępny (${e instanceof Error ? e.message : 'błąd'}) – użyto heurystyki.`
    }
  }

  inp.onProgress?.('Ulepszanie rozwiązania…')
  const heur = heuristicSolve(inp, Date.now() + Math.min(limit * 1000, solver === 'mip' ? 2000 : limit * 1000))
  if (!assignments || objectiveOf(inp, heur) < objectiveOf(inp, assignments) - 1e-6) {
    if (assignments) provenOptimal = false
    assignments = heur
    solver = assignments === heur && solver === 'mip' ? 'heuristic' : solver
  }

  const assigned = V.filter((v) => assignments![v.id]).length
  return {
    assignments,
    meta: {
      mode: inp.mode,
      durationMs: Date.now() - t0,
      solver,
      provenOptimal,
      candidateArcsOnly: inp.candidateArcsOnly,
      assigned,
      unassigned: V.length - assigned,
      objective: objectiveOf(inp, assignments),
      trafficUsed: inp.traffic,
      note,
    },
  }
}

import { describe, expect, it, beforeAll } from 'vitest'
import loadHighs from 'highs'
import { solve, heuristicSolve, type HighsLike } from '../lib/optimizer/solve'
import { evaluatePlan, peakConcurrency, explainUnassigned, type Problem } from '../lib/routing/problem'
import { randomProblem, testLookup } from './helpers'

let highs: HighsLike

beforeAll(async () => {
  highs = (await loadHighs()) as unknown as HighsLike
})

function assertHardConstraints(p: Problem, a: Record<string, string | null>) {
  const ev = evaluatePlan(testLookup, p, a)
  for (const r of ev.routes) {
    // brak naruszeń: nakładanie, dojazd, godziny pracy, przerwy
    expect(r.issues.filter((i) => i.code !== 'missing')).toEqual([])
    if (r.visits.length) {
      expect(r.legs[0].fromId).toBe('depot') // start w domu
      expect(r.legs[r.legs.length - 1].toId).toBe('depot') // koniec w domu
    }
  }
  // każda wizyta przypisana co najwyżej raz (z konstrukcji), godziny niezmienione
  const ids = ev.routes.flatMap((r) => r.visits.map((v) => v.id))
  expect(new Set(ids).size).toBe(ids.length)
  for (const r of ev.routes) for (const v of r.visits) expect(p.visits.find((x) => x.id === v.id)!.start).toBe(v.start)
  return ev
}

/** Pełny przegląd wszystkich przypisań – tylko dla bardzo małych instancji. */
function bruteForce(p: Problem) {
  const n = p.visits.length
  const k = p.drivers.length
  let best = { un: Infinity, drive: Infinity }
  const total = (k + 1) ** n
  for (let code = 0; code < total; code++) {
    let c = code
    const a: Record<string, string | null> = {}
    for (const v of p.visits) {
      const d = c % (k + 1)
      c = Math.floor(c / (k + 1))
      a[v.id] = d === k ? null : p.drivers[d].id
    }
    const ev = evaluatePlan(testLookup, p, a)
    if (ev.issueCount > 0) continue
    const un = ev.unassigned.length
    const drive = ev.routes.reduce((s, r) => s + r.driveSeconds, 0)
    if (un < best.un || (un === best.un && drive < best.drive)) best = { un, drive }
  }
  return best
}

describe('optymalizator VRPTW (stałe godziny wizyt)', () => {
  it('na małych instancjach daje wynik równy pełnemu przeglądowi (max wizyt, potem min czasu jazdy)', () => {
    for (let seed = 1; seed <= 6; seed++) {
      // 7 wizyt i 2 Mikołajów – zwykle nie wszystko się mieści, więc liczy się też maksymalna liczba wizyt
      const p = randomProblem(seed, 7, 2)
      const out = solve({ problem: p, lookup: testLookup, candidateArcsOnly: false, mode: 'quality', traffic: false, highs })
      const ev = assertHardConstraints(p, out.assignments)
      const bf = bruteForce(p)
      expect(ev.unassigned.length).toBe(bf.un)
      const drive = ev.routes.reduce((s, r) => s + r.driveSeconds, 0)
      expect(drive).toBeLessThanOrEqual(bf.drive + 1) // zaokrąglenia
      expect(out.meta.provenOptimal).toBe(true)
    }
  })

  it('przenosi wizyty między kierowcami (optymalizacja globalna, nie osobno)', () => {
    const p = randomProblem(42, 12, 3)
    // plan „ręczny”: wszystko, co się da, u pierwszego kierowcy
    const manual = heuristicSolve({ problem: { ...p, drivers: [p.drivers[0]] }, lookup: testLookup, candidateArcsOnly: false, mode: 'fast', traffic: false }, Date.now() + 200)
    const out = solve({ problem: p, lookup: testLookup, candidateArcsOnly: false, mode: 'balanced', traffic: false, highs })
    assertHardConstraints(p, out.assignments)
    const used = new Set(Object.values(out.assignments).filter(Boolean))
    expect(used.size).toBeGreaterThan(1)
    const manualUn = Object.values(manual).filter((x) => !x).length
    expect(out.meta.unassigned).toBeLessThanOrEqual(manualUn)
  })

  it('80 wizyt / 4 kierowców: wszystkie trasy spełniają twarde ograniczenia', () => {
    const p = randomProblem(7, 80, 4)
    const out = solve({ problem: p, lookup: testLookup, candidateArcsOnly: false, mode: 'fast', traffic: false, highs })
    assertHardConstraints(p, out.assignments)
    expect(out.meta.assigned + out.meta.unassigned).toBe(80)
  }, 60000)

  it('heurystyka (bez solvera) też respektuje ograniczenia', () => {
    const p = randomProblem(9, 40, 3)
    const out = solve({ problem: p, lookup: testLookup, candidateArcsOnly: false, mode: 'fast', traffic: false, highs: null })
    assertHardConstraints(p, out.assignments)
    expect(out.meta.solver).toBe('heuristic')
    expect(out.meta.provenOptimal).toBe(false)
  })

  it('respektuje godziny pracy i przerwy kierowcy', () => {
    const p = randomProblem(3, 15, 2)
    p.drivers[0].workEnd = 17 * 60
    p.drivers[1].breaks = [{ start: 16 * 60, end: 16 * 60 + 45 }]
    const out = solve({ problem: p, lookup: testLookup, candidateArcsOnly: false, mode: 'quality', traffic: false, highs })
    assertHardConstraints(p, out.assignments)
    for (const v of p.visits) if (out.assignments[v.id] === 'd0') expect(v.end).toBeLessThanOrEqual(17 * 60)
  })

  it('wizyta przypisana na sztywno trafia do wskazanego kierowcy', () => {
    const p = randomProblem(5, 10, 3)
    p.visits[4].lockedDriverId = 'd2'
    const out = solve({ problem: p, lookup: testLookup, candidateArcsOnly: false, mode: 'fast', traffic: false, highs })
    expect([null, 'd2']).toContain(out.assignments[p.visits[4].id])
  })

  it('zbyt mało kierowców: nie gubi wizyt po cichu i wyjaśnia konflikt', () => {
    const p = randomProblem(11, 6, 1)
    // 3 wizyty o tej samej godzinie, 1 kierowca
    for (let i = 0; i < 3; i++) {
      p.visits[i].start = 17 * 60
      p.visits[i].end = 17 * 60 + 30
    }
    const out = solve({ problem: p, lookup: testLookup, candidateArcsOnly: false, mode: 'quality', traffic: false, highs })
    assertHardConstraints(p, out.assignments)
    expect(out.meta.unassigned).toBeGreaterThanOrEqual(2)
    expect(Object.keys(out.assignments)).toHaveLength(6)
    expect(peakConcurrency(p.visits, p.buffer).count).toBeGreaterThanOrEqual(3)
    const un = p.visits.find((v) => !out.assignments[v.id])!
    const c = explainUnassigned(testLookup, p, out.assignments, un)
    expect(c.reasons[0].message.length).toBeGreaterThan(5)
  })
})

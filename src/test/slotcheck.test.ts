import { describe, expect, it } from 'vitest'
import { checkMoves, checkSlot, NEW_ID } from '../lib/slotcheck'
import { evaluatePlan, type Problem } from '../lib/routing/problem'
import { randomProblem, testLookup } from './helpers'

const HOME = { lat: 52.2297, lng: 21.0122 }
const NEAR = { lat: 52.2310, lng: 21.0150 }

/** Jeden Mikołaj 15:00–20:00, wizyty o 16:00 i 18:00 obok domu. */
function oneDriver(): { problem: Problem; assignments: Record<string, string | null> } {
  const problem: Problem = {
    date: '2026-12-24',
    buffer: 5,
    drivers: [{ id: 'd1', name: 'Mikołaj A', depot: HOME, workStart: 15 * 60, workEnd: 20 * 60, breaks: [] }],
    visits: [
      { id: 'a', loc: NEAR, start: 16 * 60, end: 16 * 60 + 30, duration: 30, label: 'A' },
      { id: 'b', loc: NEAR, start: 18 * 60, end: 18 * 60 + 30, duration: 30, label: 'B' },
    ],
  }
  return { problem, assignments: { a: 'd1', b: 'd1' } }
}

describe('sprawdzanie nowej wizyty', () => {
  it('wolna godzina: pasuje u Mikołaja', () => {
    const { problem, assignments } = oneDriver()
    const r = checkSlot(testLookup, problem, assignments, NEAR, 17 * 60, 20)
    expect(r.fits.map((f) => f.driverId)).toEqual(['d1'])
  })

  it('zajęta godzina: nie pasuje, podaje powód i proponuje inne godziny bez kolizji', () => {
    const { problem, assignments } = oneDriver()
    const r = checkSlot(testLookup, problem, assignments, NEAR, 16 * 60 + 10, 20)
    expect(r.fits).toEqual([])
    expect(r.reasons[0].message).toMatch(/nakładają się|Za mało czasu/)
    expect(r.alternatives.length).toBeGreaterThan(0)
    // każda propozycja naprawdę mieści się w trasie
    for (const alt of r.alternatives) {
      const p2: Problem = { ...problem, visits: [...problem.visits, { id: NEW_ID, loc: NEAR, start: alt.start, end: alt.start + 20, duration: 20, label: 'N' }] }
      expect(evaluatePlan(testLookup, p2, { ...assignments, [NEW_ID]: alt.driverId }).issueCount).toBe(0)
    }
    // najbliższa propozycja jest najbliżej godziny klienta
    const d = r.alternatives.map((a) => Math.abs(a.start - (16 * 60 + 10)))
    expect(d[0]).toBe(Math.min(...d))
  })

  it('poza godzinami pracy: żadnej propozycji poza nimi', () => {
    const { problem, assignments } = oneDriver()
    const r = checkSlot(testLookup, problem, assignments, NEAR, 21 * 60, 30)
    expect(r.fits).toEqual([])
    for (const a of r.alternatives) expect(a.start + 30).toBeLessThanOrEqual(20 * 60)
  })

  it('zamiana: wizyta przechodzi do drugiego Mikołaja, żeby zrobić miejsce', () => {
    const { problem, assignments } = oneDriver()
    // Mikołaj B kończy o 16:40: zdąży z wizytą A (16:00–16:30), ale nie z nową (16:00–16:45)
    problem.drivers.push({ id: 'd2', name: 'Mikołaj B', depot: NEAR, workStart: 15 * 60, workEnd: 16 * 60 + 40, breaks: [] })
    const r = checkSlot(testLookup, problem, assignments, NEAR, 16 * 60, 45)
    expect(r.fits).toEqual([])
    const moves = checkMoves(testLookup, problem, assignments, NEAR, 16 * 60, 45)
    expect(moves[0]).toMatchObject({ driverId: 'd1', move: { visitId: 'a', toDriverId: 'd2' } })
    const next = { ...assignments, [NEW_ID]: 'd1', a: 'd2' }
    const p2: Problem = { ...problem, visits: [...problem.visits, { id: NEW_ID, loc: NEAR, start: 16 * 60, end: 16 * 60 + 45, duration: 45, label: 'N' }] }
    expect(evaluatePlan(testLookup, p2, next).issueCount).toBe(0)
  })

  it('większy grafik: wszystkie propozycje są wykonalne', () => {
    const p = randomProblem(3, 40, 4)
    const assignments: Record<string, string | null> = {}
    // prosty przydział: każdą wizytę do pierwszego Mikołaja, u którego się mieści
    for (const v of p.visits) {
      for (const d of p.drivers) {
        const trial = { ...assignments, [v.id]: d.id }
        if (evaluatePlan(testLookup, { ...p, visits: p.visits.filter((x) => x.id in trial) }, trial).issueCount === 0) {
          assignments[v.id] = d.id
          break
        }
      }
    }
    const loc = { lat: 52.25, lng: 21.0 }
    const r = checkSlot(testLookup, p, assignments, loc, 17 * 60, 20)
    for (const fit of [...r.fits, ...r.alternatives]) {
      const p2: Problem = { ...p, visits: [...p.visits, { id: NEW_ID, loc, start: fit.start, end: fit.start + 20, duration: 20, label: 'N' }] }
      const before = evaluatePlan(testLookup, p, assignments).issueCount
      expect(evaluatePlan(testLookup, p2, { ...assignments, [NEW_ID]: fit.driverId }).issueCount).toBe(before)
    }
  })
})

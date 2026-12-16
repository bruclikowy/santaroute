import { beforeAll, describe, expect, it } from 'vitest'
import loadHighs from 'highs'
import { solve, type HighsLike } from '../lib/optimizer/solve'
import { diffAssignments, pendingChanges, snapshotFor } from '../lib/optimizer/pending'
import { buildProblem, evaluatePlan } from '../lib/routing/problem'
import { generateDrivers, generateVisits, seededRand } from '../lib/testdata'
import { emptyState, hydrate } from '../lib/store'
import type { AppState, Plan } from '../lib/types'
import { randomProblem, testLookup } from './helpers'
import { haversine } from '../lib/routing/geo'

let highs: HighsLike
beforeAll(async () => {
  highs = (await loadHighs()) as unknown as HighsLike
})

function stateWith(nDrivers: number, nVisits: number, seed: number): AppState {
  const r = seededRand(seed)
  const st = emptyState()
  st.currentDate = '2026-12-24'
  st.drivers = generateDrivers(nDrivers, r).map((d, i) => ({ ...d, id: `d${i}`, color: '#2563eb' }))
  st.visits = generateVisits(nVisits, '2026-12-24', r).map((v, i) => ({ ...v, id: `v${i}`, createdAt: 0 }))
  return st
}

describe('generator danych testowych', () => {
  it('tworzy zadaną liczbę Mikołajów i wizyt z różnymi godzinami i czasem trwania', () => {
    const st = stateWith(6, 160, 42)
    expect(st.drivers).toHaveLength(6)
    expect(st.visits).toHaveLength(160)
    expect(new Set(st.visits.map((v) => v.duration)).size).toBeGreaterThan(3)
    expect(new Set(st.visits.map((v) => v.start)).size).toBeGreaterThan(10)
    expect(new Set(st.drivers.map((d) => `${d.workStart}-${d.workEnd}`)).size).toBeGreaterThan(1)
    // wszystkie w rejonie Warszawy (do ~45 km od centrum), część spoza Warszawy
    const center = { lat: 52.2297, lng: 21.0122 }
    for (const v of st.visits) expect(haversine(center, v.geo.location!)).toBeLessThan(45_000)
    expect(st.visits.filter((v) => v.city !== 'Warszawa').length).toBeGreaterThan(5)
    // godziny w zakresie i wizyta kończy się przed północą
    for (const v of st.visits) expect(v.start + v.duration).toBeLessThan(24 * 60)
    // dane gotowe do optymalizacji bez sprawdzania adresów
    expect(buildProblem(st).problem.visits).toHaveLength(160)
  })
  it('ten sam numer losowania daje te same dane', () => {
    expect(stateWith(3, 20, 7).visits.map((v) => v.start)).toEqual(stateWith(3, 20, 7).visits.map((v) => v.start))
  })
})

describe('przeliczanie po nowych wizytach', () => {
  it('wykrywa nowe, zmienione i usunięte wizyty oraz zmiany kierowców', () => {
    const st = stateWith(3, 20, 1)
    const { problem } = buildProblem(st)
    const plan: Plan = { id: 'p', name: 'x', kind: 'optimized', date: st.currentDate, createdAt: 0, updatedAt: 0, assignments: {}, snapshot: snapshotFor(problem, st.visits, st.drivers) }
    expect(pendingChanges(problem, st.visits, st.drivers, plan).total).toBe(0)

    const st2 = structuredClone(st)
    st2.visits.push({ ...st.visits[0], id: 'nowa' }) // nowa
    st2.visits[1].duration += 15 // zmieniony czas trwania
    st2.visits[2].status = 'cancelled' // usunięta z planu
    st2.drivers[0].workEnd -= 60 // zmiana godzin Mikołaja
    const p2 = buildProblem(st2).problem
    const pend = pendingChanges(p2, st2.visits, st2.drivers, plan)
    expect(pend.added.sort()).toEqual(['nowa', 'v1'].sort())
    expect(pend.removed).toEqual(['v2'])
    expect(pend.driversChanged).toBe(1)
  })

  it('plan ręczny bez podpisu: nowe = wizyty, których plan nie zna', () => {
    const st = stateWith(2, 5, 3)
    const { problem } = buildProblem(st)
    const plan: Plan = { id: 'p', name: 'x', kind: 'manual', date: st.currentDate, createdAt: 0, updatedAt: 0, assignments: { v0: 'd0', v1: null } }
    expect(pendingChanges(problem, st.visits, st.drivers, plan).added.sort()).toEqual(['v2', 'v3', 'v4'])
  })

  it('kara za zmianę: przy dużej karze stare wizyty zostają u swoich Mikołajów, nowa zostaje przydzielona', () => {
    const p = randomProblem(11, 24, 3)
    const base = solve({ problem: p, lookup: testLookup, candidateArcsOnly: false, mode: 'fast', traffic: false, highs })
    // nowa wizyta w wolnym okienku
    const extra = { ...p.visits[0], id: 'nowa', start: 21 * 60, end: 21 * 60 + 20, duration: 20, label: 'Nowa' }
    const p2 = { ...p, visits: [...p.visits, extra] }
    const inc = solve({ problem: p2, lookup: testLookup, candidateArcsOnly: false, mode: 'fast', traffic: false, highs, previous: base.assignments, changePenaltySec: 3600 })
    const ch = diffAssignments(base.assignments, inc.assignments, ['nowa'], 0)
    // przy karze 60 min za zmianę żadna z dotychczasowych wizyt nie powinna się przenieść,
    // chyba że to konieczne, by zmieścić nową (wtedy liczba przeniesień jest minimalna)
    expect(ch.moved.filter((m) => m.from !== null).length).toBeLessThanOrEqual(1)
    expect(inc.assignments.nowa).not.toBeNull()
    const ev = evaluatePlan(testLookup, p2, inc.assignments)
    expect(ev.issueCount).toBe(0)
  })

  it('kara 0 = zawsze najkrótsze trasy (ten sam koszt co optymalizacja od zera)', () => {
    const p = randomProblem(5, 18, 3)
    const fresh = solve({ problem: p, lookup: testLookup, candidateArcsOnly: false, mode: 'fast', traffic: false, highs })
    const shuffled = Object.fromEntries(p.visits.map((v, i) => [v.id, p.drivers[i % 3].id]))
    const inc = solve({ problem: p, lookup: testLookup, candidateArcsOnly: false, mode: 'fast', traffic: false, highs, previous: shuffled, changePenaltySec: 0 })
    const cost = (a: Record<string, string | null>) => evaluatePlan(testLookup, p, a).driveSeconds
    expect(inc.meta.unassigned).toBe(fresh.meta.unassigned)
    expect(Math.abs(cost(inc.assignments) - cost(fresh.assignments))).toBeLessThan(1)
  })

  it('160 wizyt i 6 Mikołajów: rozwiązanie spełnia twarde ograniczenia', () => {
    const st = stateWith(6, 160, 2024)
    const { problem } = buildProblem(st)
    const out = solve({ problem, lookup: testLookup, candidateArcsOnly: false, mode: 'balanced', traffic: false, highs, timeLimitSec: 20 })
    const ev = evaluatePlan(testLookup, problem, out.assignments)
    expect(ev.issueCount).toBe(0)
    expect(out.meta.assigned).toBeGreaterThan(30)
  }, 60_000)

  it('stare zapisane dane bez nowych ustawień dostają wartości domyślne', () => {
    const st = hydrate({ ...emptyState(), settings: { bufferMinutes: 5 } })
    expect(st.settings.autoReoptimize).toBe(true)
    expect(st.settings.changePenaltyMin).toBe(3)
  })
})

describe('domyślny czas wizyty', () => {
  it('nowe dane: 20 min; stare zapisane 30 min zmienia się raz na 20, potem zostaje wybór użytkownika', () => {
    expect(emptyState().settings.defaultDuration).toBe(20)
    const migrated = hydrate({ ...emptyState(), settings: { defaultDuration: 30 } })
    expect(migrated.settings.defaultDuration).toBe(20)
    const userChoice = hydrate({ ...emptyState(), settings: { ...migrated.settings, defaultDuration: 30 } })
    expect(userChoice.settings.defaultDuration).toBe(30)
  })
})

describe('tryb optymalizacji', () => {
  it('domyślnie „najwięcej wizyt, najmniej jazdy”; stary tryb zrównoważony zmienia się raz', () => {
    expect(emptyState().settings.defaultMode).toBe('quality')
    expect(hydrate({ ...emptyState(), settings: { defaultMode: 'balanced', settingsRev: 2 } }).settings.defaultMode).toBe('quality')
    expect(hydrate({ ...emptyState(), settings: { defaultMode: 'balanced', settingsRev: 3 } }).settings.defaultMode).toBe('balanced')
  })
})

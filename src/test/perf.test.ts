import { it, expect } from 'vitest'
import loadHighs from 'highs'
import { solve, type HighsLike } from '../lib/optimizer/solve'
import { evaluatePlan } from '../lib/routing/problem'
import { randomProblem, testLookup } from './helpers'

it('200 wizyt / 6 kierowców – rozwiązanie w limicie czasu, bez naruszeń', async () => {
  const highs = (await loadHighs()) as unknown as HighsLike
  const p = randomProblem(123, 200, 6)
  p.visits.forEach((v, i) => { v.start = 14 * 60 + 30 + (i % 30) * 15; v.end = v.start + v.duration })
  const t = Date.now()
  const out = solve({ problem: p, lookup: testLookup, candidateArcsOnly: false, mode: 'balanced', traffic: false, highs, timeLimitSec: 20 })
  const ev = evaluatePlan(testLookup, p, out.assignments)
  console.log('czas', Date.now() - t, 'ms', out.meta)
  expect(ev.issueCount).toBe(0)
}, 120000)

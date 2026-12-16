import { describe, expect, it } from 'vitest'
import { arcReason, evaluateRoute, padMin, type PDriver, type PVisit } from '../lib/routing/problem'
import { daySegments, statusAt } from '../lib/whereabouts'
import { fmtTime } from '../lib/time'
import type { Lookup } from '../lib/routing/travel'

// stały przejazd 20 min między dowolnymi różnymi punktami
const lookup20: Lookup = (a, b) => (a.lat === b.lat && a.lng === b.lng ? { seconds: 0, meters: 0, traffic: false, provider: 'osm', fetchedAt: 0 } : { seconds: 1200, meters: 10000, traffic: false, provider: 'osm', fetchedAt: 0 })
const HOME = { lat: 52.2, lng: 21 }
const P1 = { lat: 52.21, lng: 21 }
const P2 = { lat: 52.22, lng: 21 }
const d: PDriver = { id: 'd', name: 'Mikołaj A', depot: HOME, workStart: 15 * 60, workEnd: 21 * 60, breaks: [{ start: 17 * 60 + 30, end: 17 * 60 + 45 }] }
const a: PVisit = { id: 'a', loc: P1, start: 16 * 60, end: 16 * 60 + 30, duration: 30, label: 'A' }
const b: PVisit = { id: 'b', loc: P2, start: 17 * 60 + 5, end: 17 * 60 + 25, duration: 20, label: 'B' }

describe('zapas na korki', () => {
  it('dolicza procent i stałe minuty do przejazdu', () => {
    expect(padMin(1200)).toBe(20)
    expect(padMin(1200, { pct: 25, min: 0 })).toBe(25)
    expect(padMin(1200, { pct: 25, min: 3 })).toBe(28)
    expect(padMin(0, { pct: 50, min: 5 })).toBe(0) // ten sam adres – bez zapasu
  })
  it('przejazd, który bez zapasu się mieści, z zapasem już nie', () => {
    // między A (koniec 16:30) a B (17:05) jest 35 min; przejazd 20 + bufor 5 = 25 min
    expect(arcReason(lookup20, d, a, b, 5)).toBeNull()
    const r = arcReason(lookup20, d, a, b, 5, { pct: 50, min: 2 }) // 30 + 2 + 5 = 37 > 35
    expect(r?.code).toBe('travel')
    expect(r?.message).toMatch(/zapasem na korki/)
  })
  it('wyjazd z domu jest wcześniejszy o zapas', () => {
    const plain = evaluateRoute(lookup20, d, [a], 5)
    const slack = evaluateRoute(lookup20, d, [a], 5, { pct: 25, min: 0 })
    expect(plain.leaveHome).toBe(16 * 60 - 25)
    expect(slack.leaveHome).toBe(16 * 60 - 30)
    expect(slack.driveSeconds).toBe(plain.driveSeconds) // statystyki jazdy bez zawyżania
  })
})

describe('gdzie jest Mikołaj', () => {
  const route = evaluateRoute(lookup20, d, [a, b], 5)
  const name = (id: string) => (id === 'a' ? 'Kowalscy' : 'Nowakowie')
  const at = (h: number, m: number) => statusAt(route, d, h * 60 + m, name, fmtTime)

  it('oś dnia: jazda, czekanie, wizyty, powrót', () => {
    const kinds = daySegments(route, d).map((s) => s.kind)
    expect(kinds).toEqual(['drive', 'wait', 'visit', 'drive', 'wait', 'visit', 'drive'])
  })
  it('status o różnych godzinach', () => {
    expect(at(14, 0).kind).toBe('off')
    expect(at(15, 10).kind).toBe('home') // wyjazd 15:35
    expect(at(15, 40)).toMatchObject({ kind: 'drive' })
    expect(at(15, 40).text).toMatch(/Jedzie do: Kowalscy/)
    expect(at(15, 57).kind).toBe('wait')
    expect(at(16, 10).text).toMatch(/U klienta: Kowalscy \(do 16:30\)/)
    expect(at(16, 40).text).toMatch(/Jedzie do: Nowakowie/)
    expect(at(17, 26).text).toMatch(/Wraca do domu/)
    expect(at(18, 30).text).toMatch(/W domu – wrócił/)
  })
})

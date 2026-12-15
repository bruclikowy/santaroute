import { describe, expect, it } from 'vitest'
import { fmtDuration, fmtTime, normalizeDate, parseTime, plural, warsawToRfc3339 } from '../lib/time'
import { checkDraft, draftToVisit, normalizePostal, parseImportFile, toDraft } from '../lib/extract/draft'
import { googleNavLinks, MAX_WAYPOINTS } from '../lib/navlinks'
import { computeSavings } from '../lib/savings'
import { backupJson, parseBackup, visitsToCsv } from '../lib/export/files'
import { evaluatePlan, evaluateRoute } from '../lib/routing/problem'
import { defaultSettings, emptyState, hydrate } from '../lib/store'
import type { Driver, Visit } from '../lib/types'
import { randomProblem, testLookup } from './helpers'

const visit = (over: Partial<Visit> = {}): Visit => ({
  id: 'v1', createdAt: 0, date: '2026-12-22', customerName: 'Anna Nowak', street: 'ul. Puławska 10', postalCode: '02-515', city: 'Warszawa',
  start: 17 * 60, duration: 20, geo: { status: 'none' }, status: 'planned', source: 'manual', ...over,
})

describe('czas', () => {
  it('odczytuje różne zapisy godzin', () => {
    expect(parseTime('17:05')).toBe(1025)
    expect(parseTime('17.05')).toBe(1025)
    expect(parseTime('1705')).toBe(1025)
    expect(parseTime('9')).toBe(540)
    expect(parseTime('24:00')).toBeNull()
    expect(parseTime('ok. 17')).toBeNull()
    expect(fmtTime(545)).toBe('09:05')
  })
  it('formatuje czasy i odmienia po polsku', () => {
    expect(fmtDuration(135)).toBe('2 godz. 15 min')
    expect(fmtDuration(-20)).toBe('−20 min')
    expect(plural(1, 'wizyta', 'wizyty', 'wizyt')).toBe('1 wizyta')
    expect(plural(3, 'wizyta', 'wizyty', 'wizyt')).toBe('3 wizyty')
    expect(plural(12, 'wizyta', 'wizyty', 'wizyt')).toBe('12 wizyt')
    expect(plural(22, 'wizyta', 'wizyty', 'wizyt')).toBe('22 wizyty')
  })
  it('normalizuje daty i strefę czasową Warszawy (zima = UTC+1)', () => {
    expect(normalizeDate('22.12.2026', 2026)).toBe('2026-12-22')
    expect(normalizeDate('22.12', 2026)).toBe('2026-12-22')
    expect(normalizeDate('31.02.2026', 2026)).toBeNull()
    expect(warsawToRfc3339('2026-12-22', 17 * 60)).toBe('2026-12-22T16:00:00.000Z')
  })
})

describe('import i sprawdzanie wizyt', () => {
  it('nie wymyśla brakujących danych i oznacza je do sprawdzenia', () => {
    const d = toDraft({ customerName: 'Jan', street: 'ul. Wolska 5', city: 'Warszawa', date: '2026-12-22', start: null }, '2026-12-22', 15, 0)
    expect(d.start).toBe('')
    expect(d.uncertain).toContain('duration')
    const c = checkDraft(d, [], [d])
    expect(c.errors.some((e) => e.field === 'start')).toBe(true)
  })
  it('normalizuje kod pocztowy i liczy czas z godziny końca', () => {
    expect(normalizePostal('02515')).toBe('02-515')
    const d = toDraft({ street: 'ul. A 1', city: 'X', start: '17:00', end: '17:30', date: '22.12.2026' }, '2026-12-01', 15, 0)
    expect(d.duration).toBe('30')
    expect(d.date).toBe('2026-12-22')
    expect(d.uncertain).not.toContain('duration')
  })
  it('wykrywa duplikat istniejącej wizyty i duplikat w partii', () => {
    const existing = [visit()]
    const a = toDraft({ customerName: 'ANNA NOWAK', street: 'Puławska 10', city: 'Warszawa', date: '2026-12-22', start: '17:00', durationMinutes: 20 }, '2026-12-22', 15, 0)
    expect(checkDraft(a, existing, [a]).duplicateOf?.kind).toBe('existing')
    const b1 = toDraft({ customerName: 'Ola', street: 'ul. Długa 3', city: 'Warszawa', date: '2026-12-22', start: '18:00' }, '2026-12-22', 15, 0)
    const b2 = { ...b1, key: 'x' }
    expect(checkDraft(b2, [], [b1, b2]).duplicateOf?.kind).toBe('batch')
    expect(checkDraft(b1, [], [b1, b2]).duplicateOf).toBeUndefined()
  })
  it('zamienia poprawny szkic w wizytę bez zmiany godziny', () => {
    const d = toDraft({ customerName: 'Ola', street: 'ul. Długa 3', postalCode: '00-001', city: 'Warszawa', date: '2026-12-22', start: '18:15', durationMinutes: 25 }, '2026-12-22', 15, 0)
    const v = draftToVisit(d)
    expect(v.start).toBe(18 * 60 + 15)
    expect(v.duration).toBe(25)
    expect(v.geo.status).toBe('none')
  })
  it('czyta CSV z polskimi nagłówkami i JSON', () => {
    const csv = 'Klient;Ulica;Kod pocztowy;Miasto;Telefon;Data;Godzina;Czas trwania;Uwagi\n"Kowalski; Jan";ul. Prosta 2;00-850;Warszawa;600100200;22.12.2026;17:30;20;"Pies, uwaga"'
    const rows = parseImportFile(csv)
    expect(rows).toHaveLength(1)
    expect(rows[0].customerName).toBe('Kowalski; Jan')
    expect(rows[0].start).toBe('17:30')
    expect(parseImportFile(JSON.stringify({ visits: [{ street: 'a' }, { street: 'b' }] }))).toHaveLength(2)
  })
})

describe('linki nawigacji', () => {
  const pts = (n: number) => Array.from({ length: n }, (_, i) => ({ lat: 52 + i / 100, lng: 21 }))
  it('dzieli długą trasę na odcinki z limitem punktów pośrednich', () => {
    expect(googleNavLinks(pts(1))).toHaveLength(0)
    expect(googleNavLinks(pts(MAX_WAYPOINTS + 2))).toHaveLength(1)
    const links = googleNavLinks(pts(25))
    expect(links.length).toBe(3)
    for (const l of links) {
      const wp = new URL(l.url).searchParams.get('waypoints')
      expect(wp ? wp.split('|').length : 0).toBeLessThanOrEqual(MAX_WAYPOINTS)
    }
    // odcinki łączą się: koniec jednego = początek następnego
    expect(links[1].from).toBe(links[0].to)
    expect(links[links.length - 1].to).toBe(24)
  })
})

describe('ocena tras i oszczędności', () => {
  const p = randomProblem(3, 12, 2)
  const allTo = (id: string) => Object.fromEntries(p.visits.map((v) => [v.id, id]))

  it('trasa zaczyna i kończy się w domu Mikołaja', () => {
    const r = evaluateRoute(testLookup, p.drivers[0], p.visits.slice(0, 2), 5)
    expect(r.legs.length).toBe(3)
    expect(r.legs[0].fromId).toBe('depot')
    expect(r.legs[r.legs.length - 1].toId).toBe('depot')
  })

  it('nie podaje paliwa ani pieniędzy bez danych', () => {
    const a = evaluatePlan(testLookup, p, allTo('d0'))
    const b = evaluatePlan(testLookup, p, allTo('d1'))
    const drivers = p.drivers.map((d) => ({ id: d.id }) as Driver)
    const s1 = computeSavings(a, b, drivers, { ...defaultSettings() })
    expect(s1.liters).toBeNull()
    expect(s1.money).toBeNull()
    expect(s1.fuelUnavailableReason).toBeTruthy()
    const s2 = computeSavings(a, b, drivers, { ...defaultSettings(), defaultConsumption: 8 })
    expect(s2.liters).not.toBeNull()
    expect(s2.money).toBeNull()
    const s3 = computeSavings(a, b, drivers, { ...defaultSettings(), defaultConsumption: 8, fuelPrice: 6.5 })
    expect(s3.money).toBeCloseTo(s3.liters! * 6.5)
    expect(s3.meters).toBe(a.meters - b.meters)
  })
})

describe('eksport', () => {
  it('CSV ma BOM, separator ; i poprawnie cytuje pola', () => {
    const csv = visitsToCsv([visit({ customerNotes: 'Uwaga; "pies"' })], [{ id: 'd1', name: 'Mikołaj A' } as Driver], { v1: 'd1' })
    expect(csv.charCodeAt(0)).toBe(0xfeff)
    const line = csv.split('\r\n')[1]
    expect(line).toContain('Mikołaj A')
    expect(line).toContain('"Uwaga; ""pies"""')
  })
  it('kopia zapasowa zawiera dane i odrzuca obce pliki', () => {
    const st = { ...emptyState(), visits: [visit()] }
    expect(parseBackup(backupJson(st)).visits).toHaveLength(1)
    expect(() => parseBackup('{"a":1}')).toThrow()
  })

  it('stare zapisane klucze API są usuwane przy wczytaniu', () => {
    const old = { ...emptyState(), settings: { ...defaultSettings(), provider: 'google', googleApiKey: 'X', claudeApiKey: 'Y' } }
    const st = hydrate(old)
    expect(st.settings.provider).toBe('osm')
    expect(JSON.stringify(st)).not.toContain('ApiKey')
  })
})

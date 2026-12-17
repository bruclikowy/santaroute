// Linki Mikołajów: harmonogram zawiera tylko jego wizyty, a szyfrogramu nie da się odczytać bez klucza z linku.
import { describe, expect, it } from 'vitest'
import { buildSchedule } from '../lib/driverLinks'
import { decryptSchedule, encryptSchedule, newScheduleLink, parseScheduleHash } from '../lib/scheduleCrypto'
import { emptyState } from '../lib/store'
import type { AppState, Driver, Visit } from '../lib/types'

const driver = (id: string, name: string): Driver => ({ id, name, address: 'x', geo: { status: 'none' }, workStart: 840, workEnd: 1320, breaks: [], active: true, color: '#000' })
const visit = (id: string, p: Partial<Visit> = {}): Visit => ({
  id,
  date: '2026-12-24',
  customerName: `Klient ${id}`,
  street: `Ulica ${id} 1`,
  postalCode: '00-001',
  city: 'Warszawa',
  phone: '600100200',
  start: 1000,
  duration: 20,
  customerNotes: 'dzieci: 2 · O dzieciach: Zuzia',
  internalNotes: 'tylko dla koordynatora',
  geo: { status: 'ok', location: { lat: 52.2, lng: 21 } },
  status: 'planned',
  createdAt: 0,
  ...p,
})

function state(): AppState {
  const s = emptyState()
  return {
    ...s,
    currentDate: '2026-12-24',
    drivers: [driver('d1', 'Mikołaj Jan'), driver('d2', 'Mikołaj Piotr')],
    visits: [
      visit('a', { start: 1100 }),
      visit('b', { start: 1000 }),
      visit('c'),
      visit('x', { status: 'cancelled' }),
      visit('y', { date: '2026-12-23' }),
      visit('z', { lockedDriverId: 'd1' }),
    ],
    plans: [{ id: 'p', name: 'Plan', kind: 'optimized', date: '2026-12-24', createdAt: 0, updatedAt: 0, assignments: { a: 'd1', b: 'd1', c: 'd2', x: 'd1', y: 'd1' } }],
    activePlanId: 'p',
  }
}

describe('harmonogram Mikołaja', () => {
  it('zawiera wyłącznie jego wizyty z dnia planu, posortowane, bez anulowanych', () => {
    const d = buildSchedule(state(), 'd1')!
    expect(d.driverName).toBe('Mikołaj Jan')
    expect(d.date).toBe('2026-12-24')
    // z = przypisana na sztywno, jeszcze nie w planie
    expect(d.visits.map((v) => v.customerName)).toEqual(['Klient b', 'Klient z', 'Klient a'])
    expect(d.visits[0]).toMatchObject({ start: 1000, end: 1020, phone: '600100200', street: 'Ulica b 1', lat: 52.2, notes: 'dzieci: 2 · O dzieciach: Zuzia' })
    expect(JSON.stringify(d)).not.toContain('tylko dla koordynatora')
    expect(buildSchedule(state(), 'd2')!.visits.map((v) => v.customerName)).toEqual(['Klient c'])
  })

  it('bez planu – tylko wizyty przypisane na sztywno', () => {
    const s = { ...state(), plans: [], activePlanId: null }
    expect(buildSchedule(s, 'd1')!.visits.map((v) => v.customerName)).toEqual(['Klient z'])
    expect(buildSchedule(s, 'd2')!.visits).toEqual([])
  })

  it('szyfrowanie: odczyt tylko z właściwym kluczem i identyfikatorem', async () => {
    const link = newScheduleLink()
    expect(parseScheduleHash(`#${link.id}.${link.key}`)).toEqual(link)
    expect(parseScheduleHash('#abc')).toBeNull()
    const data = buildSchedule(state(), 'd1')!
    const enc = await encryptSchedule(link, data)
    expect(enc.ct).not.toContain('Klient')
    expect(await decryptSchedule(link, enc.iv, enc.ct)).toEqual(data)
    const other = newScheduleLink()
    await expect(decryptSchedule({ ...link, key: other.key }, enc.iv, enc.ct)).rejects.toThrow()
    await expect(decryptSchedule({ ...link, id: other.id }, enc.iv, enc.ct)).rejects.toThrow()
  })
})

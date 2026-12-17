// Zamówienia online -> wizyty: do tras trafia wyłącznie zatwierdzona wersja zamówienia.
import { describe, expect, it } from 'vitest'
import { applyOrders, effectiveData, validApiUrl, visitFromOrder, type OnlineOrder, type OnlineOrderData } from '../lib/online'
import { emptyState } from '../lib/store'

const data = (p: Partial<OnlineOrderData> = {}): OnlineOrderData => ({
  date: '2026-12-24',
  timeType: 'PERIOD',
  start: '17:00',
  end: '17:40',
  duration: 20,
  street: 'Testowa',
  house: '1',
  flat: '2',
  city: 'Warszawa',
  zip: '00-001',
  district: 'Śródmieście',
  lat: 52.23,
  lng: 21.01,
  language: 'DOMESTIC',
  snowflake: false,
  title: 'Pani',
  firstName: 'Anna',
  lastName: 'Testowa',
  phone: '600100200',
  email: 'test@example.com',
  details: { childrenCount: 2, childrenInfo: 'Zuzia (6 lat)' },
  ...p,
})

const order = (p: Partial<OnlineOrder> = {}): OnlineOrder => ({
  id: '11111111-1111-4111-8111-111111111111',
  number: 'MK-TEST01',
  status: 'pending',
  needsReview: false,
  revision: 1,
  data: data(),
  approvedData: null,
  approvedRevision: null,
  price: 399,
  zone: 'ZONE01',
  plannedStart: null,
  coordinatorMessage: null,
  createdAt: 1,
  updatedAt: 1,
  history: [],
  ...p,
})

describe('zamówienia online', () => {
  it('oczekujące zamówienie nie trafia do wizyt', () => {
    const s = emptyState()
    const r = applyOrders(s, [order()])
    expect(r.state).toBe(s)
    expect(r.added).toBe(0)
  })

  it('zatwierdzone zamówienie tworzy wizytę o godzinie wybranej przez koordynatora', () => {
    const o = order({ status: 'approved', revision: 2, approvedRevision: 2, approvedData: data(), plannedStart: '17:20' })
    const r = applyOrders(emptyState(), [o])
    expect(r.added).toBe(1)
    const v = r.state.visits[0]
    expect(v.start).toBe(17 * 60 + 20)
    expect(v.duration).toBe(20)
    expect(v.street).toBe('Testowa 1/2')
    expect(v.customerName).toBe('Anna Testowa')
    expect(v.geo.location).toEqual({ lat: 52.23, lng: 21.01 })
    expect(v.geo.confirmedByUser).toBe(true)
    expect(v.online).toMatchObject({ orderId: o.id, number: 'MK-TEST01', approvedRevision: 2 })
    expect(v.customerNotes).toContain('Zuzia (6 lat)')
    // ponowna synchronizacja tego samego – bez zmian
    const again = applyOrders(r.state, [o])
    expect(again.state).toBe(r.state)
  })

  it('zmiana klienta czeka na decyzję – wizyta zostaje wg zatwierdzonej wersji', () => {
    const approved = order({ status: 'approved', revision: 2, approvedRevision: 2, approvedData: data(), plannedStart: '17:20' })
    const s1 = applyOrders(emptyState(), [approved]).state
    const changed = order({ status: 'pending', needsReview: true, revision: 3, approvedRevision: 2, approvedData: data(), data: data({ start: '19:00', end: '19:30', street: 'Inna' }), plannedStart: '17:20' })
    expect(effectiveData(changed)?.street).toBe('Testowa')
    const r = applyOrders(s1, [changed])
    expect(r.state.visits).toHaveLength(1)
    expect(r.state.visits[0].start).toBe(17 * 60 + 20)
    expect(r.state.visits[0].street).toBe('Testowa 1/2')
    expect(r.state.visits[0].online?.needsReview).toBe(true)
    // koordynator przyjmuje zmianę z nową godziną – wizyta się aktualizuje, zachowuje ręcznego Mikołaja
    const withLock = { ...r.state, visits: r.state.visits.map((v) => ({ ...v, lockedDriverId: 'd_1', internalNotes: 'notatka' })) }
    const reApproved = { ...changed, status: 'approved' as const, needsReview: false, revision: 4, approvedRevision: 4, approvedData: changed.data, plannedStart: '19:10' }
    const r2 = applyOrders(withLock, [reApproved])
    const v = r2.state.visits[0]
    expect(r2.updated).toBe(1)
    expect(v.start).toBe(19 * 60 + 10)
    expect(v.street).toBe('Inna 1/2')
    expect(v.online?.needsReview).toBeUndefined()
    expect(v.lockedDriverId).toBe('d_1')
    expect(v.internalNotes).toBe('notatka')
  })

  it('anulowane lub odrzucone zamówienie anuluje wizytę', () => {
    const approved = order({ status: 'approved', revision: 2, approvedRevision: 2, approvedData: data(), plannedStart: '17:00' })
    const s1 = applyOrders(emptyState(), [approved]).state
    const r = applyOrders(s1, [{ ...approved, status: 'cancelled', revision: 3 }])
    expect(r.cancelled).toBe(1)
    expect(r.state.visits[0].status).toBe('cancelled')
    const rejected = applyOrders(emptyState(), [order({ status: 'rejected', revision: 2 })])
    expect(rejected.state.visits).toHaveLength(0)
  })

  it('wizyta z ręcznie zmienioną godziną nie jest nadpisywana bez nowego zatwierdzenia', () => {
    const approved = order({ status: 'approved', revision: 2, approvedRevision: 2, approvedData: data(), plannedStart: '17:00' })
    const s1 = applyOrders(emptyState(), [approved]).state
    const manual = { ...s1, visits: s1.visits.map((v) => ({ ...v, start: 17 * 60 + 30 })) }
    expect(applyOrders(manual, [approved]).state.visits[0].start).toBe(17 * 60 + 30)
  })

  it('godzina gwarantowana bez godziny koordynatora = godzina klienta', () => {
    const o = order({ status: 'approved', revision: 2, approvedRevision: 2, data: data({ timeType: 'ONTIME', start: '18:30', end: undefined }) })
    expect(visitFromOrder(o, o.data).start).toBe(18 * 60 + 30)
  })

  it('adres API tylko https (lokalnie http://localhost)', () => {
    expect(validApiUrl('https://mikolaje.example.workers.dev')).toBeNull()
    expect(validApiUrl('http://localhost:8787')).toBeNull()
    expect(validApiUrl('http://mikolaje.example.com')).not.toBeNull()
    expect(validApiUrl('nie adres')).not.toBeNull()
  })
})

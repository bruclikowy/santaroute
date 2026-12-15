// Oszczędności: różnica między planem oryginalnym a porównywanym.
// Paliwo i pieniądze liczymy WYŁĄCZNIE, gdy podano spalanie i cenę paliwa.
import type { Driver, Settings } from './types'
import type { PlanEval } from './routing/problem'

export type DriverTotals = { driverId: string; meters: number; seconds: number; liters: number | null }

export type Savings = {
  meters: number
  seconds: number
  liters: number | null
  money: number | null
  co2kg: number | null
  fuelUnavailableReason: string | null
  perDriver: { driverId: string; before: DriverTotals; after: DriverTotals }[]
}

export function consumptionFor(d: Driver | undefined, s: Settings): number | null {
  const c = d?.fuelConsumption ?? s.defaultConsumption
  return c != null && c > 0 ? c : null
}

export function totalsFor(ev: PlanEval, drivers: Driver[], s: Settings): DriverTotals[] {
  return ev.routes.map((r) => {
    const c = consumptionFor(drivers.find((d) => d.id === r.driverId), s)
    return { driverId: r.driverId, meters: r.meters, seconds: r.driveSeconds, liters: c == null ? null : (r.meters / 1000) * (c / 100) }
  })
}

export function computeSavings(before: PlanEval, after: PlanEval, drivers: Driver[], s: Settings): Savings {
  const b = totalsFor(before, drivers, s)
  const a = totalsFor(after, drivers, s)
  const ids = [...new Set([...b, ...a].map((x) => x.driverId))]
  const zero = (id: string): DriverTotals => ({ driverId: id, meters: 0, seconds: 0, liters: 0 })
  const perDriver = ids.map((id) => ({ driverId: id, before: b.find((x) => x.driverId === id) ?? zero(id), after: a.find((x) => x.driverId === id) ?? zero(id) }))
  // trasy kierowców, którzy w którymkolwiek planie jeżdżą, muszą mieć spalanie
  const used = perDriver.filter((p) => p.before.meters > 0 || p.after.meters > 0)
  const missingFuel = used.some((p) => p.before.liters == null || p.after.liters == null)
  const liters = missingFuel ? null : used.reduce((acc, p) => acc + (p.before.liters! - p.after.liters!), 0)
  let reason: string | null = null
  if (missingFuel) reason = 'Podaj spalanie pojazdów (Ustawienia lub karta kierowcy), aby policzyć paliwo.'
  else if (s.fuelPrice == null) reason = 'Podaj cenę paliwa w Ustawieniach, aby policzyć oszczędność w złotówkach.'
  return {
    meters: before.meters - after.meters,
    seconds: before.driveSeconds - after.driveSeconds,
    liters,
    money: liters != null && s.fuelPrice != null ? liters * s.fuelPrice : null,
    co2kg: liters != null ? liters * s.co2PerLiter : null,
    fuelUnavailableReason: reason,
    perDriver,
  }
}

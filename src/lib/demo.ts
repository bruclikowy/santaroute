// FIKCYJNE dane demonstracyjne (Warszawa i okolice). Ładowane tylko na wyraźne żądanie
// koordynatora (Ustawienia → Dane demonstracyjne). Klienci są zmyśleni; adresy to ogólnodostępne
// adresy ulic, użyte tylko po to, by geokodowanie i trasy działały na prawdziwej mapie.
import type { Driver, Visit } from './types'

export function demoDrivers(): Omit<Driver, 'id' | 'color'>[] {
  const base = { geo: { status: 'none' as const }, breaks: [], active: true }
  return [
    { ...base, name: 'Mikołaj Adam', address: 'ul. Puławska 145, 02-715 Warszawa', workStart: 14 * 60, workEnd: 22 * 60, fuelConsumption: 7.5 },
    { ...base, name: 'Mikołaj Bartek', address: 'ul. Modlińska 200, 03-119 Warszawa', workStart: 15 * 60, workEnd: 21 * 60 + 30, fuelConsumption: 6.8 },
    { ...base, name: 'Mikołaj Czesław', address: 'al. Jerozolimskie 200, 02-486 Warszawa', workStart: 14 * 60 + 30, workEnd: 22 * 60, fuelConsumption: 8.2, breaks: [{ start: 18 * 60, end: 18 * 60 + 30 }] },
  ]
}

const STREETS: [string, string, string][] = [
  ['ul. Marszałkowska 84', '00-514', 'Warszawa'],
  ['ul. Grójecka 120', '02-367', 'Warszawa'],
  ['ul. Wołoska 12', '02-675', 'Warszawa'],
  ['ul. Targowa 15', '03-728', 'Warszawa'],
  ['ul. Kondratowicza 20', '03-242', 'Warszawa'],
  ['ul. Górczewska 124', '01-460', 'Warszawa'],
  ['ul. Sobieskiego 100', '00-764', 'Warszawa'],
  ['ul. Ostrobramska 75', '04-175', 'Warszawa'],
  ['ul. Słowackiego 15', '01-627', 'Warszawa'],
  ['ul. Bełska 2', '02-638', 'Warszawa'],
  ['ul. Łukowska 1', '04-133', 'Warszawa'],
  ['ul. Kasprowicza 60', '01-871', 'Warszawa'],
  ['ul. Popularna 10', '02-473', 'Warszawa'],
  ['ul. Klaudyny 32', '01-684', 'Warszawa'],
  ['ul. Dzika 4', '00-194', 'Warszawa'],
  ['ul. Mehoffera 70', '03-131', 'Warszawa'],
  ['ul. Rodziny Hiszpańskich 8', '02-685', 'Warszawa'],
  ['ul. Zamieniecka 60', '04-158', 'Warszawa'],
  ['ul. Warszawska 30', '05-500', 'Piaseczno'],
  ['ul. Wileńska 7', '05-120', 'Legionowo'],
  ['ul. Bohaterów Warszawy 1', '05-800', 'Pruszków'],
  ['al. Krakowska 40', '05-090', 'Raszyn'],
]
const NAMES = ['Kowalscy', 'Nowakowie', 'Wiśniewscy', 'Wójcikowie', 'Kamińscy', 'Lewandowscy', 'Zielińscy', 'Szymańscy', 'Woźniakowie', 'Dąbrowscy', 'Kozłowscy', 'Jankowscy', 'Mazurowie', 'Krawczykowie', 'Piotrowscy', 'Grabowscy', 'Pawłowscy', 'Michalscy', 'Królowie', 'Wieczorkowie', 'Jabłońscy', 'Majewscy']
const TIMES = [15 * 60, 15 * 60 + 30, 16 * 60, 16 * 60, 16 * 60 + 30, 17 * 60, 17 * 60, 17 * 60 + 15, 17 * 60 + 30, 18 * 60, 18 * 60, 18 * 60 + 30, 18 * 60 + 45, 19 * 60, 19 * 60, 19 * 60 + 30, 19 * 60 + 30, 20 * 60, 20 * 60, 20 * 60 + 15, 20 * 60 + 30, 21 * 60]
const DUR = [15, 20, 30, 15, 30, 20, 15, 30, 20, 30, 15, 20, 30, 15, 20, 30, 15, 20, 30, 15, 20, 15]

export function demoVisits(date: string): Omit<Visit, 'id' | 'createdAt'>[] {
  return STREETS.map(([street, postal, city], i) => ({
    date,
    customerName: `Rodzina ${NAMES[i]} (demo)`,
    street,
    postalCode: postal,
    city,
    phone: `600 100 ${String(100 + i).padStart(3, '0')}`,
    start: TIMES[i],
    duration: DUR[i],
    customerNotes: i % 4 === 0 ? 'Dzieci: Ola (5 l.) i Staś (7 l.). Prezenty w garażu.' : undefined,
    geo: { status: 'none' },
    status: 'planned',
    source: 'manual',
  }))
}

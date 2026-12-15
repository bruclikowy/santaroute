// Generator FIKCYJNYCH danych testowych: losowi Mikołajowie i wizyty w Warszawie i okolicach.
// Tylko do testów aplikacji (Ustawienia → Dane testowe). Klienci są zmyśleni, a punkty na mapie
// losowane w obrębie dzielnic/miejscowości – adres tekstowy jest tylko orientacyjny, dlatego
// takie wizyty są oznaczone „(test)” i nie wymagają sprawdzania adresu.
import type { Driver, Geo, Visit } from './types'

type Area = { name: string; city: string; postal: string; lat: number; lng: number; r: number; w: number; streets: string[] }

// r – promień losowania w km, w – waga (jak często wypada)
const AREAS: Area[] = [
  { name: 'Śródmieście', city: 'Warszawa', postal: '00-', lat: 52.2297, lng: 21.0122, r: 1.6, w: 6, streets: ['Marszałkowska', 'Hoża', 'Wilcza', 'Nowy Świat', 'Mokotowska', 'Emilii Plater'] },
  { name: 'Mokotów', city: 'Warszawa', postal: '02-', lat: 52.1935, lng: 21.0185, r: 2.6, w: 8, streets: ['Puławska', 'Racławicka', 'Odyńca', 'Woronicza', 'Rakowiecka', 'Madalińskiego'] },
  { name: 'Ursynów', city: 'Warszawa', postal: '02-', lat: 52.1456, lng: 21.0456, r: 2.6, w: 7, streets: ['KEN', 'Rosoła', 'Belgradzka', 'Lanciego', 'Dereniowa', 'Wąwozowa'] },
  { name: 'Wola', city: 'Warszawa', postal: '01-', lat: 52.2336, lng: 20.9662, r: 2.0, w: 7, streets: ['Górczewska', 'Wolska', 'Leszno', 'Płocka', 'Redutowa', 'Młynarska'] },
  { name: 'Bemowo', city: 'Warszawa', postal: '01-', lat: 52.2546, lng: 20.9107, r: 2.0, w: 5, streets: ['Powstańców Śląskich', 'Górczewska', 'Lazurowa', 'Pirenejska', 'Szobera'] },
  { name: 'Bielany', city: 'Warszawa', postal: '01-', lat: 52.2865, lng: 20.9455, r: 2.2, w: 5, streets: ['Kasprowicza', 'Żeromskiego', 'Broniewskiego', 'Conrada', 'Wólczyńska'] },
  { name: 'Żoliborz', city: 'Warszawa', postal: '01-', lat: 52.2685, lng: 20.9845, r: 1.4, w: 4, streets: ['Słowackiego', 'Mickiewicza', 'Krasińskiego', 'Popiełuszki'] },
  { name: 'Praga-Południe', city: 'Warszawa', postal: '04-', lat: 52.2395, lng: 21.0815, r: 2.2, w: 6, streets: ['Grochowska', 'Ostrobramska', 'Waszyngtona', 'Fieldorfa', 'Męczenników Pawiaka'] },
  { name: 'Praga-Północ', city: 'Warszawa', postal: '03-', lat: 52.2560, lng: 21.0360, r: 1.2, w: 3, streets: ['Targowa', 'Ząbkowska', 'Stalowa', 'Jagiellońska'] },
  { name: 'Targówek', city: 'Warszawa', postal: '03-', lat: 52.2860, lng: 21.0510, r: 2.0, w: 5, streets: ['Kondratowicza', 'Radzymińska', 'Św. Wincentego', 'Bartnicza'] },
  { name: 'Białołęka', city: 'Warszawa', postal: '03-', lat: 52.3230, lng: 20.9780, r: 3.0, w: 5, streets: ['Modlińska', 'Głębocka', 'Ostródzka', 'Mehoffera', 'Książkowa'] },
  { name: 'Ochota', city: 'Warszawa', postal: '02-', lat: 52.2120, lng: 20.9750, r: 1.6, w: 4, streets: ['Grójecka', 'Banacha', 'Racławicka', 'Białobrzeska'] },
  { name: 'Ursus', city: 'Warszawa', postal: '02-', lat: 52.1950, lng: 20.8850, r: 1.8, w: 3, streets: ['Dzieci Warszawy', 'Sosnkowskiego', 'Bohaterów Warszawy'] },
  { name: 'Wilanów', city: 'Warszawa', postal: '02-', lat: 52.1620, lng: 21.0880, r: 2.0, w: 4, streets: ['Branickiego', 'Sarmacka', 'Klimczaka', 'Przyczółkowa'] },
  { name: 'Wawer', city: 'Warszawa', postal: '04-', lat: 52.1960, lng: 21.1700, r: 3.0, w: 4, streets: ['Patriotów', 'Wał Miedzeszyński', 'Króla Maciusia', 'Lucerny'] },
  { name: 'Wesoła', city: 'Warszawa', postal: '05-', lat: 52.2410, lng: 21.2210, r: 2.0, w: 2, streets: ['1 Praskiego Pułku', 'Jana Pawła II', 'Armii Krajowej'] },
  // okolice Warszawy
  { name: 'Piaseczno', city: 'Piaseczno', postal: '05-500', lat: 52.0740, lng: 21.0250, r: 2.2, w: 3, streets: ['Warszawska', 'Puławska', 'Kościuszki', 'Sienkiewicza'] },
  { name: 'Pruszków', city: 'Pruszków', postal: '05-800', lat: 52.1700, lng: 20.8120, r: 2.0, w: 3, streets: ['Bohaterów Warszawy', 'Kraszewskiego', 'Ołówkowa', 'Lipowa'] },
  { name: 'Legionowo', city: 'Legionowo', postal: '05-120', lat: 52.4010, lng: 20.9260, r: 2.0, w: 2, streets: ['Wileńska', 'Sowińskiego', 'Piłsudskiego', 'Jagiellońska'] },
  { name: 'Marki', city: 'Marki', postal: '05-270', lat: 52.3250, lng: 21.1060, r: 1.8, w: 2, streets: ['Piłsudskiego', 'Lisa-Kuli', 'Okólna', 'Fabryczna'] },
  { name: 'Ząbki', city: 'Ząbki', postal: '05-091', lat: 52.2930, lng: 21.1080, r: 1.4, w: 2, streets: ['Piłsudskiego', 'Szwoleżerów', 'Batorego'] },
  { name: 'Łomianki', city: 'Łomianki', postal: '05-092', lat: 52.3340, lng: 20.8860, r: 1.8, w: 2, streets: ['Warszawska', 'Kolejowa', 'Wiejska', 'Brzozowa'] },
  { name: 'Józefów', city: 'Józefów', postal: '05-420', lat: 52.1370, lng: 21.2350, r: 1.8, w: 2, streets: ['Piłsudskiego', 'Granicza', 'Nadwiślańska'] },
  { name: 'Konstancin-Jeziorna', city: 'Konstancin-Jeziorna', postal: '05-520', lat: 52.0870, lng: 21.1180, r: 2.0, w: 2, streets: ['Warszawska', 'Pułaskiego', 'Mirkowska'] },
  { name: 'Raszyn', city: 'Raszyn', postal: '05-090', lat: 52.1560, lng: 20.9230, r: 1.6, w: 1, streets: ['Al. Krakowska', 'Szkolna', 'Polna'] },
  { name: 'Grodzisk Mazowiecki', city: 'Grodzisk Mazowiecki', postal: '05-825', lat: 52.1090, lng: 20.6280, r: 2.0, w: 1, streets: ['Kościuszki', 'Żyrardowska', 'Sienkiewicza'] },
  { name: 'Otwock', city: 'Otwock', postal: '05-400', lat: 52.1050, lng: 21.2610, r: 2.0, w: 1, streets: ['Armii Krajowej', 'Karczewska', 'Andriollego'] },
]

const FIRST = ['Adam', 'Bartek', 'Czesław', 'Darek', 'Edek', 'Franek', 'Grzegorz', 'Henryk', 'Igor', 'Jan', 'Kuba', 'Leszek', 'Marek', 'Norbert', 'Olek', 'Paweł', 'Robert', 'Staś', 'Tomek', 'Wojtek', 'Zbyszek']
const FAMILIES = ['Kowalscy', 'Nowakowie', 'Wiśniewscy', 'Wójcikowie', 'Kamińscy', 'Lewandowscy', 'Zielińscy', 'Szymańscy', 'Woźniakowie', 'Dąbrowscy', 'Kozłowscy', 'Jankowscy', 'Mazurowie', 'Krawczykowie', 'Piotrowscy', 'Grabowscy', 'Pawłowscy', 'Michalscy', 'Królowie', 'Wieczorkowie', 'Jabłońscy', 'Majewscy', 'Olszewscy', 'Stępniowie', 'Malinowscy', 'Górscy', 'Rutkowscy', 'Sikorscy', 'Baranowie', 'Kaczmarkowie']
const NOTES = ['Dzieci: Ola (5 l.) i Staś (7 l.).', 'Prezenty w garażu.', 'Domofon nie działa – zadzwonić.', 'Pies w ogrodzie.', 'Wejście od podwórza.', 'Trójka dzieci, najmłodsze 2 lata.']

export type Rand = () => number

/** Deterministyczny generator (ten sam „numer losowania” = te same dane). */
export function seededRand(seed: number): Rand {
  let s = seed >>> 0 || 1
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

const pick = <T,>(r: Rand, arr: T[]) => arr[Math.floor(r() * arr.length)]
const int = (r: Rand, a: number, b: number) => a + Math.floor(r() * (b - a + 1))

function pickArea(r: Rand): Area {
  const total = AREAS.reduce((a, x) => a + x.w, 0)
  let x = r() * total
  for (const a of AREAS) if ((x -= a.w) < 0) return a
  return AREAS[0]
}

/** Losowy punkt w promieniu r km od środka obszaru (równomiernie w kole). */
function pointIn(r: Rand, a: Area) {
  const ang = r() * 2 * Math.PI
  const dist = Math.sqrt(r()) * a.r
  return { lat: a.lat + (dist / 111.2) * Math.cos(ang), lng: a.lng + (dist / (111.2 * Math.cos((a.lat * Math.PI) / 180))) * Math.sin(ang) }
}

function address(r: Rand, a: Area) {
  const street = pick(r, a.streets)
  const prefix = street.startsWith('Al.') ? '' : 'ul. '
  const postal = a.postal.length === 3 ? `${a.postal}${String(int(r, 1, 999)).padStart(3, '0')}` : a.postal
  return { street: `${prefix}${street} ${int(r, 1, 180)}`, postalCode: postal, city: a.city }
}

function testGeo(r: Rand, a: Area, text: string): Geo {
  const location = pointIn(r, a)
  return { status: 'ok', query: text, location, formatted: `Punkt testowy – ${a.name} (losowy)`, confirmedByUser: true }
}

export function generateDrivers(count: number, r: Rand): Omit<Driver, 'id' | 'color'>[] {
  return Array.from({ length: count }, (_, i) => {
    const a = pickArea(r)
    const ad = address(r, a)
    const workStart = int(r, 26, 32) * 30 // 13:00–16:00
    const workEnd = int(r, 40, 46) * 30 // 20:00–23:00
    const hasBreak = r() < 0.4
    const bStart = int(r, 35, 39) * 30 // 17:30–19:30
    const name = `Mikołaj ${FIRST[i % FIRST.length]}${i >= FIRST.length ? ` ${Math.floor(i / FIRST.length) + 1}` : ''} (test)`
    const full = `${ad.street}, ${ad.postalCode} ${ad.city}`
    return {
      name,
      address: full,
      geo: testGeo(r, a, full),
      workStart,
      workEnd,
      breaks: hasBreak && bStart + 30 <= workEnd ? [{ start: bStart, end: bStart + 30 }] : [],
      active: true,
      fuelConsumption: Math.round((6 + r() * 3) * 10) / 10,
    }
  })
}

// rozkład godzin: najwięcej rezerwacji 16:00–20:00
const HOURS: [number, number][] = [[14, 1], [15, 3], [16, 6], [17, 8], [18, 8], [19, 7], [20, 5], [21, 2]]
const DURATIONS: [number, number][] = [[10, 1], [15, 4], [20, 4], [25, 1], [30, 4], [40, 1], [45, 2], [60, 1]]

function weighted(r: Rand, items: [number, number][]) {
  const total = items.reduce((a, x) => a + x[1], 0)
  let x = r() * total
  for (const [v, w] of items) if ((x -= w) < 0) return v
  return items[0][0]
}

export function generateVisits(count: number, date: string, r: Rand): Omit<Visit, 'id' | 'createdAt'>[] {
  return Array.from({ length: count }, (_, i) => {
    const a = pickArea(r)
    const ad = address(r, a)
    const h = weighted(r, HOURS)
    const start = Math.min(h * 60 + pick(r, [0, 15, 30, 45]), 21 * 60 + 30)
    const duration = weighted(r, DURATIONS)
    const text = `${ad.street}, ${ad.postalCode} ${ad.city}`
    return {
      date,
      customerName: `Rodzina ${pick(r, FAMILIES)} (test ${i + 1})`,
      ...ad,
      phone: `6${int(r, 0, 9)}${int(r, 0, 9)} ${int(r, 100, 999)} ${int(r, 100, 999)}`,
      start,
      duration,
      customerNotes: r() < 0.3 ? pick(r, NOTES) : undefined,
      geo: testGeo(r, a, text),
      status: 'planned',
      source: 'test',
    }
  })
}

export const isTestDriver = (d: Pick<Driver, 'name'>) => d.name.endsWith('(test)')
export const isTestVisit = (v: Pick<Visit, 'source'>) => v.source === 'test'

// Narzędzia czasu. Wszystkie godziny to minuty od północy w strefie Europe/Warsaw.

export const TZ = 'Europe/Warsaw'

/** "17:05" / "17.05" / "1705" / "17" -> 1025. Zwraca null, gdy nie da się odczytać. */
export function parseTime(input: string | undefined | null): number | null {
  if (input == null) return null
  const s = String(input).trim()
  if (!s) return null
  let m = s.match(/^(\d{1,2})[:.h ](\d{2})$/)
  if (!m) m = s.match(/^(\d{2})(\d{2})$/)
  if (!m) {
    const h = s.match(/^(\d{1,2})$/)
    if (h) m = [s, h[1], '00'] as unknown as RegExpMatchArray
  }
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2])
  if (h > 23 || min > 59) return null
  return h * 60 + min
}

export function fmtTime(min: number | null | undefined): string {
  if (min == null || !Number.isFinite(min)) return '—'
  const m = Math.round(min)
  const h = Math.floor(m / 60)
  const mm = ((m % 60) + 60) % 60
  return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}

/** Czas trwania w minutach -> "2 godz. 15 min". */
export function fmtDuration(minutes: number | null | undefined): string {
  if (minutes == null || !Number.isFinite(minutes)) return '—'
  const total = Math.round(minutes)
  const h = Math.floor(Math.abs(total) / 60)
  const m = Math.abs(total) % 60
  const sign = total < 0 ? '−' : ''
  if (h === 0) return `${sign}${m} min`
  if (m === 0) return `${sign}${h} godz.`
  return `${sign}${h} godz. ${m} min`
}

export function fmtKm(meters: number | null | undefined, digits = 1): string {
  if (meters == null || !Number.isFinite(meters)) return '—'
  return `${(meters / 1000).toLocaleString('pl-PL', { minimumFractionDigits: digits, maximumFractionDigits: digits })} km`
}

export function fmtMoney(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '—'
  return v.toLocaleString('pl-PL', { style: 'currency', currency: 'PLN' })
}

/** 'YYYY-MM-DD' -> np. "poniedziałek, 22 grudnia 2026" */
export function fmtDateLong(date: string): string {
  const d = parseDate(date)
  if (!d) return date
  return new Intl.DateTimeFormat('pl-PL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(d)
}

export function fmtDateShort(date: string): string {
  const d = parseDate(date)
  if (!d) return date
  return new Intl.DateTimeFormat('pl-PL', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }).format(d)
}

export function parseDate(s: string | undefined | null): Date | null {
  if (!s) return null
  const m = String(s).trim().match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return null
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))
  if (d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return null
  return d
}

/** Normalizuje datę z różnych zapisów ("22.12.2026", "22.12", "2026-12-22"). */
export function normalizeDate(input: string | undefined | null, fallbackYear: number): string | null {
  if (!input) return null
  const s = String(input).trim()
  if (parseDate(s)) return s
  const m = s.match(/^(\d{1,2})[./-](\d{1,2})(?:[./-](\d{2,4}))?$/)
  if (!m) return null
  let y = m[3] ? Number(m[3]) : fallbackYear
  if (y < 100) y += 2000
  const iso = `${y}-${String(m[2]).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`
  return parseDate(iso) ? iso : null
}

export function todayWarsaw(): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  return parts // en-CA daje YYYY-MM-DD
}

/** Przesunięcie strefy Warszawy (w minutach) dla danej daty/godziny lokalnej. */
export function warsawOffsetMinutes(date: string, minutes: number): number {
  const d = parseDate(date)
  if (!d) return 60
  const guessUtc = d.getTime() + minutes * 60000 - 60 * 60000
  const fmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, timeZoneName: 'shortOffset' })
  const name = fmt.formatToParts(new Date(guessUtc)).find((p) => p.type === 'timeZoneName')?.value ?? 'GMT+1'
  const m = name.match(/GMT([+-]\d{1,2})(?::(\d{2}))?/)
  if (!m) return 60
  const h = Number(m[1])
  return h * 60 + (m[2] ? Math.sign(h) * Number(m[2]) : 0)
}

/** Lokalna data+godzina w Warszawie -> Date (UTC). */
export function warsawToDate(date: string, minutes: number): Date {
  const d = parseDate(date) ?? new Date()
  const off = warsawOffsetMinutes(date, minutes)
  return new Date(d.getTime() + (minutes - off) * 60000)
}

/** Znacznik RFC3339 dla API (np. Routes API departureTime). */
export function warsawToRfc3339(date: string, minutes: number): string {
  return warsawToDate(date, minutes).toISOString()
}

export function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd
}

/** Polska odmiana: plural(4, 'wizyta', 'wizyty', 'wizyt') -> "4 wizyty". */
export function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10
  const mod100 = n % 100
  const w = n === 1 ? one : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14) ? few : many
  return `${n} ${w}`
}

/** Domyślny dzień planu: Wigilia (24 grudnia) bieżącego sezonu. */
export function defaultPlanDate(today = todayWarsaw()): string {
  const year = Number(today.slice(0, 4))
  return today.slice(5) > '12-26' ? `${year + 1}-12-24` : `${year}-12-24`
}

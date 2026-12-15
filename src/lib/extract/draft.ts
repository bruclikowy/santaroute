// Wizyty-kandydaci (z AI lub z pliku) przed zatwierdzeniem przez koordynatora:
// normalizacja, walidacja i wykrywanie duplikatów. Nic nie jest zgadywane – brakujące
// lub niepewne pola są oznaczane do sprawdzenia.
import type { Visit } from '../types'
import { normalizeDate, parseTime, fmtTime } from '../time'

export type FieldName = 'customerName' | 'street' | 'postalCode' | 'city' | 'phone' | 'date' | 'start' | 'end' | 'duration' | 'notes'

/** Surowy rekord – tak jak przychodzi z AI albo z pliku JSON/CSV. */
export type RawBooking = {
  customerName?: string | null
  street?: string | null
  postalCode?: string | null
  city?: string | null
  phone?: string | null
  date?: string | null
  start?: string | null
  end?: string | null
  durationMinutes?: number | string | null
  notes?: string | null
  uncertainFields?: string[] | null
  confidence?: number | null // 0–1, ogólna pewność odczytu
  sourceImage?: string | null
}

export type Draft = {
  key: string
  customerName: string
  street: string
  postalCode: string
  city: string
  phone: string
  date: string
  start: string // "HH:MM"
  duration: string // minuty jako tekst (edytowalne)
  notes: string
  uncertain: FieldName[]
  confidence: number | null
  sourceImage?: string
  include: boolean
}

export type DraftCheck = {
  errors: { field: FieldName | 'general'; message: string }[]
  warnings: { field: FieldName | 'general'; message: string }[]
  duplicateOf?: { kind: 'existing' | 'batch'; label: string }
}

const clean = (s: unknown) => (s == null ? '' : String(s).replace(/\s+/g, ' ').trim())

export function normalizePostal(s: string): string {
  const d = s.replace(/[^\d]/g, '')
  return d.length === 5 ? `${d.slice(0, 2)}-${d.slice(2)}` : s.trim()
}

export function toDraft(r: RawBooking, defaultDate: string, defaultDuration: number, i: number): Draft {
  const uncertain = new Set<FieldName>((r.uncertainFields ?? []).filter(Boolean) as FieldName[])
  const year = Number(defaultDate.slice(0, 4)) || new Date().getFullYear()
  const date = normalizeDate(clean(r.date), year)
  if (clean(r.date) && !date) uncertain.add('date')
  const startMin = parseTime(clean(r.start))
  if (clean(r.start) && startMin == null) uncertain.add('start')
  let duration: number | null = null
  const durRaw = clean(r.durationMinutes)
  if (durRaw && /^\d{1,3}$/.test(durRaw)) duration = Number(durRaw)
  const endMin = parseTime(clean(r.end))
  if (duration == null && startMin != null && endMin != null && endMin > startMin) duration = endMin - startMin
  if (startMin != null && endMin != null && duration != null && endMin - startMin !== duration) uncertain.add('duration')
  return {
    key: `draft-${Date.now()}-${i}`,
    customerName: clean(r.customerName),
    street: clean(r.street),
    postalCode: r.postalCode ? normalizePostal(clean(r.postalCode)) : '',
    city: clean(r.city),
    phone: clean(r.phone),
    date: date ?? (clean(r.date) ? clean(r.date) : defaultDate),
    start: startMin != null ? fmtTime(startMin) : clean(r.start),
    // brak czasu trwania w źródle -> domyślny, ale oznaczony do sprawdzenia
    duration: duration != null ? String(duration) : String(defaultDuration),
    notes: clean(r.notes),
    uncertain: [...uncertain, ...(duration == null ? (['duration'] as FieldName[]) : [])],
    confidence: typeof r.confidence === 'number' ? r.confidence : null,
    sourceImage: r.sourceImage ?? undefined,
    include: true,
  }
}

function normName(s: string) {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ł/g, 'l')
    .replace(/[^a-z0-9]/g, '')
}

export function visitFingerprint(v: { date: string; start: number; street: string; customerName: string }) {
  return { slot: `${v.date}|${v.start}`, street: normName(v.street), name: normName(v.customerName) }
}

function sameBooking(a: ReturnType<typeof visitFingerprint>, b: ReturnType<typeof visitFingerprint>) {
  if (a.slot !== b.slot) return false
  return (!!a.street && a.street === b.street) || (!!a.name && a.name === b.name)
}

export function checkDraft(d: Draft, existing: Visit[], batch: Draft[]): DraftCheck {
  const errors: DraftCheck['errors'] = []
  const warnings: DraftCheck['warnings'] = []
  if (!d.customerName) warnings.push({ field: 'customerName', message: 'Brak nazwy klienta.' })
  if (!d.street) errors.push({ field: 'street', message: 'Brak adresu (ulica i numer).' })
  else if (!/\d/.test(d.street)) warnings.push({ field: 'street', message: 'Adres nie zawiera numeru domu.' })
  if (!d.city) errors.push({ field: 'city', message: 'Brak miejscowości.' })
  if (!d.postalCode) warnings.push({ field: 'postalCode', message: 'Brak kodu pocztowego.' })
  else if (!/^\d{2}-\d{3}$/.test(d.postalCode)) warnings.push({ field: 'postalCode', message: 'Nietypowy kod pocztowy (oczekiwano 00-000).' })
  if (!normalizeDate(d.date, 2000)) errors.push({ field: 'date', message: 'Nieprawidłowa data.' })
  const start = parseTime(d.start)
  if (start == null) errors.push({ field: 'start', message: 'Brak lub nieprawidłowa godzina wizyty.' })
  const dur = Number(d.duration)
  if (!Number.isInteger(dur) || dur <= 0 || dur > 600) errors.push({ field: 'duration', message: 'Nieprawidłowy czas trwania.' })
  if (start != null && Number.isInteger(dur) && start + dur > 24 * 60) errors.push({ field: 'duration', message: 'Wizyta kończy się po północy.' })
  if (start != null && (start < 6 * 60 || start > 23 * 60)) warnings.push({ field: 'start', message: `Nietypowa godzina (${d.start}) – sprawdź.` })
  if (d.phone && d.phone.replace(/\D/g, '').length < 9) warnings.push({ field: 'phone', message: 'Numer telefonu wygląda na niepełny.' })
  for (const f of d.uncertain)
    warnings.push({ field: f, message: f === 'duration' ? 'Czas trwania niepewny lub przyjęty domyślnie – sprawdź.' : 'Odczyt tego pola jest niepewny – sprawdź.' })

  let duplicateOf: DraftCheck['duplicateOf']
  if (start != null) {
    const fp = visitFingerprint({ date: d.date, start, street: d.street, customerName: d.customerName })
    const ex = existing.find((v) => v.status !== 'cancelled' && sameBooking(fp, visitFingerprint(v)))
    if (ex) duplicateOf = { kind: 'existing', label: `${ex.customerName || 'wizyta'} ${fmtTime(ex.start)} (już w systemie)` }
    else {
      const idx = batch.indexOf(d)
      const dup = batch.find((o, i) => i < idx && o.include && parseTime(o.start) === start && sameBooking(fp, visitFingerprint({ date: o.date, start, street: o.street, customerName: o.customerName })))
      if (dup) duplicateOf = { kind: 'batch', label: `${dup.customerName || 'wizyta'} ${dup.start} (powtórzona na screenach)` }
    }
  }
  return { errors, warnings, duplicateOf }
}

export function draftToVisit(d: Draft): Omit<Visit, 'id' | 'createdAt'> {
  return {
    date: normalizeDate(d.date, 2000)!,
    customerName: d.customerName,
    street: d.street,
    postalCode: d.postalCode,
    city: d.city,
    phone: d.phone || undefined,
    start: parseTime(d.start)!,
    duration: Number(d.duration),
    customerNotes: d.notes || undefined,
    geo: { status: 'none' },
    status: 'planned',
    source: d.sourceImage ? 'screenshot' : 'import',
  }
}

// ---------- Import pliku (JSON / CSV) ----------

const CSV_MAP: Record<string, keyof RawBooking> = {
  klient: 'customerName', nazwa: 'customerName', imie: 'customerName', 'imię i nazwisko': 'customerName', name: 'customerName', customername: 'customerName',
  adres: 'street', ulica: 'street', street: 'street',
  kod: 'postalCode', 'kod pocztowy': 'postalCode', postalcode: 'postalCode',
  miasto: 'city', miejscowosc: 'city', miejscowość: 'city', city: 'city',
  telefon: 'phone', tel: 'phone', phone: 'phone',
  data: 'date', date: 'date',
  godzina: 'start', start: 'start', od: 'start',
  koniec: 'end', do: 'end', end: 'end',
  'czas trwania': 'durationMinutes', czas: 'durationMinutes', minuty: 'durationMinutes', durationminutes: 'durationMinutes',
  uwagi: 'notes', notatki: 'notes', notes: 'notes',
}

export function parseCsv(text: string): string[][] {
  const delim = (text.split('\n')[0].match(/;/g)?.length ?? 0) >= (text.split('\n')[0].match(/,/g)?.length ?? 0) ? ';' : ','
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (c === '"') q = false
      else cell += c
    } else if (c === '"') q = true
    else if (c === delim) {
      row.push(cell)
      cell = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(cell)
      if (row.some((x) => x.trim())) rows.push(row)
      row = []
      cell = ''
    } else cell += c
  }
  row.push(cell)
  if (row.some((x) => x.trim())) rows.push(row)
  return rows
}

export function parseImportFile(text: string): RawBooking[] {
  const t = text.replace(/^﻿/, '').trim()
  if (t.startsWith('[') || t.startsWith('{')) {
    const data = JSON.parse(t)
    const arr = Array.isArray(data) ? data : Array.isArray(data.visits) ? data.visits : Array.isArray(data.bookings) ? data.bookings : null
    if (!arr) throw new Error('Plik JSON nie zawiera listy wizyt.')
    return arr as RawBooking[]
  }
  const rows = parseCsv(t)
  if (rows.length < 2) throw new Error('Plik CSV nie zawiera wierszy z wizytami.')
  const header = rows[0].map((h) => CSV_MAP[h.trim().toLowerCase()] ?? null)
  if (!header.some(Boolean)) throw new Error('Nie rozpoznano nagłówków CSV (np. Klient;Adres;Kod pocztowy;Miasto;Data;Godzina;Czas trwania).')
  return rows.slice(1).map((r) => {
    const o: Record<string, string> = {}
    header.forEach((h, i) => {
      if (h && r[i] != null) o[h] = r[i]
    })
    return o as RawBooking
  })
}

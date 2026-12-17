// Harmonogram Mikołaja przekazywany linkiem – format i szyfrowanie (AES-GCM 256).
// KOPIA pliku mikolaje-web/shared/schedule.ts – zmieniaj oba naraz. Klucz jest tylko w linku po „#”,
// więc serwer przechowuje wyłącznie szyfrogram.

export type ScheduleVisit = {
  /** Minuty od północy. */
  start: number
  end: number
  customerName: string
  /** Ulica z numerem domu / mieszkania. */
  street: string
  postalCode?: string
  city: string
  phone?: string
  lat?: number
  lng?: number
  /** Uwagi z zamówienia (dla zamówień online: części rozdzielone „ · ”). */
  notes?: string
  /** Uwagi koordynatora do wizyty. */
  coordinatorNotes?: string
  orderNumber?: string
  completed?: boolean
}

export type DriverSchedule = {
  v: 1
  driverName: string
  /** YYYY-MM-DD */
  date: string
  /** Kiedy SantaRoute przygotowało tę wersję (ms). */
  generatedAt: number
  visits: ScheduleVisit[]
}

export type ScheduleLink = { id: string; key: string }

const LINK_RE = /^([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/

/** Część linku po „#”: `<id>.<klucz>`. */
export function parseScheduleHash(hash: string): ScheduleLink | null {
  const m = LINK_RE.exec(hash.replace(/^#/, '').trim())
  return m ? { id: m[1], key: m[2] } : null
}

export function b64urlEncode(bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function b64urlDecode(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4))
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

async function aesKey(key: string, usage: 'encrypt' | 'decrypt') {
  return crypto.subtle.importKey('raw', b64urlDecode(key), 'AES-GCM', false, [usage])
}

export async function encryptSchedule(link: ScheduleLink, data: DriverSchedule): Promise<{ id: string; iv: string; ct: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(link.id) },
    await aesKey(link.key, 'encrypt'),
    new TextEncoder().encode(JSON.stringify(data)),
  )
  return { id: link.id, iv: b64urlEncode(iv), ct: b64urlEncode(new Uint8Array(ct)) }
}

export async function decryptSchedule(link: ScheduleLink, iv: string, ct: string): Promise<DriverSchedule> {
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: b64urlDecode(iv), additionalData: new TextEncoder().encode(link.id) },
    await aesKey(link.key, 'decrypt'),
    b64urlDecode(ct),
  )
  const d = JSON.parse(new TextDecoder().decode(plain)) as DriverSchedule
  if (d?.v !== 1 || !Array.isArray(d.visits)) throw new Error('Nieznany format harmonogramu.')
  return d
}

export function newScheduleLink(): ScheduleLink {
  return { id: b64urlEncode(crypto.getRandomValues(new Uint8Array(16))), key: b64urlEncode(crypto.getRandomValues(new Uint8Array(32))) }
}

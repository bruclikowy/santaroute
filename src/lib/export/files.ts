// Eksport: CSV (Excel), kopia zapasowa JSON, obrazy PNG i PDF harmonogramów.
import { toPng } from 'html-to-image'
import { jsPDF } from 'jspdf'
import type { AppState, Visit, Driver } from '../types'
import { fmtTime } from '../time'
import type { RouteEval } from '../routing/problem'
import { googleNavLinks } from '../navlinks'

export function download(filename: string, data: Blob | string, mime = 'text/plain') {
  const blob = typeof data === 'string' ? new Blob([data], { type: mime }) : data
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

function csvCell(v: unknown): string {
  const s = v == null ? '' : String(v)
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** CSV z separatorem „;” i BOM – poprawnie otwiera się w polskim Excelu. */
export function visitsToCsv(visits: Visit[], drivers: Driver[], assignments: Record<string, string | null>): string {
  const header = ['Data', 'Godzina od', 'Godzina do', 'Czas trwania (min)', 'Klient', 'Ulica', 'Kod pocztowy', 'Miasto', 'Telefon', 'Kierowca', 'Status', 'Uwagi klienta', 'Uwagi wewnętrzne']
  const status = { planned: 'zaplanowana', completed: 'zrealizowana', cancelled: 'anulowana' }
  const rows = [...visits]
    .sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start)
    .map((v) => [
      v.date, fmtTime(v.start), fmtTime(v.start + v.duration), v.duration, v.customerName, v.street, v.postalCode, v.city, v.phone ?? '',
      drivers.find((d) => d.id === assignments[v.id])?.name ?? '', status[v.status], v.customerNotes ?? '', v.internalNotes ?? '',
    ])
  return '﻿' + [header, ...rows].map((r) => r.map(csvCell).join(';')).join('\r\n')
}

/** Trasa jednego Mikołaja w kolejności jazdy: wyjazd z domu, wizyty, powrót, linki do nawigacji. */
export function routeToCsv(route: RouteEval, driver: Driver, visits: Visit[], date: string): string {
  const byId = new Map(visits.map((v) => [v.id, v]))
  const min = (sec: number | null) => (sec == null ? '' : Math.round(sec / 60))
  const km = (m: number | null) => (m == null ? '' : (m / 1000).toFixed(1).replace('.', ','))
  const header = ['Lp.', 'Co', 'Wyjazd z poprzedniego miejsca', 'Przyjazd', 'Wizyta od', 'Wizyta do', 'Klient', 'Adres', 'Telefon', 'Dojazd (min)', 'Dojazd (km)', 'Uwagi klienta', 'Nawigacja do tego miejsca']
  const nav = (lat: number, lng: number) => `https://www.google.com/maps/dir/?api=1&destination=${lat.toFixed(6)},${lng.toFixed(6)}&travelmode=driving`
  const rows: (string | number)[][] = [
    ['', 'Wyjazd z domu', route.leaveHome != null ? fmtTime(route.leaveHome) : '', '', '', '', '', driver.address, '', '', '', '', ''],
  ]
  route.visits.forEach((pv, i) => {
    const v = byId.get(pv.id)
    const leg = route.legs[i]
    rows.push([
      i + 1, 'Wizyta', leg ? fmtTime(leg.depart) : '', leg ? fmtTime(leg.arrive) : '', fmtTime(pv.start), fmtTime(pv.end),
      v?.customerName ?? pv.label, v ? `${v.street}, ${v.postalCode} ${v.city}` : '', v?.phone ?? '',
      leg ? min(leg.seconds) : '', leg ? km(leg.meters) : '', v?.customerNotes ?? '', nav(pv.loc.lat, pv.loc.lng),
    ])
  })
  const back = route.legs[route.visits.length]
  rows.push(['', 'Powrót do domu', back ? fmtTime(back.depart) : '', route.returnHome != null ? fmtTime(route.returnHome) : '', '', '', '', driver.address, '', back ? min(back.seconds) : '', back ? km(back.meters) : '', '', ''])
  rows.push([])
  rows.push(['', 'Razem', '', '', '', '', `${route.visits.length} wizyt`, '', '', min(route.driveSeconds), km(route.meters), '', ''])
  const points = driver.geo.location ? [driver.geo.location, ...route.visits.map((v) => v.loc), driver.geo.location] : route.visits.map((v) => v.loc)
  googleNavLinks(points).forEach((l, i, all) => rows.push(['', all.length > 1 ? `Cała trasa – część ${i + 1}` : 'Cała trasa w Google Maps', '', '', '', '', '', '', '', '', '', '', l.url]))
  const title = [[`Trasa: ${driver.name}`, date]]
  return '\uFEFF' + [...title, [], header, ...rows].map((r) => r.map(csvCell).join(';')).join('\r\n')
}

export function backupJson(state: AppState): string {
  return JSON.stringify({ app: 'SantaRoute', exportedAt: new Date().toISOString(), state }, null, 2)
}

export function parseBackup(text: string): AppState {
  const data = JSON.parse(text)
  const st = data?.state ?? data
  if (!st || !Array.isArray(st.visits) || !Array.isArray(st.drivers)) throw new Error('To nie jest kopia zapasowa SantaRoute.')
  return st as AppState
}

const RENDER_OPTS = { pixelRatio: 2, backgroundColor: '#ffffff', cacheBust: true }

export async function nodeToPng(node: HTMLElement): Promise<string> {
  return toPng(node, RENDER_OPTS)
}

/** PDF A4 z jednego lub wielu elementów (każdy element od nowej strony, długie dzielone na strony). */
export async function nodesToPdf(nodes: HTMLElement[], filename: string) {
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' })
  const pageW = 210
  const pageH = 297
  const margin = 10
  let first = true
  for (const node of nodes) {
    const dataUrl = await toPng(node, RENDER_OPTS)
    const img = await loadImage(dataUrl)
    const w = pageW - margin * 2
    const h = (img.height * w) / img.width
    const usableH = pageH - margin * 2
    if (h <= usableH) {
      if (!first) pdf.addPage()
      pdf.addImage(dataUrl, 'PNG', margin, margin, w, h)
      first = false
      continue
    }
    // dzielenie wysokiego obrazu na strony
    const pxPerMm = img.width / w
    const sliceH = Math.floor(usableH * pxPerMm)
    for (let y = 0; y < img.height; y += sliceH) {
      const c = document.createElement('canvas')
      c.width = img.width
      c.height = Math.min(sliceH, img.height - y)
      const ctx = c.getContext('2d')!
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, c.width, c.height)
      ctx.drawImage(img, 0, y, img.width, c.height, 0, 0, img.width, c.height)
      if (!first) pdf.addPage()
      pdf.addImage(c.toDataURL('image/png'), 'PNG', margin, margin, w, c.height / pxPerMm)
      first = false
    }
  }
  pdf.save(filename)
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const i = new Image()
    i.onload = () => res(i)
    i.onerror = rej
    i.src = src
  })
}

export function safeFilename(s: string) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l').replace(/Ł/g, 'L').replace(/[^a-zA-Z0-9-_]+/g, '_')
}

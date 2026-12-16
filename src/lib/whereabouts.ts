// Gdzie jest Mikołaj o danej godzinie – wyliczane z planu (godziny wizyt są stałe, przejazdy z mapy).
// To plan, a nie śledzenie GPS: pokazujemy, gdzie Mikołaj POWINIEN być według grafiku.
import type { LatLng } from './types'
import type { PDriver, RouteEval } from './routing/problem'

export type SegmentKind = 'drive' | 'visit' | 'wait' | 'break' | 'home'

export type Segment = {
  kind: SegmentKind
  from: number // minuty od północy
  to: number
  /** Wizyta, u której jest / do której jedzie (dla 'drive' i 'wait'). */
  visitId?: string
  /** Skąd i dokąd (dla 'drive'). */
  fromPos?: LatLng
  toPos?: LatLng
  /** Pozycja w tym czasie (dla 'visit', 'wait', 'home', 'break' gdy znana). */
  pos?: LatLng
  toHome?: boolean
}

/** Oś dnia Mikołaja: przejazdy (rzeczywisty czas jazdy), wizyty, czekanie, przerwy. */
export function daySegments(route: RouteEval, d: PDriver): Segment[] {
  const out: Segment[] = []
  const vs = route.visits
  if (!vs.length) return []
  let pos: LatLng = d.depot
  let clock: number | null = null
  for (let i = 0; i < vs.length; i++) {
    const v = vs[i]
    const leg = route.legs[i]
    const depart = i === 0 ? (route.leaveHome ?? v.start) : vs[i - 1].end
    if (clock === null) clock = depart
    const driveMin = leg?.seconds != null ? leg.seconds / 60 : 0
    const arrive = Math.min(depart + driveMin, v.start)
    if (driveMin > 0) out.push({ kind: 'drive', from: depart, to: arrive, visitId: v.id, fromPos: pos, toPos: v.loc })
    if (v.start > arrive + 0.01) out.push({ kind: 'wait', from: arrive, to: v.start, visitId: v.id, pos: v.loc })
    out.push({ kind: 'visit', from: v.start, to: v.end, visitId: v.id, pos: v.loc })
    pos = v.loc
  }
  const last = vs[vs.length - 1]
  const back = route.legs[vs.length]
  const backMin = back?.seconds != null ? back.seconds / 60 : 0
  if (backMin > 0) out.push({ kind: 'drive', from: last.end, to: last.end + backMin, fromPos: last.loc, toPos: d.depot, toHome: true })
  // przerwy (zawsze wypadają poza wizytami – pilnuje tego optymalizacja); wycinamy je z czekania
  const withBreaks: Segment[] = []
  for (const s of out) {
    const br = d.breaks.find((b) => s.kind === 'wait' && b.start < s.to && b.end > s.from)
    if (!br) {
      withBreaks.push(s)
      continue
    }
    if (br.start > s.from) withBreaks.push({ ...s, to: br.start })
    withBreaks.push({ kind: 'break', from: Math.max(s.from, br.start), to: Math.min(s.to, br.end), pos: s.pos })
    if (br.end < s.to) withBreaks.push({ ...s, from: br.end })
  }
  return withBreaks
}

export type Status =
  | { kind: 'off'; text: string; pos?: LatLng }
  | { kind: 'home'; text: string; pos: LatLng }
  | { kind: 'drive'; text: string; fromPos: LatLng; toPos: LatLng; visitId?: string; until: number }
  | { kind: 'visit' | 'wait' | 'break'; text: string; pos?: LatLng; visitId?: string; until: number }

/** Status Mikołaja o godzinie t (minuty). nameOf – nazwa klienta po id wizyty. */
export function statusAt(route: RouteEval | undefined, d: PDriver, t: number, nameOf: (visitId: string) => string, fmt: (m: number) => string): Status {
  const segs = route ? daySegments(route, d) : []
  if (t < d.workStart || t >= d.workEnd) {
    const inside = segs.find((s) => t >= s.from && t < s.to)
    if (!inside) return { kind: 'off', text: t < d.workStart ? `Nie pracuje (zaczyna ${fmt(d.workStart)})` : `Po pracy (od ${fmt(d.workEnd)})`, pos: d.depot }
  }
  if (!segs.length) return { kind: 'home', text: 'W domu – brak wizyt w planie', pos: d.depot }
  const s = segs.find((x) => t >= x.from && t < x.to)
  if (!s) {
    if (t < segs[0].from) return { kind: 'home', text: `W domu – wyjazd o ${fmt(Math.floor(segs[0].from))}`, pos: d.depot }
    const end = segs[segs.length - 1].to
    if (t >= end) return { kind: 'home', text: `W domu – wrócił ok. ${fmt(Math.ceil(end))}`, pos: d.depot }
    return { kind: 'home', text: 'W domu', pos: d.depot }
  }
  switch (s.kind) {
    case 'drive':
      return s.toHome
        ? { kind: 'drive', text: `Wraca do domu (ok. ${fmt(Math.ceil(s.to))})`, fromPos: s.fromPos!, toPos: s.toPos!, until: s.to }
        : { kind: 'drive', text: `Jedzie do: ${nameOf(s.visitId!)} (na miejscu ok. ${fmt(Math.ceil(s.to))})`, fromPos: s.fromPos!, toPos: s.toPos!, visitId: s.visitId, until: s.to }
    case 'visit':
      return { kind: 'visit', text: `U klienta: ${nameOf(s.visitId!)} (do ${fmt(s.to)})`, pos: s.pos, visitId: s.visitId, until: s.to }
    case 'wait':
      return { kind: 'wait', text: `Czeka przed: ${nameOf(s.visitId!)} (start ${fmt(s.to)})`, pos: s.pos, visitId: s.visitId, until: s.to }
    case 'break':
      return { kind: 'break', text: `Przerwa (do ${fmt(s.to)})`, pos: s.pos, until: s.to }
    default:
      return { kind: 'home', text: 'W domu', pos: d.depot }
  }
}

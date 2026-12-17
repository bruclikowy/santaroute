// Rozwijane szczegóły wizyty w tabeli: dane klienta, trasa Mikołaja wokół tej wizyty, ostrzeżenia.
import { Link } from 'react-router-dom'
import { AlertTriangle, Car, MapPin, Navigation, Pencil, Phone, Printer } from 'lucide-react'
import type { AppState, Visit } from '../lib/types'
import type { PlanEval } from '../lib/routing/problem'
import { fmtDuration, fmtKm, fmtTime } from '../lib/time'
import { geoUsable, visitQuery } from '../lib/geocode'
import { Button } from './ui'

const SOURCE: Record<NonNullable<Visit['source']>, string> = { manual: 'dodana ręcznie', screenshot: 'ze zrzutu ekranu', import: 'z pliku', test: 'dane testowe', online: 'zamówienie online' }

export function VisitDetails({ visit: v, state: s, ev, issues, onEdit }: { visit: Visit; state: AppState; ev: PlanEval | null; issues?: string[]; onEdit: () => void }) {
  const route = ev?.routes.find((r) => r.visits.some((x) => x.id === v.id))
  const driver = route ? s.drivers.find((d) => d.id === route.driverId) : undefined
  const idx = route ? route.visits.findIndex((x) => x.id === v.id) : -1
  const inLeg = route && idx >= 0 ? route.legs[idx] : undefined
  const outLeg = route && idx >= 0 ? route.legs[idx + 1] : undefined
  const prev = route && idx > 0 ? route.visits[idx - 1] : null
  const next = route && idx >= 0 ? route.visits[idx + 1] ?? null : null
  const nameOf = (id: string) => s.visits.find((x) => x.id === id)?.customerName || 'Klient'
  const addr = visitQuery(v)
  const mapsUrl = geoUsable(v.geo) && v.geo.location
    ? `https://www.google.com/maps/search/?api=1&query=${v.geo.location.lat.toFixed(6)},${v.geo.location.lng.toFixed(6)}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr)}`

  return (
    <div className="grid gap-5 bg-paper/70 px-5 py-4 text-[0.95rem] lg:grid-cols-3">
      <section>
        <h4 className="mb-2 font-semibold text-ink-2">Klient</h4>
        <dl className="space-y-1.5">
          <Row label="Nazwisko">{v.customerName || '—'}</Row>
          <Row label="Telefon">{v.phone ? <a className="inline-flex items-center gap-1 font-semibold text-navy underline" href={`tel:${v.phone.replace(/\s/g, '')}`}><Phone className="size-4" />{v.phone}</a> : '—'}</Row>
          <Row label="Adres">
            <div>{v.street}, {v.postalCode} {v.city}</div>
            <a className="mt-0.5 inline-flex items-center gap-1 font-semibold text-navy underline" href={mapsUrl} target="_blank" rel="noreferrer"><MapPin className="size-4" />Pokaż w Google Maps</a>
          </Row>
          <Row label="Godzina">{fmtTime(v.start)}–{fmtTime(v.start + v.duration)} ({v.duration} min)</Row>
          {v.customerNotes && <Row label="Uwagi klienta">{v.customerNotes}</Row>}
          {v.internalNotes && <Row label="Uwagi wewnętrzne">{v.internalNotes}</Row>}
          {v.online && (
            <Row label="Zamówienie">
              <Link className="font-semibold text-navy underline" to="/zamowienia">{v.online.number}</Link>
              {v.online.needsReview && <span className="ml-2 font-semibold text-berry">klient zmienił zamówienie – do decyzji</span>}
              <div className="text-[0.85rem] text-muted">Termin, adres i odwołanie zmieniaj w „Zamówienia online” – tam jest wersja, którą widzi klient.</div>
            </Row>
          )}
          <Row label="Źródło">{v.source ? SOURCE[v.source] : '—'}{v.createdAt ? `, ${new Date(v.createdAt).toLocaleString('pl-PL', { dateStyle: 'short', timeStyle: 'short' })}` : ''}</Row>
        </dl>
      </section>

      <section>
        <h4 className="mb-2 font-semibold text-ink-2">Trasa Mikołaja</h4>
        {!route || !driver ? (
          <p className="text-ink-2">{ev ? 'Wizyta nie ma jeszcze Mikołaja w aktywnym planie.' : 'Brak planu tras na ten dzień.'}</p>
        ) : (
          <dl className="space-y-1.5">
            <Row label="Mikołaj"><span className="inline-flex items-center gap-2"><span className="size-3 rounded-full" style={{ background: driver.color }} />{driver.name} – wizyta {idx + 1} z {route.visits.length}</span></Row>
            <Row label="Przyjeżdża z">{prev ? `${nameOf(prev.id)} (koniec ${fmtTime(prev.end)})` : 'domu'}</Row>
            {inLeg && (
              <Row label="Dojazd">
                {inLeg.seconds != null
                  ? <>{fmtDuration(inLeg.seconds / 60)} · {fmtKm(inLeg.meters)}, wyjazd ok. {fmtTime(Math.floor(inLeg.depart))}, na miejscu ok. {fmtTime(Math.floor(inLeg.arrive))}{inLeg.wait > 1 ? `, potem ${fmtDuration(inLeg.wait)} wolnego` : ''}</>
                  : 'brak danych o przejeździe'}
              </Row>
            )}
            <Row label="Potem jedzie do">{next ? `${nameOf(next.id)} (start ${fmtTime(next.start)})` : 'domu – to ostatnia wizyta'}</Row>
            {outLeg?.seconds != null && <Row label="Następny dojazd">{fmtDuration(outLeg.seconds / 60)} · {fmtKm(outLeg.meters)}</Row>}
            <Row label="Cały dzień">wyjazd {route.leaveHome != null ? fmtTime(Math.floor(route.leaveHome)) : '—'}, powrót {route.returnHome != null ? fmtTime(Math.ceil(route.returnHome)) : '—'}, jazda {fmtDuration(route.driveSeconds / 60)}</Row>
          </dl>
        )}
      </section>

      <section>
        <h4 className="mb-2 font-semibold text-ink-2">Uwagi i akcje</h4>
        {issues?.length ? (
          <ul className="mb-3 space-y-1.5">
            {issues.map((m, i) => <li key={i} className="flex gap-1.5 font-medium text-berry"><AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />{m}</li>)}
          </ul>
        ) : (
          <p className="mb-3 text-ink-2">{route ? 'Bez problemów – Mikołaj zdąży.' : ''}</p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" icon={<Pencil className="size-4" />} onClick={onEdit}>Edytuj</Button>
          {driver && <Link to={`/mapa?kierowca=${driver.id}`}><Button size="sm" icon={<Navigation className="size-4" />}>Na mapie</Button></Link>}
          {driver && <Link to={`/kierowcy?widok=gdzie&kierowca=${driver.id}`}><Button size="sm" icon={<Car className="size-4" />}>Dzień Mikołaja</Button></Link>}
          {driver && <Link to={`/wydruki?kierowca=${driver.id}`}><Button size="sm" icon={<Printer className="size-4" />}>Harmonogram</Button></Link>}
        </div>
      </section>
    </div>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[8.5rem_1fr] gap-2">
      <dt className="text-ink-2">{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

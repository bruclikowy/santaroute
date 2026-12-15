import { useState } from 'react'
import { MapPin, Search } from 'lucide-react'
import type { Geo, Settings } from '../lib/types'
import { GEO_LABEL, geoUsable } from '../lib/geocode'
import { Badge, Button, Modal, Notice } from './ui'
import { MapCanvas } from './MapCanvas'

export function GeoBadge({ geo }: { geo: Geo }) {
  if (geoUsable(geo)) return <Badge tone="ok">{geo.confirmedByUser && geo.status !== 'ok' ? 'Potwierdzony ręcznie' : GEO_LABEL.ok}</Badge>
  const tone = geo.status === 'none' ? 'neutral' : geo.status === 'ambiguous' || geo.status === 'approximate' ? 'warn' : 'error'
  return <Badge tone={tone}>{GEO_LABEL[geo.status]}</Badge>
}

/** Okno wyboru właściwego miejsca, gdy adres jest niejednoznaczny lub przybliżony. */
export function ConfirmLocation({ open, onClose, geo, settings, onConfirm, title }: { open: boolean; onClose: () => void; geo: Geo; settings: Settings; onConfirm: (g: Geo) => void; title: string }) {
  const cands = geo.candidates?.length ? geo.candidates : geo.location ? [{ label: geo.formatted ?? 'Znaleziona lokalizacja', location: geo.location, precise: false }] : []
  const [sel, setSel] = useState(0)
  return (
    <Modal open={open} onClose={onClose} title={title} wide
      footer={
        <>
          <Button onClick={onClose}>Anuluj</Button>
          <Button variant="primary" disabled={!cands.length} icon={<MapPin className="size-5" />}
            onClick={() => {
              const c = cands[sel]
              onConfirm({ ...geo, location: c.location, formatted: c.label, confirmedByUser: true })
              onClose()
            }}>
            To jest właściwe miejsce
          </Button>
        </>
      }>
      {geo.message && <div className="mb-4"><Notice tone="warn">{geo.message}</Notice></div>}
      {!cands.length ? (
        <Notice tone="error">Brak propozycji lokalizacji. Popraw adres (ulica, numer, kod pocztowy, miasto) i sprawdź ponownie.</Notice>
      ) : (
        <div className="grid gap-4 md:grid-cols-[1fr_1.3fr]">
          <ul className="space-y-2">
            {cands.map((c, i) => (
              <li key={i}>
                <button onClick={() => setSel(i)} className={`w-full rounded-xl border px-4 py-3 text-left ${i === sel ? 'border-navy bg-navy-50 ring-2 ring-navy/20' : 'border-line hover:bg-paper'}`}>
                  <div className="font-semibold">Miejsce {i + 1}</div>
                  <div className="text-[0.92rem] text-ink-2">{c.label}</div>
                  {!c.precise && <div className="mt-1 text-sm text-gold">bez dokładnego numeru domu</div>}
                </button>
              </li>
            ))}
          </ul>
          <MapCanvas settings={settings} height={340} fitKey={String(cands.length) + sel}
            markers={cands.map((c, i) => ({ id: String(i), pos: c.location, color: '#13284f', text: String(i + 1), title: c.label, kind: i === sel ? 'visit' : 'candidate' }))}
            onMarkerClick={(id) => setSel(Number(id))} />
        </div>
      )}
    </Modal>
  )
}

export function CheckButton({ onClick, loading }: { onClick: () => void; loading?: boolean }) {
  return <Button size="sm" onClick={onClick} loading={loading} icon={<Search className="size-4" />}>Sprawdź adres</Button>
}

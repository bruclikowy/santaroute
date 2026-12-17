// Mapa: OpenStreetMap (Leaflet) – darmowa, bez klucza.
import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { LatLng, Settings } from '../lib/types'

export type MapMarker = { id: string; pos: LatLng; color: string; text: string; title: string; kind: 'depot' | 'visit' | 'candidate'; dim?: boolean }
export type MapLine = { id: string; path: LatLng[]; color: string; weight?: number; opacity?: number; dashed?: boolean }

type Props = {
  settings?: Settings
  markers: MapMarker[]
  lines?: MapLine[]
  onMarkerClick?: (id: string) => void
  height?: number | string
  fitKey?: string // zmiana wartości powoduje dopasowanie widoku
}

const WARSAW: LatLng = { lat: 52.2297, lng: 21.0122 }

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const safeColor = (c: string) => (/^#[0-9a-fA-F]{3,8}$/.test(c) ? c : '#13284f')

function markerHtml(m: MapMarker) {
  const color = safeColor(m.color)
  const size = m.kind === 'depot' ? 34 : 28
  const radius = m.kind === 'depot' ? '9px' : '50%'
  return `<div style="width:${size}px;height:${size}px;border-radius:${radius};background:${m.kind === 'candidate' ? '#fff' : color};color:${m.kind === 'candidate' ? color : '#fff'};border:3px solid ${m.kind === 'candidate' ? color : '#fff'};box-shadow:0 2px 8px rgba(15,31,61,.35);display:flex;align-items:center;justify-content:center;font:700 13px 'Inter Variable',Inter,system-ui,sans-serif;opacity:${m.dim ? 0.35 : 1};cursor:pointer">${esc(m.text)}</div>`
}

export function MapCanvas({ markers, lines = [], onMarkerClick, height = 520, fitKey }: Props) {
  return <LeafletView markers={markers} lines={lines} onMarkerClick={onMarkerClick} height={height} fitKey={fitKey} />
}

function LeafletView({ markers, lines, onMarkerClick, height, fitKey }: Omit<Props, 'settings'>) {
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const layer = useRef<L.LayerGroup | null>(null)
  const clickRef = useRef(onMarkerClick)
  clickRef.current = onMarkerClick

  useEffect(() => {
    if (!el.current) return
    const m = L.map(el.current, { zoomControl: true }).setView([WARSAW.lat, WARSAW.lng], 10)
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m)
    layer.current = L.layerGroup().addTo(m)
    map.current = m
    // Zmiana rozmiaru okna / obrót telefonu / zwinięcie menu – Leaflet musi przeliczyć wymiary.
    const ro = new ResizeObserver(() => m.invalidateSize())
    ro.observe(el.current)
    return () => {
      ro.disconnect()
      m.remove()
      map.current = null
    }
  }, [])

  useEffect(() => {
    const g = layer.current
    if (!g) return
    g.clearLayers()
    for (const l of lines ?? []) L.polyline(l.path.map((p) => [p.lat, p.lng] as [number, number]), { color: l.color, weight: l.weight ?? 5, opacity: l.opacity ?? 0.85, dashArray: l.dashed ? '8 8' : undefined }).addTo(g)
    for (const mk of markers) {
      const marker = L.marker([mk.pos.lat, mk.pos.lng], { icon: L.divIcon({ html: markerHtml(mk), className: '', iconSize: [mk.kind === 'depot' ? 34 : 28, mk.kind === 'depot' ? 34 : 28] }), title: mk.title, zIndexOffset: mk.kind === 'depot' ? 1000 : 0 })
      marker.on('click', () => clickRef.current?.(mk.id))
      marker.addTo(g)
    }
  }, [markers, lines])

  useEffect(() => {
    const m = map.current
    const pts = [...markers.map((x) => x.pos), ...(lines ?? []).flatMap((l) => l.path)]
    if (!m || !pts.length) return
    m.invalidateSize()
    m.fitBounds(L.latLngBounds(pts.map((p) => [p.lat, p.lng] as [number, number])), { padding: [40, 40], maxZoom: 15 })
  }, [fitKey]) // eslint-disable-line

  return <div ref={el} style={{ height: typeof height === 'number' ? `min(${height}px, 65vh)` : height }} className="z-0 w-full overflow-hidden rounded-xl" role="application" aria-label="Mapa tras" />
}

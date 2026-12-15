// Mapa: Google Maps (gdy jest klucz) albo OpenStreetMap (Leaflet) jako zapas.
import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { importLibrary } from '@googlemaps/js-api-loader'
import type { LatLng, Settings } from '../lib/types'
import { loadGoogle, ProviderError } from '../lib/routing/providers'
import { Notice } from './ui'

export type MapMarker = { id: string; pos: LatLng; color: string; text: string; title: string; kind: 'depot' | 'visit' | 'candidate'; dim?: boolean }
export type MapLine = { id: string; path: LatLng[]; color: string; weight?: number; opacity?: number; dashed?: boolean }

type Props = {
  settings: Settings
  markers: MapMarker[]
  lines?: MapLine[]
  onMarkerClick?: (id: string) => void
  height?: number | string
  fitKey?: string // zmiana wartości powoduje dopasowanie widoku
}

const WARSAW: LatLng = { lat: 52.2297, lng: 21.0122 }

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const safeColor = (c: string) => (/^#[0-9a-fA-F]{3,8}$/.test(c) ? c : '#13284f')

function markerHtml(m: MapMarker, centered = true) {
  const color = safeColor(m.color)
  const size = m.kind === 'depot' ? 34 : 28
  const radius = m.kind === 'depot' ? '9px' : '50%'
  return `<div style="width:${size}px;height:${size}px;border-radius:${radius};background:${m.kind === 'candidate' ? '#fff' : color};color:${m.kind === 'candidate' ? color : '#fff'};border:3px solid ${m.kind === 'candidate' ? color : '#fff'};box-shadow:0 2px 8px rgba(15,31,61,.35);display:flex;align-items:center;justify-content:center;font:700 13px 'Inter Variable',Inter,system-ui,sans-serif;opacity:${m.dim ? 0.35 : 1};${centered ? 'transform:translate(0,50%);' : ''}cursor:pointer">${esc(m.text)}</div>`
}

export function MapCanvas({ settings, markers, lines = [], onMarkerClick, height = 520, fitKey }: Props) {
  const useGoogle = settings.provider === 'google' && !!settings.googleApiKey.trim()
  return useGoogle ? (
    <GoogleMapView settings={settings} markers={markers} lines={lines} onMarkerClick={onMarkerClick} height={height} fitKey={fitKey} />
  ) : (
    <LeafletView markers={markers} lines={lines} onMarkerClick={onMarkerClick} height={height} fitKey={fitKey} />
  )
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
    return () => {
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
      const marker = L.marker([mk.pos.lat, mk.pos.lng], { icon: L.divIcon({ html: markerHtml(mk, false), className: '', iconSize: [mk.kind === 'depot' ? 34 : 28, mk.kind === 'depot' ? 34 : 28] }), title: mk.title, zIndexOffset: mk.kind === 'depot' ? 1000 : 0 })
      marker.on('click', () => clickRef.current?.(mk.id))
      marker.addTo(g)
    }
  }, [markers, lines])

  useEffect(() => {
    const m = map.current
    const pts = [...markers.map((x) => x.pos), ...(lines ?? []).flatMap((l) => l.path)]
    if (!m || !pts.length) return
    m.fitBounds(L.latLngBounds(pts.map((p) => [p.lat, p.lng] as [number, number])), { padding: [40, 40], maxZoom: 15 })
  }, [fitKey]) // eslint-disable-line

  return <div ref={el} style={{ height }} className="z-0 w-full overflow-hidden rounded-xl" role="application" aria-label="Mapa tras" />
}

function GoogleMapView({ settings, markers, lines, onMarkerClick, height, fitKey }: Props) {
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<google.maps.Map | null>(null)
  const objs = useRef<{ setMap: (m: null) => void }[]>([])
  const [error, setError] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const clickRef = useRef(onMarkerClick)
  clickRef.current = onMarkerClick

  useEffect(() => {
    let cancelled = false
    loadGoogle(settings.googleApiKey.trim())
      .then(async ({ Map }) => {
        await importLibrary('marker')
        if (cancelled || !el.current) return
        map.current = new Map(el.current, { center: WARSAW, zoom: 10, mapId: 'DEMO_MAP_ID', streetViewControl: false, mapTypeControl: false, clickableIcons: false })
        setReady(true)
      })
      .catch((e) => setError(e instanceof ProviderError ? e.userMessage : 'Nie udało się wczytać Google Maps. Sprawdź klucz API (Maps JavaScript API).'))
    return () => {
      cancelled = true
    }
  }, [settings.googleApiKey])

  useEffect(() => {
    if (!ready || !map.current) return
    objs.current.forEach((o) => o.setMap(null))
    objs.current = []
    for (const l of lines ?? []) {
      const pl = new google.maps.Polyline({
        path: l.path,
        strokeColor: l.color,
        strokeOpacity: l.dashed ? 0 : (l.opacity ?? 0.85),
        strokeWeight: l.weight ?? 5,
        icons: l.dashed ? [{ icon: { path: 'M 0,-1 0,1', strokeOpacity: l.opacity ?? 0.8, scale: 3 }, offset: '0', repeat: '14px' }] : undefined,
        map: map.current,
      })
      objs.current.push(pl)
    }
    for (const mk of markers) {
      const div = document.createElement('div')
      div.innerHTML = markerHtml(mk)
      const m = new google.maps.marker.AdvancedMarkerElement({ position: mk.pos, content: div.firstElementChild as HTMLElement, title: mk.title, map: map.current, zIndex: mk.kind === 'depot' ? 1000 : undefined, gmpClickable: true })
      m.addListener('gmp-click', () => clickRef.current?.(mk.id))
      objs.current.push({ setMap: () => (m.map = null) })
    }
  }, [ready, markers, lines])

  useEffect(() => {
    if (!ready || !map.current) return
    const pts = [...markers.map((x) => x.pos), ...(lines ?? []).flatMap((l) => l.path)]
    if (!pts.length) return
    const b = new google.maps.LatLngBounds()
    pts.forEach((p) => b.extend(p))
    map.current.fitBounds(b, 50)
  }, [ready, fitKey]) // eslint-disable-line

  if (error) return <Notice tone="error" title="Mapa Google niedostępna">{error}</Notice>
  return <div ref={el} style={{ height }} className="w-full overflow-hidden rounded-xl" role="application" aria-label="Mapa tras" />
}

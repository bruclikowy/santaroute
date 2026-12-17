import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, type Plugin } from 'vite'

// Polityka bezpieczeństwa treści (CSP) – tylko w wersji produkcyjnej.
// GitHub Pages nie pozwala ustawiać nagłówków HTTP, więc CSP trafia do <meta>.
// Dozwolone są wyłącznie darmowe serwery OpenStreetMap (mapa, OSRM, Nominatim)
// oraz API zamówień online (strona klienta na Cloudflare). Dokładny adres API ustaw w zmiennej
// ONLINE_API_ORIGIN (np. https://mikolaje.twoja-nazwa.workers.dev) – domyślnie każda *.workers.dev.
const ONLINE_API_ORIGIN = (process.env.ONLINE_API_ORIGIN ?? '').trim() || 'https://*.workers.dev'
if (!/^https:\/\/[a-z0-9*.-]+$/i.test(ONLINE_API_ORIGIN)) throw new Error('ONLINE_API_ORIGIN: podaj sam adres, np. https://mikolaje.example.workers.dev')
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "img-src 'self' data: blob: https://*.tile.openstreetmap.org",
  `connect-src 'self' data: blob: https://router.project-osrm.org https://nominatim.openstreetmap.org ${ONLINE_API_ORIGIN}`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ')

function csp(): Plugin {
  return {
    name: 'santaroute-csp',
    apply: 'build',
    transformIndexHtml: (html) => html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
  }
}

// base './' => działa pod dowolną ścieżką (GitHub Pages: /<repo>/)
// Domyślny adres API (gdy podano dokładny adres bez *): SantaRoute łączy się sam, bez wpisywania.
const DEFAULT_API = ONLINE_API_ORIGIN.includes('*') ? '' : ONLINE_API_ORIGIN

export default defineConfig({
  base: './',
  define: { 'import.meta.env.VITE_DEFAULT_API': JSON.stringify(DEFAULT_API) },
  plugins: [react(), tailwindcss(), csp()],
  worker: { format: 'es' },
  build: { chunkSizeWarningLimit: 2500 },
  test: { environment: 'node' },
} as never)

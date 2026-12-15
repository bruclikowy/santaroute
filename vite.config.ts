import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, type Plugin } from 'vite'

// Polityka bezpieczeństwa treści (CSP) – tylko w wersji produkcyjnej.
// GitHub Pages nie pozwala ustawiać nagłówków HTTP, więc CSP trafia do <meta>.
// Dozwolone są wyłącznie: Google Maps, OpenStreetMap (mapa, OSRM, Nominatim) i API Claude.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval' 'unsafe-eval' blob: https://*.googleapis.com https://*.gstatic.com https://*.google.com https://*.ggpht.com https://*.googleusercontent.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob: https://*.googleapis.com https://*.gstatic.com https://*.google.com https://*.googleusercontent.com https://*.ggpht.com https://*.tile.openstreetmap.org",
  "connect-src 'self' data: blob: https://*.googleapis.com https://*.google.com https://*.gstatic.com https://router.project-osrm.org https://nominatim.openstreetmap.org https://api.anthropic.com",
  "worker-src 'self' blob:",
  'frame-src https://*.google.com',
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
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), csp()],
  worker: { format: 'es' },
  build: { chunkSizeWarningLimit: 2500 },
  test: { environment: 'node' },
} as never)

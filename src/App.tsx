import { HashRouter, Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import { UiProvider } from './components/ui'
import { ErrorBoundary } from './components/ErrorBoundary'
import Dashboard from './pages/Dashboard'
import Visits from './pages/Visits'
import CheckVisitPage from './pages/CheckVisit'
import WhereaboutsPage from './pages/Whereabouts'
import ImportPage from './pages/Import'
import Drivers from './pages/Drivers'
import Optimize from './pages/Optimize'
import MapPage from './pages/MapPage'
import Stats from './pages/Stats'
import SettingsPage from './pages/Settings'
import PrintPage from './pages/Print'

export default function App() {
  return (
    <UiProvider>
      <HashRouter>
        <ErrorBoundary>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<Dashboard />} />
              <Route path="wizyty" element={<Visits />} />
              <Route path="wizyty/import" element={<ImportPage />} />
              <Route path="sprawdz" element={<CheckVisitPage />} />
              <Route path="kierowcy" element={<Drivers />} />
              <Route path="optymalizacja" element={<Optimize />} />
              <Route path="mapa" element={<MapPage />} />
              <Route path="gdzie" element={<WhereaboutsPage />} />
              <Route path="statystyki" element={<Stats />} />
              <Route path="ustawienia" element={<SettingsPage />} />
              <Route path="wydruki" element={<PrintPage />} />
              <Route path="*" element={<Dashboard />} />
            </Route>
          </Routes>
        </ErrorBoundary>
      </HashRouter>
    </UiProvider>
  )
}

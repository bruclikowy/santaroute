import { useRef, useState } from 'react'
import { Database, Map, Upload, Fuel, Trash2, Globe } from 'lucide-react'
import { Link } from 'react-router-dom'
import { validApiUrl } from '../lib/online'
import { DEFAULT_API, onlineLogout, useOnline } from '../lib/onlineSync'
import type { OptimizationMode } from '../lib/types'
import { actions, emptyState, hydrate, store, useAppState } from '../lib/store'
import { MODES, VISIBLE_MODES } from '../lib/optimizer/solve'
import { travelCache } from '../lib/routing/travel'
import { backupJson, download, parseBackup } from '../lib/export/files'
import { demoDrivers, demoVisits } from '../lib/demo'
import { generateDrivers, generateVisits, isTestDriver, isTestVisit, seededRand } from '../lib/testdata'
import { Button, Card, Field, Input, Notice, PageHeader, Select, useUi } from '../components/ui'

function num(v: string): number | undefined {
  const n = Number(v.replace(',', '.'))
  return v.trim() && Number.isFinite(n) && n > 0 ? n : undefined
}

export default function SettingsPage() {
  const s = useAppState()
  const st = s.settings
  const { toast, confirm } = useUi()
  const fileRef = useRef<HTMLInputElement>(null)
  const [adv, setAdv] = useState(false)

  return (
    <div className="anim-rise">
      <PageHeader title="Ustawienia" description="Zmiany zapisują się automatycznie w tej przeglądarce." />
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title={<span className="flex items-center gap-2"><Database className="size-5" /> Dane i kopie zapasowe</span>}>
          <div className="space-y-4">
            <Notice tone="info">Dane są zapisane w tej przeglądarce na tym komputerze. Aby przenieść je na inny komputer lub zabezpieczyć – zrób kopię zapasową i wczytaj ją tam.</Notice>
            <div className="flex flex-wrap gap-3">
              <Button variant="primary" onClick={() => download(`santaroute-kopia-${new Date().toISOString().slice(0, 10)}.json`, backupJson(store.get()), 'application/json')}>Pobierz kopię zapasową</Button>
              <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={async (e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (!f) return
                try {
                  const data = parseBackup(await f.text())
                  if (!(await confirm({ title: 'Wczytać kopię zapasową?', message: `Obecne dane (${s.visits.length} wizyt, ${s.drivers.length} Mikołajów) zostaną zastąpione danymi z pliku (${data.visits.length} wizyt, ${data.drivers.length} Mikołajów). Możesz to cofnąć przyciskiem „Cofnij”.`, confirmLabel: 'Wczytaj kopię' }))) return
                  store.replaceAll(hydrate(data))
                  toast({ tone: 'ok', text: 'Wczytano kopię zapasową.' })
                } catch (err) {
                  toast({ tone: 'error', text: err instanceof Error ? err.message : 'Nie udało się wczytać pliku.' })
                }
              }} />
              <Button icon={<Upload className="size-4" />} onClick={() => fileRef.current?.click()}>Wczytaj kopię zapasową</Button>
            </div>
            <TestDataPanel />
            <div className="border-t border-line pt-4">
              <div className="mb-2 font-semibold">Dane demonstracyjne</div>
              <p className="mb-3 text-[0.93rem] text-ink-2">Fikcyjni klienci i 3 Mikołajów w Warszawie – do przećwiczenia obsługi. Zostaną dodane do obecnych danych (oznaczone „demo”).</p>
              <Button onClick={async () => {
                if (!(await confirm({ title: 'Dodać dane demonstracyjne?', message: 'Dodanych zostanie 3 fikcyjnych Mikołajów i 22 fikcyjne wizyty na wybrany dzień planu. Możesz je potem usunąć lub cofnąć.', confirmLabel: 'Dodaj dane demo' }))) return
                demoDrivers().forEach((d) => actions.addDriver(d))
                actions.addVisits(demoVisits(store.get().currentDate), 'Dane demonstracyjne')
                toast({ tone: 'ok', text: 'Dodano dane demo. Sprawdź adresy na stronach Mikołaje i Wizyty.' })
              }}>Dodaj dane demonstracyjne</Button>
            </div>
            <div className="border-t border-line pt-4">
              <Button variant="ghost" className="text-berry" icon={<Trash2 className="size-4" />} onClick={async () => {
                if (!(await confirm({ title: 'Usunąć WSZYSTKIE dane?', message: 'Zostaną usunięte wszystkie wizyty, Mikołaje i plany z tej przeglądarki. Ustawienia zostaną zachowane. Zalecamy najpierw pobrać kopię zapasową. Do czasu odświeżenia strony możesz jeszcze użyć „Cofnij”.', confirmLabel: 'Usuń wszystkie dane', danger: true }))) return
                store.update((x) => ({ ...emptyState(), settings: x.settings, currentDate: x.currentDate }), 'Usunięcie wszystkich danych')
                toast({ tone: 'info', text: 'Usunięto wszystkie dane.', action: { label: 'Cofnij', run: () => store.undo() } })
              }}>Usuń wszystkie dane</Button>
            </div>
          </div>
        </Card>

        <Card title={<span className="flex items-center gap-2"><Fuel className="size-5" /> Planowanie i koszty</span>}>
          <div className="grid gap-5 md:grid-cols-2">
            <Field label="Domyślny czas wizyty (min)">{(id) => <Input id={id} inputMode="numeric" value={st.defaultDuration} onChange={(e) => actions.updateSettings({ defaultDuration: Math.max(5, Number(e.target.value) || 20) })} />}</Field>
            <Field label="Bufor na parkowanie i dojście (min)" hint="Doliczany przed każdą wizytą">{(id) => <Input id={id} inputMode="numeric" value={st.bufferMinutes} onChange={(e) => actions.updateSettings({ bufferMinutes: Math.max(0, Math.min(60, Number(e.target.value) || 0)) })} />}</Field>
            <div className="rounded-xl border border-gold/30 bg-gold-50 p-4 md:col-span-2">
              <div className="mb-1 font-semibold">Zapas czasu na korki i nieprzewidziane sytuacje</div>
              <p className="mb-3 text-[0.92rem] text-ink-2">Mapy liczą czas jazdy bez korków. Tu dodasz zapas do <b>każdego przejazdu</b> – trasy będą wtedy planowane luźniej (Mikołaj wyjeżdża wcześniej, mniej wizyt „na styk”). Np. 24 grudnia po południu warto dać 20–30%.</p>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Zapas procentowy (%)" hint="np. 25 = przejazd 20 min liczony jako 25 min">{(id) => <Input id={id} inputMode="numeric" value={st.trafficSlackPct} onChange={(e) => actions.updateSettings({ trafficSlackPct: Math.max(0, Math.min(200, Number(e.target.value) || 0)) })} />}</Field>
                <Field label="Stały zapas na przejazd (min)" hint="doliczany do każdego przejazdu">{(id) => <Input id={id} inputMode="numeric" value={st.trafficSlackMin} onChange={(e) => actions.updateSettings({ trafficSlackMin: Math.max(0, Math.min(60, Number(e.target.value) || 0)) })} />}</Field>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {[[0, 0, 'Bez zapasu'], [15, 0, 'Mały (+15%)'], [25, 3, 'Wigilia (+25% i 3 min)'], [40, 5, 'Duże korki (+40% i 5 min)']].map(([p, m, label]) => (
                  <Button key={String(label)} size="sm" variant={st.trafficSlackPct === p && st.trafficSlackMin === m ? 'primary' : 'secondary'} onClick={() => actions.updateSettings({ trafficSlackPct: p as number, trafficSlackMin: m as number })}>{label}</Button>
                ))}
              </div>
            </div>
            <Field label="Cena paliwa (zł / litr)" hint="Potrzebna do wyliczenia oszczędności w złotówkach">{(id) => <Input id={id} inputMode="decimal" defaultValue={st.fuelPrice ?? ''} placeholder="np. 6,29" onBlur={(e) => actions.updateSettings({ fuelPrice: num(e.target.value) })} />}</Field>
            <Field label="Domyślne spalanie (l/100 km)" hint="Gdy Mikołaj nie ma podanego własnego">{(id) => <Input id={id} inputMode="decimal" defaultValue={st.defaultConsumption ?? ''} placeholder="np. 7,5" onBlur={(e) => actions.updateSettings({ defaultConsumption: num(e.target.value) })} />}</Field>
            <Field label="Domyślny tryb optymalizacji">{(id) => <Select id={id} value={st.defaultMode} onChange={(e) => actions.updateSettings({ defaultMode: e.target.value as OptimizationMode })}>{VISIBLE_MODES.map((m) => <option key={m} value={m}>{MODES[m].label}</option>)}</Select>}</Field>
            <div className="text-[0.95rem] text-ink-2"><div className="mb-1.5 font-semibold text-ink">Waluta i strefa czasowa</div>PLN · Europe/Warsaw</div>
            <label className="flex items-start gap-3 md:col-span-2">
              <input type="checkbox" className="mt-1 size-5" checked={st.autoReoptimize} onChange={(e) => actions.updateSettings({ autoReoptimize: e.target.checked })} />
              <span><b>Przeliczaj trasy automatycznie po dodaniu lub zmianie wizyt</b><br /><span className="text-[0.92rem] text-ink-2">Gdy aktywny jest plan zoptymalizowany i dojdzie nowa wizyta, aplikacja sama przeliczy trasy i pokaże, kto dostał wizytę, kto zmienił trasę albo dlaczego wizyta się nie mieści.</span></span>
            </label>
            <Field label="Próg zmiany Mikołaja przy przeliczaniu (min)" hint="Wizyta przechodzi do innego Mikołaja tylko, gdy to skraca jazdę o więcej niż tyle minut. 0 = zawsze najkrótsze trasy.">{(id) => <Input id={id} inputMode="numeric" value={st.changePenaltyMin} onChange={(e) => actions.updateSettings({ changePenaltyMin: Math.max(0, Math.min(60, Number(e.target.value) || 0)) })} />}</Field>
          </div>
          <div className="mt-5">
            <button className="font-semibold text-navy hover:underline" aria-expanded={adv} onClick={() => setAdv((x) => !x)}>{adv ? '▾' : '▸'} Ustawienia zaawansowane</button>
            {adv && (
              <div className="mt-3 grid gap-5 md:grid-cols-2">
                <Field label="Liczba sąsiednich wizyt (bardzo duże plany)" hint="Więcej = dokładniej, ale więcej zapytań o trasy">{(id) => <Input id={id} inputMode="numeric" value={st.candidateNeighbors} onChange={(e) => actions.updateSettings({ candidateNeighbors: Math.max(4, Math.min(40, Number(e.target.value) || 12)) })} />}</Field>
                <Field label="Emisja CO₂ (kg na litr paliwa)" hint="Benzyna ok. 2,3; diesel ok. 2,6">{(id) => <Input id={id} inputMode="decimal" defaultValue={st.co2PerLiter} onBlur={(e) => actions.updateSettings({ co2PerLiter: num(e.target.value) ?? 2.3 })} />}</Field>
                <div className="md:col-span-2"><Button onClick={() => { travelCache.clear(); toast({ tone: 'ok', text: 'Wyczyszczono zapamiętane czasy przejazdu.' }) }}>Wyczyść zapamiętane czasy przejazdu ({travelCache.size})</Button></div>
              </div>
            )}
          </div>
        </Card>

        <Card title={<span className="flex items-center gap-2"><Map className="size-5" /> Mapy i trasy</span>}>
          <div className="space-y-5">
            <Notice tone="info" title="Mapy OpenStreetMap – całkowicie za darmo">Aplikacja nie potrzebuje żadnych kluczy, kont ani karty. Czasy przejazdu są liczone po prawdziwych drogach, ale bez korków. Sprawdzanie adresów trwa ok. 1–3 sekund na adres. Linki „Otwórz trasę w Google Maps” dla Mikołajów to zwykłe darmowe linki.</Notice>
          </div>
        </Card>

        <OnlineSettings />
      </div>
    </div>
  )
}

function TestDataPanel() {
  const s = useAppState()
  const { toast, confirm } = useUi()
  const [nd, setNd] = useState('15')
  const [nv, setNv] = useState('160')
  const [replace, setReplace] = useState(true)
  const testCount = s.visits.filter(isTestVisit).length + s.drivers.filter(isTestDriver).length
  const generate = async () => {
    const d = Math.max(1, Math.min(50, Number(nd) || 0))
    const v = Math.max(1, Math.min(1000, Number(nv) || 0))
    const msg = replace
      ? `Wszystkie obecne wizyty, Mikołaje i plany zostaną usunięte i zastąpione: ${d} losowych Mikołajów i ${v} losowych wizyt na ${s.currentDate}. Możesz to cofnąć przyciskiem „Cofnij”.`
      : `Do obecnych danych zostanie dodanych ${d} losowych Mikołajów i ${v} losowych wizyt na ${s.currentDate}.`
    if (!(await confirm({ title: 'Wygenerować dane testowe?', message: msg, confirmLabel: 'Wygeneruj', danger: replace }))) return
    const r = seededRand(Date.now())
    actions.loadTestData(generateDrivers(d, r), generateVisits(v, s.currentDate, r), replace)
    toast({ tone: 'ok', text: `Wygenerowano ${d} Mikołajów i ${v} wizyt (test). Przejdź do „Optymalizacja tras”.` })
  }
  return (
    <div className="border-t border-line pt-4">
      <div className="mb-2 font-semibold">Dane testowe (losowe)</div>
      <p className="mb-3 text-[0.93rem] text-ink-2">Losowi Mikołajowie (różne godziny pracy, przerwy, adresy) i losowe wizyty (różne godziny i czasy trwania) w Warszawie i okolicach. Punkty na mapie są losowane w dzielnicach – adresy są orientacyjne, oznaczone „(test)”.</p>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Mikołajów">{(id) => <Input id={id} inputMode="numeric" value={nd} onChange={(e) => setNd(e.target.value)} className="w-24" />}</Field>
        <Field label="Wizyt">{(id) => <Input id={id} inputMode="numeric" value={nv} onChange={(e) => setNv(e.target.value)} className="w-28" />}</Field>
        <Button variant="primary" onClick={generate}>Wygeneruj</Button>
      </div>
      <label className="mt-3 flex items-center gap-3 text-[0.95rem]"><input type="checkbox" className="size-5" checked={replace} onChange={(e) => setReplace(e.target.checked)} /> Zastąp obecne dane (zalecane do testów)</label>
      {testCount > 0 && <Button className="mt-3" variant="ghost" icon={<Trash2 className="size-4" />} onClick={() => { actions.removeTestData(isTestDriver, isTestVisit); toast({ tone: 'info', text: 'Usunięto dane testowe.', action: { label: 'Cofnij', run: () => store.undo() } }) }}>Usuń dane testowe ({testCount})</Button>}
    </div>
  )
}

function OnlineSettings() {
  const s = useAppState()
  const on = useOnline()
  const [v, setV] = useState(s.settings.onlineApiUrl ?? DEFAULT_API)
  const [err, setErr] = useState<string | null>(null)
  const { toast } = useUi()
  return (
    <Card title={<span className="flex items-center gap-2"><Globe className="size-5" /> Zamówienia online</span>}>
      <div className="space-y-4">
        <p className="text-[0.95rem] text-ink-2">Połączenie ze stroną zamówień dla klientów. Zatwierdzone zamówienia same trafiają do wizyt. Hasło koordynatora nie jest zapisywane – logujesz się w zakładce <Link className="font-semibold text-navy underline" to="/zamowienia">Zamówienia online</Link>.</p>
        <Field label="Adres API zamówień" hint="np. https://mikolaje.twoja-nazwa.workers.dev" error={err}>
          {(id) => <Input id={id} value={v} onChange={(e) => setV(e.target.value)} placeholder="https://…" inputMode="url" />}
        </Field>
        <div className="flex flex-wrap gap-3">
          <Button
            variant="primary"
            onClick={() => {
              if (!v.trim()) {
                onlineLogout()
                actions.updateSettings({ onlineApiUrl: undefined })
                setErr(null)
                return toast({ tone: 'info', text: 'Odłączono zamówienia online.' })
              }
              const bad = validApiUrl(v)
              setErr(bad)
              if (bad) return
              actions.updateSettings({ onlineApiUrl: v.trim().replace(/\/+$/, '') })
              toast({ tone: 'ok', text: 'Zapisano adres API zamówień.' })
            }}
          >
            Zapisz
          </Button>
          {on.session && <Button variant="ghost" onClick={onlineLogout}>Wyloguj z zamówień online</Button>}
        </div>
      </div>
    </Card>
  )
}

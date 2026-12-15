import { useRef, useState } from 'react'
import { Database, Eye, EyeOff, KeyRound, Map, Upload, Fuel, Trash2 } from 'lucide-react'
import type { OptimizationMode } from '../lib/types'
import { actions, emptyState, store, useAppState } from '../lib/store'
import { MODES } from '../lib/optimizer/solve'
import { travelCache } from '../lib/routing/travel'
import { backupJson, download, parseBackup } from '../lib/export/files'
import { demoDrivers, demoVisits } from '../lib/demo'
import { Button, Card, Field, Input, Notice, PageHeader, Select, useUi } from '../components/ui'

function num(v: string): number | undefined {
  const n = Number(v.replace(',', '.'))
  return v.trim() && Number.isFinite(n) && n > 0 ? n : undefined
}

function Secret({ id, value, onChange, placeholder }: { id: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  const [show, setShow] = useState(false)
  return (
    <div className="flex gap-2">
      <Input id={id} type={show ? 'text' : 'password'} autoComplete="off" spellCheck={false} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value.trim())} />
      <Button type="button" onClick={() => setShow((x) => !x)} icon={show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}>{show ? 'Ukryj' : 'Pokaż'}</Button>
    </div>
  )
}

export default function SettingsPage() {
  const s = useAppState()
  const st = s.settings
  const { toast, confirm } = useUi()
  const fileRef = useRef<HTMLInputElement>(null)
  const [adv, setAdv] = useState(false)

  return (
    <div className="anim-rise">
      <PageHeader title="Ustawienia" description="Zmiany zapisują się automatycznie. Klucze API są przechowywane tylko w tej przeglądarce – nie trafiają do kopii zapasowej ani na GitHub." />
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title={<span className="flex items-center gap-2"><Map className="size-5" /> Mapy i trasy</span>}>
          <div className="space-y-5">
            <Field label="Dostawca map">
              {(id) => (
                <Select id={id} value={st.provider} onChange={(e) => actions.updateSettings({ provider: e.target.value as 'google' | 'osm' })}>
                  <option value="osm">OpenStreetMap – całkowicie darmowe (zalecane)</option>
                  <option value="google">Google Maps – wymaga konta Google z kartą (korki)</option>
                </Select>
              )}
            </Field>
            {st.provider === 'google' && (
              <>
                <Field label="Klucz Google Maps API" hint="Po zmianie klucza odśwież stronę (F5).">{(id) => <Secret id={id} value={st.googleApiKey} onChange={(v) => actions.updateSettings({ googleApiKey: v })} placeholder="AIza…" />}</Field>
                <details className="rounded-xl border border-line bg-paper px-4 py-3 text-[0.93rem]">
                  <summary className="cursor-pointer font-semibold">Jak zdobyć klucz Google Maps? (instrukcja krok po kroku)</summary>
                  <ol className="mt-2 list-decimal space-y-1 pl-5 text-ink-2">
                    <li>Wejdź na console.cloud.google.com i zaloguj się kontem Google.</li>
                    <li>Utwórz projekt (np. „SantaRoute”) i podepnij konto rozliczeniowe (Google wymaga karty; przy tej skali zwykle mieścisz się w darmowym limicie).</li>
                    <li>W „Interfejsy API i usługi → Biblioteka” włącz: <b>Maps JavaScript API</b>, <b>Geocoding API</b>, <b>Routes API</b>.</li>
                    <li>W „Dane logowania” utwórz <b>klucz API</b>.</li>
                    <li>Ogranicz klucz: „Ograniczenia aplikacji → Witryny (strony odsyłające HTTP)” i dodaj adres tej strony (np. <code>https://twoja-nazwa.github.io/*</code>). Ogranicz też interfejsy API do trzech powyższych.</li>
                    <li>Wklej klucz powyżej i odśwież stronę.</li>
                  </ol>
                </details>
                <label className="flex items-center gap-3">
                  <input type="checkbox" className="size-5" checked={st.useTraffic} onChange={(e) => actions.updateSettings({ useTraffic: e.target.checked })} />
                  Uwzględniaj prognozę ruchu drogowego (dla przyszłych dni)
                </label>
              </>
            )}
            {st.provider === 'osm' && <Notice tone="info" title="Całkowicie za darmo">OpenStreetMap nie wymaga konta, klucza ani karty. Czasy przejazdu są realne (po drogach), ale bez korków. Sprawdzanie adresów trwa ok. 1–3 sekund na adres. Linki „Otwórz trasę w Google Maps” dla Mikołajów działają też bez klucza i są darmowe.</Notice>}
          </div>
        </Card>

        <Card title={<span className="flex items-center gap-2"><KeyRound className="size-5" /> Odczyt screenshotów (AI)</span>}>
          <div className="space-y-5">
            <Field label="Klucz Claude API (Anthropic)" hint="Płatne za każde użycie. Za darmo: wrzuć screenshoty do rozmowy z asystentem i zaimportuj gotowy plik CSV/JSON.">{(id) => <Secret id={id} value={st.claudeApiKey} onChange={(v) => actions.updateSettings({ claudeApiKey: v })} placeholder="sk-ant-…" />}</Field>
            <details className="rounded-xl border border-line bg-paper px-4 py-3 text-[0.93rem]">
              <summary className="cursor-pointer font-semibold">Jak zdobyć klucz Claude API?</summary>
              <ol className="mt-2 list-decimal space-y-1 pl-5 text-ink-2">
                <li>Wejdź na platform.claude.com i załóż konto (to inne konto niż claude.ai).</li>
                <li>W „Billing” doładuj niewielką kwotę (odczyt jednego screena kosztuje zwykle kilka groszy).</li>
                <li>W „API Keys” utwórz klucz i wklej go powyżej.</li>
              </ol>
              <p className="mt-2 text-ink-2">Klucz jest zapisany tylko w tej przeglądarce i wysyłany wyłącznie do api.anthropic.com. Nie używaj tej aplikacji na cudzym komputerze z zapisanym kluczem.</p>
            </details>
            <Field label="Model">{(id) => <Select id={id} value={st.claudeModel} onChange={(e) => actions.updateSettings({ claudeModel: e.target.value })}><option value="claude-opus-5-5">Claude Opus 5.5 (najdokładniejszy)</option><option value="claude-sonnet-5-5">Claude Sonnet 5.5 (tańszy)</option></Select>}</Field>
          </div>
        </Card>

        <Card title={<span className="flex items-center gap-2"><Fuel className="size-5" /> Planowanie i koszty</span>}>
          <div className="grid gap-5 md:grid-cols-2">
            <Field label="Domyślny czas wizyty (min)">{(id) => <Input id={id} inputMode="numeric" value={st.defaultDuration} onChange={(e) => actions.updateSettings({ defaultDuration: Math.max(5, Number(e.target.value) || 30) })} />}</Field>
            <Field label="Bufor na parkowanie i dojście (min)" hint="Doliczany przed każdą wizytą">{(id) => <Input id={id} inputMode="numeric" value={st.bufferMinutes} onChange={(e) => actions.updateSettings({ bufferMinutes: Math.max(0, Math.min(60, Number(e.target.value) || 0)) })} />}</Field>
            <Field label="Cena paliwa (zł / litr)" hint="Potrzebna do wyliczenia oszczędności w złotówkach">{(id) => <Input id={id} inputMode="decimal" defaultValue={st.fuelPrice ?? ''} placeholder="np. 6,29" onBlur={(e) => actions.updateSettings({ fuelPrice: num(e.target.value) })} />}</Field>
            <Field label="Domyślne spalanie (l/100 km)" hint="Gdy Mikołaj nie ma podanego własnego">{(id) => <Input id={id} inputMode="decimal" defaultValue={st.defaultConsumption ?? ''} placeholder="np. 7,5" onBlur={(e) => actions.updateSettings({ defaultConsumption: num(e.target.value) })} />}</Field>
            <Field label="Domyślny tryb optymalizacji">{(id) => <Select id={id} value={st.defaultMode} onChange={(e) => actions.updateSettings({ defaultMode: e.target.value as OptimizationMode })}>{(Object.keys(MODES) as OptimizationMode[]).map((m) => <option key={m} value={m}>{MODES[m].label}</option>)}</Select>}</Field>
            <div className="text-[0.95rem] text-ink-2"><div className="mb-1.5 font-semibold text-ink">Waluta i strefa czasowa</div>PLN · Europe/Warsaw</div>
          </div>
          <div className="mt-5">
            <button className="font-semibold text-navy hover:underline" aria-expanded={adv} onClick={() => setAdv((x) => !x)}>{adv ? '▾' : '▸'} Ustawienia zaawansowane</button>
            {adv && (
              <div className="mt-3 grid gap-5 md:grid-cols-2">
                <Field label="Liczba sąsiednich wizyt (duże plany, Google)" hint="Więcej = dokładniej, ale więcej zapytań do Google">{(id) => <Input id={id} inputMode="numeric" value={st.candidateNeighbors} onChange={(e) => actions.updateSettings({ candidateNeighbors: Math.max(4, Math.min(40, Number(e.target.value) || 12)) })} />}</Field>
                <Field label="Emisja CO₂ (kg na litr paliwa)" hint="Benzyna ok. 2,3; diesel ok. 2,6">{(id) => <Input id={id} inputMode="decimal" defaultValue={st.co2PerLiter} onBlur={(e) => actions.updateSettings({ co2PerLiter: num(e.target.value) ?? 2.3 })} />}</Field>
                <div className="md:col-span-2"><Button onClick={() => { travelCache.clear(); toast({ tone: 'ok', text: 'Wyczyszczono zapamiętane czasy przejazdu.' }) }}>Wyczyść zapamiętane czasy przejazdu ({travelCache.size})</Button></div>
              </div>
            )}
          </div>
        </Card>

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
                  store.replaceAll({ ...data, settings: { ...data.settings, googleApiKey: st.googleApiKey, claudeApiKey: st.claudeApiKey } })
                  toast({ tone: 'ok', text: 'Wczytano kopię zapasową.' })
                } catch (err) {
                  toast({ tone: 'error', text: err instanceof Error ? err.message : 'Nie udało się wczytać pliku.' })
                }
              }} />
              <Button icon={<Upload className="size-4" />} onClick={() => fileRef.current?.click()}>Wczytaj kopię zapasową</Button>
            </div>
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
                if (!(await confirm({ title: 'Usunąć WSZYSTKIE dane?', message: 'Zostaną usunięte wszystkie wizyty, Mikołaje i plany z tej przeglądarki. Ustawienia i klucze API zostaną zachowane. Zalecamy najpierw pobrać kopię zapasową. Do czasu odświeżenia strony możesz jeszcze użyć „Cofnij”.', confirmLabel: 'Usuń wszystkie dane', danger: true }))) return
                store.update((x) => ({ ...emptyState(), settings: x.settings, currentDate: x.currentDate }), 'Usunięcie wszystkich danych')
                toast({ tone: 'info', text: 'Usunięto wszystkie dane.', action: { label: 'Cofnij', run: () => store.undo() } })
              }}>Usuń wszystkie dane</Button>
            </div>
          </div>
        </Card>
      </div>
    </div>
  )
}

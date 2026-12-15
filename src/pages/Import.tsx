import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, FileUp, ImagePlus, Trash2, Upload } from 'lucide-react'
import clsx from 'clsx'
import { actions, store, useAppState } from '../lib/store'
import { extractFromImage, fileToImageInput, hashFile, ExtractionError } from '../lib/extract/claude'
import { checkDraft, draftToVisit, parseImportFile, toDraft, type Draft, type FieldName } from '../lib/extract/draft'
import { geocode, visitQuery } from '../lib/geocode'
import { Badge, Button, Card, Notice, PageHeader, Progress, useUi } from '../components/ui'

const DRAFTS_KEY = 'santaroute:drafts:v1'
const HASHES_KEY = 'santaroute:imagehashes:v1'

function loadDrafts(): Draft[] {
  try {
    return JSON.parse(localStorage.getItem(DRAFTS_KEY) ?? '[]')
  } catch {
    return []
  }
}

export default function ImportPage() {
  const s = useAppState()
  const nav = useNavigate()
  const { toast, confirm } = useUi()
  const [drafts, setDrafts] = useState<Draft[]>(loadDrafts)
  const [tab, setTab] = useState<'ai' | 'file'>(s.settings.claudeApiKey ? 'ai' : 'file')
  const [busy, setBusy] = useState<{ label: string; done: number; total: number } | null>(null)
  const [messages, setMessages] = useState<{ tone: 'warn' | 'error'; text: string }[]>([])
  const imgInput = useRef<HTMLInputElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  // szkice przetrwają odświeżenie strony
  useEffect(() => {
    try {
      localStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts))
    } catch {
      /* brak miejsca */
    }
  }, [drafts])

  const checks = useMemo(() => drafts.map((d) => checkDraft(d, s.visits, drafts)), [drafts, s.visits])
  const ready = drafts.filter((d, i) => d.include && !checks[i].errors.length && !checks[i].duplicateOf)
  const blocked = drafts.filter((d, i) => d.include && (checks[i].errors.length || checks[i].duplicateOf))

  const addRaw = (raws: Parameters<typeof toDraft>[0][]) => {
    setDrafts((prev) => {
      const next = [...prev, ...raws.map((r, i) => toDraft(r, s.currentDate, s.settings.defaultDuration, prev.length + i))]
      // duplikaty domyślnie odznaczone
      return next.map((d) => {
        const c = checkDraft(d, store.get().visits, next)
        return c.duplicateOf && prev.indexOf(d) === -1 ? { ...d, include: false } : d
      })
    })
  }

  const onImages = async (files: FileList | null) => {
    if (!files?.length) return
    const list = [...files]
    const known = new Set<string>(JSON.parse(localStorage.getItem(HASHES_KEY) ?? '[]'))
    const msgs: typeof messages = []
    setBusy({ label: 'Odczytywanie screenshotów', done: 0, total: list.length })
    let found = 0
    for (let i = 0; i < list.length; i++) {
      const f = list[i]
      try {
        const h = await hashFile(f)
        if (known.has(h)) {
          const again = await confirm({ title: 'Ten screenshot był już wgrany', message: `Plik „${f.name}” został już wcześniej odczytany. Odczytać go ponownie? (Wizyty, które już są w systemie, i tak zostaną oznaczone jako duplikaty.)`, confirmLabel: 'Odczytaj ponownie' })
          if (!again) {
            setBusy({ label: 'Odczytywanie screenshotów', done: i + 1, total: list.length })
            continue
          }
        }
        const img = await fileToImageInput(f)
        const { bookings, problems } = await extractFromImage(s.settings.claudeApiKey, s.settings.claudeModel, img, s.currentDate)
        known.add(h)
        found += bookings.length
        if (problems) msgs.push({ tone: 'warn', text: `${f.name}: ${problems}` })
        if (!bookings.length) msgs.push({ tone: 'warn', text: `${f.name}: nie znaleziono żadnej rezerwacji.` })
        addRaw(bookings)
      } catch (e) {
        msgs.push({ tone: 'error', text: `${f.name}: ${e instanceof ExtractionError ? e.userMessage : 'nie udało się odczytać pliku.'}` })
        if (e instanceof ExtractionError && /klucz/i.test(e.userMessage)) break
      }
      setBusy({ label: 'Odczytywanie screenshotów', done: i + 1, total: list.length })
    }
    localStorage.setItem(HASHES_KEY, JSON.stringify([...known]))
    setBusy(null)
    setMessages(msgs)
    if (found) toast({ tone: 'ok', text: `Odczytano ${found} rezerwacji. Sprawdź je poniżej przed zatwierdzeniem.` })
  }

  const onFile = async (files: FileList | null) => {
    const f = files?.[0]
    if (!f) return
    try {
      const raws = parseImportFile(await f.text())
      addRaw(raws)
      toast({ tone: 'ok', text: `Wczytano ${raws.length} wizyt z pliku. Sprawdź je poniżej.` })
    } catch (e) {
      toast({ tone: 'error', text: e instanceof Error ? e.message : 'Nie udało się wczytać pliku.' })
    }
  }

  const approve = async () => {
    const toAdd = ready.map(draftToVisit)
    const before = store.get().visits.length
    actions.addVisits(toAdd, `Import ${toAdd.length} wizyt`)
    const added = store.get().visits.slice(before)
    setDrafts((d) => d.filter((x) => !ready.includes(x)))
    toast({ tone: 'ok', text: `Dodano ${added.length} wizyt. Sprawdzam adresy na mapie…` })
    setBusy({ label: 'Sprawdzanie adresów', done: 0, total: added.length })
    let bad = 0
    for (let i = 0; i < added.length; i++) {
      const v = added[i]
      const geo = await geocode(store.get().settings, visitQuery(v))
      actions.updateVisit(v.id, { geo: { ...geo, query: visitQuery(v) } })
      if (geo.status !== 'ok') bad++
      setBusy({ label: 'Sprawdzanie adresów', done: i + 1, total: added.length })
    }
    setBusy(null)
    const dates = [...new Set(toAdd.map((v) => v.date))]
    if (dates.length === 1 && dates[0] !== store.get().currentDate) actions.setDate(dates[0])
    toast({ tone: bad ? 'warn' : 'ok', text: bad ? `${bad} adresów wymaga sprawdzenia – zobacz listę wizyt.` : 'Wszystkie adresy potwierdzone.' })
    if (!drafts.length || drafts.every((d) => ready.includes(d))) nav('/wizyty')
  }

  const update = (key: string, patch: Partial<Draft>) =>
    setDrafts((ds) => ds.map((d) => (d.key === key ? { ...d, ...patch, uncertain: d.uncertain.filter((f) => !(f in patch)) } : d)))

  return (
    <div className="anim-rise">
      <Link to="/wizyty" className="mb-4 inline-flex items-center gap-2 font-semibold text-navy hover:underline"><ArrowLeft className="size-4" /> Wróć do listy wizyt</Link>
      <PageHeader step="Krok 2–3" title="Dodaj wizyty z rezerwacji" description="Wgraj zrzuty ekranu z rezerwacjami. Odczytane dane zawsze sprawdzasz i zatwierdzasz sam – nic nie trafia do planu bez Twojej zgody." />

      <div className="mb-5 flex gap-2" role="tablist">
        {[
          ['ai', 'Screenshoty (odczyt przez AI)'],
          ['file', 'Plik z wizytami (Excel CSV / JSON)'],
        ].map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k as 'ai' | 'file')}
            className={clsx('h-11 rounded-xl px-5 font-semibold', tab === k ? 'bg-navy text-white' : 'border border-line-strong bg-white text-ink-2 hover:bg-navy-50')}>
            {l}
          </button>
        ))}
      </div>

      {tab === 'ai' ? (
        <Card>
          {!s.settings.claudeApiKey ? (
            <Notice tone="warn" title="Odczyt AI wymaga klucza Claude API" action={<Link to="/ustawienia"><Button size="sm">Przejdź do Ustawień</Button></Link>}>
              Wpisz klucz w Ustawieniach (sekcja „Odczyt screenshotów”). Bez klucza możesz zaimportować plik z wizytami w drugiej zakładce.
            </Notice>
          ) : (
            <div
              className="flex flex-col items-center rounded-2xl border-2 border-dashed border-line-strong bg-paper px-6 py-12 text-center"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault()
                onImages(e.dataTransfer.files)
              }}
            >
              <ImagePlus className="size-12 text-navy/60" aria-hidden />
              <div className="mt-3 text-lg font-semibold">Przeciągnij tu screenshoty albo wybierz z komputera</div>
              <p className="mt-1 text-ink-2">PNG lub JPG, można kilka naraz. Każdy obraz jest wysyłany do Claude API wyłącznie w celu odczytu.</p>
              <input ref={imgInput} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={(e) => { onImages(e.target.files); e.target.value = '' }} />
              <Button className="mt-5" variant="primary" size="lg" icon={<Upload className="size-5" />} onClick={() => imgInput.current?.click()} disabled={!!busy}>Dodaj screenshoty</Button>
            </div>
          )}
        </Card>
      ) : (
        <Card>
          <div className="flex flex-wrap items-center gap-5">
            <div className="flex-1">
              <p className="text-ink-2">Plik CSV (z Excela, separator „;”) z kolumnami: <b>Klient; Ulica; Kod pocztowy; Miasto; Telefon; Data; Godzina; Czas trwania; Uwagi</b> – albo plik JSON z listą wizyt (np. przygotowany przez asystenta).</p>
            </div>
            <input ref={fileInput} type="file" accept=".csv,.json,text/csv,application/json" hidden onChange={(e) => { onFile(e.target.files); e.target.value = '' }} />
            <Button variant="primary" size="lg" icon={<FileUp className="size-5" />} onClick={() => fileInput.current?.click()}>Wybierz plik</Button>
          </div>
        </Card>
      )}

      {busy && (
        <div className="mt-5"><Card><div className="mb-2 font-semibold">{busy.label}… {busy.done} z {busy.total}</div><Progress value={busy.total ? busy.done / busy.total : null} /></Card></div>
      )}
      {messages.length > 0 && <div className="mt-5 space-y-2">{messages.map((m, i) => <Notice key={i} tone={m.tone}>{m.text}</Notice>)}</div>}

      {drafts.length > 0 && (
        <div className="mt-7">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold">Sprawdź odczytane wizyty ({drafts.length})</h2>
              <p className="text-ink-2">Pola na <span className="rounded bg-gold-50 px-1 text-gold">żółto</span> wymagają sprawdzenia, na <span className="rounded bg-berry-50 px-1 text-berry">czerwono</span> – poprawienia. Kliknij pole, aby je zmienić.</p>
            </div>
            <div className="flex gap-3">
              <Button variant="ghost" className="text-berry" icon={<Trash2 className="size-4" />} onClick={async () => (await confirm({ title: 'Odrzucić wszystkie odczytane wizyty?', message: 'Lista do sprawdzenia zostanie wyczyszczona. Wizyty już dodane do systemu nie zmienią się.', confirmLabel: 'Odrzuć wszystkie', danger: true })) && setDrafts([])}>Odrzuć wszystkie</Button>
              <Button variant="success" size="lg" icon={<CheckCircle2 className="size-5" />} disabled={!ready.length || !!busy} onClick={approve}>Zatwierdź wizyty ({ready.length})</Button>
            </div>
          </div>
          {blocked.length > 0 && <div className="mb-3"><Notice tone="warn">Zaznaczone wizyty z błędami lub duplikaty ({blocked.length}) nie zostaną dodane, dopóki nie poprawisz błędów lub nie odznaczysz duplikatów.</Notice></div>}
          <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-card">
            <table className="w-full text-[0.92rem]">
              <thead className="border-b border-line bg-paper text-left text-[0.82rem] font-semibold text-ink-2">
                <tr>
                  <th className="px-3 py-2.5">Dodać?</th>
                  <th className="px-2 py-2.5">Klient</th>
                  <th className="px-2 py-2.5">Ulica i numer</th>
                  <th className="px-2 py-2.5">Kod</th>
                  <th className="px-2 py-2.5">Miasto</th>
                  <th className="px-2 py-2.5">Telefon</th>
                  <th className="px-2 py-2.5">Data</th>
                  <th className="px-2 py-2.5">Godz.</th>
                  <th className="px-2 py-2.5">Min</th>
                  <th className="px-2 py-2.5">Uwagi</th>
                  <th className="px-3 py-2.5">Ocena</th>
                </tr>
              </thead>
              <tbody>
                {drafts.map((d, i) => {
                  const c = checks[i]
                  const cell = (field: FieldName, key: keyof Draft, w: string) => {
                    const err = c.errors.some((e) => e.field === field)
                    const warn = c.warnings.some((e) => e.field === field)
                    return (
                      <td className="px-1.5 py-2">
                        <input
                          aria-label={`${field} – wiersz ${i + 1}`}
                          value={String(d[key] ?? '')}
                          onChange={(e) => update(d.key, { [key]: e.target.value } as Partial<Draft>)}
                          title={[...c.errors, ...c.warnings].filter((x) => x.field === field).map((x) => x.message).join(' ')}
                          className={clsx('h-9 rounded-lg border px-2', w, err ? 'border-berry bg-berry-50' : warn ? 'border-gold/50 bg-gold-50' : 'border-line bg-white')}
                        />
                      </td>
                    )
                  }
                  return (
                    <tr key={d.key} className={clsx('border-b border-line last:border-0 align-top', !d.include && 'opacity-50')}>
                      <td className="px-3 py-2"><input type="checkbox" className="mt-2 size-5" checked={d.include} aria-label={`Dodać wiersz ${i + 1}`} onChange={(e) => update(d.key, { include: e.target.checked })} /></td>
                      {cell('customerName', 'customerName', 'w-40')}
                      {cell('street', 'street', 'w-48')}
                      {cell('postalCode', 'postalCode', 'w-20')}
                      {cell('city', 'city', 'w-28')}
                      {cell('phone', 'phone', 'w-32')}
                      {cell('date', 'date', 'w-28')}
                      {cell('start', 'start', 'w-16')}
                      {cell('duration', 'duration', 'w-14')}
                      {cell('notes', 'notes', 'w-44')}
                      <td className="min-w-52 px-3 py-2 text-[0.85rem]">
                        {c.duplicateOf ? <Badge tone="error">Duplikat: {c.duplicateOf.label}</Badge> : c.errors.length ? <Badge tone="error">Do poprawy</Badge> : c.warnings.length ? <Badge tone="warn">Do sprawdzenia</Badge> : <Badge tone="ok">W porządku</Badge>}
                        {d.confidence != null && <div className="mt-1 text-muted">Pewność odczytu: {Math.round(d.confidence * 100)}%</div>}
                        <ul className="mt-1 space-y-0.5">
                          {[...c.errors, ...c.warnings].slice(0, 3).map((m, j) => (
                            <li key={j} className={j < c.errors.length ? 'text-berry' : 'text-gold'}>• {m.message}</li>
                          ))}
                        </ul>
                        {d.sourceImage && <div className="mt-1 text-muted">Źródło: {d.sourceImage}</div>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}

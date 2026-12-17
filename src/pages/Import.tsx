import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, FileUp, Trash2 } from 'lucide-react'
import clsx from 'clsx'
import { actions, store, useAppState } from '../lib/store'
import { checkDraft, draftToVisit, parseImportFile, toDraft, type Draft, type FieldName } from '../lib/extract/draft'
import { geocode, visitQuery } from '../lib/geocode'
import { Badge, Button, Card, Notice, PageHeader, Progress, useUi } from '../components/ui'

const DRAFTS_KEY = 'santaroute:drafts:v1'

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
  const [busy, setBusy] = useState<{ label: string; done: number; total: number } | null>(null)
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
      <PageHeader step="Krok 2–3" title="Dodaj wizyty z rezerwacji" description="Wczytaj plik z wizytami (z Excela albo przygotowany przez asystenta ze screenshotów). Dane zawsze sprawdzasz i zatwierdzasz sam – nic nie trafia do planu bez Twojej zgody." />

        <Card>
          <div className="flex flex-wrap items-center gap-5">
            <div className="flex-1">
              <p className="text-ink-2">Plik CSV (z Excela, separator „;”) z kolumnami: <b>Klient; Ulica; Kod pocztowy; Miasto; Telefon; Data; Godzina; Czas trwania; Uwagi</b> – albo plik JSON z listą wizyt (np. przygotowany przez asystenta).</p>
            </div>
            <input ref={fileInput} type="file" accept=".csv,.json,text/csv,application/json" hidden onChange={(e) => { onFile(e.target.files); e.target.value = '' }} />
            <Button variant="primary" size="lg" icon={<FileUp className="size-5" />} onClick={() => fileInput.current?.click()}>Wybierz plik</Button>
          </div>
        </Card>

      {busy && (
        <div className="mt-5"><Card><div className="mb-2 font-semibold">{busy.label}… {busy.done} z {busy.total}</div><Progress value={busy.total ? busy.done / busy.total : null} /></Card></div>
      )}

      {drafts.length > 0 && (
        <div className="mt-7">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold">Sprawdź wczytane wizyty ({drafts.length})</h2>
              <p className="text-ink-2">Pola na <span className="rounded bg-gold-50 px-1 text-gold">żółto</span> wymagają sprawdzenia, na <span className="rounded bg-berry-50 px-1 text-berry">czerwono</span> – poprawienia. Kliknij pole, aby je zmienić.</p>
            </div>
            <div className="flex gap-3">
              <Button variant="ghost" className="text-berry" icon={<Trash2 className="size-4" />} onClick={async () => (await confirm({ title: 'Odrzucić wszystkie odczytane wizyty?', message: 'Lista do sprawdzenia zostanie wyczyszczona. Wizyty już dodane do systemu nie zmienią się.', confirmLabel: 'Odrzuć wszystkie', danger: true })) && setDrafts([])}>Odrzuć wszystkie</Button>
              <Button variant="success" size="lg" icon={<CheckCircle2 className="size-5" />} disabled={!ready.length || !!busy} onClick={approve}>Zatwierdź wizyty ({ready.length})</Button>
            </div>
          </div>
          {blocked.length > 0 && <div className="mb-3"><Notice tone="warn">Zaznaczone wizyty z błędami lub duplikaty ({blocked.length}) nie zostaną dodane, dopóki nie poprawisz błędów lub nie odznaczysz duplikatów.</Notice></div>}
          <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-card">
            <table className="stack-table w-full text-[0.92rem]">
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
                  const cell = (field: FieldName, key: keyof Draft, w: string, label: string) => {
                    const err = c.errors.some((e) => e.field === field)
                    const warn = c.warnings.some((e) => e.field === field)
                    return (
                      <td data-label={label} className="px-1.5 py-2">
                        <input
                          aria-label={`${field} – wiersz ${i + 1}`}
                          value={String(d[key] ?? '')}
                          onChange={(e) => update(d.key, { [key]: e.target.value } as Partial<Draft>)}
                          title={[...c.errors, ...c.warnings].filter((x) => x.field === field).map((x) => x.message).join(' ')}
                          className={clsx('h-11 rounded-lg border px-2 max-md:w-full md:h-9', w, err ? 'border-berry bg-berry-50' : warn ? 'border-gold/50 bg-gold-50' : 'border-line bg-white')}
                        />
                      </td>
                    )
                  }
                  return (
                    <tr key={d.key} className={clsx('border-b border-line last:border-0 align-top', !d.include && 'opacity-50')}>
                      <td className="px-3 py-2"><label className="flex items-center gap-2 font-semibold"><input type="checkbox" className="size-5 md:mt-2" checked={d.include} aria-label={`Dodać wiersz ${i + 1}`} onChange={(e) => update(d.key, { include: e.target.checked })} /><span className="md:hidden">Dodać wizytę {i + 1}</span></label></td>
                      {cell('customerName', 'customerName', 'w-40', 'Klient')}
                      {cell('street', 'street', 'w-48', 'Ulica i numer')}
                      {cell('postalCode', 'postalCode', 'w-20', 'Kod')}
                      {cell('city', 'city', 'w-28', 'Miasto')}
                      {cell('phone', 'phone', 'w-32', 'Telefon')}
                      {cell('date', 'date', 'w-28', 'Data')}
                      {cell('start', 'start', 'w-16', 'Godzina')}
                      {cell('duration', 'duration', 'w-14', 'Minuty')}
                      {cell('notes', 'notes', 'w-44', 'Uwagi')}
                      <td className="px-3 py-2 text-[0.85rem] md:min-w-52">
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

import { Fragment, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, CalendarDays, Check, ImagePlus, Lock, Pencil, Plus, Search, Trash2, Download, Printer, X, ChevronRight, ChevronsUpDown } from 'lucide-react'
import clsx from 'clsx'
import type { Geo, Visit } from '../lib/types'
import { actions, planForDate, store, useAppState } from '../lib/store'
import { fmtTime, parseTime, normalizeDate } from '../lib/time'
import { geocode, geoUsable, visitQuery } from '../lib/geocode'
import { usePlanEval } from '../hooks/usePlanEval'
import { visitsToCsv, download, safeFilename } from '../lib/export/files'
import { normalizePostal } from '../lib/extract/draft'
import { Badge, Button, EmptyState, Field, Input, Modal, Notice, PageHeader, Progress, Select, Textarea, useUi } from '../components/ui'
import { ConfirmLocation, GeoBadge } from '../components/AddressStatus'
import { DriverFilterHeader, UNASSIGNED } from '../components/DriverFilter'
import { VisitDetails } from '../components/VisitDetails'

const DURATIONS = [10, 15, 20, 30, 45, 60]

export default function Visits() {
  const s = useAppState()
  const { confirm, toast } = useUi()
  const [q, setQ] = useState(() => new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('szukaj') ?? '')
  const [allDays, setAllDays] = useState(false)
  // filtr Mikołajów (nagłówek kolumny): pusty = wszyscy, UNASSIGNED = bez Mikołaja, inaczej id kierowców
  const [driverFilter, setDriverFilter] = useState<Set<string>>(new Set())
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const toggleRow = (id: string) => setExpanded((x) => { const n = new Set(x); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const [editing, setEditing] = useState<Visit | 'new' | null>(null)
  const [geoFix, setGeoFix] = useState<Visit | null>(null)
  const [bulk, setBulk] = useState<{ done: number; total: number } | null>(null)
  const plan = planForDate(s)
  const { ev } = usePlanEval(s, plan)

  const issuesByVisit = useMemo(() => {
    const m = new Map<string, string[]>()
    for (const r of ev?.routes ?? []) for (const i of r.issues) for (const id of i.visitIds) m.set(id, [...(m.get(id) ?? []), i.message])
    return m
  }, [ev])

  const visits = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return s.visits
      .filter((v) => allDays || v.date === s.currentDate)
      .filter((v) => !needle || [v.customerName, v.street, v.city, v.phone, v.postalCode, v.online?.number ?? ''].join(' ').toLowerCase().includes(needle))
      .filter((v) => {
        if (!driverFilter.size) return true
        const d = plan?.assignments[v.id] ?? null
        return driverFilter.has(d ?? UNASSIGNED)
      })
      .sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start)
  }, [s.visits, s.currentDate, q, allDays, driverFilter, plan])
  const filterDriver = driverFilter.size === 1 ? s.drivers.find((d) => driverFilter.has(d.id)) : undefined
  const driverCounts = useMemo(() => {
    const m = new Map<string, number>()
    for (const v of s.visits) {
      if (!allDays && v.date !== s.currentDate) continue
      const k = plan?.assignments[v.id] ?? UNASSIGNED
      m.set(k, (m.get(k) ?? 0) + 1)
    }
    return m
  }, [s.visits, s.currentDate, allDays, plan])

  const unchecked = s.visits.filter((v) => v.date === s.currentDate && v.status !== 'cancelled' && !geoUsable(v.geo) && v.geo.status !== 'ambiguous' && v.geo.status !== 'approximate')
  const needConfirm = s.visits.filter((v) => v.date === s.currentDate && !geoUsable(v.geo) && (v.geo.status === 'ambiguous' || v.geo.status === 'approximate'))

  const checkAll = async () => {
    setBulk({ done: 0, total: unchecked.length })
    let bad = 0
    for (let i = 0; i < unchecked.length; i++) {
      const v = unchecked[i]
      const geo = await geocode(store.get().settings, visitQuery(v))
      actions.updateVisit(v.id, { geo: { ...geo, query: visitQuery(v) } })
      if (geo.status !== 'ok') bad++
      setBulk({ done: i + 1, total: unchecked.length })
    }
    setBulk(null)
    toast({ tone: bad ? 'warn' : 'ok', text: bad ? `Sprawdzono adresy. ${bad} wymaga Twojej uwagi.` : 'Wszystkie adresy potwierdzone.' })
  }

  return (
    <div className="anim-rise">
      <PageHeader
        step="Krok 2"
        title="Wizyty"
        description="Godziny wizyt to rezerwacje klientów – aplikacja nigdy ich nie przesuwa. Możesz zmieniać tylko to, który Mikołaj jedzie na daną wizytę."
        actions={
          <>
            <Link to="/wizyty/import"><Button variant="primary" size="lg" icon={<ImagePlus className="size-5" />}>Wczytaj plik z wizytami</Button></Link>
            <Button size="lg" icon={<Plus className="size-5" />} onClick={() => setEditing('new')}>Dodaj wizytę ręcznie</Button>
          </>
        }
      />

      {(unchecked.length > 0 || needConfirm.length > 0) && (
        <div className="mb-5 space-y-3">
          {unchecked.length > 0 && (
            <Notice tone="warn" title={`${unchecked.length} adresów nie zostało jeszcze sprawdzonych na mapie`}
              action={<Button variant="primary" onClick={checkAll} loading={!!bulk}>Sprawdź wszystkie adresy</Button>}>
              Bez sprawdzonego adresu wizyta nie weźmie udziału w optymalizacji.
              {bulk && <div className="mt-2"><Progress value={bulk.done / Math.max(1, bulk.total)} /><div className="mt-1 text-sm">{bulk.done} z {bulk.total}</div></div>}
            </Notice>
          )}
          {needConfirm.length > 0 && <Notice tone="warn" title={`${needConfirm.length} adresów wymaga potwierdzenia`}>Kliknij „Wybierz miejsce” przy zaznaczonych wizytach i wskaż właściwą lokalizację.</Notice>}
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute top-3 left-3 size-5 text-muted" aria-hidden />
          <Input aria-label="Szukaj wizyty" placeholder="Szukaj: klient, adres, telefon…" value={q} onChange={(e) => setQ(e.target.value)} className="pl-10" />
        </div>
        <label className="flex items-center gap-2 text-[0.95rem]">
          <input type="checkbox" className="size-5" checked={allDays} onChange={(e) => setAllDays(e.target.checked)} /> Pokaż wszystkie dni
        </label>
        {driverFilter.size > 0 && (
          <span className="inline-flex items-center gap-2 rounded-full bg-navy-50 px-3 py-1.5 text-[0.92rem] text-navy">
            Mikołaj: {[...driverFilter].map((id) => (id === UNASSIGNED ? 'bez Mikołaja' : s.drivers.find((d) => d.id === id)?.name ?? '?')).join(', ')}
            <button type="button" aria-label="Wyczyść filtr Mikołaja" className="rounded-full p-0.5 hover:bg-white" onClick={() => setDriverFilter(new Set())}><X className="size-4" /></button>
          </span>
        )}
        <div className="md:hidden"><DriverFilterHeader drivers={s.drivers} selected={driverFilter} onChange={setDriverFilter} counts={driverCounts} /></div>
        <div className="hidden flex-1 md:block" />
        {visits.length > 0 && (
          <Button size="sm" variant="ghost" icon={<ChevronsUpDown className="size-4" />} onClick={() => setExpanded(expanded.size ? new Set() : new Set(visits.map((v) => v.id)))}>
            {expanded.size ? 'Zwiń wszystkie' : 'Rozwiń wszystkie'}
          </Button>
        )}
        <span className="text-ink-2">{visits.length} wizyt</span>
        {filterDriver && (
          <Link to={`/wydruki?kierowca=${filterDriver.id}`}><Button size="sm" variant="primary" icon={<Printer className="size-4" />}>Trasa tego Mikołaja (PDF, obrazek, Excel)</Button></Link>
        )}
        <Button size="sm" icon={<Download className="size-4" />} onClick={() => download(filterDriver ? `wizyty-${safeFilename(filterDriver.name)}-${s.currentDate}.csv` : `wizyty-${s.currentDate}.csv`, visitsToCsv(visits, s.drivers, plan?.assignments ?? {}), 'text/csv;charset=utf-8')}>
          Eksport do Excela (CSV)
        </Button>
      </div>

      {!visits.length && (driverFilter.size > 0 || q.trim()) ? (
        <EmptyState icon={<Search className="size-10" />} title="Brak wizyt dla wybranego filtra" action={<Button onClick={() => { setDriverFilter(new Set()); setQ('') }}>Pokaż wszystkie wizyty</Button>}>
          {driverFilter.size > 0 && !plan ? 'Najpierw zaplanuj trasy (Optymalizacja) – wtedy wizyty będą miały Mikołajów.' : 'Zmień filtr albo wyszukiwanie.'}
        </EmptyState>
      ) : !visits.length ? (
        <EmptyState icon={<CalendarDays className="size-10" />} title="Brak wizyt na ten dzień" action={<Link to="/wizyty/import"><Button variant="primary" size="lg" icon={<ImagePlus className="size-5" />}>Wczytaj plik z wizytami</Button></Link>}>
          Wgraj zrzuty ekranu z rezerwacjami albo dodaj wizyty ręcznie. Dzień planu zmienisz u góry strony.
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-card">
          <table className="stack-table w-full text-left text-[0.95rem]">
            <thead className="border-b border-line bg-paper text-[0.85rem] font-semibold text-ink-2">
              <tr>
                {allDays && <th className="px-4 py-3">Data</th>}
                <th className="px-4 py-3">Godzina</th>
                <th className="px-4 py-3">Klient</th>
                <th className="px-4 py-3">Adres</th>
                <th className="px-4 py-3"><DriverFilterHeader drivers={s.drivers} selected={driverFilter} onChange={setDriverFilter} counts={driverCounts} /></th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Akcje</th>
              </tr>
            </thead>
            <tbody>
              {visits.map((v) => {
                const issues = issuesByVisit.get(v.id)
                const driverId = plan?.assignments[v.id] ?? ''
                const open = expanded.has(v.id)
                return (
                  <Fragment key={v.id}>
                  <tr className={clsx('border-b border-line last:border-0 align-top', v.status === 'cancelled' && 'opacity-50', v.status === 'completed' && 'bg-pine-50/40', open && 'border-b-0 bg-paper/70')}>
                    {allDays && <td data-label="Data" className="px-4 py-3 tabular">{v.date}</td>}
                    <td className="px-4 py-3 whitespace-nowrap">
                      <button type="button" onClick={() => toggleRow(v.id)} aria-expanded={open} aria-label={`${open ? 'Zwiń' : 'Rozwiń'} szczegóły wizyty ${v.customerName}`}
                        className="-mx-2 -my-1 flex items-start gap-1.5 rounded-lg px-2 py-1 text-left hover:bg-navy-50">
                        <ChevronRight className={clsx('mt-1 size-4 shrink-0 text-muted transition-transform', open && 'rotate-90')} aria-hidden />
                        <span>
                          <span className="tabular block text-[1.05rem] font-bold">{fmtTime(v.start)}–{fmtTime(v.start + v.duration)}</span>
                          <span className="block text-sm text-muted">{v.duration} min · {open ? 'zwiń' : 'szczegóły'}</span>
                        </span>
                      </button>
                    </td>
                    <td data-label="Klient" className="px-4 py-3">
                      <div className="font-semibold">{v.customerName || <span className="text-berry">bez nazwy</span>}</div>
                      {v.phone && <div className="text-sm text-muted">{v.phone}</div>}
                      {v.customerNotes && <div className="mt-1 text-sm text-ink-2 md:max-w-56">{v.customerNotes}</div>}
                    </td>
                    <td data-label="Adres" className="px-4 py-3">
                      <div>{v.street}</div>
                      <div className="text-sm text-muted">{v.postalCode} {v.city}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <GeoBadge geo={v.geo} />
                        {(v.geo.status === 'ambiguous' || v.geo.status === 'approximate') && !geoUsable(v.geo) && <Button size="sm" onClick={() => setGeoFix(v)}>Wybierz miejsce</Button>}
                      </div>
                    </td>
                    <td data-label="Mikołaj" className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <Select
                          aria-label={`Mikołaj dla wizyty ${v.customerName}`}
                          value={driverId ?? ''}
                          className="h-11 w-full md:h-10 md:w-48"
                          disabled={v.date !== s.currentDate}
                          onChange={(e) => {
                            actions.assign(v.id, e.target.value || null)
                            toast({ tone: 'info', text: 'Zmieniono przypisanie. Sprawdź ostrzeżenia w tabeli.', action: { label: 'Cofnij', run: () => store.undo() } })
                          }}
                        >
                          <option value="">— nieprzypisana —</option>
                          {s.drivers.filter((d) => d.active || d.id === driverId).map((d) => (
                            <option key={d.id} value={d.id}>{d.name}</option>
                          ))}
                        </Select>
                        {v.lockedDriverId && <span title="Przypisana na stałe – optymalizacja jej nie przeniesie"><Lock className="size-4 text-gold" aria-label="Przypisana na stałe" /></span>}
                      </div>
                      {issues && (
                        <div className="mt-1.5 flex max-w-64 gap-1.5 text-sm font-medium text-berry">
                          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                          <span>{issues[0]}</span>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {v.status === 'completed' ? <Badge tone="ok">Zrealizowana</Badge> : v.status === 'cancelled' ? <Badge tone="error">Anulowana</Badge> : <Badge>Zaplanowana</Badge>}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1 md:justify-end">
                        <Button size="sm" variant="ghost" icon={<Pencil className="size-4" />} onClick={() => setEditing(v)}>Edytuj</Button>
                        {v.status === 'planned' && <Button size="sm" variant="ghost" icon={<Check className="size-4" />} onClick={() => actions.updateVisit(v.id, { status: 'completed' })}>Zrealizowana</Button>}
                        <Button size="sm" variant="ghost" className="text-berry" icon={<Trash2 className="size-4" />}
                          onClick={async () => {
                            const ok = await confirm({ title: 'Usunąć wizytę?', message: <>Wizyta <b>{v.customerName}</b> o {fmtTime(v.start)} zostanie usunięta ze wszystkich planów. Możesz to cofnąć przyciskiem „Cofnij”.</>, confirmLabel: 'Usuń wizytę', danger: true })
                            if (ok) {
                              actions.removeVisits([v.id])
                              toast({ tone: 'info', text: 'Usunięto wizytę.', action: { label: 'Cofnij', run: () => store.undo() } })
                            }
                          }}>Usuń</Button>
                      </div>
                    </td>
                  </tr>
                  {open && (
                    <tr className="border-b border-line last:border-0">
                      <td colSpan={allDays ? 7 : 6} className="!p-0">
                        <VisitDetails visit={v} state={s} ev={ev ?? null} issues={issues} onEdit={() => setEditing(v)} />
                      </td>
                    </tr>
                  )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {editing && <VisitForm visit={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {geoFix && <ConfirmLocation open title={`Gdzie jest: ${geoFix.street}, ${geoFix.city}?`} geo={geoFix.geo} settings={s.settings} onClose={() => setGeoFix(null)} onConfirm={(geo: Geo) => actions.updateVisit(geoFix.id, { geo })} />}
    </div>
  )
}

function endOf(start: string, duration: string): string {
  const st = parseTime(start)
  const d = Number(duration)
  return st != null && Number.isInteger(d) && d > 0 && st + d < 24 * 60 ? fmtTime(st + d) : ''
}

function VisitForm({ visit, onClose }: { visit: Visit | null; onClose: () => void }) {
  const s = useAppState()
  const { toast } = useUi()
  const [f, setF] = useState(() => ({
    customerName: visit?.customerName ?? '',
    street: visit?.street ?? '',
    postalCode: visit?.postalCode ?? '',
    city: visit?.city ?? 'Warszawa',
    phone: visit?.phone ?? '',
    date: visit?.date ?? s.currentDate,
    start: visit ? fmtTime(visit.start) : '',
    duration: String(visit?.duration ?? s.settings.defaultDuration),
    customerNotes: visit?.customerNotes ?? '',
    internalNotes: visit?.internalNotes ?? '',
    status: visit?.status ?? 'planned',
    lockedDriverId: visit?.lockedDriverId ?? '',
  }))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }))
  const timeChanged = visit && (fmtTime(visit.start) !== f.start || String(visit.duration) !== f.duration || visit.date !== f.date)

  const save = async () => {
    const e: Record<string, string> = {}
    if (!f.street.trim()) e.street = 'Podaj ulicę i numer.'
    if (!f.city.trim()) e.city = 'Podaj miejscowość.'
    const start = parseTime(f.start)
    if (start == null) e.start = 'Podaj godzinę wizyty, np. 17:00.'
    const dur = Number(f.duration)
    if (!Number.isInteger(dur) || dur <= 0 || dur > 600) e.duration = 'Podaj czas w minutach.'
    const date = normalizeDate(f.date, Number(s.currentDate.slice(0, 4)))
    if (!date) e.date = 'Nieprawidłowa data.'
    setErrors(e)
    if (Object.keys(e).length) return
    const data = {
      customerName: f.customerName.trim(),
      street: f.street.trim(),
      postalCode: f.postalCode ? normalizePostal(f.postalCode) : '',
      city: f.city.trim(),
      phone: f.phone.trim() || undefined,
      date: date!,
      start: start!,
      duration: dur,
      customerNotes: f.customerNotes.trim() || undefined,
      internalNotes: f.internalNotes.trim() || undefined,
      status: f.status as Visit['status'],
      lockedDriverId: f.lockedDriverId || undefined,
    }
    const addrChanged = !visit || visitQuery(visit) !== visitQuery(data)
    let geo = visit?.geo ?? { status: 'none' as const }
    if (addrChanged) {
      geo = await geocode(s.settings, visitQuery(data))
      geo = { ...geo, query: visitQuery(data) }
    }
    if (visit) actions.updateVisit(visit.id, { ...data, geo })
    else actions.addVisits([{ ...data, geo, source: 'manual' }])
    toast({ tone: geo.status === 'ok' || geoUsable(geo) ? 'ok' : 'warn', text: geo.status === 'ok' || geoUsable(geo) ? 'Zapisano wizytę.' : `Zapisano wizytę. Adres: ${geo.message ?? 'wymaga sprawdzenia'}` })
    onClose()
  }

  return (
    <Modal open onClose={onClose} wide title={visit ? 'Edycja wizyty' : 'Nowa wizyta'} footer={<><Button onClick={onClose}>Anuluj</Button><Button variant="primary" onClick={save}>Zapisz wizytę</Button></>}>
      {timeChanged && <div className="mb-4"><Notice tone="warn" title="Zmieniasz termin rezerwacji klienta">Zrób to tylko, jeśli klient sam zmienił termin. Optymalizacja nigdy nie przesuwa godzin.</Notice></div>}
      <div className="grid gap-5 md:grid-cols-6">
        <Field className="md:col-span-3" label="Klient">{(id) => <Input id={id} value={f.customerName} onChange={(e) => set({ customerName: e.target.value })} />}</Field>
        <Field className="md:col-span-3" label="Telefon">{(id) => <Input id={id} value={f.phone} onChange={(e) => set({ phone: e.target.value })} inputMode="tel" />}</Field>
        <Field className="md:col-span-6" label="Ulica i numer" required error={errors.street}>{(id) => <Input id={id} value={f.street} onChange={(e) => set({ street: e.target.value })} placeholder="np. ul. Marszałkowska 10/5" />}</Field>
        <Field className="md:col-span-2" label="Kod pocztowy">{(id) => <Input id={id} value={f.postalCode} onChange={(e) => set({ postalCode: e.target.value })} placeholder="00-000" />}</Field>
        <Field className="md:col-span-4" label="Miejscowość" required error={errors.city}>{(id) => <Input id={id} value={f.city} onChange={(e) => set({ city: e.target.value })} />}</Field>
        <Field className="md:col-span-2" label="Data" required error={errors.date} hint="Domyślnie 24 grudnia">{(id) => <Input id={id} type="date" value={f.date} onChange={(e) => set({ date: e.target.value })} />}</Field>
        <Field className="md:col-span-2" label="Godzina rozpoczęcia" required error={errors.start}>{(id) => <Input id={id} type="time" value={f.start} onChange={(e) => set({ start: e.target.value })} />}</Field>
        <Field className="md:col-span-2" label="Godzina zakończenia" hint="Wpisz koniec albo czas trwania">{(id) => <Input id={id} type="time" value={endOf(f.start, f.duration)} onChange={(e) => {
          const st = parseTime(f.start)
          const en = parseTime(e.target.value)
          if (st != null && en != null && en > st) set({ duration: String(en - st) })
        }} />}</Field>
        <Field className="md:col-span-6" label="Czas trwania tej wizyty (min)" required error={errors.duration} hint="Każda wizyta może trwać inaczej – wpisz czas z rezerwacji">
          {(id) => (
            <div className="flex gap-2">
              <Input id={id} inputMode="numeric" value={f.duration} onChange={(e) => set({ duration: e.target.value })} className="w-24" />
              <Select aria-label="Typowy czas trwania" value="" onChange={(e) => e.target.value && set({ duration: e.target.value })} className="flex-1">
                <option value="">typowe…</option>
                {DURATIONS.map((d) => <option key={d} value={d}>{d} min</option>)}
              </Select>
            </div>
          )}
        </Field>
        <Field className="md:col-span-3" label="Uwagi klienta" hint="Widoczne na harmonogramie kierowcy">{(id) => <Textarea id={id} value={f.customerNotes} onChange={(e) => set({ customerNotes: e.target.value })} rows={2} />}</Field>
        <Field className="md:col-span-3" label="Notatki wewnętrzne" hint="Tylko dla koordynatora">{(id) => <Textarea id={id} value={f.internalNotes} onChange={(e) => set({ internalNotes: e.target.value })} rows={2} />}</Field>
        <Field className="md:col-span-3" label="Status">{(id) => <Select id={id} value={f.status} onChange={(e) => set({ status: e.target.value as Visit['status'] })}><option value="planned">Zaplanowana</option><option value="completed">Zrealizowana</option><option value="cancelled">Anulowana</option></Select>}</Field>
        <Field className="md:col-span-3" label="Przypisz na stałe do Mikołaja" hint="Optymalizacja nie przeniesie tej wizyty do innej osoby">
          {(id) => <Select id={id} value={f.lockedDriverId} onChange={(e) => set({ lockedDriverId: e.target.value })}><option value="">— nie, optymalizacja wybiera —</option>{s.drivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select>}
        </Field>
      </div>
    </Modal>
  )
}

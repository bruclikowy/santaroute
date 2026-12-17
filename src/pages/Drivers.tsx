import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Clock, Home, Pencil, Plus, Power, Trash2, Users, Car, Printer } from 'lucide-react'
import type { Driver, Geo } from '../lib/types'
import { actions, DRIVER_COLORS, useAppState, planForDate, store } from '../lib/store'
import { fmtTime, parseTime } from '../lib/time'
import { geocode, geoUsable } from '../lib/geocode'
import { Badge, Button, Card, DriverDot, EmptyState, Field, Input, Modal, Notice, PageHeader, Textarea, useUi } from '../components/ui'
import { CheckButton, ConfirmLocation, GeoBadge } from '../components/AddressStatus'
import { initial } from './MapPage'
import { WhereaboutsView } from './Whereabouts'
import { DriverLinkBox } from '../components/DriverLinkBox'
import { driverLinks, revokeLink } from '../lib/driverLinks'
import { onlineState } from '../lib/onlineSync'

type Form = {
  name: string
  address: string
  workStart: string
  workEnd: string
  breaks: { start: string; end: string }[]
  color: string
  vehicle: string
  fuel: string
  phone: string
  notes: string
}

const emptyForm = (color: string): Form => ({ name: '', address: '', workStart: '14:00', workEnd: '22:00', breaks: [], color, vehicle: '', fuel: '', phone: '', notes: '' })

export default function Drivers() {
  const s = useAppState()
  const { confirm, toast } = useUi()
  const [editing, setEditing] = useState<Driver | 'new' | null>(null)
  const [confirmGeo, setConfirmGeo] = useState<Driver | null>(null)
  const [checking, setChecking] = useState<string | null>(null)
  const plan = planForDate(s)
  const [params, setParams] = useSearchParams()
  const view = params.get('widok') === 'gdzie' ? 'gdzie' : 'lista'
  const setView = (v: 'lista' | 'gdzie') => setParams((p) => { const n = new URLSearchParams(p); if (v === 'gdzie') n.set('widok', 'gdzie'); else { n.delete('widok'); n.delete('kierowca') } return n }, { replace: true })

  const check = async (d: Driver) => {
    setChecking(d.id)
    const geo = await geocode(s.settings, d.address)
    setChecking(null)
    actions.updateDriver(d.id, { geo })
    if (geo.status === 'ambiguous' || geo.status === 'approximate') setConfirmGeo({ ...d, geo })
    else if (geo.status !== 'ok') toast({ tone: 'error', text: `${d.name}: ${geo.message ?? 'nie udało się sprawdzić adresu.'}` })
  }

  return (
    <div className="anim-rise">
      <PageHeader
        step="Krok 1"
        title="Mikołaje (kierowcy)"
        description="Każdy Mikołaj wyjeżdża ze swojego domu i do niego wraca. Podaj adres domowy i godziny, w których może pracować."
        actions={
          <Button variant="primary" size="lg" icon={<Plus className="size-5" />} onClick={() => setEditing('new')}>
            Dodaj Mikołaja
          </Button>
        }
      />

      <div role="tablist" aria-label="Widok" className="mb-5 inline-flex rounded-xl border border-line bg-paper p-1">
        {([['lista', 'Lista Mikołajów', Users], ['gdzie', 'Gdzie są o danej godzinie', Clock]] as const).map(([v, label, I]) => (
          <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)}
            className={view === v ? 'inline-flex items-center gap-2 rounded-lg bg-surface px-4 py-2 font-semibold text-navy shadow-card' : 'inline-flex items-center gap-2 rounded-lg px-4 py-2 text-ink-2 hover:text-ink'}>
            <I className="size-4" />{label}
          </button>
        ))}
      </div>

      {view === 'gdzie' ? (
        <WhereaboutsView />
      ) : !s.drivers.length ? (
        <EmptyState icon={<Users className="size-10" />} title="Nie dodano jeszcze żadnego Mikołaja" action={<Button variant="primary" size="lg" icon={<Plus className="size-5" />} onClick={() => setEditing('new')}>Dodaj pierwszego Mikołaja</Button>}>
          Zacznij od dodania kierowców – ich adresów domowych i godzin pracy.
        </EmptyState>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {s.drivers.map((d) => {
            const count = plan ? Object.values(plan.assignments).filter((x) => x === d.id).length : 0
            return (
              <Card key={d.id} className={d.active ? '' : 'opacity-60'}>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="grid size-11 place-items-center rounded-xl text-lg font-bold text-white" style={{ background: d.color }}>
                      {initial(d.name)}
                    </span>
                    <div>
                      <h3 className="text-lg font-semibold">{d.name}</h3>
                      {d.active ? <Badge tone="ok">Aktywny</Badge> : <Badge>Nieaktywny</Badge>}
                    </div>
                  </div>
                  <div className="text-right text-sm text-muted">
                    <div className="tabular text-2xl font-bold text-ink">{count}</div>
                    wizyt w planie
                  </div>
                </div>
                <dl className="mt-5 space-y-2.5 text-[0.95rem]">
                  <div className="flex gap-2.5">
                    <Home className="mt-0.5 size-5 shrink-0 text-muted" aria-hidden />
                    <div>
                      <dt className="sr-only">Adres domowy</dt>
                      <dd>{d.address || <span className="text-berry">brak adresu</span>}</dd>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <GeoBadge geo={d.geo} />
                        {!geoUsable(d.geo) && d.address && (d.geo.status === 'ambiguous' || d.geo.status === 'approximate' ? <Button size="sm" onClick={() => setConfirmGeo(d)}>Wybierz miejsce</Button> : <CheckButton loading={checking === d.id} onClick={() => check(d)} />)}
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-2.5">
                    <Clock className="mt-0.5 size-5 shrink-0 text-muted" aria-hidden />
                    <dd>
                      Pracuje {fmtTime(d.workStart)}–{fmtTime(d.workEnd)}
                      {d.breaks.length > 0 && <span className="text-muted"> · przerwy: {d.breaks.map((b) => `${fmtTime(b.start)}–${fmtTime(b.end)}`).join(', ')}</span>}
                    </dd>
                  </div>
                  {(d.vehicle || d.fuelConsumption) && (
                    <div className="flex gap-2.5">
                      <Car className="mt-0.5 size-5 shrink-0 text-muted" aria-hidden />
                      <dd>
                        {d.vehicle}
                        {d.fuelConsumption ? ` · ${d.fuelConsumption} l/100 km` : ''}
                      </dd>
                    </div>
                  )}
                </dl>
                <DriverLinkBox driver={d} />
                <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4">
                  <Button size="sm" icon={<Pencil className="size-4" />} onClick={() => setEditing(d)}>Edytuj</Button>
                  <Link to={`/wydruki?kierowca=${d.id}`}><Button size="sm" icon={<Printer className="size-4" />}>Harmonogram</Button></Link>
                  <Button size="sm" variant="ghost" icon={<Power className="size-4" />} onClick={() => actions.updateDriver(d.id, { active: !d.active })}>
                    {d.active ? 'Wyłącz na razie' : 'Włącz'}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-berry"
                    icon={<Trash2 className="size-4" />}
                    onClick={async () => {
                      const ok = await confirm({ title: `Usunąć ${d.name}?`, message: `Mikołaj zostanie usunięty, a jego wizyty (${count}) staną się nieprzypisane. Wizyty klientów NIE zostaną usunięte. Możesz to cofnąć przyciskiem „Cofnij”.`, confirmLabel: 'Usuń Mikołaja', danger: true })
                      if (ok) {
                        const sess = onlineState().session
                        if (driverLinks()[d.id] && sess) await revokeLink(sess, d.id).catch(() => toast({ tone: 'error', text: 'Nie udało się unieważnić linku – zrób to po przywróceniu internetu.' }))
                        actions.removeDriver(d.id)
                        toast({ tone: 'info', text: `Usunięto: ${d.name}` })
                      }
                    }}
                  >
                    Usuń
                  </Button>
                </div>
              </Card>
            )
          })}
        </div>
      )}

      {editing && (
        <DriverForm
          driver={editing === 'new' ? null : editing}
          defaultColor={DRIVER_COLORS[s.drivers.length % DRIVER_COLORS.length]}
          onClose={() => setEditing(null)}
          onSaved={async (id, addressChanged) => {
            setEditing(null)
            if (!addressChanged) return
            const d = getDriver(id)
            if (d) await check(d)
          }}
        />
      )}
      {confirmGeo && (
        <ConfirmLocation open title={`Gdzie mieszka ${confirmGeo.name}?`} geo={confirmGeo.geo} settings={s.settings} onClose={() => setConfirmGeo(null)} onConfirm={(geo: Geo) => actions.updateDriver(confirmGeo.id, { geo })} />
      )}
    </div>
  )
}

function getDriver(id: string) {
  return store.get().drivers.find((d) => d.id === id)
}

function DriverForm({ driver, defaultColor, onClose, onSaved }: { driver: Driver | null; defaultColor: string; onClose: () => void; onSaved: (id: string, addressChanged: boolean) => void }) {
  const [f, setF] = useState<Form>(() =>
    driver
      ? {
          name: driver.name,
          address: driver.address,
          workStart: fmtTime(driver.workStart),
          workEnd: fmtTime(driver.workEnd),
          breaks: driver.breaks.map((b) => ({ start: fmtTime(b.start), end: fmtTime(b.end) })),
          color: driver.color,
          vehicle: driver.vehicle ?? '',
          fuel: driver.fuelConsumption?.toString() ?? '',
          phone: driver.phone ?? '',
          notes: driver.notes ?? '',
        }
      : emptyForm(defaultColor),
  )
  const [showAdvanced, setShowAdvanced] = useState(!!(driver?.vehicle || driver?.fuelConsumption))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const set = (patch: Partial<Form>) => setF((x) => ({ ...x, ...patch }))

  const save = () => {
    const e: Record<string, string> = {}
    if (!f.name.trim()) e.name = 'Podaj imię lub nazwę.'
    if (!f.address.trim()) e.address = 'Podaj adres domowy (ulica, numer, miasto).'
    const ws = parseTime(f.workStart)
    const we = parseTime(f.workEnd)
    if (ws == null) e.workStart = 'Nieprawidłowa godzina.'
    if (we == null) e.workEnd = 'Nieprawidłowa godzina.'
    if (ws != null && we != null && we <= ws) e.workEnd = 'Koniec pracy musi być po rozpoczęciu.'
    const breaks = f.breaks.map((b) => ({ start: parseTime(b.start), end: parseTime(b.end) }))
    if (breaks.some((b) => b.start == null || b.end == null || b.end <= b.start)) e.breaks = 'Sprawdź godziny przerw (koniec po początku).'
    const fuel = f.fuel.trim() ? Number(f.fuel.replace(',', '.')) : undefined
    if (fuel != null && (!Number.isFinite(fuel) || fuel <= 0 || fuel > 40)) e.fuel = 'Podaj spalanie w l/100 km (np. 7,5).'
    setErrors(e)
    if (Object.keys(e).length) return
    const data = {
      name: f.name.trim(),
      address: f.address.trim(),
      workStart: ws!,
      workEnd: we!,
      breaks: breaks.map((b) => ({ start: b.start!, end: b.end! })),
      color: f.color,
      vehicle: f.vehicle.trim() || undefined,
      fuelConsumption: fuel,
      phone: f.phone.trim() || undefined,
      notes: f.notes.trim() || undefined,
    }
    const addressChanged = !driver || driver.address.trim() !== data.address
    if (driver) {
      actions.updateDriver(driver.id, { ...data, ...(addressChanged ? { geo: { status: 'none' } } : {}) })
      onSaved(driver.id, addressChanged)
    } else {
      actions.addDriver({ ...data, geo: { status: 'none' }, active: true })
      const created = store.get().drivers[store.get().drivers.length - 1]
      onSaved(created.id, true)
    }
  }

  return (
    <Modal open onClose={onClose} title={driver ? `Edycja: ${driver.name}` : 'Nowy Mikołaj'} wide
      footer={<><Button onClick={onClose}>Anuluj</Button><Button variant="primary" onClick={save}>Zapisz i sprawdź adres</Button></>}>
      <div className="grid gap-5 md:grid-cols-2">
        <Field label="Imię / nazwa" required error={errors.name}>{(id) => <Input id={id} value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="np. Mikołaj Jan" />}</Field>
        <Field label="Kolor trasy na mapie">{(id) => <div className="flex items-center gap-3"><input id={id} type="color" value={f.color} onChange={(e) => set({ color: e.target.value })} className="h-11 w-16 cursor-pointer rounded-lg border border-line-strong" /><DriverDot color={f.color} /></div>}</Field>
        <Field className="md:col-span-2" label="Adres domowy (start i koniec trasy)" required error={errors.address} hint="Ulica z numerem, kod pocztowy i miasto – np. ul. Puławska 145, 02-715 Warszawa">
          {(id) => <Input id={id} value={f.address} onChange={(e) => set({ address: e.target.value })} />}
        </Field>
        <Field label="Początek pracy" required error={errors.workStart} hint="Najwcześniejszy wyjazd z domu">{(id) => <Input id={id} type="time" value={f.workStart} onChange={(e) => set({ workStart: e.target.value })} />}</Field>
        <Field label="Koniec pracy" required error={errors.workEnd} hint="Najpóźniejszy powrót do domu">{(id) => <Input id={id} type="time" value={f.workEnd} onChange={(e) => set({ workEnd: e.target.value })} />}</Field>
        <div className="md:col-span-2">
          <div className="mb-1.5 text-[0.92rem] font-semibold">Przerwy (opcjonalnie)</div>
          {f.breaks.map((b, i) => (
            <div key={i} className="mb-2 flex items-center gap-3">
              <Input aria-label={`Przerwa ${i + 1} od`} type="time" value={b.start} className="w-36" onChange={(e) => set({ breaks: f.breaks.map((x, j) => (j === i ? { ...x, start: e.target.value } : x)) })} />
              <span>do</span>
              <Input aria-label={`Przerwa ${i + 1} do`} type="time" value={b.end} className="w-36" onChange={(e) => set({ breaks: f.breaks.map((x, j) => (j === i ? { ...x, end: e.target.value } : x)) })} />
              <Button size="sm" variant="ghost" onClick={() => set({ breaks: f.breaks.filter((_, j) => j !== i) })}>Usuń przerwę</Button>
            </div>
          ))}
          {errors.breaks && <p className="mb-2 text-sm font-medium text-berry">{errors.breaks}</p>}
          <Button size="sm" icon={<Plus className="size-4" />} onClick={() => set({ breaks: [...f.breaks, { start: '18:00', end: '18:30' }] })}>Dodaj przerwę</Button>
        </div>
        <Field label="Telefon (opcjonalnie)">{(id) => <Input id={id} value={f.phone} onChange={(e) => set({ phone: e.target.value })} />}</Field>
        <Field label="Notatki (opcjonalnie)">{(id) => <Textarea id={id} value={f.notes} onChange={(e) => set({ notes: e.target.value })} rows={2} />}</Field>
        <div className="md:col-span-2">
          <button type="button" className="text-[0.95rem] font-semibold text-navy underline-offset-4 hover:underline" onClick={() => setShowAdvanced((x) => !x)} aria-expanded={showAdvanced}>
            {showAdvanced ? '▾' : '▸'} Ustawienia zaawansowane: pojazd i spalanie
          </button>
          {showAdvanced && (
            <div className="mt-3 grid gap-5 md:grid-cols-2">
              <Field label="Pojazd">{(id) => <Input id={id} value={f.vehicle} onChange={(e) => set({ vehicle: e.target.value })} placeholder="np. Skoda Octavia WX 12345" />}</Field>
              <Field label="Spalanie (l/100 km)" error={errors.fuel} hint="Potrzebne tylko do liczenia oszczędności paliwa.">{(id) => <Input id={id} inputMode="decimal" value={f.fuel} onChange={(e) => set({ fuel: e.target.value })} placeholder="np. 7,5" />}</Field>
            </div>
          )}
        </div>
        {driver && !driver.active && <div className="md:col-span-2"><Notice tone="warn">Ten Mikołaj jest wyłączony – nie dostanie wizyt w optymalizacji.</Notice></div>}
      </div>
    </Modal>
  )
}

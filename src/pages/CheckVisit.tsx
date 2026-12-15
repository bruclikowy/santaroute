// Sprawdź wizytę – dla koordynatora rozmawiającego z klientem przez telefon:
// czy wizytę pod danym adresem da się dopisać o wybranej godzinie, a jeśli nie – kiedy można.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRightLeft, CheckCircle2, Clock, PhoneCall, Plus, Search, XCircle } from 'lucide-react'
import type { Geo, LatLng } from '../lib/types'
import { actions, planForDate, store, useAppState } from '../lib/store'
import { fmtDateLong, fmtTime, parseTime } from '../lib/time'
import { geocode, visitQuery } from '../lib/geocode'
import { normalizePostal } from '../lib/extract/draft'
import { buildProblem } from '../lib/routing/problem'
import { travelCache } from '../lib/routing/travel'
import { ensureArcs, travelModeFor } from '../lib/routing/fetch'
import { ProviderError } from '../lib/routing/providers'
import { pendingChanges } from '../lib/optimizer/pending'
import { arcsForMoves, arcsForNewPoint, checkMoves, checkSlot, movesNeeded, type CheckResult, type SlotFit } from '../lib/slotcheck'
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Textarea, useUi } from '../components/ui'
import { ConfirmLocation } from '../components/AddressStatus'

type Result = CheckResult & { moves: SlotFit[]; start: number; duration: number; loc: LatLng; geo: Geo }

const mins = (sec: number) => Math.max(0, Math.round(sec / 60))

export default function CheckVisitPage() {
  const s = useAppState()
  const { toast } = useUi()
  const [f, setF] = useState({ street: '', postalCode: '', city: 'Warszawa', start: '17:00', duration: String(s.settings.defaultDuration), customerName: '', phone: '', notes: '' })
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirmGeo, setConfirmGeo] = useState<Geo | null>(null)
  const [res, setRes] = useState<Result | null>(null)
  const [showReasons, setShowReasons] = useState(false)
  const set = (p: Partial<typeof f>) => {
    setF((x) => ({ ...x, ...p }))
    if ('street' in p || 'postalCode' in p || 'city' in p) setRes(null)
  }

  const plan = planForDate(s)
  const { problem } = useMemo(() => buildProblem(s), [s])
  const pending = useMemo(() => pendingChanges(problem, s.visits, s.drivers, plan), [problem, s.visits, s.drivers, plan])
  const unassigned = plan ? problem.visits.filter((v) => !plan.assignments[v.id]).length : 0

  const run = async (geo: Geo, start: number, duration: number) => {
    const st = store.get()
    const p = planForDate(st)
    const { problem } = buildProblem(st)
    const mode = travelModeFor(st.settings, problem.date)
    const loc = geo.location!
    setBusy('Liczenie dojazdów…')
    await ensureArcs(arcsForNewPoint(problem, loc), st.settings, mode)
    const lookup = travelCache.lookup(mode)
    const assignments = p?.assignments ?? {}
    const r = checkSlot(lookup, problem, assignments, loc, start, duration)
    let moves: SlotFit[] = []
    if (!r.fits.length) {
      setBusy('Szukanie zamiany między Mikołajami…')
      const need = movesNeeded(problem, assignments, loc, start, duration)
      if (need.length) {
        await ensureArcs(arcsForMoves(problem, need), st.settings, mode)
        moves = checkMoves(travelCache.lookup(mode), problem, assignments, loc, start, duration).slice(0, 3)
      }
    }
    setRes({ ...r, moves, start, duration, loc, geo })
  }

  const check = async (geoOverride?: Geo) => {
    setError(null)
    setRes(null)
    const start = parseTime(f.start)
    const duration = Number(f.duration)
    if (!f.street.trim() || !f.city.trim()) return setError('Wpisz ulicę z numerem i miejscowość.')
    if (start == null) return setError('Wpisz godzinę, np. 17:30.')
    if (!Number.isFinite(duration) || duration < 5 || duration > 240) return setError('Czas trwania: od 5 do 240 minut.')
    if (!problem.drivers.length) return setError('Brak aktywnych Mikołajów ze sprawdzonym adresem.')
    try {
      let geo = geoOverride
      if (!geo) {
        setBusy('Sprawdzanie adresu…')
        geo = await geocode(s.settings, visitQuery({ street: f.street, postalCode: normalizePostal(f.postalCode), city: f.city }))
        if (geo.status === 'ambiguous' || geo.status === 'approximate') {
          setBusy(null)
          return setConfirmGeo(geo)
        }
        if (!geo.location || geo.status !== 'ok') {
          setBusy(null)
          return setError(geo.message ?? 'Nie znaleziono adresu. Sprawdź ulicę, numer i miejscowość.')
        }
      }
      await run(geo, start, duration)
    } catch (e) {
      setError(e instanceof ProviderError ? e.userMessage : 'Nie udało się policzyć dojazdów. Spróbuj ponownie za chwilę.')
    } finally {
      setBusy(null)
    }
  }

  const book = (fit: SlotFit) => {
    if (!res) return
    if (!f.customerName.trim()) {
      setError('Wpisz nazwisko klienta, żeby dodać wizytę.')
      document.querySelector<HTMLInputElement>('[data-cv-name]')?.focus()
      return
    }
    actions.bookVisit(
      {
        date: s.currentDate,
        customerName: f.customerName.trim(),
        street: f.street.trim(),
        postalCode: normalizePostal(f.postalCode),
        city: f.city.trim(),
        phone: f.phone.trim() || undefined,
        start: fit.start,
        duration: res.duration,
        customerNotes: f.notes.trim() || undefined,
        geo: res.geo,
        status: 'planned',
        source: 'manual',
      },
      fit.driverId,
      fit.move ? { visitId: fit.move.visitId, toDriverId: fit.move.toDriverId } : undefined,
    )
    toast({
      tone: 'ok',
      text: `Dodano wizytę ${fmtTime(fit.start)}–${fmtTime(fit.start + res.duration)} – ${fit.driverName}${fit.move ? `; ${fit.move.label} przechodzi do: ${fit.move.toDriverName}` : ''}.`,
      action: { label: 'Cofnij', run: () => store.undo() },
    })
    setRes(null)
    setError(null)
    setF((x) => ({ ...x, street: '', postalCode: '', customerName: '', phone: '', notes: '' }))
  }

  const FitRow = ({ fit, primary }: { fit: SlotFit; primary?: boolean }) => (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3">
      <div className="min-w-0 flex-1">
        <div className="font-semibold">
          {fmtTime(fit.start)}–{fmtTime(fit.start + (res?.duration ?? 0))} · {fit.driverName}
        </div>
        <div className="text-[0.92rem] text-ink-2">
          {fit.move
            ? <>Wizyta {fit.move.label} przechodzi do: <b>{fit.move.toDriverName}</b>. Łącznie ok. +{mins(fit.extraSeconds)} min jazdy.</>
            : <>Dodatkowo ok. {mins(fit.extraSeconds)} min jazdy dla tego Mikołaja.</>}
        </div>
      </div>
      <Button variant={primary ? 'primary' : 'secondary'} icon={<Plus className="size-4" />} onClick={() => book(fit)}>Dodaj wizytę</Button>
    </div>
  )

  return (
    <div className="anim-rise">
      <PageHeader title="Sprawdź wizytę" description={`Klient dzwoni? Wpisz adres i godzinę – aplikacja powie, czy wizyta zmieści się w grafiku na ${fmtDateLong(s.currentDate)}, a jeśli nie, o której można.`} />

      {!plan ? (
        <div className="mb-5"><Notice tone="warn" title="Brak zaplanowanych tras na ten dzień" action={<Link to="/optymalizacja?start=1"><Button variant="primary">Zaplanuj trasy</Button></Link>}>Sprawdzanie porównuje nową wizytę z trasami Mikołajów. Najpierw zaplanuj trasy dla obecnych wizyt.</Notice></div>
      ) : (
        (pending.total > 0 || unassigned > 0) && (
          <div className="mb-5 space-y-3">
            {pending.total > 0 && <Notice tone="info">Trasy czekają na przeliczenie po ostatnich zmianach – sprawdzenie używa obecnego przydziału.</Notice>}
            {unassigned > 0 && <Notice tone="warn">{unassigned} wizyt z tego dnia nie ma Mikołaja – nie są brane pod uwagę przy sprawdzaniu.</Notice>}
          </div>
        )
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Card title={<span className="flex items-center gap-2"><PhoneCall className="size-5" /> Dane z rozmowy</span>}>
          <form className="grid gap-4 md:grid-cols-6" onSubmit={(e) => { e.preventDefault(); check() }}>
            <Field className="md:col-span-6" label="Ulica i numer" required>{(id) => <Input id={id} value={f.street} onChange={(e) => set({ street: e.target.value })} placeholder="np. ul. Puławska 145" autoFocus />}</Field>
            <Field className="md:col-span-2" label="Kod pocztowy">{(id) => <Input id={id} value={f.postalCode} onChange={(e) => set({ postalCode: e.target.value })} placeholder="02-715" />}</Field>
            <Field className="md:col-span-4" label="Miejscowość" required>{(id) => <Input id={id} value={f.city} onChange={(e) => set({ city: e.target.value })} />}</Field>
            <Field className="md:col-span-3" label="Godzina, której chce klient" required>{(id) => <Input id={id} type="time" value={f.start} onChange={(e) => set({ start: e.target.value })} />}</Field>
            <Field className="md:col-span-3" label="Czas trwania (min)" required>{(id) => <Input id={id} inputMode="numeric" value={f.duration} onChange={(e) => set({ duration: e.target.value })} />}</Field>
            <div className="md:col-span-6">
              <Button type="submit" variant="primary" size="lg" icon={<Search className="size-5" />} loading={!!busy} disabled={!plan}>Sprawdź</Button>
              {busy && <span className="ml-3 text-ink-2">{busy}</span>}
            </div>
            <div className="border-t border-line pt-4 md:col-span-6 text-[0.95rem] font-semibold">Do dodania wizyty</div>
            <Field className="md:col-span-3" label="Klient (nazwisko)">{(id) => <Input id={id} data-cv-name value={f.customerName} onChange={(e) => set({ customerName: e.target.value })} placeholder="np. Rodzina Kowalskich" />}</Field>
            <Field className="md:col-span-3" label="Telefon">{(id) => <Input id={id} value={f.phone} onChange={(e) => set({ phone: e.target.value })} inputMode="tel" />}</Field>
            <Field className="md:col-span-6" label="Uwagi (dzieci, prezenty…)">{(id) => <Textarea id={id} rows={2} value={f.notes} onChange={(e) => set({ notes: e.target.value })} />}</Field>
          </form>
          {error && <div className="mt-4"><Notice tone="error">{error}</Notice></div>}
        </Card>

        <div className="space-y-5">
          {!res && !busy && (
            <Card>
              <div className="py-6 text-center text-ink-2">
                <Clock className="mx-auto mb-3 size-10 text-muted" />
                Wpisz adres i godzinę, potem kliknij <b>Sprawdź</b>.<br />Godziny innych wizyt nigdy się nie zmieniają.
              </div>
            </Card>
          )}

          {res && (
            <>
              <div className="text-[0.95rem] text-ink-2">Adres na mapie: <b className="text-ink">{res.geo.formatted ?? visitQuery(f)}</b></div>
              {res.fits.length > 0 ? (
                <Card title={<span className="flex items-center gap-2 text-ok"><CheckCircle2 className="size-6" /> Tak – o {fmtTime(res.start)} pasuje</span>} subtitle="Najlepszy Mikołaj jest na górze (najmniej dodatkowej jazdy).">
                  <div className="space-y-2">{res.fits.slice(0, 3).map((fit, i) => <FitRow key={fit.driverId} fit={fit} primary={i === 0} />)}</div>
                </Card>
              ) : (
                <Card title={<span className="flex items-center gap-2 text-berry"><XCircle className="size-6" /> O {fmtTime(res.start)} nie da się bez zmian</span>}>
                  {res.moves.length > 0 ? (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 font-semibold"><ArrowRightLeft className="size-5" /> Da się po zamianie Mikołajów (godziny bez zmian):</div>
                      {res.moves.map((fit, i) => <FitRow key={`${fit.driverId}-${fit.move?.visitId}-${fit.move?.toDriverId}`} fit={fit} primary={i === 0} />)}
                    </div>
                  ) : (
                    <p className="text-ink-2">Żaden Mikołaj nie ma wolnego miejsca o tej godzinie, a zamiana jednej wizyty też nie pomaga.</p>
                  )}
                  <button type="button" className="mt-3 text-[0.95rem] font-semibold text-navy underline" onClick={() => setShowReasons((x) => !x)}>
                    {showReasons ? 'Ukryj powody' : 'Dlaczego nie pasuje? (powód przy każdym Mikołaju)'}
                  </button>
                  {showReasons && (
                    <ul className="mt-2 space-y-1.5 text-[0.93rem]">
                      {res.reasons.map((r) => <li key={r.driverId}><b>{r.driverName}:</b> {r.message}</li>)}
                    </ul>
                  )}
                </Card>
              )}

              <Card title="Inne godziny, które pasują tego dnia" subtitle={res.alternatives.length ? 'Najbliższe godzinie klienta są pierwsze. Kliknij godzinę, aby dodać wizytę.' : undefined}>
                {res.alternatives.length ? (
                  <AltList alts={res.alternatives} duration={res.duration} onPick={book} />
                ) : (
                  <p className="text-ink-2">Brak wolnych godzin tego dnia dla tego adresu (przy obecnych trasach).</p>
                )}
              </Card>
            </>
          )}
        </div>
      </div>

      {confirmGeo && (
        <ConfirmLocation open title="Które to miejsce?" geo={confirmGeo} settings={s.settings} onClose={() => setConfirmGeo(null)}
          onConfirm={(g) => { setConfirmGeo(null); check(g) }} />
      )}
    </div>
  )
}

function AltList({ alts, duration, onPick }: { alts: SlotFit[]; duration: number; onPick: (f: SlotFit) => void }) {
  const [all, setAll] = useState(false)
  const shown = all ? [...alts].sort((a, b) => a.start - b.start) : alts.slice(0, 8)
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {shown.map((a) => (
          <button key={a.start} type="button" onClick={() => onPick(a)}
            className="rounded-xl border border-line bg-paper px-3 py-2 text-left transition hover:border-navy hover:bg-navy-50">
            <div className="font-bold">{fmtTime(a.start)}–{fmtTime(a.start + duration)}</div>
            <div className="text-[0.85rem] text-ink-2">{a.driverName} · +{mins(a.extraSeconds)} min</div>
          </button>
        ))}
      </div>
      {alts.length > 8 && (
        <button type="button" className="mt-3 text-[0.95rem] font-semibold text-navy underline" onClick={() => setAll((x) => !x)}>
          {all ? 'Pokaż najbliższe' : `Pokaż wszystkie (${alts.length}) po kolei`}
        </button>
      )}
      <div className="mt-3"><Badge tone="info">Godziny co 15 minut</Badge></div>
    </>
  )
}

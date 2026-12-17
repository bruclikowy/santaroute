// Zamówienia online ze strony klienta: koordynator zatwierdza (z godziną przyjazdu), odrzuca,
// przyjmuje lub cofa zmiany klienta i odwołuje wizyty. Zatwierdzone zamówienia same trafiają do wizyt.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import clsx from 'clsx'
import { CheckCircle2, Globe, LogOut, RefreshCw, Search, Undo2, XCircle } from 'lucide-react'
import type { AppState } from '../lib/types'
import { actions, store, useAppState } from '../lib/store'
import { fmtDateLong, fmtTime } from '../lib/time'
import { buildProblem } from '../lib/routing/problem'
import { travelCache } from '../lib/routing/travel'
import { ensureArcs, travelModeFor } from '../lib/routing/fetch'
import { arcsForNewPoint, checkSlot, type SlotFit } from '../lib/slotcheck'
import { effectiveData, minToHhmm, ONLINE_STATUS_LABEL, onlineApi, OnlineError, orderWindow, streetLine, validApiUrl, windowLabel, type OnlineOrder, type OnlineOrderData } from '../lib/online'
import { DEFAULT_API, mergeOrders, onlineLogin, onlineLogout, refreshOrders, useOnline } from '../lib/onlineSync'
import { Badge, Button, Card, EmptyState, Field, Input, Modal, Notice, PageHeader, Select, Spinner, Textarea, useUi } from '../components/ui'

type Tab = 'todo' | 'approved' | 'closed' | 'all'
const TABS: { id: Tab; label: string }[] = [
  { id: 'todo', label: 'Do decyzji' },
  { id: 'approved', label: 'Zatwierdzone' },
  { id: 'closed', label: 'Odrzucone i anulowane' },
  { id: 'all', label: 'Wszystkie' },
]
const inTab = (o: OnlineOrder, t: Tab) =>
  t === 'all' || (t === 'todo' ? o.status === 'pending' : t === 'approved' ? o.status === 'approved' : o.status === 'rejected' || o.status === 'cancelled')

export default function OnlineOrdersPage() {
  const s = useAppState()
  const on = useOnline()
  const [tab, setTab] = useState<Tab>('todo')
  const [q, setQ] = useState('')
  const url = s.settings.onlineApiUrl

  const list = useMemo(() => {
    const qq = q.trim().toLowerCase()
    return on.orders.filter((o) => inTab(o, tab) && (!qq || [o.number, o.data.lastName, o.data.firstName, o.data.street, o.data.phone, o.data.email].join(' ').toLowerCase().includes(qq)))
  }, [on.orders, tab, q])

  if (!url) return <Setup />
  if (!on.session) return <Login />

  const count = (t: Tab) => on.orders.filter((o) => inTab(o, t)).length
  return (
    <div className="anim-rise">
      <PageHeader
        title="Zamówienia online"
        description="Zamówienia ze strony klienta. Do tras trafiają tylko zatwierdzone – od razu po zatwierdzeniu pojawiają się w Wizytach."
        actions={
          <>
            <Button icon={<RefreshCw className={clsx('size-4', on.loading && 'animate-spin')} />} onClick={() => refreshOrders()} disabled={on.loading}>
              Odśwież
            </Button>
            {!on.testMode && (
              <Button variant="ghost" icon={<LogOut className="size-4" />} onClick={onlineLogout}>
                Wyloguj
              </Button>
            )}
          </>
        }
      />
      {on.testMode && (
        <div className="mb-4">
          <Notice tone="warn" title="Tryb testowy – bez hasła">
            SantaRoute łączy się z zamówieniami bez hasła. Każdy, kto zna adres serwera, może je zobaczyć. Przed prawdziwymi zamówieniami ustaw hasło i wyłącz tryb testowy (opis w README strony).
          </Notice>
        </div>
      )}
      <div className="mb-4 flex flex-wrap items-center gap-3 text-[0.95rem] text-ink-2">
        <span>
          {on.lastSync ? `Ostatnie pobranie: ${new Date(on.lastSync).toLocaleTimeString('pl-PL', { timeStyle: 'short' })}` : 'Pobieranie…'} · odświeżanie co minutę
        </span>
        {on.lastChange && <Badge tone="info">{on.lastChange}</Badge>}
      </div>
      {on.error && <div className="mb-4"><Notice tone="error">{on.error}</Notice></div>}

      <div className="mb-4 flex flex-wrap items-center gap-2" role="tablist" aria-label="Filtr zamówień">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={clsx('h-11 rounded-xl px-4 font-semibold transition-colors', tab === t.id ? 'bg-navy text-white' : 'bg-white text-ink-2 ring-1 ring-line hover:bg-paper')}>
            {t.label} <span className="ml-1 opacity-70">{count(t.id)}</span>
          </button>
        ))}
        <div className="ml-auto w-full sm:w-72">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Szukaj: numer, nazwisko, ulica…" aria-label="Szukaj zamówienia" />
        </div>
      </div>

      {!on.orders.length && on.loading ? (
        <Spinner label="Pobieranie zamówień…" />
      ) : !list.length ? (
        <EmptyState icon={<Globe className="size-8" />} title={tab === 'todo' ? 'Nic nie czeka na decyzję' : 'Brak zamówień w tym widoku'}>
          {on.orders.length ? 'Zmień filtr, aby zobaczyć pozostałe zamówienia.' : 'Gdy klient złoży zamówienie na stronie, pojawi się tutaj.'}
        </EmptyState>
      ) : (
        <div className="space-y-4">
          {list.map((o) => (
            <OrderCard key={o.id} o={o} s={s} />
          ))}
        </div>
      )}
    </div>
  )
}

function Setup() {
  const s = useAppState()
  const [v, setV] = useState(s.settings.onlineApiUrl ?? DEFAULT_API)
  const [err, setErr] = useState<string | null>(null)
  return (
    <div className="anim-rise max-w-2xl">
      <PageHeader title="Zamówienia online" description="Połącz SantaRoute ze stroną zamówień dla klientów." />
      <Card>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            const bad = validApiUrl(v)
            setErr(bad)
            if (!bad) actions.updateSettings({ onlineApiUrl: v.trim().replace(/\/+$/, '') })
          }}
        >
          <Field label="Adres API zamówień" hint="Adres strony klienta (Cloudflare Worker), np. https://mikolaje.twoja-nazwa.workers.dev" error={err}>
            {(id) => <Input id={id} value={v} onChange={(e) => setV(e.target.value)} placeholder="https://…" inputMode="url" />}
          </Field>
          <Button variant="primary" type="submit">Zapisz adres</Button>
        </form>
      </Card>
    </div>
  )
}

function Login() {
  const s = useAppState()
  const on = useOnline()
  const [pw, setPw] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  return (
    <div className="anim-rise max-w-2xl">
      <PageHeader title="Zamówienia online" description="Zaloguj się hasłem koordynatora (ustawionym w Cloudflare jako ADMIN_PASSWORD)." />
      <Card>
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault()
            setBusy(true)
            setErr(null)
            try {
              await onlineLogin(pw)
              setPw('')
              // Zgoda na powiadomienia systemowe o nowych zamówieniach (gdy SantaRoute jest w tle).
              if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {})
            } catch (x) {
              setErr(x instanceof Error ? x.message : 'Nie udało się zalogować.')
            } finally {
              setBusy(false)
            }
          }}
        >
          {on.error && <Notice tone="warn">{on.error}</Notice>}
          <p className="text-ink-2">
            Serwer: <span className="font-mono text-[0.9rem]">{s.settings.onlineApiUrl}</span>{' '}
            <button type="button" className="font-semibold text-navy underline" onClick={() => actions.updateSettings({ onlineApiUrl: undefined })}>
              zmień
            </button>
          </p>
          <Field label="Hasło koordynatora" error={err}>
            {(id) => <Input id={id} type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} required />}
          </Field>
          <p className="text-[0.9rem] text-ink-2">Sesja trwa 12 godzin. Hasło nie jest zapisywane w przeglądarce.</p>
          <Button variant="primary" type="submit" loading={busy}>Zaloguj</Button>
        </form>
      </Card>
    </div>
  )
}

const STATUS_TONE = { pending: 'warn', approved: 'ok', rejected: 'error', cancelled: 'neutral' } as const

function Facts({ d }: { d: OnlineOrderData }) {
  const det = d.details ?? {}
  const extras = [d.snowflake && 'Śnieżynka', d.language === 'FOREIGN' && `język: ${d.foreignLanguage || 'obcy'}`].filter(Boolean).join(', ')
  return (
    <dl className="grid gap-x-6 gap-y-1.5 text-[0.95rem] sm:grid-cols-[9rem_1fr]">
      <dt className="text-ink-2">Termin</dt>
      <dd>{fmtDateLong(d.date)}, {windowLabel(d)} · {d.duration} min</dd>
      <dt className="text-ink-2">Adres</dt>
      <dd>{streetLine(d)}, {d.zip ? d.zip + ' ' : ''}{d.city} ({d.district}){det.staircase ? `, klatka ${det.staircase}` : ''}{det.floor ? `, piętro ${det.floor}` : ''}</dd>
      <dt className="text-ink-2">Klient</dt>
      <dd>
        {d.title} {d.firstName} {d.lastName} · <a className="font-semibold text-navy underline" href={`tel:${d.phone.replace(/\s/g, '')}`}>{d.phone}</a> · {d.email}
      </dd>
      {extras && (
        <>
          <dt className="text-ink-2">Usługi</dt>
          <dd>{extras}</dd>
        </>
      )}
      {(det.childrenCount != null || det.adultsCount != null) && (
        <>
          <dt className="text-ink-2">Uczestnicy</dt>
          <dd>{[det.childrenCount != null && `dzieci: ${det.childrenCount}`, det.adultsCount != null && `dorośli: ${det.adultsCount}`].filter(Boolean).join(', ')}</dd>
        </>
      )}
      {det.childrenInfo && (
        <>
          <dt className="text-ink-2">O dzieciach</dt>
          <dd className="whitespace-pre-line">{det.childrenInfo}</dd>
        </>
      )}
      {det.routeDetails && (
        <>
          <dt className="text-ink-2">Dojazd</dt>
          <dd className="whitespace-pre-line">{det.routeDetails}</dd>
        </>
      )}
      {d.notes && (
        <>
          <dt className="text-ink-2">Uwagi</dt>
          <dd className="whitespace-pre-line">{d.notes}</dd>
        </>
      )}
    </dl>
  )
}

/** Różnice w kluczowych polach: zatwierdzone -> nowe. */
function changes(a: OnlineOrderData, b: OnlineOrderData): string[] {
  const out: string[] = []
  if (a.date !== b.date) out.push(`data: ${fmtDateLong(a.date)} → ${fmtDateLong(b.date)}`)
  if (windowLabel(a) !== windowLabel(b)) out.push(`godzina: ${windowLabel(a)} → ${windowLabel(b)}`)
  if (a.duration !== b.duration) out.push(`czas: ${a.duration} → ${b.duration} min`)
  if (streetLine(a) !== streetLine(b) || a.city !== b.city || Math.abs(a.lat - b.lat) + Math.abs(a.lng - b.lng) > 0.0002)
    out.push(`adres: ${streetLine(a)}, ${a.city} → ${streetLine(b)}, ${b.city}`)
  if (a.snowflake !== b.snowflake) out.push(`Śnieżynka: ${a.snowflake ? 'tak' : 'nie'} → ${b.snowflake ? 'tak' : 'nie'}`)
  if (a.language !== b.language || a.foreignLanguage !== b.foreignLanguage) out.push(`język: ${a.language === 'FOREIGN' ? a.foreignLanguage || 'obcy' : 'polski'} → ${b.language === 'FOREIGN' ? b.foreignLanguage || 'obcy' : 'polski'}`)
  return out
}

type Dialog = { kind: 'approve' | 'reject' | 'revert' | 'cancel' }

function OrderCard({ o, s }: { o: OnlineOrder; s: AppState }) {
  const [dlg, setDlg] = useState<Dialog | null>(null)
  const [open, setOpen] = useState(o.status === 'pending')
  const visit = s.visits.find((v) => v.online?.orderId === o.id)
  const diff = o.needsReview && o.approvedData ? changes(o.approvedData, o.data) : []
  const eff = effectiveData(o)
  return (
    <Card className={clsx(o.status === 'pending' && 'ring-2 ring-amber-300')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-lg font-bold">{o.number}</span>
            <Badge tone={STATUS_TONE[o.status]}>{o.needsReview ? 'Zmiana klienta do decyzji' : ONLINE_STATUS_LABEL[o.status]}</Badge>
            {o.price != null && <Badge>{o.price} zł</Badge>}
          </div>
          <p className="mt-1 text-ink-2">
            {o.data.firstName} {o.data.lastName} · {fmtDateLong(o.data.date)} {o.data.timeType === 'PERIOD' ? `${o.data.start}–${o.data.end}` : `o ${o.data.start}`} · {o.data.city}
            {o.plannedStart && eff ? ` · przyjazd ${o.plannedStart}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {o.status === 'pending' && !o.needsReview && (
            <>
              <Button variant="primary" icon={<CheckCircle2 className="size-4" />} onClick={() => setDlg({ kind: 'approve' })}>Zatwierdź</Button>
              <Button variant="danger" icon={<XCircle className="size-4" />} onClick={() => setDlg({ kind: 'reject' })}>Odrzuć</Button>
            </>
          )}
          {o.needsReview && (
            <>
              <Button variant="primary" icon={<CheckCircle2 className="size-4" />} onClick={() => setDlg({ kind: 'approve' })}>Przyjmij zmianę</Button>
              <Button icon={<Undo2 className="size-4" />} onClick={() => setDlg({ kind: 'revert' })}>Nie przyjmuj zmiany</Button>
            </>
          )}
          {o.status === 'approved' && <Button onClick={() => setDlg({ kind: 'approve' })}>Zmień godzinę przyjazdu</Button>}
          {(o.status === 'approved' || o.needsReview) && <Button variant="ghost" onClick={() => setDlg({ kind: 'cancel' })}>Odwołaj wizytę</Button>}
          <Button variant="ghost" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? 'Zwiń' : 'Szczegóły'}</Button>
        </div>
      </div>

      {o.needsReview && (
        <div className="mt-4">
          <Notice tone="warn" title="Klient zmienił zamówienie">
            {diff.length ? <ul className="list-disc pl-5">{diff.map((x) => <li key={x}>{x}</li>)}</ul> : 'Zmienione dane kontaktowe lub szczegóły.'}
            <p className="mt-1">Do Twojej decyzji wizyta w trasach zostaje wg zatwierdzonej wersji.</p>
          </Notice>
        </div>
      )}

      {open && (
        <div className="mt-4 grid gap-5 border-t border-line pt-4 lg:grid-cols-[1fr_20rem]">
          <Facts d={o.data} />
          <div className="space-y-3 text-[0.9rem]">
            {visit && (
              <p>
                W SantaRoute: <Link className="font-semibold text-navy underline" to={`/wizyty?szukaj=${encodeURIComponent(o.number)}`}>wizyta {fmtTime(visit.start)}</Link>
                {visit.status === 'cancelled' ? ' (anulowana)' : ''}
              </p>
            )}
            {o.coordinatorMessage && <p className="text-ink-2">Twoja wiadomość do klienta: „{o.coordinatorMessage}”</p>}
            <details>
              <summary className="cursor-pointer font-semibold">Historia ({o.history.length})</summary>
              <ol className="mt-2 space-y-1.5">
                {o.history.map((h, i) => (
                  <li key={i}>
                    <span className="text-ink-2">{new Date(h.at).toLocaleString('pl-PL', { dateStyle: 'short', timeStyle: 'short' })} · {h.actor === 'customer' ? 'klient' : h.actor === 'coordinator' ? 'koordynator' : 'system'}:</span> {h.text}
                  </li>
                ))}
              </ol>
            </details>
          </div>
        </div>
      )}

      {dlg && <ActionDialog o={o} kind={dlg.kind} onClose={() => setDlg(null)} />}
    </Card>
  )
}

const TITLES = { approve: 'Zatwierdź wizytę', reject: 'Odrzuć zamówienie', revert: 'Nie przyjmuj zmiany klienta', cancel: 'Odwołaj wizytę' }

function ActionDialog({ o, kind, onClose }: { o: OnlineOrder; kind: Dialog['kind']; onClose: () => void }) {
  const on = useOnline()
  const { toast } = useUi()
  const d = o.data
  const win = orderWindow(d)
  const starts = useMemo(() => {
    const out: number[] = []
    for (let t = win.from; t <= win.to; t += 5) out.push(t)
    return out
  }, [win.from, win.to])
  const initial = kind === 'approve' && o.plannedStart && starts.includes(Number(o.plannedStart.slice(0, 2)) * 60 + Number(o.plannedStart.slice(3))) ? o.plannedStart : minToHhmm(win.from)
  const [start, setStart] = useState(initial)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [fit, setFit] = useState<{ start: number; best: SlotFit | null }[] | null>(null)
  const [checking, setChecking] = useState(false)
  const needMsg = kind === 'reject' || kind === 'cancel'

  const check = async () => {
    setChecking(true)
    setErr(null)
    try {
      const st = store.get()
      // bez tej wizyty (przy zmianie klienta liczymy nową wersję zamiast starej)
      const without = { ...st, visits: st.visits.filter((v) => v.online?.orderId !== o.id) }
      const { problem } = buildProblem(without, d.date)
      if (!problem.drivers.length) throw new Error('Brak aktywnych Mikołajów ze sprawdzonym adresem – dodaj ich w zakładce Mikołaje.')
      const plan = [...st.plans].filter((p) => p.date === d.date).sort((a, b) => (a.id === st.activePlanId ? -1 : b.id === st.activePlanId ? 1 : b.updatedAt - a.updatedAt))[0]
      const mode = travelModeFor(st.settings, d.date)
      const loc = { lat: d.lat, lng: d.lng }
      await ensureArcs(arcsForNewPoint(problem, loc), st.settings, mode)
      const lookup = travelCache.lookup(mode)
      const assignments = plan?.assignments ?? {}
      const step = starts.length > 13 ? 10 : 5
      setFit(starts.filter((_, i) => i % (step / 5) === 0).map((t) => ({ start: t, best: checkSlot(lookup, problem, assignments, loc, t, d.duration).fits[0] ?? null })))
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Nie udało się sprawdzić tras.')
    } finally {
      setChecking(false)
    }
  }

  const submit = async () => {
    if (!on.session) return
    if (needMsg && !msg.trim()) return setErr('Napisz klientowi krótko, dlaczego.')
    setBusy(true)
    setErr(null)
    try {
      const r = await onlineApi.action(on.session, o, kind, { plannedStart: kind === 'approve' ? start : undefined, message: msg.trim() || undefined })
      mergeOrders([r.order])
      toast({ tone: 'ok', text: kind === 'approve' ? `Zatwierdzono ${o.number} – wizyta jest w Wizytach` : kind === 'reject' ? `Odrzucono ${o.number}` : kind === 'revert' ? `Zmiana ${o.number} nie została przyjęta` : `Odwołano ${o.number}` })
      onClose()
    } catch (e) {
      if (e instanceof OnlineError && e.status === 409) refreshOrders()
      setErr(e instanceof Error ? e.message : 'Nie udało się zapisać decyzji.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`${TITLES[kind]} ${o.number}`}
      wide={kind === 'approve'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Anuluj</Button>
          <Button variant={kind === 'approve' ? 'primary' : 'danger'} onClick={submit} loading={busy}>
            {kind === 'approve' ? `Zatwierdź – przyjazd ${start}` : kind === 'reject' ? 'Odrzuć zamówienie' : kind === 'revert' ? 'Nie przyjmuj zmiany' : 'Odwołaj wizytę'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {kind === 'approve' && (
          <>
            <p>
              Klient chce: <strong>{fmtDateLong(d.date)}, {windowLabel(d)}</strong>, {d.duration} min, {streetLine(d)}, {d.city}.
            </p>
            <Field label="Godzina przyjazdu Mikołaja" hint={d.timeType === 'PERIOD' ? 'W przedziale wybranym przez klienta.' : 'Klient wybrał gwarantowaną godzinę.'}>
              {(id) => (
                <Select id={id} value={start} onChange={(e) => setStart(e.target.value)}>
                  {starts.map((t) => (
                    <option key={t} value={minToHhmm(t)}>{minToHhmm(t)}</option>
                  ))}
                </Select>
              )}
            </Field>
            <div>
              <Button icon={<Search className="size-4" />} onClick={check} loading={checking}>Sprawdź, czy zmieści się w trasach</Button>
              {fit && (
                <ul className="mt-3 space-y-1.5">
                  {fit.map((f) => (
                    <li key={f.start} className="flex flex-wrap items-center gap-2">
                      <button type="button" className={clsx('w-16 rounded-lg px-2 py-1 font-semibold ring-1', minToHhmm(f.start) === start ? 'bg-navy text-white ring-navy' : 'ring-line hover:bg-paper')} onClick={() => setStart(minToHhmm(f.start))}>
                        {minToHhmm(f.start)}
                      </button>
                      {f.best ? (
                        <span className="text-pine">pasuje – {f.best.driverName}, +{Math.max(0, Math.round(f.best.extraSeconds / 60))} min jazdy</span>
                      ) : (
                        <span className="text-ink-2">nie pasuje bez przesuwania innych wizyt</span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {fit && !fit.some((f) => f.best) && <div className="mt-3"><Notice tone="warn">Żadna godzina z okna klienta nie pasuje do obecnych tras. Możesz zatwierdzić mimo to (optymalizacja ułoży trasy od nowa) albo odrzucić zamówienie.</Notice></div>}
            </div>
          </>
        )}
        {kind === 'revert' && <p>Obowiązywać będzie poprzednio zatwierdzona wersja (termin, adres, usługi). Klient zobaczy to na stronie zamówienia.</p>}
        {kind === 'cancel' && <p>Wizyta zniknie z tras, a klient zobaczy status „Anulowane” z Twoją wiadomością. Zwrot przedpłaty – wg regulaminu.</p>}
        {kind === 'reject' && <p>Klient zobaczy status „Odrzucone” z Twoją wiadomością.</p>}
        <Field label={needMsg ? 'Wiadomość do klienta' : 'Wiadomość do klienta (opcjonalnie)'} hint="Klient zobaczy ją na stronie swojego zamówienia.">
          {(id) => <Textarea id={id} value={msg} onChange={(e) => setMsg(e.target.value)} maxLength={1000} rows={3} placeholder={kind === 'approve' ? 'np. Do zobaczenia!' : kind === 'reject' ? 'np. Niestety w tym terminie wszyscy Mikołaje są zajęci. Zapraszamy po 19:30.' : ''} />}
        </Field>
        {err && <Notice tone="error">{err}</Notice>}
      </div>
    </Modal>
  )
}

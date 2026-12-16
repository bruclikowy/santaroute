// Filtr Mikołajów w nagłówku kolumny tabeli: klik -> lista do zaznaczania z wyszukiwaniem.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import clsx from 'clsx'
import { Filter, Search, X } from 'lucide-react'
import type { Driver } from '../lib/types'

export const UNASSIGNED = '-'

export function DriverFilterHeader({ drivers, selected, onChange, counts }: {
  drivers: Driver[]
  selected: Set<string>
  onChange: (next: Set<string>) => void
  /** Ile wizyt ma każdy Mikołaj (klucz UNASSIGNED = bez Mikołaja). */
  counts: Map<string, number>
}) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)
  const btn = useRef<HTMLButtonElement>(null)
  const pop = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (!open || !btn.current) return
    const place = () => {
      const r = btn.current!.getBoundingClientRect()
      setPos({ top: r.bottom + 6, left: Math.max(8, Math.min(r.left, document.documentElement.clientWidth - 328)) })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!pop.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const needle = q.trim().toLowerCase()
  const options = [{ id: UNASSIGNED, name: 'Bez Mikołaja (nieprzypisane)', color: undefined as string | undefined }, ...drivers.map((d) => ({ id: d.id, name: d.name, color: d.color }))]
  const shown = options.filter((o) => !needle || o.name.toLowerCase().includes(needle))
  const toggle = (id: string) => {
    const next = new Set(selected)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    onChange(next)
  }
  const active = selected.size > 0

  return (
    <>
      <button ref={btn} type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((x) => !x)}
        className={clsx('-mx-2 -my-1 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 transition hover:bg-navy-50 hover:text-navy', active && 'bg-navy-50 text-navy')}>
        Mikołaj
        <Filter className={clsx('size-4', active && 'fill-current')} aria-hidden />
        {active && <span className="rounded-full bg-navy px-1.5 text-[0.75rem] text-white">{selected.size}</span>}
        <span className="sr-only">– filtruj według Mikołaja</span>
      </button>
      {open && pos && createPortal(
        <div ref={pop} role="dialog" aria-label="Filtruj według Mikołaja" style={{ top: pos.top, left: pos.left, width: 320 }}
          className="fixed z-[1000] rounded-2xl border border-line bg-surface p-3 text-[0.95rem] font-normal text-ink shadow-xl">
          <div className="relative mb-2">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted" aria-hidden />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Szukaj Mikołaja…" aria-label="Szukaj Mikołaja"
              className="h-10 w-full rounded-xl border border-line bg-paper pr-3 pl-8 outline-none focus:border-navy" />
          </div>
          <div className="mb-2 flex gap-3 text-[0.88rem]">
            <button type="button" className="font-semibold text-navy underline" onClick={() => onChange(new Set([...selected, ...shown.map((o) => o.id)]))}>Zaznacz {needle ? 'znalezionych' : 'wszystkich'}</button>
            <button type="button" className="font-semibold text-navy underline disabled:opacity-40" disabled={!active} onClick={() => onChange(new Set())}>Wyczyść</button>
          </div>
          <ul className="max-h-72 space-y-0.5 overflow-y-auto">
            {shown.map((o) => (
              <li key={o.id}>
                <label className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-paper">
                  <input type="checkbox" className="size-5" checked={selected.has(o.id)} onChange={() => toggle(o.id)} />
                  {o.color ? <span className="size-3 shrink-0 rounded-full" style={{ background: o.color }} /> : <span className="size-3 shrink-0 rounded-full border border-muted" />}
                  <span className="min-w-0 flex-1 truncate">{o.name}</span>
                  <span className="tabular text-[0.85rem] text-muted">{counts.get(o.id) ?? 0}</span>
                </label>
              </li>
            ))}
            {!shown.length && <li className="px-2 py-2 text-muted">Brak Mikołaja o tej nazwie.</li>}
          </ul>
          <div className="mt-2 flex justify-end border-t border-line pt-2">
            <button type="button" className="inline-flex items-center gap-1 rounded-lg px-2 py-1 font-semibold hover:bg-paper" onClick={() => setOpen(false)}><X className="size-4" /> Zamknij</button>
          </div>
        </div>,
        document.body,
      )}
    </>
  )
}

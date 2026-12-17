import { createPortal } from 'react-dom'
// Wspólne, dostępne komponenty interfejsu (duże przyciski, czytelne etykiety, potwierdzenia).
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode, type ButtonHTMLAttributes, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import clsx from 'clsx'
import { AlertTriangle, CheckCircle2, Info, Loader2, X, XCircle } from 'lucide-react'

// ---------- Przyciski ----------

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'success'
  size?: 'md' | 'lg' | 'sm'
  icon?: ReactNode
  loading?: boolean
}

export function Button({ variant = 'secondary', size = 'md', icon, loading, className, children, disabled, ...rest }: BtnProps) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={clsx(
        'inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-[background,box-shadow,transform] duration-150 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100 select-none text-center max-sm:whitespace-normal sm:whitespace-nowrap',
        size === 'lg' && 'min-h-14 px-6 py-2 text-[1.05rem]',
        size === 'md' && 'min-h-11 px-4 py-1.5 text-[0.95rem]',
        size === 'sm' && 'min-h-10 px-3 py-1 text-sm sm:min-h-9',
        variant === 'primary' && 'bg-navy text-white shadow-[0_1px_0_rgb(255_255_255/0.15)_inset,0_6px_16px_-6px_rgb(19_40_79/0.6)] hover:bg-navy-600',
        variant === 'success' && 'bg-pine text-white shadow-[0_6px_16px_-6px_rgb(23_102_58/0.6)] hover:brightness-110',
        variant === 'secondary' && 'bg-surface text-ink border border-line-strong hover:bg-navy-50 hover:border-navy/30',
        variant === 'ghost' && 'text-ink-2 hover:bg-navy-50',
        variant === 'danger' && 'bg-berry text-white hover:brightness-110',
        className,
      )}
    >
      {loading ? <Loader2 className="size-5 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  )
}

// ---------- Karty i układ ----------

export function Card({ className, children, title, action, subtitle }: { className?: string; children: ReactNode; title?: ReactNode; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <section className={clsx('rounded-2xl border border-line bg-surface shadow-card', className)}>
      {(title || action) && (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-3 sm:px-6 sm:py-4">
          <div>
            {title && <h2 className="text-lg font-semibold text-ink">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-[0.92rem] text-muted">{subtitle}</p>}
          </div>
          {action}
        </header>
      )}
      <div className="p-4 sm:p-6">{children}</div>
    </section>
  )
}

export function PageHeader({ title, description, actions, step }: { title: string; description?: ReactNode; actions?: ReactNode; step?: string }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-4 sm:mb-7">
      <div className="max-w-3xl">
        {step && <div className="mb-1 text-sm font-semibold uppercase tracking-wider text-gold">{step}</div>}
        <h1 className="text-[1.6rem] font-bold leading-tight tracking-tight text-ink sm:text-[2rem]">{title}</h1>
        {description && <p className="mt-2 text-[1.02rem] text-ink-2">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
    </div>
  )
}

export function Badge({ tone = 'neutral', children, className }: { tone?: 'neutral' | 'ok' | 'warn' | 'error' | 'info'; children: ReactNode; className?: string }) {
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[0.82rem] font-semibold',
        tone === 'neutral' && 'bg-navy-50 text-ink-2',
        tone === 'ok' && 'bg-pine-50 text-pine',
        tone === 'warn' && 'bg-gold-50 text-gold',
        tone === 'error' && 'bg-berry-50 text-berry',
        tone === 'info' && 'bg-navy-50 text-navy',
        className,
      )}
    >
      {children}
    </span>
  )
}

export function Notice({ tone = 'info', title, children, action }: { tone?: 'info' | 'ok' | 'warn' | 'error'; title?: ReactNode; children?: ReactNode; action?: ReactNode }) {
  const Icon = tone === 'ok' ? CheckCircle2 : tone === 'error' ? XCircle : tone === 'warn' ? AlertTriangle : Info
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={clsx(
        'flex gap-3 rounded-xl border px-4 py-3',
        tone === 'info' && 'border-navy/15 bg-navy-50',
        tone === 'ok' && 'border-pine/20 bg-pine-50',
        tone === 'warn' && 'border-gold/25 bg-gold-50',
        tone === 'error' && 'border-berry/25 bg-berry-50',
      )}
    >
      <Icon className={clsx('mt-0.5 size-5 shrink-0', tone === 'ok' && 'text-pine', tone === 'error' && 'text-berry', tone === 'warn' && 'text-gold', tone === 'info' && 'text-navy')} aria-hidden />
      <div className="min-w-0 flex-1 text-[0.95rem] text-ink">
        {title && <div className="font-semibold">{title}</div>}
        {children && <div className={clsx(title && 'mt-0.5', 'text-ink-2')}>{children}</div>}
      </div>
      {action}
    </div>
  )
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: 'ok' | 'warn' | 'error' }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-5 shadow-card">
      <div className="text-[0.9rem] font-medium text-muted">{label}</div>
      <div className={clsx('tabular mt-1.5 text-[1.75rem] font-bold leading-none tracking-tight', tone === 'ok' ? 'text-pine' : tone === 'warn' ? 'text-gold' : tone === 'error' ? 'text-berry' : 'text-ink')}>{value}</div>
      {hint && <div className="mt-2 text-[0.85rem] text-muted">{hint}</div>}
    </div>
  )
}

export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-line-strong bg-surface/60 px-6 py-14 text-center">
      {icon && <div className="mb-3 text-navy/70">{icon}</div>}
      <h3 className="text-lg font-semibold">{title}</h3>
      {children && <p className="mt-1 max-w-md text-ink-2">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

export function Spinner({ label }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-ink-2">
      <Loader2 className="size-5 animate-spin" aria-hidden />
      {label}
    </span>
  )
}

export function Progress({ value }: { value: number | null }) {
  return (
    <div className="h-2.5 w-full overflow-hidden rounded-full bg-navy-50" role="progressbar" aria-valuenow={value == null ? undefined : Math.round(value * 100)}>
      <div className={clsx('h-full rounded-full bg-navy transition-[width] duration-300', value == null && 'w-1/3 animate-pulse')} style={value == null ? undefined : { width: `${Math.max(3, value * 100)}%` }} />
    </div>
  )
}

// ---------- Formularze ----------

export function Field({ label, hint, error, children, required, className }: { label: string; hint?: ReactNode; error?: string | null; children: (id: string) => ReactNode; required?: boolean; className?: string }) {
  const id = useId()
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-[0.92rem] font-semibold text-ink">
        {label}
        {required && <span className="text-berry"> *</span>}
      </label>
      {children(id)}
      {error ? <p className="mt-1 text-sm font-medium text-berry">{error}</p> : hint ? <p className="mt-1 text-sm text-muted">{hint}</p> : null}
    </div>
  )
}

const inputCls = 'h-11 w-full rounded-xl border border-line-strong bg-white px-3.5 text-[1rem] text-ink placeholder:text-muted/70 focus:border-navy focus:outline-none focus:ring-3 focus:ring-navy/15 disabled:bg-paper'

export function Input({ className, invalid, ...rest }: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return <input {...rest} className={clsx(inputCls, invalid && 'border-berry ring-2 ring-berry/15', className)} />
}
export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...rest} className={clsx(inputCls, 'pr-8', className)}>
      {children}
    </select>
  )
}
export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...rest} className={clsx(inputCls, 'h-auto min-h-20 py-2.5', className)} />
}

// ---------- Okna dialogowe ----------

export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    setTimeout(() => ref.current?.querySelector<HTMLElement>('input,select,textarea,button:not([data-close])')?.focus(), 30)
    return () => {
      window.removeEventListener('keydown', onKey)
      prev?.focus()
    }
  }, [open, onClose])
  if (!open) return null
  // Portal do <body>: okno zawsze zajmuje cały ekran, niezależnie od animacji strony
  // (transform na przodku zmienia punkt odniesienia dla position: fixed).
  return createPortal(
    <div className="anim-fade fixed inset-0 z-[1000] flex items-start justify-center overflow-y-auto bg-ink/45 p-0 backdrop-blur-[2px] sm:p-6 sm:pt-[4vh]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} className={clsx('anim-rise flex max-h-full min-h-full w-full flex-col bg-surface shadow-pop sm:min-h-0 sm:max-h-[92vh] sm:rounded-2xl', wide ? 'sm:max-w-5xl' : 'sm:max-w-2xl')}>
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-6 sm:py-4">
          <h2 className="min-w-0 text-xl font-semibold">{title}</h2>
          <Button variant="ghost" size="sm" onClick={onClose} data-close icon={<X className="size-5" />}>
            Zamknij
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">{children}</div>
        {footer && <div className="flex shrink-0 flex-wrap justify-end gap-3 border-t border-line px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-4">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

type ConfirmOpts = { title: string; message: ReactNode; confirmLabel: string; danger?: boolean }
type Toast = { id: number; tone: 'ok' | 'error' | 'info' | 'warn'; text: string; action?: { label: string; run: () => void } }

const UiCtx = createContext<{ confirm: (o: ConfirmOpts) => Promise<boolean>; toast: (t: Omit<Toast, 'id'>) => void } | null>(null)

export function UiProvider({ children }: { children: ReactNode }) {
  const [confirmState, setConfirm] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null)
  const [toasts, setToasts] = useState<Toast[]>([])
  const confirm = useCallback((o: ConfirmOpts) => new Promise<boolean>((resolve) => setConfirm({ ...o, resolve })), [])
  const toast = useCallback((t: Omit<Toast, 'id'>) => {
    const id = Date.now() + Math.random()
    setToasts((x) => [...x.slice(-3), { ...t, id }])
    setTimeout(() => setToasts((x) => x.filter((y) => y.id !== id)), t.action ? 9000 : 5000)
  }, [])
  const close = (v: boolean) => {
    confirmState?.resolve(v)
    setConfirm(null)
  }
  return (
    <UiCtx.Provider value={{ confirm, toast }}>
      {children}
      <Modal
        open={!!confirmState}
        onClose={() => close(false)}
        title={confirmState?.title ?? ''}
        footer={
          <>
            <Button onClick={() => close(false)}>Anuluj</Button>
            <Button variant={confirmState?.danger ? 'danger' : 'primary'} onClick={() => close(true)}>
              {confirmState?.confirmLabel}
            </Button>
          </>
        }
      >
        <div className="text-[1rem] text-ink-2">{confirmState?.message}</div>
      </Modal>
      <div className="no-print fixed right-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-[60] flex w-[min(420px,calc(100vw-1.5rem))] flex-col gap-2 sm:right-5 lg:bottom-5" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="anim-rise rounded-xl shadow-pop">
            <Notice
              tone={t.tone}
              action={
                t.action && (
                  <Button
                    size="sm"
                    onClick={() => {
                      t.action!.run()
                      setToasts((x) => x.filter((y) => y.id !== t.id))
                    }}
                  >
                    {t.action.label}
                  </Button>
                )
              }
            >
              <span className="text-ink">{t.text}</span>
            </Notice>
          </div>
        ))}
      </div>
    </UiCtx.Provider>
  )
}

export function useUi() {
  const c = useContext(UiCtx)
  if (!c) throw new Error('UiProvider missing')
  return c
}

export function DriverDot({ color, className }: { color: string; className?: string }) {
  return <span className={clsx('inline-block size-3 shrink-0 rounded-full ring-2 ring-white', className)} style={{ background: color }} aria-hidden />
}

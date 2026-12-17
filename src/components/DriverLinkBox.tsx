// Link Mikołaja do harmonogramu: utwórz, skopiuj, wyślij SMS-em, unieważnij.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Copy, Link2, MessageSquare, RefreshCw, ShieldOff } from 'lucide-react'
import type { Driver } from '../lib/types'
import { useAppState } from '../lib/store'
import { useOnline } from '../lib/onlineSync'
import { buildSchedule, createLink, linkUrl, revokeLink, useDriverLinks } from '../lib/driverLinks'
import { Button, useUi } from './ui'

export function DriverLinkBox({ driver }: { driver: Driver }) {
  const s = useAppState()
  const { session } = useOnline()
  const { links, sent, status } = useDriverLinks()
  const { confirm, toast } = useUi()
  const [busy, setBusy] = useState<string | null>(null)
  const link = links[driver.id]
  const api = s.settings.onlineApiUrl
  const url = link && api ? linkUrl(api, link) : null
  const lastSent = link ? sent[link.id]?.at : undefined
  const count = buildSchedule(s, driver.id)?.visits.length ?? 0

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label)
    try {
      await fn()
    } catch (e) {
      toast({ tone: 'error', text: e instanceof Error ? e.message : 'Nie udało się.' })
    } finally {
      setBusy(null)
    }
  }

  const copy = async (u: string) => {
    try {
      await navigator.clipboard.writeText(u)
      toast({ tone: 'ok', text: `Skopiowano link dla: ${driver.name}` })
    } catch {
      window.prompt('Skopiuj link:', u)
    }
  }

  if (!api || !session) {
    return (
      <div className="mt-4 rounded-xl bg-paper p-3 text-sm text-ink-2">
        <p className="flex items-center gap-1.5 font-semibold text-ink"><Link2 className="size-4" /> Link do harmonogramu</p>
        <p className="mt-1">
          {link ? 'Link jest aktywny, ale harmonogram nie aktualizuje się – ' : 'Żeby wysyłać Mikołajom linki, '}
          {!api ? <>ustaw adres strony zamówień w <Link className="font-semibold text-navy underline" to="/ustawienia">Ustawieniach</Link>.</> : <>zaloguj się w <Link className="font-semibold text-navy underline" to="/zamowienia">Zamówieniach online</Link>.</>}
        </p>
      </div>
    )
  }

  return (
    <div className="mt-4 rounded-xl bg-paper p-3">
      <p className="flex items-center gap-1.5 text-sm font-semibold"><Link2 className="size-4" /> Link do harmonogramu</p>
      {!link ? (
        <>
          <p className="mt-1 text-sm text-ink-2">Mikołaj zobaczy na telefonie tylko swoje wizyty ({count}) – bez logowania. Harmonogram aktualizuje się sam.</p>
          <Button
            size="sm"
            variant="primary"
            className="mt-2"
            loading={busy === 'create'}
            icon={<Link2 className="size-4" />}
            onClick={() =>
              run('create', async () => {
                const l = await createLink(session, driver.id)
                await copy(linkUrl(api, l))
              })
            }
          >
            Utwórz link
          </Button>
        </>
      ) : (
        <>
          <p className="mt-1 text-sm text-ink-2">
            {count} {count === 1 ? 'wizyta' : count > 1 && count < 5 ? 'wizyty' : 'wizyt'} ·{' '}
            {status.sending ? 'wysyłam zmiany…' : lastSent ? `aktualny od ${new Date(lastSent).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })}` : 'czeka na wysłanie'}
          </p>
          {status.error && <p className="mt-1 text-sm font-medium text-berry">{status.error}</p>}
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" icon={<Copy className="size-4" />} onClick={() => url && copy(url)}>Kopiuj link</Button>
            <a
              href={`sms:${driver.phone ? driver.phone.replace(/[^\d+]/g, '') : ''}?body=${encodeURIComponent(`Twój harmonogram wizyt Mikołaja (tylko dla Ciebie): ${url}`)}`}
              className="inline-flex h-9 items-center gap-2 rounded-xl border border-line-strong bg-surface px-3 text-sm font-semibold hover:bg-navy-50"
            >
              <MessageSquare className="size-4" /> SMS
            </a>
            <Button
              size="sm"
              variant="ghost"
              loading={busy === 'new'}
              icon={<RefreshCw className="size-4" />}
              onClick={async () => {
                const ok = await confirm({ title: `Nowy link dla: ${driver.name}?`, message: 'Obecny link przestanie działać. Trzeba będzie wysłać Mikołajowi nowy.', confirmLabel: 'Utwórz nowy link' })
                if (ok) run('new', async () => { const l = await createLink(session, driver.id); await copy(linkUrl(api, l)) })
              }}
            >
              Nowy link
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="text-berry"
              loading={busy === 'revoke'}
              icon={<ShieldOff className="size-4" />}
              onClick={async () => {
                const ok = await confirm({ title: `Unieważnić link: ${driver.name}?`, message: 'Mikołaj od razu straci dostęp do harmonogramu. Możesz później utworzyć nowy link.', confirmLabel: 'Unieważnij link', danger: true })
                if (ok) run('revoke', async () => { await revokeLink(session, driver.id); toast({ tone: 'info', text: `Link unieważniony: ${driver.name}` }) })
              }}
            >
              Unieważnij
            </Button>
          </div>
        </>
      )}
    </div>
  )
}

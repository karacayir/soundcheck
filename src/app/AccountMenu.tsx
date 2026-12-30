import { Plus, Send, Settings2, Sparkle, type LucideIcon } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { cx } from '@/design/primitives'
import { useAccount } from '@/features/account/account'
import { BandPhoto, PersonPhoto } from '@/features/people/Portrait'
import { bandPath, personPath } from '@/lib/paths'
import { openPanel } from './panels'

interface Item {
  key: string
  label: string
  /** A second line. */
  about?: string
  picture: ReactNode
  go: () => void
  /** The first of a new group. */
  apart?: boolean
}

const Mark = ({ icon: Icon }: { icon: LucideIcon }) => (
  <span className="flex size-7 items-center justify-center text-ink-3">
    <Icon size={17} strokeWidth={2} />
  </span>
)

/**
 * Behind your own picture: you, your bands, and the few things that belong to
 * no page. It opens when it is pressed and not when it is let go, so it can
 * also be used in one movement: press, slide to a line, let go.
 */
export function AccountMenu() {
  const { profile, memberships } = useAccount()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState(-1)
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  /** The press that opened it is still going on. */
  const pressed = useRef<{ x: number; y: number; moved: boolean; was: boolean } | null>(null)

  const close = useCallback(() => {
    setOpen(false)
    setAt(-1)
  }, [])
  useEffect(close, [pathname, close])

  const bands = memberships.filter((m) => !m.band.personal)
  const items: Item[] = [
    profile
      ? { key: 'me', label: profile.name, about: 'Your profile', picture: <PersonPhoto photo={profile.photo} instruments={profile.instruments} size={28} />, go: () => navigate(personPath(profile.slug)) }
      : { key: 'me', label: 'Finish your profile', picture: <Mark icon={Sparkle} />, go: () => navigate('/welcome') },
    ...bands.map(({ band }, i) => ({
      key: band.slug,
      label: band.name,
      picture: <BandPhoto photo={band.photo} name={band.name} size={28} />,
      go: () => navigate(bandPath(band.slug)),
      apart: i === 0,
    })),
    ...(profile
      ? [
          { key: 'new', label: 'New band', picture: <Mark icon={Plus} />, go: () => openPanel('band'), apart: !bands.length },
          { key: 'invite', label: 'Invite somebody', picture: <Mark icon={Send} />, go: () => openPanel('invite'), apart: true },
        ]
      : []),
    { key: 'settings', label: 'Settings', picture: <Mark icon={Settings2} />, go: () => navigate('/account'), apart: !profile },
  ]

  const pick = (i: number) => {
    close()
    items[i]?.go()
  }
  const under = (event: PointerEvent): number => {
    const row = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-item]')
    return row && list.current?.contains(row) ? Number(row.dataset['item']) : -1
  }

  useEffect(() => {
    if (!open) return
    const outside = (event: globalThis.PointerEvent) => !root.current?.contains(event.target as Node) && close()
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open, close])

  const onKey = (event: KeyboardEvent) => {
    if (!open) return
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (step || event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      setAt((now) => (step ? (now + step + items.length) % items.length : event.key === 'Home' ? 0 : items.length - 1))
    } else if (event.key === 'Escape' || event.key === 'Tab') {
      close()
      button.current?.focus()
    } else if ((event.key === 'Enter' || event.key === ' ') && at >= 0) {
      event.preventDefault()
      pick(at)
    }
  }

  // One highlight that slides from line to line, instead of each lighting up by itself.
  const [mark, setMark] = useState<{ top: number; height: number } | null>(null)
  useLayoutEffect(() => {
    const row = at >= 0 ? list.current?.querySelector<HTMLElement>(`[data-item="${at}"]`) : null
    if (!row) return setMark((before) => (open ? before : null))
    const box = row.getBoundingClientRect()
    setMark({ top: box.top - list.current!.getBoundingClientRect().top, height: box.height })
  }, [at, open])

  return (
    <div ref={root} className="relative" onKeyDown={onKey}>
      <button
        ref={button}
        type="button"
        aria-label="Menu"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-activedescendant={open && at >= 0 ? `menu-${at}` : undefined}
        onPointerDown={(event) => {
          if (event.button !== 0) return
          event.currentTarget.setPointerCapture(event.pointerId)
          pressed.current = { x: event.clientX, y: event.clientY, moved: false, was: open }
          setOpen(true)
        }}
        onPointerMove={(event) => {
          const press = pressed.current
          if (!press) return
          press.moved ||= Math.hypot(event.clientX - press.x, event.clientY - press.y) > 8
          if (press.moved) setAt(under(event))
        }}
        onPointerUp={(event) => {
          const press = pressed.current
          pressed.current = null
          if (!press) return
          const row = press.moved ? under(event) : -1
          if (row >= 0) pick(row)
          else if (press.was && !press.moved) close()
        }}
        onPointerCancel={() => (pressed.current = null)}
        // Only from a keyboard: a press has done it already.
        onClick={(event) => {
          if (event.detail > 0) return
          setOpen(!open)
          setAt(open ? -1 : 0)
        }}
        className={cx('relative -mr-1 flex size-10 touch-none items-center justify-center rounded-full transition-transform duration-150 active:scale-95')}
      >
        <PersonPhoto photo={profile?.photo} instruments={profile?.instruments ?? []} size={32} className={cx('transition-shadow duration-150', open && 'shadow-[0_0_0_2px_var(--sc-accent)]')} />
        {!profile && <span aria-hidden className="absolute top-1 right-1 size-2.5 rounded-full bg-accent shadow-[0_0_0_2px_var(--sc-bg)]" />}
      </button>

      {open && (
        <div
          ref={list}
          role="menu"
          aria-label="Menu"
          onPointerLeave={() => setAt(-1)}
          className="sc-menu sc-sh-lg absolute top-[calc(100%+6px)] right-0 w-[264px] rounded-xl bg-card p-1.5"
        >
          {mark && (
            <span
              aria-hidden
              style={{ transform: `translateY(${mark.top}px)`, height: mark.height }}
              className={cx('absolute inset-x-1.5 top-0 rounded-md bg-sunk transition-[transform,height,opacity] duration-120 ease-out', at < 0 && 'opacity-0')}
            />
          )}
          {items.map((item, i) => (
            <div key={item.key} className={cx('relative', item.apart && 'sc-rule mt-1.5 bg-top pt-1.5')}>
              <button
                id={`menu-${i}`}
                type="button"
                role="menuitem"
                tabIndex={-1}
                data-item={i}
                onPointerMove={() => i !== at && setAt(i)}
                onClick={() => pick(i)}
                className="flex min-h-11 w-full items-center gap-3 rounded-md px-2.5 py-1.5 text-left active:opacity-70"
              >
                {item.picture}
                <span className="min-w-0 flex-1">
                  <span className="sc-tight block truncate text-[15px] font-medium">{item.label}</span>
                  {item.about && <span className="block text-[12.5px] leading-tight text-ink-3">{item.about}</span>}
                </span>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

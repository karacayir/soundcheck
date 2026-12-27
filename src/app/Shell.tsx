import { ChevronLeft, Moon, Sun } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Grain } from '@/design/Grain'
import { cx } from '@/design/primitives'
import { setPrefs, useEffectiveTheme } from '@/features/session/prefs'

/**
 * Top bar: a back affordance on the left, a title that appears as you scroll
 * past the page heading, and the theme switch. Floats on a blurred wash of the
 * page rather than sitting in a ruled band.
 */
export function TopBar({
  back,
  backLabel,
  title,
}: {
  back?: string
  backLabel?: string
  title?: string
}) {
  const showing = useEffectiveTheme()

  return (
    <div className="sticky top-0 z-30 bg-bg/80 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-[900px] items-center gap-2 px-5">
        {back ? (
          <Link
            to={back}
            className="group -ml-2 flex items-center gap-1 rounded-md py-1.5 pr-3 pl-2 font-mono text-[13px] font-medium tracking-[-0.02em] text-ink-2 transition-colors hover:bg-sunk hover:text-ink"
          >
            <ChevronLeft
              size={16}
              strokeWidth={2.25}
              className="transition-transform duration-200 ease-[var(--ease-smooth)] group-hover:-translate-x-0.5"
            />
            {backLabel ?? 'Back'}
          </Link>
        ) : (
          <Link to="/" className="-ml-1 flex items-center gap-2.5 rounded-md px-2 py-1.5">
            <Logo />
            <span className="sc-tight text-[16px] font-medium">Soundcheck</span>
          </Link>
        )}

        {title && (
          <span className="sc-label mx-auto hidden truncate sm:block">
            {title}
          </span>
        )}

        <button
          type="button"
          aria-label={showing === 'dark' ? 'Switch to light' : 'Switch to dark'}
          onClick={() => setPrefs({ theme: showing === 'dark' ? 'light' : 'dark' })}
          className="ml-auto flex size-9 shrink-0 items-center justify-center rounded-md text-ink-3 transition-colors hover:bg-sunk hover:text-ink"
        >
          {showing === 'dark' ? <Sun size={16} strokeWidth={2} /> : <Moon size={16} strokeWidth={2} />}
        </button>
      </div>
    </div>
  )
}

/** Four level meters, one per ink. Same drawing as the favicon. */
export function Logo({ className }: { className?: string }) {
  return (
    <span
      className={cx(
        'flex size-7 items-center justify-center rounded-md bg-night',
        className,
      )}
      aria-hidden
    >
      <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
        <rect x="1" y="5" width="2" height="4" className="fill-paper" />
        <rect x="4.5" y="2" width="2" height="10" className="fill-orange" />
        <rect x="8" y="0" width="2" height="14" className="fill-red" />
        <rect x="11.5" y="4" width="2" height="6" className="fill-blue" />
      </svg>
    </span>
  )
}

export function Page({ children, className }: { children: ReactNode; className?: string }) {
  return <main className={cx('mx-auto max-w-[900px] px-5 pb-24', className)}>{children}</main>
}

/** A square of grain, where another app would put an avatar or an icon. */
export function Swatch() {
  return <Grain spread={0.12} className="size-14 shrink-0 rounded-md shadow-[var(--sc-sh-sm)]" />
}

/** Edge-to-edge strip of grain that opens a page. */
export function GrainStrip() {
  return <Grain field="across" className="h-20 w-full sm:h-32" />
}

/** Big page heading with an optional kicker above and lead paragraph below. */
export function PageHead({
  kicker,
  title,
  lead,
  children,
}: {
  kicker?: ReactNode
  title: ReactNode
  lead?: ReactNode
  children?: ReactNode
}) {
  return (
    <header className="pt-6 pb-7">
      {kicker && (
        <div className="mb-2.5 flex flex-wrap items-center gap-2 font-mono text-[13px] font-medium tracking-[-0.02em] text-ink-3">
          {kicker}
        </div>
      )}
      <h1 className="sc-display m-0 text-[clamp(42px,8.5vw,76px)]">{title}</h1>
      {lead && <p className="mt-4 max-w-[52ch] text-[16.5px] leading-relaxed text-ink-2">{lead}</p>}
      {children && <div className="mt-5">{children}</div>}
    </header>
  )
}

export function Dot() {
  return <span className="text-ink-3/50">·</span>
}

import { ChevronLeft, UserRound } from 'lucide-react'
import { useSyncExternalStore, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Aura } from '@/design/dust/Aura'
import { cx } from '@/design/primitives'
import { useAccount } from '@/features/account/account'

function onScroll(listener: () => void): () => void {
  window.addEventListener('scroll', listener, { passive: true })
  return () => window.removeEventListener('scroll', listener)
}

/**
 * Top bar: a back affordance on the left, and on the right a title that appears
 * as you scroll past the page heading. Content fades out underneath it
 * instead of sliding behind an edge; at rest there is no bar at all, so the
 * dust runs clean off the top of the screen.
 */
export function TopBar({
  back,
  backLabel,
  title,
  shared = false,
}: {
  back?: string
  backLabel?: string
  title?: string
  /** Something else sticks to the middle of it: on a phone the label makes room. */
  shared?: boolean
}) {
  const account = useAccount()
  const scrolled = useSyncExternalStore(onScroll, () => window.scrollY > 24)

  return (
    <div className="pointer-events-none sticky top-0 z-30">
      {/* Reaches below the bar, so the fade has room to finish. */}
      <div
        aria-hidden
        className={cx(
          'absolute top-0 right-[calc(-1*var(--sc-side))] left-0 h-20 bg-linear-to-b from-bg from-60% to-transparent',
          'transition-opacity duration-300',
          !scrolled && 'opacity-0',
        )}
      />
      <div className="pointer-events-auto relative mx-auto flex h-14 max-w-[900px] items-center gap-2 px-5">
        {back ? (
          <Link
            to={back}
            className="group -ml-2 flex items-center gap-1 rounded-full bg-bg/75 py-1.5 pr-3 pl-2 font-mono text-[13px] font-medium tracking-[-0.02em] text-ink-2 transition-colors hover:bg-sunk hover:text-ink"
          >
            <ChevronLeft
              size={16}
              strokeWidth={2.25}
              className="transition-transform duration-200 ease-[var(--ease-smooth)] group-hover:-translate-x-0.5"
            />
            <span className={cx(shared && scrolled && 'max-sm:sr-only')}>{backLabel ?? 'Back'}</span>
          </Link>
        ) : (
          <Link to="/" className="-ml-1 flex items-center gap-2.5 rounded-full px-2 py-1.5">
            <Logo />
            <span className="sc-tight text-[16px] font-medium">Soundcheck</span>
          </Link>
        )}

        {title && !shared && (
          <span
            className={cx(
              'sc-label ml-auto hidden truncate transition-opacity duration-300 sm:block',
              !scrolled && 'opacity-0',
            )}
          >
            {title}
          </span>
        )}
        <Link
          to="/account"
          aria-label={account.status === 'in' ? 'Account' : 'Sign in'}
          title={account.status === 'in' ? 'Account' : 'Sign in'}
          className={cx(
            'ml-auto flex size-9 shrink-0 items-center justify-center rounded-full bg-bg/75 transition-colors hover:bg-sunk',
            title && !shared && 'sm:ml-3',
            account.status === 'in' ? 'text-accent' : 'text-ink-3 hover:text-ink',
          )}
        >
          <UserRound size={17} strokeWidth={2.25} />
        </Link>
      </div>
    </div>
  )
}

/** Four level meters, one per ink. Same drawing as the favicon. */
export function Logo({ className }: { className?: string }) {
  return (
    <span
      className={cx(
        'flex size-7 items-center justify-center rounded-xs bg-night',
        className,
      )}
      aria-hidden
    >
      <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
        <rect x="1" y="5" width="2" height="4" rx="1" className="fill-paper" />
        <rect x="4.5" y="2" width="2" height="10" rx="1" className="fill-orange" />
        <rect x="8" y="0" width="2" height="14" rx="1" className="fill-red" />
        <rect x="11.5" y="4" width="2" height="6" rx="1" className="fill-blue" />
      </svg>
    </span>
  )
}

export function Page({ children, className }: { children: ReactNode; className?: string }) {
  return <main className={cx('mx-auto max-w-[900px] px-5 pb-24', className)}>{children}</main>
}

/**
 * The cloud a page opens under. It hangs off the top right corner, clear of
 * the title, and thins out to nothing before the content starts.
 */
export function PageAura({ heat, spread }: { heat?: number; spread?: number }) {
  return (
    <Aura
      heat={heat}
      spread={spread}
      blob={[0.8, 0.08, 0.85, 0.5]}
      wideBlob={[0.8, 0.1, 0.55, 0.85]}
      className="absolute inset-x-0 top-0 -z-[1] h-[300px] w-full sm:h-[420px]"
    />
  )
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
    <header className="pt-24 pb-7 sm:pt-32">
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

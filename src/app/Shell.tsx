import { ChevronLeft, Compass } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAir, type Air } from '@/design/dust/Atmosphere'
import { cx } from '@/design/primitives'
import { useAccount } from '@/features/account/account'
import { AccountMenu } from './AccountMenu'

/** Whether the top of the page has gone. The browser says so: asking it where the page is for every step of a scroll holds the scroll up. */
function useScrolled() {
  const top = useRef<HTMLSpanElement>(null)
  const [scrolled, setScrolled] = useState(() => window.scrollY > 24)
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setScrolled(!entry!.isIntersecting))
    observer.observe(top.current!)
    return () => observer.disconnect()
  }, [])
  return [top, scrolled] as const
}

/**
 * Top bar: where you came from on the left, and on the right everything else
 * there is, behind your own picture. Content fades out underneath it instead of
 * sliding behind an edge; at rest there is no bar at all.
 */
export function TopBar({
  back,
  backLabel,
  title,
  shared = false,
  wide = false,
}: {
  back?: string
  backLabel?: string
  title?: string
  /** Something else sticks to the middle of it: on a phone the label makes room. */
  shared?: boolean
  wide?: boolean
}) {
  const { status, profile } = useAccount()
  const { pathname } = useLocation()
  const [top, scrolled] = useScrolled()

  return (
    <>
      <span ref={top} aria-hidden className="absolute top-0 left-0 h-6 w-px" />
      <div className="safe-t pointer-events-none sticky top-0 z-30">
        {/* Reaches below the bar, so the fade has room to finish. */}
        <div
          aria-hidden
          className={cx(
            'absolute top-0 right-[calc(-1*var(--sc-side))] left-0 h-20 bg-linear-to-b from-bg from-60% to-transparent',
            'transition-opacity duration-300',
            !scrolled && 'opacity-0',
          )}
        />
        <div className={cx('pointer-events-auto relative mx-auto flex h-14 items-center gap-1 px-5', wide ? 'max-w-[1080px]' : 'max-w-[900px]')}>
          {back ? (
            <Link
              to={back}
              className="sc-tight group -ml-2 flex min-w-0 items-center gap-1 rounded-full py-1.5 pr-3 pl-2 text-[14.5px] font-medium text-ink-2 transition-colors duration-150 hover:bg-sunk hover:text-ink"
            >
              <ChevronLeft size={17} strokeWidth={2.25} className="shrink-0 transition-transform duration-200 ease-[var(--ease-smooth)] group-hover:-translate-x-0.5" />
              <span className={cx('truncate', shared && scrolled && 'max-sm:sr-only')}>{backLabel ?? 'Back'}</span>
            </Link>
          ) : (
            <Link to="/" aria-label="Soundcheck" className="-ml-1 flex items-center gap-2.5 rounded-full px-2 py-1.5">
              <Logo />
              <span className="sc-tight text-[16px] font-medium">Soundcheck</span>
            </Link>
          )}

          {title && !shared && (
            <span className={cx('sc-tight ml-auto hidden truncate pr-2 text-[14.5px] text-ink-2 transition-opacity duration-300 sm:block', !scrolled && 'opacity-0')}>{title}</span>
          )}

          <div className={cx('ml-auto flex shrink-0 items-center gap-1', title && !shared && 'sm:ml-0')}>
            {status === 'in' ? (
              <>
                {profile && (
                  <Link
                    to="/discover"
                    aria-label="Discover"
                    title="Discover"
                    aria-current={pathname === '/discover' ? 'page' : undefined}
                    className={cx(
                      'flex size-10 items-center justify-center rounded-full transition-[background-color,color,transform] duration-150 hover:bg-sunk active:scale-90',
                      pathname === '/discover' ? 'text-accent' : 'text-ink-2 hover:text-ink',
                    )}
                  >
                    <Compass size={19} strokeWidth={1.9} />
                  </Link>
                )}
                <AccountMenu />
              </>
            ) : (
              status === 'out' && (
                <Link to="/account" className="sc-tight -mr-2 rounded-full px-3.5 py-2 text-[14.5px] font-medium text-ink-2 transition-colors duration-150 hover:bg-sunk hover:text-ink">
                  Sign in
                </Link>
              )
            )}
          </div>
        </div>
      </div>
    </>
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

/** `wide` is for pages that are looked over, and not read. */
export function Page({ children, className, wide }: { children: ReactNode; className?: string; wide?: boolean }) {
  return <main className={cx('sc-appear mx-auto px-5 pb-24', wide ? 'max-w-[1080px]' : 'max-w-[900px]', className)}>{children}</main>
}

/** The light a page opens under: at the top right, clear of the title. See `Atmosphere`. */
export function PageAir(air: Partial<Air>) {
  useAir(air)
  return null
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
    <header className="pt-14 pb-7 sm:pt-20">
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

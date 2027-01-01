import { ArrowRight, Pause, Play } from 'lucide-react'
import { useLayoutEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { Button, cx } from '@/design/primitives'
import { useAccount } from '@/features/account/account'
import { InstrumentIcon } from '@/features/people/InstrumentIcon'
import { lastSetlist } from '@/features/setlist/last'
import { Device, InTime, SongPage } from './Device'
import { ease, passing, ROOMY, useMedia, useScroll } from './scroll'
import { playerOf, type Player } from './story'
import { hear, hush, loop, useInReach, useSounding } from './tune'

/** Who is let in has an account, or has to make one. Whoever is in already still has to say who they are. */
export function Enter({ className }: { className?: string }) {
  const { status } = useAccount()
  return (
    <Link to={status === 'in' ? '/welcome' : '/account'} className={cx('rounded-full', className)}>
      <Button tabIndex={-1} variant="solid" size="lg" className="!h-13 !px-7 !text-[16.5px]">
        {status === 'in' ? 'Make your profile' : 'Sign in'} <ArrowRight size={17} strokeWidth={2.25} />
      </Button>
    </Link>
  )
}

export function HearButton({ children, from, className }: { children: string; from?: number; className?: string }) {
  const sounding = useSounding()
  const on = sounding !== 'quiet'
  const ref = useInReach()
  return (
    <Button
      ref={ref}
      size="lg"
      aria-busy={sounding === 'coming' || undefined}
      onClick={() => (on ? hush() : void hear(from))}
      className={cx('!h-13 !gap-3 !pr-7 !pl-2 !text-[16.5px]', className)}
    >
      <span aria-hidden className={cx('flex size-9 items-center justify-center rounded-full transition-colors duration-300', on ? 'bg-accent text-on-accent' : 'bg-ink text-bg', sounding === 'coming' && 'animate-pulse')}>
        {on ? <Pause size={14} strokeWidth={0} fill="currentColor" /> : <Play size={14} strokeWidth={0} fill="currentColor" className="ml-0.5" />}
      </span>
      {on ? 'Stop' : children}
    </Button>
  )
}

export function Hero() {
  const last = lastSetlist()
  return (
    <section className="sc-appear relative">
      <div className="mx-auto max-w-[1080px] px-5 pt-10 sm:pt-[7.5vh]">
        <h1 className="sc-display m-0 max-w-[14ch] text-[clamp(54px,9.4vw,118px)] text-balance">The whole band, on the same page.</h1>
        <p className="m-0 mt-6 max-w-[56ch] text-[17.5px] leading-relaxed text-pretty text-ink-2 sm:mt-7 sm:text-[19.5px]">
          Every song your band plays, the way each of you reads it. With a band to practise with at home, and a page that moves by itself on stage.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Enter />
          <HearButton>Hear it play</HearButton>
          {last && (
            <Link to={last} className="sc-tight ml-2 text-[15.5px] font-medium text-ink-2 underline decoration-ink/25 underline-offset-4 transition-colors duration-150 hover:text-ink">
              Back to your last setlist
            </Link>
          )}
        </div>
        <p className="m-0 mt-5 text-[14.5px] leading-snug text-ink-3">Invite only. Somebody in your band can let you in, or anybody else who is here.</p>
      </div>
      <Stands />
    </section>
  )
}

/**
 * Three people, one song, the same beat. What the app is, before a word of it
 * is explained. They come closer together as somebody scrolls.
 */
function Stands() {
  const row = useScroll<HTMLDivElement>(passing, (at) => {
    const apart = 1 - ease(at, 0.05, 0.52)
    row.current?.style.setProperty('--apart', apart.toFixed(4))
  })
  // On a phone they stand side by side, and the one in the middle is looked at first.
  const shelf = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = shelf.current!
    el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2
  }, [])

  return (
    <div ref={row} className="pt-14 sm:pt-[7vh]">
      <InTime head={loop}>
        <div
          ref={shelf}
          className="sc-scroll-x mx-auto flex snap-x snap-mandatory items-end gap-5 overflow-x-auto px-[14vw] pb-16 sm:max-w-[1180px] sm:snap-none sm:justify-center sm:gap-[2.6%] sm:overflow-visible sm:px-5 sm:pb-10"
        >
          <Stand player={playerOf('vocals')} className="sm:[transform:translate3d(calc(var(--apart)*9%),calc(var(--apart)*13%),0)_rotate(calc(var(--apart)*-3deg))]" />
          <Stand player={playerOf('keys')} wide className="sm:[transform:translate3d(0,calc(var(--apart)*4%),0)]" />
          <Stand player={playerOf('guitar')} className="sm:[transform:translate3d(calc(var(--apart)*-9%),calc(var(--apart)*13%),0)_rotate(calc(var(--apart)*3deg))]" />
        </div>
      </InTime>
    </div>
  )
}

function Stand({ player, wide = false, className }: { player: Player; wide?: boolean; className?: string }) {
  // On a phone all three hold one.
  const tablet = useMedia(ROOMY) && wide
  return (
    <figure className={cx('m-0 w-[72vw] max-w-[310px] shrink-0 snap-center sm:max-w-none sm:shrink', wide ? 'sm:relative sm:z-10 sm:w-[46%]' : 'sm:w-[25%]', className)}>
      <Device
        across={tablet ? 620 : 390}
        label={`${player.name}, ${player.plays}: ${player.reads}`}
        className={cx('aspect-[39/76] w-full', wide && 'sm:aspect-[62/74] sm:[--sc-round:32px]')}
      >
        <SongPage look={player.look} />
      </Device>
      <figcaption className="sc-tight mt-5 flex items-center justify-center gap-2 text-[14.5px] font-medium text-ink-3">
        <InstrumentIcon id={player.plays} size={17} weight={1.8} /> {player.name}
      </figcaption>
    </figure>
  )
}

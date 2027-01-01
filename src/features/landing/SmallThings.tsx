import { KeyRound, MoonStar, Music, Smartphone, Undo2, UserPlus, type LucideIcon } from 'lucide-react'
import { useCallback, useRef, useState } from 'react'
import { readable } from '@/design/dust/Atmosphere'
import { dustClock, reducedMotion } from '@/design/dust/clock'
import { Gleam, KeepsGleaming } from '@/design/dust/Gleam'
import { tempoHeat } from '@/design/dust/heat'
import { useDust } from '@/design/dust/useDust'
import { cx } from '@/design/primitives'
import { useTapTempo } from '@/features/audio/TransportBar'
import { tick } from '@/lib/haptic'
import { Arrive } from './Arrive'
import { useSeen } from './scroll'

const THINGS: ReadonlyArray<{ icon: LucideIcon; title: string; body: string }> = [
  { icon: KeyRound, title: 'No passwords', body: 'You sign in with a code from your email. There is nothing to remember, and nothing to forget before a show.' },
  { icon: UserPlus, title: 'One link each', body: 'Write down who plays and send each of them a link. Their place in the band is waiting.' },
  { icon: Smartphone, title: 'No app store', body: 'Open the page, add it to your home screen, and it is an app.' },
  { icon: MoonStar, title: 'Made for a dark stage', body: 'Nothing bright, nothing that blinks, and a screen that stays awake.' },
  { icon: Music, title: 'Songs of your own', body: 'What you play by yourself has a place too, band or no band.' },
  { icon: Undo2, title: 'Nothing is gone', body: 'Take a song off by mistake, and one tap has it back where it was.' },
]

export function SmallThings() {
  return (
    <div className="mx-auto max-w-[1080px] px-5">
      <Arrive>
        <h2 ref={readable} className="sc-display m-0 w-fit text-[clamp(38px,6.6vw,70px)]">And the small things.</h2>
      </Arrive>
      <div className="mt-10 grid gap-3 sm:mt-12 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
        {/* After the others where they are below each other: what matters most comes first. */}
        <Arrive className="max-lg:order-last sm:col-span-2 lg:col-span-1 lg:row-span-3">
          <Tap />
        </Arrive>
        {THINGS.map(({ icon: Icon, title, body }, i) => (
          <Arrive key={title} after={(i % 2) + 1}>
            <div className="flex h-full gap-4 rounded-2xl bg-card p-5 sm:block sm:p-7">
              <Icon size={20} strokeWidth={1.9} className="mt-0.5 shrink-0 text-accent" />
              <div>
                <h3 className="m-0 text-[18px] leading-snug sm:mt-4 sm:text-[19px]">{title}</h3>
                <p className="m-0 mt-1 text-[15px] leading-relaxed text-pretty text-ink-2 sm:mt-1.5">{body}</p>
              </div>
            </div>
          </Arrive>
        ))}
      </div>
    </div>
  )
}

/** Before anybody has tapped, it shows how: about as fast as somebody taps a foot. */
const WAITS_MS = 1250

/**
 * Tap along with a song, and here is its tempo. The dust around the pad beats
 * until somebody taps, so that it is clear where. Then it goes on in the tempo
 * and the colour that they tapped: what the grain means everywhere in the app,
 * learned by hand.
 */
function Tap() {
  const [bpm, setBpm] = useState<number | null>(null)
  const { tap, taps } = useTapTempo(setBpm)
  const known = taps > 1 && bpm !== null
  const [card, seen] = useSeen<HTMLDivElement>('-10% 0px')

  const is = useRef({ heat: 0.86, hit: 0, at: 0, beats: 0 })
  const last = useRef(0)
  const latest = useRef({ bpm, known })
  latest.current = { bpm, known }
  const wanted = () => (latest.current.known ? tempoHeat(latest.current.bpm!) : 0.86)
  const dust = useDust(
    'aura',
    (now) => {
      const cloud = is.current
      const dt = Math.min(64, now - cloud.at)
      cloud.at = now
      cloud.heat += (wanted() - cloud.heat) * (reducedMotion() ? 1 : 1 - Math.exp(-dt / 260))
      cloud.hit *= Math.exp(-dt / 300)
      // It beats by itself, from the last tap on.
      const beats = Math.floor((now - last.current) / (latest.current.known ? 60_000 / latest.current.bpm! : WAITS_MS))
      if (beats !== cloud.beats && !reducedMotion()) {
        cloud.beats = beats
        if (beats > 0) cloud.hit = Math.max(cloud.hit, 0.62)
      }
      return {
        uniforms: {
          uHeat: cloud.heat,
          uSpread: 0.35,
          // Blue is darker than orange, and has to be seen as well.
          uDensity: 0.34 + 0.3 * (1 - cloud.heat) + 0.34 * cloud.hit,
          uBlob: [0.5, 0.5, 0.56 + 0.12 * cloud.hit, 0.56 + 0.12 * cloud.hit],
          uAhead: 0,
          uPointer: [0, 0, 0],
        },
      }
    },
    () => seen,
  )
  const hit = useCallback(() => {
    tick()
    is.current.hit = 1
    is.current.beats = 0
    last.current = performance.now()
    tap()
    if (reducedMotion()) requestAnimationFrame(() => dustClock().show())
    else dustClock().wake()
  }, [tap])

  return (
    <div ref={card} className="relative flex h-full min-h-[420px] flex-col overflow-hidden rounded-2xl bg-card p-6 sm:p-7">
      <h3 className="m-0 text-[19px] leading-snug">How fast is that song?</h3>
      <p className="m-0 mt-1.5 max-w-[40ch] text-[15px] leading-relaxed text-pretty text-ink-2">Put one on and tap along. Nobody has to count, and the chart knows its tempo.</p>

      <div className="relative m-auto size-[190px]">
        {/* Around the pad and never behind what is read. */}
        <canvas ref={dust} aria-hidden className="sc-dust absolute -inset-[70px] size-[330px]" />
        <button
          type="button"
          // On the way down: a beat is when the finger lands.
          onPointerDown={(event) => event.button === 0 && hit()}
          onKeyDown={(event) => {
            if ((event.key !== 'Enter' && event.key !== ' ') || event.repeat) return
            event.preventDefault()
            hit()
          }}
          aria-label={known ? `Tap here, on every beat. ${bpm} beats a minute` : 'Tap here, on every beat'}
          className="absolute inset-0 grid touch-manipulation place-items-center rounded-full bg-sunk transition-[scale,background-color] duration-200 ease-[var(--ease-smooth)] select-none hover:bg-lift active:scale-[0.95] active:bg-lift active:duration-75"
        >
          <Says on={!known}>{taps === 1 ? 'And again' : 'Tap here'}</Says>
          <Says on={known}>
            <span className="sc-display sc-num text-[64px] leading-none">{bpm}</span>
            <span className="mt-1 text-[14px] text-ink-2">beats a minute</span>
          </Says>
        </button>
        <KeepsGleaming value={seen}>
          <Gleam on={!known} round={95} />
        </KeepsGleaming>
      </div>

      <p className="m-0 text-center text-[14px] leading-snug text-ink-3">Slow is blue, fast is orange.</p>
    </div>
  )
}

/** One of the things that the pad can say. They take turns in the same place. */
function Says({ on, children }: { on: boolean; children: React.ReactNode }) {
  return <span className={cx('sc-tight col-start-1 row-start-1 flex flex-col items-center text-[19px] font-medium transition-opacity duration-300', !on && 'opacity-0')}>{children}</span>
}

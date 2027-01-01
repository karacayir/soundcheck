import { MoonStar, Music, Smartphone, Undo2, type LucideIcon } from 'lucide-react'
import { useRef, useState } from 'react'
import { dustClock } from '@/design/dust/clock'
import { tempoHeat } from '@/design/dust/heat'
import { useDust } from '@/design/dust/useDust'
import { useTapTempo } from '@/features/audio/TransportBar'
import { tick } from '@/lib/haptic'
import { Arrive } from './Arrive'
import { SONG } from './story'

const THINGS: ReadonlyArray<{ icon: LucideIcon; title: string; body: string }> = [
  { icon: Undo2, title: 'Nothing is gone', body: 'Take a song off the setlist by mistake, and one tap has it back where it was.' },
  { icon: Music, title: 'Songs of your own', body: 'What you play by yourself has a place too, band or no band.' },
  { icon: MoonStar, title: 'Made for a dark stage', body: 'Nothing bright, nothing that blinks, and a screen that stays awake.' },
  { icon: Smartphone, title: 'No app store', body: 'Open the link, add it to your home screen, and it is an app.' },
]

export function SmallThings() {
  return (
    <div className="mx-auto max-w-[1080px] px-5">
      <Arrive>
        <h2 className="sc-display m-0 text-[clamp(38px,6.6vw,70px)]">And the small things.</h2>
      </Arrive>
      <div className="mt-10 grid gap-4 sm:mt-12 sm:grid-cols-2 lg:grid-cols-3">
        <Arrive className="sm:col-span-2 lg:col-span-1 lg:row-span-2">
          <Tap />
        </Arrive>
        {THINGS.map(({ icon: Icon, title, body }, i) => (
          <Arrive key={title} after={(i % 2) + 1}>
            <div className="h-full rounded-2xl bg-card p-6 sm:p-7">
              <Icon size={20} strokeWidth={1.9} className="text-accent" />
              <h3 className="m-0 mt-4 text-[19px] leading-snug">{title}</h3>
              <p className="m-0 mt-1.5 text-[15px] leading-relaxed text-pretty text-ink-2">{body}</p>
            </div>
          </Arrive>
        ))}
      </div>
    </div>
  )
}

/** Tap a tempo. The cloud takes its colour, and jumps with every tap: what the grain means, learned by hand. */
function Tap() {
  const [bpm, setBpm] = useState(SONG.tempo!)
  const { tap } = useTapTempo(setBpm)
  const is = useRef({ heat: tempoHeat(SONG.tempo), hit: 0, at: 0 })
  const wanted = useRef(bpm)
  wanted.current = bpm
  const ref = useDust(
    'aura',
    (now) => {
      const cloud = is.current
      const dt = Math.min(64, now - cloud.at)
      cloud.at = now
      cloud.heat += (tempoHeat(wanted.current) - cloud.heat) * (1 - Math.exp(-dt / 260))
      cloud.hit *= Math.exp(-dt / 260)
      return {
        uniforms: {
          uHeat: cloud.heat,
          uSpread: 0.35,
          uDensity: 0.5 + 0.45 * cloud.hit,
          uBlob: [0.5, 0.62, 0.62 + 0.14 * cloud.hit, 0.5 + 0.12 * cloud.hit],
          uAhead: 0,
          uPointer: [0, 0, 0],
        },
      }
    },
    () => is.current.hit > 0.01 || Math.abs(tempoHeat(wanted.current) - is.current.heat) > 0.004,
  )
  const hit = () => {
    tick()
    is.current.hit = 1
    dustClock().wake()
    tap()
  }
  return (
    <button
      type="button"
      // On the way down: a beat is when the finger lands.
      onPointerDown={hit}
      onKeyDown={(event) => {
        if ((event.key !== 'Enter' && event.key !== ' ') || event.repeat) return
        event.preventDefault()
        hit()
      }}
      aria-label={`Tap the tempo. ${bpm} beats a minute`}
      className="relative flex h-full min-h-[320px] w-full touch-manipulation flex-col items-start overflow-hidden rounded-2xl bg-card p-6 text-left transition-transform duration-150 ease-[var(--ease-smooth)] select-none active:scale-[0.985] sm:p-7"
    >
      <canvas ref={ref} aria-hidden className="sc-dust absolute inset-0 size-full" />
      <span className="relative text-[19px] leading-snug font-medium tracking-[-0.022em]">Tap the tempo</span>
      <span className="relative mt-1.5 text-[15px] leading-relaxed text-pretty text-ink-2">Here, a few times, like a drummer. Slow is blue, fast is orange, everywhere in the app.</span>
      <span className="relative mt-auto flex items-baseline gap-2">
        <span className="sc-display sc-num text-[76px]">{bpm}</span>
        <span className="text-[15px] text-ink-2">bpm</span>
      </span>
    </button>
  )
}

import { KeyRound, MoonStar, Music, Smartphone, Undo2, UserPlus, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { clearOf, readable } from '@/design/dust/Atmosphere'
import { dustClock, reducedMotion } from '@/design/dust/clock'
import { tempoHeat } from '@/design/dust/heat'
import { useDust } from '@/design/dust/useDust'
import { useTapTempo } from '@/features/audio/TransportBar'
import { tick } from '@/lib/haptic'
import { Arrive } from './Arrive'
import { useSeen } from './scroll'
import { SONG } from './story'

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

/** Where a tap is shown for, as a share of the card: below what it says, and above the number. */
const HERE = [0.58, 0.52] as const
/** Four beats, as somebody counts a band in, and four to let it sink in. */
const COUNTS = 4
const RESTS = 4
/** So long a tap can be seen, in seconds. */
const LASTS = 1.4

interface Landed {
  x: number
  y: number
  at: number
  force: number
}

/**
 * Tap along with a song, and here is its tempo. The cloud takes its colour and
 * jumps with every tap: what the grain means everywhere in the app, learned by
 * hand. Until somebody does, four beats twinkle where a finger would land.
 */
function Tap() {
  const [bpm, setBpm] = useState(SONG.tempo!)
  const { tap, untap } = useTapTempo(setBpm)
  const [tried, setTried] = useState(false)
  const [card, seen] = useSeen<HTMLDivElement>('-18% 0px')

  const is = useRef({ heat: tempoHeat(SONG.tempo), hit: 0, at: 0 })
  const landed = useRef<Landed[]>([])
  /** When the counting began, and how many have been shown since. */
  const count = useRef({ from: 0, shown: 0 })
  const latest = useRef({ bpm, tried, seen })
  latest.current = { bpm, tried, seen }
  /** What it was before the last tap, in case that was none. */
  const before = useRef({ bpm, tried })

  const land = (x: number, y: number, force: number, at: number) => {
    landed.current = [...landed.current.slice(-3), { x, y, at, force }]
    is.current.hit = Math.max(is.current.hit, force)
  }

  const says = useRef<HTMLSpanElement>(null)
  const number = useRef<HTMLSpanElement>(null)
  const cloud = useDust(
    'aura',
    (now, canvas) => {
      const own = is.current
      const dt = Math.min(64, now - own.at)
      own.at = now
      own.heat += (tempoHeat(latest.current.bpm) - own.heat) * (reducedMotion() ? 1 : 1 - Math.exp(-dt / 260))
      own.hit *= Math.exp(-dt / 260)
      return {
        uniforms: {
          uHeat: own.heat,
          uSpread: 0.35,
          // Blue is darker than orange, and has to be seen as well.
          uDensity: 0.42 + 0.14 * (1 - own.heat) + 0.4 * own.hit,
          uBlob: [0.58, 0.56, 0.64 + 0.14 * own.hit, 0.5 + 0.12 * own.hit],
          uAhead: 0,
          uPointer: [0, 0, 0],
          ...clearOf(canvas, [says.current, number.current]),
        },
      }
    },
    () => is.current.hit > 0.01 || Math.abs(tempoHeat(latest.current.bpm) - is.current.heat) > 0.004,
  )
  const sparks = useDust(
    'tap',
    (now, canvas) => {
      const [x, y] = [canvas.clientWidth * HERE[0], canvas.clientHeight * HERE[1]]
      const { bpm, tried, seen } = latest.current
      const still = reducedMotion()
      if (!tried && seen && !still) {
        const counting = count.current
        if (!counting.from) Object.assign(counting, { from: now + 500, shown: 0 })
        const beat = Math.floor(((now - counting.from) * bpm) / 60_000)
        if (beat >= counting.shown) {
          counting.shown = beat + 1
          const inBar = beat % (COUNTS + RESTS)
          // The first is the strongest, as in every bar.
          if (inBar < COUNTS) land(x, y, inBar === 0 ? 0.8 : 0.6, now)
        }
      }
      // Somebody who wants nothing to move sees where, and not when.
      const shown: Landed[] = still && !tried ? [{ x, y, at: now - 260, force: 0.9 }] : landed.current
      return {
        uniforms: {
          uHeat: is.current.heat,
          uSpread: 0.3,
          uDensity: 1,
          // Without a colour, like the count-in of a song. The colour is in the cloud.
          uMono: 1,
          uTaps: Array.from({ length: 4 }, (_, i) => {
            const one = shown[i]
            return one && now - one.at < LASTS * 1000 ? [one.x, one.y, (now - one.at) / 1000, one.force] : [0, 0, 0, 0]
          }).flat(),
        },
      }
    },
    () => (seen && !tried) || landed.current.some(({ at }) => performance.now() - at < LASTS * 1000),
  )
  useEffect(() => {
    // Whoever comes back to it hears the count from one.
    count.current.from = 0
    if (seen) dustClock().wake()
  }, [seen])

  const hit = (x: number, y: number) => {
    tick()
    before.current = { bpm, tried }
    setTried(true)
    land(x, y, 1, performance.now())
    tap()
    if (reducedMotion()) requestAnimationFrame(() => dustClock().show())
    else dustClock().wake()
  }

  return (
    <div ref={card} className="h-full">
      <button
        type="button"
        // On the way down: a beat is when the finger lands.
        onPointerDown={(event) => {
          if (event.button !== 0) return
          const box = event.currentTarget.getBoundingClientRect()
          hit(event.clientX - box.left, event.clientY - box.top)
        }}
        // It was the beginning of a scroll.
        onPointerCancel={() => {
          untap()
          landed.current = []
          setBpm(before.current.bpm)
          setTried(before.current.tried)
        }}
        onKeyDown={(event) => {
          if ((event.key !== 'Enter' && event.key !== ' ') || event.repeat) return
          event.preventDefault()
          const { clientWidth, clientHeight } = event.currentTarget
          hit(clientWidth * HERE[0], clientHeight * HERE[1])
        }}
        aria-label={`Tap along with any song, anywhere here. ${bpm} beats a minute`}
        className="relative flex h-full min-h-[340px] w-full touch-manipulation flex-col items-start overflow-hidden rounded-2xl bg-card p-6 text-left transition-transform duration-150 ease-[var(--ease-smooth)] select-none active:scale-[0.985] sm:p-7"
      >
        <canvas ref={cloud} aria-hidden className="sc-dust absolute inset-0 size-full" />
        <canvas ref={sparks} aria-hidden className="sc-dust absolute inset-0 size-full" />
        <span className="relative text-[19px] leading-snug font-medium tracking-[-0.022em]">Tap along with any song</span>
        <span ref={says} className="relative mt-1.5 text-[15px] leading-relaxed text-pretty text-ink-2">Anywhere here, like a drummer, and you have its tempo.</span>
        <span ref={number} className="relative mt-auto flex items-baseline gap-2">
          <span className="sc-display sc-num text-[76px]">{bpm}</span>
          <span className="text-[15px] text-ink-2">bpm</span>
        </span>
      </button>
    </div>
  )
}

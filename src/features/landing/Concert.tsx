import { WifiOff } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { dustClock } from '@/design/dust/clock'
import { useDust } from '@/design/dust/useDust'
import { cx } from '@/design/primitives'
import { PlayheadContext } from '@/features/audio/playhead'
import { useNow } from '@/features/score/useNow'
import { WordsSection } from '@/features/score/WordsSection'
import { Telling } from './Arrive'
import { UNTOUCHED } from './Device'
import { Hand, RESTING } from './playheads'
import { ease, pinned, ROOMY, useCalm, useMedia, useScroll, useSeen } from './scroll'
import { SCORE } from './story'

/** The end of the song, which is about being on a stage. */
const PART = SCORE.sections.filter((section) => ['bridge', 'chorus-3', 'outro'].includes(section.id))
const FROM = PART[0]!.from
const TO = PART.at(-1)!.from + 10

/** Where the line that is sung is kept. */
const LINE_AT = 0.42

export function Concert() {
  const calm = useCalm()
  return (
    <>
      <div className="mx-auto max-w-[1080px] px-5">
        <Telling when="Saturday, 21:15" title="Nobody turns the page.">
          Start it when the drummer counts in. From there the page moves along by itself, at the speed of the band, and both hands stay on the instrument.
          {!calm && ' Scroll, and you are the one who plays.'}
        </Telling>
      </div>
      <Stage />
      <div className="mx-auto max-w-[1080px] px-5">
        <Telling when="Saturday, 21:16" title="No signal in the basement. Nobody noticed.">
          Songs, charts and the setlist are on your phone from the first time you open them. So is the band. The screen stays on, and nothing pops up over the second verse.
        </Telling>
      </div>
    </>
  )
}

/**
 * The words on a dark stage. Here the scroll is the playhead: each word lights
 * up when it would be sung, and the page moves along under a fixed line, as it
 * does in concert mode next to a real band.
 */
function Stage() {
  const calm = useCalm()
  const roomy = useMedia(ROOMY)
  const [hand] = useState(() => new Hand(FROM))
  const room = useRef<HTMLDivElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  const [alone, setAlone] = useState(false)
  const [seenRef, seen] = useSeen<HTMLDivElement>('80px')
  /** Where on the sheet each line is, by the beat that it begins on. */
  const places = useRef<Array<{ beat: number; y: number }>>([])

  const draw = (at: number) => {
    const beat = calm ? FROM : FROM + (TO - FROM) * ease01(at)
    hand.move(beat)
    setAlone(at > 0.3)
    if (!sheet.current || !room.current || calm) return
    const y = between(places.current, beat)
    sheet.current.style.transform = `translate3d(0, ${room.current.clientHeight * LINE_AT - y}px, 0)`
  }
  const ref = useScroll<HTMLDivElement>(pinned, draw)
  const redraw = useRef(draw)
  redraw.current = draw

  useEffect(() => {
    const measure = () => {
      const top = sheet.current!.getBoundingClientRect().top
      places.current = [...sheet.current!.querySelectorAll<HTMLElement>('[data-line]')].map((el) => {
        const box = el.getBoundingClientRect()
        return { beat: Number(el.dataset['from']), y: box.top - top + box.height / 2 }
      })
      const { top: at, height } = ref.current!.getBoundingClientRect()
      redraw.current(pinned(at, height, window.innerHeight))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(sheet.current!)
    observer.observe(room.current!)
    return () => observer.disconnect()
  }, [ref, roomy, calm])

  return (
    <div ref={ref} className={cx(calm ? 'py-16' : 'h-[420svh]')}>
      <div ref={seenRef} className={cx(!calm && 'sticky top-0 h-svh overflow-hidden')}>
        <div ref={room} className={cx('relative mx-auto max-w-[1080px] px-5', !calm && 'h-full [mask-image:linear-gradient(to_bottom,transparent_6%,#000_26%,#000_66%,transparent_96%)]')}>
          <div ref={sheet} inert className={cx('flex flex-col gap-14', !calm && 'absolute inset-x-5 top-0 will-change-transform')}>
            <PlayheadContext value={seen && !calm ? hand : RESTING}>
              <Words size={roomy ? 74 : 40} />
            </PlayheadContext>
          </div>
        </div>
        {!calm && <Ground hand={hand} />}
        {!calm && (
          <p className={cx('pointer-events-none absolute inset-x-0 bottom-7 m-0 flex justify-center transition-opacity duration-700', !alone && 'opacity-0')}>
            <span className="sc-tight flex items-center gap-2 rounded-full bg-card px-4 py-2 text-[13.5px] font-medium text-ink-3">
              <WifiOff size={14} strokeWidth={2.25} /> No connection
            </span>
          </p>
        )}
      </div>
    </div>
  )
}

/** How long a hit can be seen, and how many at once. */
const DIES_MS = 420
const HITS = 4

/** The floor jumps on every beat that is scrolled past, from left to right through the bar. */
function Ground({ hand }: { hand: Hand }) {
  const hits = useRef<Array<{ at: number; force: number; time: number }>>([])
  const ref = useDust(
    'beat',
    (now) => {
      const at = [0, 0, 0, 0]
      const force = [0, 0, 0, 0]
      hits.current = hits.current.filter((hit) => now - hit.time < DIES_MS * 5)
      hits.current.forEach((hit, i) => {
        const since = now - hit.time
        at[i] = hit.at
        force[i] = hit.force * Math.min(1, since / 70) * Math.exp(-since / DIES_MS)
      })
      return { uniforms: { uHeat: 0.85, uSpread: 0.45, uDensity: 0.62, uBeatAt: at, uBeatForce: force, uProgress: (hand.beat - FROM) / (TO - FROM) } }
    },
    () => hits.current.length > 0,
  )
  useEffect(() => {
    let last = Math.floor(hand.beat)
    return hand.subscribe(() => {
      const beat = Math.floor(hand.beat)
      if (beat === last) return
      last = beat
      const inBar = ((beat % SCORE.perBar) + SCORE.perBar) % SCORE.perBar
      hits.current = [{ at: (inBar + 0.5) / SCORE.perBar, force: inBar === 0 ? 1 : 0.72, time: performance.now() }, ...hits.current].slice(0, HITS)
      dustClock().wake()
    })
  }, [hand])
  return <canvas ref={ref} aria-hidden className="sc-dust absolute inset-x-0 bottom-0 h-[30%] w-full" />
}

function Words({ size }: { size: number }) {
  const score = useMemo(() => ({ ...SCORE }), [])
  const now = useNow(score)
  const at = PART.findIndex((section) => section.lines.some((line) => line.id === now.line))
  return PART.map((section, i) => (
    <WordsSection
      key={section.id}
      section={section}
      perBar={SCORE.perBar}
      size={size}
      chords={false}
      now={now.section === section.id ? now : null}
      line={i === at ? now.line : null}
      dim={at < 0 ? null : i < at ? 'past' : i > at ? 'ahead' : 'here'}
      picked={null}
      marked={null}
      actions={UNTOUCHED}
    />
  ))
}

/** The first and the last moment are held a little, so that nothing is over before it was seen. */
const ease01 = (at: number) => Math.min(1, Math.max(0, (at - 0.03) / 0.9))

/** Between two lines it is on the way from one to the other. */
function between(places: ReadonlyArray<{ beat: number; y: number }>, beat: number): number {
  const next = places.findIndex((place) => place.beat > beat)
  const [a, b] = [places[Math.max(0, next - 1)], places[next]]
  if (next < 0 || !a || !b) return places.at(-1)?.y ?? 0
  if (next === 0) return b.y
  return a.y + (b.y - a.y) * ease(beat, a.beat + (b.beat - a.beat) * 0.35, b.beat)
}

import { PenLine, Search } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { readable } from '@/design/dust/Atmosphere'
import { Embers } from '@/design/dust/Embers'
import type { Grains } from '@/design/dust/grains'
import { Chip, cx, Num } from '@/design/primitives'
import { PlayheadContext } from '@/features/audio/playhead'
import { MoreRow, NewRow, SongRow } from '@/features/adding/rows'
import { ChordsSection } from '@/features/score/ChordsSection'
import { SongMap } from '@/features/score/SongMap'
import { useNow } from '@/features/score/useNow'
import { useMedia } from '@/lib/useMedia'
import { Device, UNTOUCHED } from './Device'
import { Loop, RESTING } from './playheads'
import { ease, ROOMY, useCalm, useSeen } from './scroll'
import { SCORE, SONG } from './story'

const TYPED = 'two streets over'
/** What the record would look like: two streets, and a lamp over them. */
const COVER = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 44 44"><path fill="#1f4bff" d="M0 0h44v44H0z"/><circle cx="30" cy="14" r="7" fill="#ff8f2b"/><path d="M-2 34 46 24M-2 42 46 32" stroke="#fff0dc" stroke-width="2.5"/></svg>',
)}`
const ROW = 'flex items-center gap-3.5 rounded-lg p-3'
const SHOWN = SCORE.sections.filter((section) => ['verse-1', 'chorus-1'].includes(section.id))

/** What comes when, in milliseconds. */
const STEPS = [
  { from: 0, says: 'Type the title.' },
  { from: 3000, says: 'The words come first.' },
  { from: 5600, says: 'Then the running order, the key and the tempo.' },
  { from: 7800, says: 'Then a chord for every bar.' },
] as const
const ALL_MS = 12_000

/** A loop over the part of the song that is on the screen, for once everything is there. */
const shown = new Loop(SHOWN.reduce((sum, section) => sum + section.beats, 0), SHOWN[0]!.from, () => SONG.tempo!, SHOWN[0]!.from)

/**
 * A title turns into a chart. It does so by itself as soon as somebody looks at
 * it, so there is nothing to find out and nothing to wait for with a finger on
 * the screen. A tap on a step goes back to it. In the end the chart is played.
 */
export function Filling() {
  const calm = useCalm()
  const roomy = useMedia(ROOMY)
  const [ref, seen] = useSeen<HTMLDivElement>('-22% 0px')
  const [step, setStep] = useState(0)
  const [stage, setStage] = useState<'search' | 'writing' | 'done'>('search')
  const time = useRef(0)
  const chart = useRef<HTMLDivElement>(null)
  const typed = useRef<HTMLSpanElement>(null)
  const found = useRef<HTMLUListElement>(null)
  const tempo = useRef<HTMLSpanElement>(null)
  const ways = useRef<Array<HTMLSpanElement | null>>([])
  /** Everything that comes in, with its moment. */
  const parts = useRef<Array<{ el: HTMLElement; at: number }>>([])
  const grains = useRef<Grains>(null)
  const [again, setAgain] = useState(0)

  const show = (ms: number, goes = false) => {
    if (ms >= ALL_MS && time.current < ALL_MS) shown.rewind()
    time.current = ms
    setStep(STEPS.findLastIndex(({ from }) => ms >= from))
    setStage(ms < 2900 ? 'search' : ms < ALL_MS ? 'writing' : 'done')
    if (typed.current) typed.current.textContent = TYPED.slice(0, Math.round(ease(ms, 250, 1500) * TYPED.length))
    found.current?.toggleAttribute('data-in', ms > 1600)
    found.current?.toggleAttribute('data-pressed', ms > 2450)
    if (tempo.current) tempo.current.textContent = String(Math.round(40 + (SONG.tempo! - 40) * ease(ms, 6700, 7600)))
    ways.current.forEach((el, i) => {
      const until = STEPS[i + 1]?.from ?? ALL_MS
      if (el) el.style.transform = `scaleX(${Math.min(1, Math.max(0, (ms - STEPS[i]!.from) / (until - STEPS[i]!.from)))})`
    })
    for (const { el, at } of parts.current) {
      const [was, is] = [el.hasAttribute('data-in'), ms >= at]
      if (was === is) continue
      el.toggleAttribute('data-in', is)
      // The chords come out of the air, one grain after the other.
      if (is && goes && el.dataset['part'] === 'chord') grains.current?.write(el)
    }
  }

  // The parts are found on the chart itself, so that it can change without this page knowing.
  useLayoutEffect(() => {
    const spread = (selector: string, kind: string, from: number, each: number) =>
      [...(chart.current?.querySelectorAll<HTMLElement>(selector) ?? [])].map((el, i) => {
        el.dataset['part'] = kind
        return { el, at: from + each * i }
      })
    parts.current = [
      ...spread('[data-row] > :not(:first-child) > button', 'word', 3300, 230),
      ...spread('[aria-label="Song map"] > button', 'map', 5750, 90),
      ...spread('[data-fact]', 'fact', 6500, 200),
      ...spread('[data-bar] [data-piece]', 'chord', 8100, 190),
    ]
    show(calm ? ALL_MS : time.current)
  }, [calm, roomy])

  // It waits while nobody sees it, and goes on from there.
  useEffect(() => {
    if (!seen || calm || time.current >= ALL_MS) return
    let raf = 0
    let last = performance.now()
    const frame = (now: number) => {
      // A slow phone keeps up with the clock. Somebody who was in another tab did not miss anything.
      show(Math.min(ALL_MS, time.current + Math.min(250, Math.max(0, now - last))), true)
      last = now
      if (time.current < ALL_MS) raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [seen, calm, again])

  const go = (i: number) => {
    show(STEPS[i]!.from)
    setAgain((n) => n + 1)
  }

  return (
    <div className="mx-auto grid max-w-[1080px] gap-y-8 px-5 sm:grid-cols-[1fr_minmax(0,530px)] sm:items-center sm:gap-x-12">
      <div ref={readable}>
        <h2 className="sc-display m-0 max-w-[12ch] text-[clamp(38px,6vw,76px)]">“Can we play this one?”</h2>
        <ol className="m-0 mt-5 grid list-none p-0 sm:mt-8 sm:gap-1">
          {STEPS.map(({ says }, i) => {
            const here = i === step || stage === 'done'
            return (
              <li key={says} aria-current={i === step ? 'step' : undefined} className={cx('max-sm:col-start-1 max-sm:row-start-1', calm && 'max-sm:!row-auto')}>
                <button
                  type="button"
                  disabled={calm}
                  onClick={() => go(i)}
                  tabIndex={roomy ? 0 : -1}
                  className={cx(
                    'sc-tight max-w-[26ch] text-left text-[19px] leading-snug font-medium transition-[opacity,color] duration-500 sm:py-1.5 sm:text-[23px]',
                    here || calm ? 'text-ink' : 'text-ink-3/70 hover:text-ink-2',
                    !calm && i !== step && 'max-sm:pointer-events-none max-sm:opacity-0',
                  )}
                >
                  {says}
                </button>
              </li>
            )
          })}
        </ol>
        {/* On a phone there is room for one of them. This is how far it is. */}
        {!calm && (
          <div role="group" aria-label="Steps" className="mt-3 flex gap-1.5 sm:hidden">
            {STEPS.map(({ says }, i) => (
              <button key={says} type="button" aria-label={says} onClick={() => go(i)} className="flex h-8 flex-1 items-center">
                <span className="block h-[3px] w-full overflow-hidden rounded-full bg-lift">
                  <span
                    ref={(el) => {
                      ways.current[i] = el
                    }}
                    style={{ transform: 'scaleX(0)' }}
                    className="block size-full origin-left rounded-full bg-accent"
                  />
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div ref={ref}>
        <Device
          across={roomy ? 620 : 400}
          label={`The chart of ${SONG.title}, filling itself in: words, running order, key, tempo and chords.`}
          className="h-[min(54svh,500px)] min-h-[380px] w-full [--sc-round:30px] sm:h-[min(74svh,560px)]"
        >
          <div className="relative h-full">
            <div className={cx('absolute inset-x-6 top-7 transition-[opacity,scale,visibility] duration-600 ease-[var(--ease-smooth)]', stage !== 'search' && 'invisible scale-[0.97] opacity-0')}>
              <div className="flex h-[60px] items-center gap-3.5 rounded-full bg-card px-5 text-ink-3">
                <Search size={19} strokeWidth={2.1} />
                <span className="sc-tight text-[19px] text-ink">
                  <span ref={typed} />
                  <span className="ml-px inline-block h-[1.1em] w-[2px] translate-y-[0.2em] bg-accent [animation:sc-wait_600ms_ease-in-out_infinite_alternate]" />
                </span>
              </div>
              <ul ref={found} data-part="word" className="group m-0 mt-3 list-none p-0">
                <li className={cx(ROW, 'bg-card transition-[background-color,scale] duration-300 group-data-pressed:scale-[0.985] group-data-pressed:bg-sunk')}>
                  <SongRow song={{ title: SONG.title, artist: SONG.artist!, seconds: 120, art: COVER }} on />
                </li>
                <li className={ROW}>
                  <MoreRow typed={TYPED} on={false} />
                </li>
                <li className={ROW}>
                  <NewRow title={SONG.title} icon={PenLine} on={false}>
                    A blank chart
                  </NewRow>
                </li>
              </ul>
            </div>

            <div ref={chart} className={cx('px-6 pt-8 transition-opacity duration-700', stage === 'search' && 'opacity-0')}>
              <Embers on={stage === 'writing' && seen} version={0} grains={grains}>
                <PlayheadContext value={stage === 'done' && seen && !calm ? shown : RESTING}>
                  <Chart done={stage === 'done'} tempo={tempo} />
                </PlayheadContext>
              </Embers>
            </div>
          </div>
        </Device>
      </div>
    </div>
  )
}

function Chart({ done, tempo }: { done: boolean; tempo: React.RefObject<HTMLSpanElement | null> }) {
  const now = useNow(SCORE)
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3 pb-1.5">
        <h3 className="sc-tight m-0 text-[21px] leading-tight whitespace-nowrap sm:text-[28px]">{SONG.title}</h3>
        <Chip className={cx('transition-opacity duration-500', !done && 'opacity-0')}>not checked</Chip>
        <span className="ml-auto flex items-baseline gap-3">
          <span data-fact>
            <Num className="text-[18px] font-semibold">{SONG.key}</Num>
          </span>
          <span data-fact>
            <span ref={tempo} className="sc-num text-[15px] text-ink-3" />
          </span>
        </span>
      </div>
      <div className="-mx-1">
        <SongMap score={SCORE} now={now} picked={null} actions={UNTOUCHED} />
      </div>
      {SHOWN.map((section) => (
        <ChordsSection key={section.id} section={section} perBar={SCORE.perBar} words now={now.section === section.id ? now : null} line={now.line} picked={null} marks={null} actions={UNTOUCHED} />
      ))}
    </div>
  )
}

import { PenLine, Search } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { Chip, cx, Num } from '@/design/primitives'
import { MoreRow, NewRow, SongRow } from '@/features/adding/rows'
import { ChordsSection } from '@/features/score/ChordsSection'
import { SongMap } from '@/features/score/SongMap'
import type { Now } from '@/features/score/useNow'
import { Device, UNTOUCHED } from './Device'
import { ease, pinned, ROOMY, useCalm, useMedia, useScroll } from './scroll'
import { SCORE, SONG } from './story'

const TYPED = 'two streets over'
/** What the record would look like: two streets, and a lamp over them. */
const COVER = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 44 44"><path fill="#1f4bff" d="M0 0h44v44H0z"/><circle cx="30" cy="14" r="7" fill="#ff8f2b"/><path d="M-2 34 46 24M-2 42 46 32" stroke="#fff0dc" stroke-width="2.5"/></svg>',
)}`
const ROW = 'flex items-center gap-3.5 rounded-lg p-3'
const QUIET: Now = { playing: false, countIn: false, section: null, pass: 0, bar: 0, chord: 0, line: null, rest: null }
const SHOWN = SCORE.sections.filter((section) => ['verse-1', 'chorus-1'].includes(section.id))

/** What is there when, as parts of the way. */
const STEPS = [
  { from: 0, says: 'Type the title.' },
  { from: 0.25, says: 'The words come first.' },
  { from: 0.46, says: 'Then the running order, the key and the tempo.' },
  { from: 0.64, says: 'Then a chord for every bar.' },
] as const
const DONE = 0.93

/** How thick the grain is through which something shows, from nothing to all of it. */
const GRAIN = ['none', '25', '50', '75', 'all'] as const

/**
 * A title turns into a chart while somebody scrolls. What is in the frame is
 * the chart from the song page. Its parts come in the order in which they come
 * in the app, and the chords settle out of the grain.
 */
export function Tuesday() {
  const calm = useCalm()
  const roomy = useMedia(ROOMY)
  const [step, setStep] = useState(0)
  const [checked, setChecked] = useState(false)
  const chart = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLDivElement>(null)
  const typed = useRef<HTMLSpanElement>(null)
  const found = useRef<HTMLUListElement>(null)
  const tempo = useRef<HTMLSpanElement>(null)
  /** Everything that comes in, with its moment. */
  const parts = useRef<Array<{ el: HTMLElement; at: number; long: number; grain: boolean }>>([])

  const draw = (at: number) => {
    const p = calm ? 1 : at
    setStep(STEPS.findLastIndex(({ from }) => p >= from))
    setChecked(p >= DONE)
    if (typed.current) typed.current.textContent = TYPED.slice(0, Math.round(ease(p, 0.01, 0.13) * TYPED.length))
    const here = ease(p, 0.13, 0.17)
    if (found.current) Object.assign(found.current.style, { opacity: here, transform: `translateY(${(1 - here) * 12}px)` })
    const away = ease(p, 0.21, 0.27)
    if (search.current) Object.assign(search.current.style, { opacity: 1 - away, transform: `scale(${1 - away * 0.03})`, visibility: away === 1 ? 'hidden' : 'visible' })
    if (chart.current) chart.current.style.opacity = String(ease(p, 0.23, 0.3))
    if (tempo.current) tempo.current.textContent = String(Math.round(40 + (SONG.tempo! - 40) * ease(p, 0.56, 0.66)))
    for (const part of parts.current) {
      const t = ease(p, part.at, part.at + part.long)
      if (part.grain) {
        const grain = GRAIN[Math.min(4, Math.ceil(t * 4))]!
        if (part.el.dataset['grain'] !== grain) part.el.dataset['grain'] = grain
      } else Object.assign(part.el.style, { opacity: t, transform: t === 1 ? '' : `translateY(${(1 - t) * 10}px)` })
    }
  }
  const ref = useScroll<HTMLDivElement>(pinned, draw)

  // The parts are found on the chart itself, so that it can change without this page knowing.
  useLayoutEffect(() => {
    const all = (selector: string) => [...(chart.current?.querySelectorAll<HTMLElement>(selector) ?? [])]
    const spread = (els: HTMLElement[], from: number, to: number, long: number, grain = false) =>
      els.map((el, i) => ({ el, at: from + ((to - from) * i) / Math.max(1, els.length - 1), long, grain }))
    parts.current = [
      ...spread(all('[data-row] > :not(:first-child) > button'), 0.28, 0.42, 0.05),
      ...spread(all('[aria-label="Song map"] > button'), 0.47, 0.54, 0.05),
      ...spread(all('[data-fact]'), 0.55, 0.57, 0.05),
      ...spread(all('[data-bar] > *'), 0.66, 0.87, 0.05, true),
    ]
    const box = ref.current!.getBoundingClientRect()
    draw(pinned(box.top, box.height, window.innerHeight))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calm, roomy])

  return (
    <div ref={ref} className={cx(!calm && 'h-[400svh]')}>
      <div className={cx('mx-auto grid max-w-[1080px] content-center gap-y-7 px-5 sm:grid-cols-[1fr_minmax(0,530px)] sm:items-center sm:gap-x-12', !calm && 'sticky top-0 h-svh pt-14 max-sm:content-end max-sm:pb-8')}>
        <div>
          <p className="sc-num m-0 mb-4 text-[14px] font-medium text-ink-3 sm:text-[15px]">Tuesday, 21:40</p>
          <h2 className="sc-display m-0 max-w-[12ch] text-[clamp(38px,6vw,76px)]">“Can we play this one?”</h2>
          <ol className="m-0 mt-5 grid list-none p-0 sm:mt-9 sm:gap-3.5">
            {STEPS.map(({ says }, i) => (
              <li
                key={says}
                aria-current={i === step ? 'step' : undefined}
                className={cx(
                  'sc-tight max-w-[26ch] text-[19px] leading-snug font-medium transition-[opacity,color] duration-500 max-sm:col-start-1 max-sm:row-start-1 sm:text-[23px]',
                  calm ? 'max-sm:!row-auto' : i === step ? 'text-ink' : 'text-ink-3/55 max-sm:opacity-0',
                )}
              >
                {says}
              </li>
            ))}
          </ol>
        </div>

        <Device
          across={roomy ? 620 : 400}
          label={`The chart of ${SONG.title}, filling itself in: words, running order, key, tempo and chords.`}
          className="h-[min(54svh,500px)] w-full [--sc-round:30px] sm:h-[min(74svh,560px)]"
        >
          <div className="relative h-full">
            <div ref={search} className="absolute inset-x-6 top-7">
              <div className="flex h-[60px] items-center gap-3.5 rounded-full bg-card px-5 text-ink-3">
                <Search size={19} strokeWidth={2.1} />
                <span className="sc-tight text-[19px] text-ink">
                  <span ref={typed} />
                  <span className="ml-px inline-block h-[1.1em] w-[2px] translate-y-[0.2em] bg-accent [animation:sc-wait_600ms_ease-in-out_infinite_alternate]" />
                </span>
              </div>
              <ul ref={found} className="m-0 mt-3 list-none p-0">
                <li className={cx(ROW, 'bg-card')}>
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

            <div ref={chart} className="flex flex-col gap-3 px-6 pt-8">
              <div className="flex items-center gap-3 pb-1.5">
                <h3 className="sc-tight m-0 text-[21px] leading-tight whitespace-nowrap sm:text-[28px]">{SONG.title}</h3>
                <Chip className={cx('transition-opacity duration-500', !checked && 'opacity-0')}>not checked</Chip>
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
                <SongMap score={SCORE} now={QUIET} picked={null} actions={UNTOUCHED} />
              </div>
              {SHOWN.map((section) => (
                <ChordsSection key={section.id} section={section} perBar={SCORE.perBar} words now={null} line={null} picked={null} marked={null} actions={UNTOUCHED} />
              ))}
            </div>
          </div>
        </Device>
      </div>
    </div>
  )
}

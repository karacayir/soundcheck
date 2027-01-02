import { ArrowUp, Check, Pause, Play } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { reducedMotion } from '@/design/dust/clock'
import { Embers } from '@/design/dust/Embers'
import { cx, IconButton } from '@/design/primitives'
import { scoreOf } from '@/features/music/score'
import { ChordsSection } from '@/features/score/ChordsSection'
import { changesOf, marksOf } from '@/features/song/changes'
import { songFromDoc } from '@/features/song/doc'
import { count } from '@/features/song/edit/Review'
import { sentence, storiesOf } from '@/features/song/stories'
import { Bubble, Doing, Mine } from '@/features/talk/TalkPanel'
import { useMedia } from '@/lib/useMedia'
import { Arrive, Facts, Telling } from './Arrive'
import { Fit, UNTOUCHED } from './Device'
import { TURNS, type Turn } from './requests'
import { ROOMY, useCalm, useSeen } from './scroll'
import { SONG } from './story'

export function Changes() {
  return (
    <div className="mx-auto max-w-[1080px] px-5">
      <Telling title="“Last chorus up a half step.”">
        A rehearsal changes its mind every ten minutes. Say it to the chart the way you say it to the band. It shows you what it changed, and nobody else sees it until you save.
      </Telling>
      <Arrive className="mt-10 sm:mt-14">
        <Talk />
      </Arrive>
      <Facts
        className="mt-12 sm:mt-16"
        items={[
          { title: 'Or use your hands', body: 'Tap a bar and write the chord. Drag words to the beat they are sung on. Undo as often as you like.' },
          { title: 'Two of you at once', body: 'You fix the bridge while the drummer fixes the ending. Both are kept, and where they clash you are asked.' },
          { title: 'Never behind your back', body: 'What the app is not sure about is marked, until somebody in the band has had a look.' },
        ]}
      />
    </div>
  )
}

/**
 * How one request goes. Each of these is long enough to be read before the next
 * one begins: what was said, where it is going to happen, each chord as it
 * changes, and then what the app has to say about it.
 */
const PHASES = ['typing', 'sent', 'looking', 'changing', 'told', 'saving', 'saved'] as const
type Phase = (typeof PHASES)[number]
interface Moment {
  /** How many requests there were before this one. It only ever goes up. */
  turn: number
  phase: Phase
  /** Letters that are typed, or bars that are changed. */
  tick: number
}

const LETTER_MS = 62
const BAR_MS = 230
const LASTS_MS: Record<Exclude<Phase, 'typing' | 'changing'>, number> = { sent: 900, looking: 1700, told: 6200, saving: 420, saved: 3000 }

const turnAt = (turn: number): Turn => TURNS[turn % TURNS.length]!
const ticksOf = ({ turn, phase }: Moment) => (phase === 'typing' ? turnAt(turn).says.length : phase === 'changing' ? turnAt(turn).steps.length : 0)

function lasts(moment: Moment): number {
  const { phase, tick } = moment
  // Before the first letter and after the last there is a breath.
  if (phase === 'typing') return tick === 0 ? 900 : tick === ticksOf(moment) ? 500 : LETTER_MS
  if (phase === 'changing') return tick === 0 ? 1000 : tick === ticksOf(moment) ? 700 : BAR_MS
  return LASTS_MS[phase]
}

function next(moment: Moment): Moment {
  const { turn, phase, tick } = moment
  if (tick < ticksOf(moment)) return { turn, phase, tick: tick + 1 }
  const after = PHASES[PHASES.indexOf(phase) + 1]
  return after ? { turn, phase: after, tick: 0 } : { turn: turn + 1, phase: 'typing', tick: 0 }
}

/** So many requests before this one are still there. They are more than fit, or somebody would see them go. */
const KEPT = 4

/** What somebody sees who wants nothing to move: the first request, done. */
const STILL: Moment = { turn: 0, phase: 'told', tick: 0 }

function Talk() {
  const calm = useCalm()
  const roomy = useMedia(ROOMY)
  const [going, setGoing] = useState<Moment>({ turn: 0, phase: 'typing', tick: 0 })
  const [paused, setPaused] = useState(false)
  const [ref, seen] = useSeen<HTMLDivElement>('-25% 0px')
  const running = seen && !paused && !calm
  const moment = calm ? STILL : going

  useEffect(() => {
    if (!running) return
    const timer = setTimeout(() => setGoing(next), lasts(going))
    return () => clearTimeout(timer)
  }, [running, going])

  const { turn, phase, tick } = moment
  const { before, steps, at, says } = turnAt(turn)
  const has = (from: Phase) => PHASES.indexOf(phase) >= PHASES.indexOf(from)
  const asks = phase === 'told' || phase === 'saving'
  const after = steps.at(-1)!
  const doc = has('told') ? after : phase === 'changing' && tick > 0 ? steps[tick - 1]! : before
  const score = useMemo(() => scoreOf(songFromDoc(doc, SONG)), [doc])
  // Each bar from the moment that it is another one, until all of it is saved.
  const marks = useMemo(() => (has('saved') ? null : marksOf(changesOf(before, doc), doc)), [before, doc, phase])
  const told = useMemo(() => {
    const stories = storiesOf(changesOf(before, after), after)
    return stories.length === 1 ? sentence(stories[0]!) : `${count(stories.length)}, not saved yet`
  }, [before, after])

  // The chart goes to where it happens, and stays there until it happens somewhere else.
  const room = useRef<HTMLDivElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  const place = has('looking') ? at : turn === 0 ? 'verse-1' : turnAt(turn - 1).at
  useLayoutEffect(() => {
    const go = () => {
      const el = sheet.current?.querySelector<HTMLElement>(`[data-section="${place}"]`)
      if (!el || !sheet.current || !room.current) return
      const furthest = sheet.current.offsetHeight - room.current.offsetHeight
      sheet.current.style.transform = `translate3d(0, ${-Math.min(Math.max(0, furthest), Math.max(0, el.offsetTop - 44))}px, 0)`
    }
    go()
    const observer = new ResizeObserver(go)
    observer.observe(room.current!)
    return () => observer.disconnect()
  }, [place, roomy])

  return (
    <div ref={ref} className="relative">
      <div
        role="img"
        aria-label={`An example. Somebody writes “${TURNS[0]!.says}” to the chart. The chords of the last chorus fall into grains one after the other, and become the new ones, in orange. The app says: “${TURNS[0]!.answer}” Then it is saved for the whole band.`}
        data-turn={turn}
        data-phase={phase}
        className="grid overflow-hidden rounded-2xl bg-card lg:grid-cols-[1fr_400px]"
      >
        <Fit across={roomy ? 600 : 400} className="h-[290px] bg-night/60 [--sc-card:#0c0e17] sm:h-[560px]">
          <div ref={room} className="h-full overflow-clip [mask-image:linear-gradient(to_bottom,transparent,#000_26px,#000_88%,transparent)]">
            <div ref={sheet} className="flex flex-col gap-3 px-5 pt-8 pb-10 transition-transform duration-1400 ease-in-out">
              <Embers on={running} version={doc} within={room} className="flex flex-col gap-3">
                {score.sections.map((section) => (
                  <ChordsSection key={section.id} section={section} perBar={score.perBar} words now={null} line={null} picked={null} marks={marks} actions={UNTOUCHED} />
                ))}
              </Embers>
            </div>
          </div>
        </Fit>

        <div inert className="flex h-[336px] flex-col bg-card sm:h-[440px] lg:h-[560px]">
          <Log at={`${turn} ${phase}`}>
            {turn < KEPT && (
              <div className="pb-4">
                <Bubble>What should be different?</Bubble>
              </div>
            )}
            {Array.from({ length: KEPT + 1 }, (_, i) => turn - KEPT + i)
              .filter((t) => t >= 0)
              .map((t) => {
                const now = t === turn
                const { says, doing, answer } = turnAt(t)
                return (
                  <div key={t}>
                    {(!now || has('sent')) && (
                      <Said>
                        <Mine>{says}</Mine>
                      </Said>
                    )}
                    {now && has('looking') && !has('told') && (
                      <Said>
                        <Doing what={doing} />
                      </Said>
                    )}
                    {(!now || has('told')) && (
                      <>
                        <Said>
                          <Bubble>{answer}</Bubble>
                        </Said>
                        {/* A part of the conversation, and not something on top of it. So it never covers what was said. */}
                        <Asks asks={now && asks} pressed={phase === 'saving'} told={told} />
                      </>
                    )}
                  </div>
                )
              })}
          </Log>

          <div className="shrink-0 px-3">
            <div className="mb-3 flex h-[52px] items-center gap-1.5 rounded-full bg-sunk p-1.5 pl-5">
              <span className="min-w-0 flex-1 truncate text-[16px]">
                {phase === 'typing' && tick > 0 ? (
                  <>
                    {says.slice(0, tick)}
                    <span className="ml-px inline-block h-[1.1em] w-[2px] translate-y-[0.2em] bg-accent" />
                  </>
                ) : (
                  <span className="text-ink-3">Ask, or say what to change</span>
                )}
              </span>
              <span className={cx('flex size-10 shrink-0 items-center justify-center rounded-full transition-colors duration-300', phase === 'typing' && tick > 0 ? 'bg-accent text-on-accent' : 'text-ink-3')}>
                <ArrowUp size={18} strokeWidth={2.5} />
              </span>
            </div>
          </div>
        </div>
      </div>
      {!calm && (
        <IconButton aria-label={paused ? 'Go on with the example' : 'Pause the example'} onClick={() => setPaused(!paused)} size="sm" className="absolute top-3 right-3 z-10">
          {paused ? <Play size={13} strokeWidth={0} fill="currentColor" /> : <Pause size={13} strokeWidth={0} fill="currentColor" />}
        </IconButton>
      )}
    </div>
  )
}

/** What is not saved yet, and then that it is. */
function Asks({ asks, pressed, told }: { asks: boolean; pressed: boolean; told: string }) {
  return (
    <div className="-mx-2 grid pb-3 [animation:sc-fade_600ms_ease-out] sm:-mx-3">
      <div className={cx('col-start-1 row-start-1 flex h-11 items-center gap-2 rounded-full bg-accent-soft pr-1.5 pl-4 transition-opacity duration-500', !asks && 'opacity-0')}>
        <span className="sc-tight min-w-0 flex-1 truncate text-[13.5px] font-medium text-accent">{told}</span>
        <span className={cx('sc-tight flex h-8 items-center rounded-full bg-accent px-3.5 text-[13px] font-medium text-on-accent transition-[scale,opacity] duration-200', pressed && 'scale-90 opacity-80')}>Save</span>
      </div>
      <p className={cx('sc-tight col-start-1 row-start-1 m-0 flex h-11 items-center gap-2 px-2 text-[13.5px] font-medium text-ink-2 transition-opacity duration-500 sm:px-3', asks && 'opacity-0')}>
        <Check size={15} strokeWidth={2.25} className="text-accent" /> Saved. The whole band has it now.
      </p>
    </div>
  )
}

/** Something that was said, with the room below it. */
function Said({ children }: { children: ReactNode }) {
  return <div className="pb-4 [animation:sc-fade_600ms_ease-out]">{children}</div>
}

const GLIDES_MS = 620

/**
 * What was said, with the newest at the bottom, always. That is where the page
 * puts it, and only then it is moved: from where it was a moment ago to where it
 * belongs. So whatever happens to the movement, nothing stays hidden. It does
 * not scroll and cannot be made to (`clip`): Safari scrolls a box by itself to
 * keep what is older in its place, and the newest would be under the bar.
 */
function Log({ at, children }: { at: string; children: ReactNode }) {
  const column = useRef<HTMLDivElement>(null)
  /** How far each of them was from the bottom. */
  const was = useRef(new Map<Element, number>())
  const glide = useRef<Animation | null>(null)
  useLayoutEffect(() => {
    const el = column.current!
    const now = new Map([...el.children].map((child) => [child, el.offsetHeight - (child as HTMLElement).offsetTop]))
    // By one that was there before. Those at the top may just have been taken away.
    const old = [...now].find(([child]) => was.current.has(child))
    const further = old ? old[1] - was.current.get(old[0])! : 0
    was.current = now
    if (!further || reducedMotion()) return
    // It may still be on its way from the one before.
    const moving = new DOMMatrixReadOnly(getComputedStyle(el).transform).m42
    glide.current?.cancel()
    glide.current = el.animate([{ transform: `translateY(${further + moving}px)` }, { transform: 'none' }], { duration: GLIDES_MS, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' })
  }, [at])
  return (
    <div data-log className="relative min-h-0 flex-1 overflow-clip [mask-image:linear-gradient(to_bottom,transparent,#000_56px)]">
      <div ref={column} className="absolute inset-x-0 bottom-0 px-5 sm:px-6">
        {children}
      </div>
    </div>
  )
}

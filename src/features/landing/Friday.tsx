import { Check, RotateCcw } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Button, cx } from '@/design/primitives'
import { scoreOf } from '@/features/music/score'
import { ChordsSection } from '@/features/score/ChordsSection'
import { changesOf, marksOf } from '@/features/song/changes'
import { songFromDoc } from '@/features/song/doc'
import { count } from '@/features/song/edit/Review'
import { Bubble, Doing, Mine, Small } from '@/features/talk/TalkPanel'
import { Arrive, Facts, Telling } from './Arrive'
import { Fit, UNTOUCHED } from './Device'
import { REQUESTS, WRITTEN, type Request } from './requests'
import { ROOMY, useCalm, useMedia, useSeen } from './scroll'
import { SONG } from './story'

/** As long as it takes to read what was asked. */
const THINKS_MS = 1100
/** How long it waits for somebody to have seen the chart before the first request is made. */
const BEGINS_MS = 900

export function Friday() {
  return (
    <div className="mx-auto max-w-[1080px] px-5">
      <Telling when="Friday, 19:30" title="“Last chorus up a half step.”">
        A rehearsal changes its mind every ten minutes. Say it to the chart the way you say it to the band. It knows the song, it marks what is different, and nobody else sees it until you save.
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

function Talk() {
  const calm = useCalm()
  const roomy = useMedia(ROOMY)
  /** What was asked, in order. */
  const [said, setSaid] = useState<readonly Request[]>([])
  const [thinking, setThinking] = useState(false)
  const [saved, setSaved] = useState(false)
  const [ref, seen] = useSeen<HTMLDivElement>('-25% 0px')

  const ask = useCallback((request: Request) => {
    setSaved(false)
    setThinking(true)
    setSaid((now) => [...now, request])
  }, [])
  useEffect(() => {
    if (!thinking) return
    const timer = setTimeout(() => setThinking(false), calm ? 0 : THINKS_MS)
    return () => clearTimeout(timer)
  }, [thinking, said, calm])

  // The first one is made by itself, once. Whoever taps something before that was faster.
  const begun = useRef(false)
  useEffect(() => {
    if (!seen || begun.current) return
    const timer = setTimeout(() => {
      begun.current = true
      setSaid((now) => {
        if (now.length) return now
        setThinking(true)
        return [REQUESTS[0]!]
      })
    }, BEGINS_MS)
    return () => clearTimeout(timer)
  }, [seen])

  const done = thinking ? said.slice(0, -1) : said
  const doc = useMemo(() => done.reduce((next, { change }) => change(next), WRITTEN), [done.length, said])
  const score = useMemo(() => scoreOf(songFromDoc(doc, SONG)), [doc])
  const changes = useMemo(() => changesOf(WRITTEN, doc), [doc])
  const marks = useMemo(() => marksOf(saved ? [] : changes), [changes, saved])
  const left = REQUESTS.filter((request) => !said.includes(request))
  const latest = done.at(-1)

  // The chart goes to what was changed.
  const room = useRef<HTMLDivElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = sheet.current?.querySelector<HTMLElement>(`[data-section="${latest?.at ?? 'verse-1'}"]`)
    if (!el || !sheet.current || !room.current) return
    const furthest = sheet.current.offsetHeight - room.current.offsetHeight
    sheet.current.style.transform = `translate3d(0, ${-Math.min(Math.max(0, furthest), Math.max(0, el.offsetTop - 40))}px, 0)`
  }, [latest, roomy, score])

  return (
    <div ref={ref} className="grid overflow-hidden rounded-2xl bg-card lg:grid-cols-[1fr_400px]">
      <Fit across={roomy ? 600 : 400} className="h-[330px] bg-night/60 [--sc-card:#0c0e17] sm:h-[520px]">
        <div ref={room} className="h-full overflow-hidden [mask-image:linear-gradient(to_bottom,transparent,#000_26px,#000_88%,transparent)]">
          <div ref={sheet} className="flex flex-col gap-3 px-5 pt-8 pb-10 transition-transform duration-1000 ease-[var(--ease-smooth)]">
            {score.sections.map((section) => (
              <ChordsSection key={section.id} section={section} perBar={score.perBar} words now={null} line={null} picked={null} marked={marks.sections.get(section.id)} actions={UNTOUCHED} />
            ))}
          </div>
        </div>
      </Fit>

      <div className="flex min-h-[372px] flex-col bg-card sm:min-h-[440px]">
        <div role="log" aria-live="polite" aria-label="Chat about the chart" className="flex flex-1 flex-col justify-end gap-4 px-5 pt-6 pb-4 sm:px-6">
          {said.length < 2 && <Bubble>What should be different?</Bubble>}
          {/* The last two, or a phone would only show the chat. */}
          {said.slice(-2).map((request) => (
            <div key={request.says} className="flex flex-col gap-4">
              <Mine>{request.says}</Mine>
              {done.includes(request) && <Bubble>{request.answer}</Bubble>}
            </div>
          ))}
          {thinking && <Doing what="Changing the chart" />}
          {!thinking && left.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {left.map((request) => (
                <button
                  key={request.says}
                  type="button"
                  onClick={() => ask(request)}
                  className="sc-tight min-h-9 rounded-full bg-sunk px-3.5 py-1.5 text-left text-[14px] font-medium text-ink-2 transition-colors [animation:sc-fade_400ms] hover:bg-lift hover:text-ink"
                >
                  {request.says}
                </button>
              ))}
            </div>
          )}
          {!thinking && !left.length && (
            <Small
              onClick={() => {
                setSaid([])
                setSaved(false)
              }}
            >
              <RotateCcw size={13} strokeWidth={2.5} /> Back to how it was
            </Small>
          )}
        </div>
        <div className="grid px-3">
          <div className={cx('col-start-1 row-start-1 flex items-center gap-2 rounded-full bg-accent-soft py-1 pr-1 pl-4 transition-opacity duration-400', (!changes.length || saved) && 'invisible opacity-0')}>
            <span role="status" className="sc-tight min-w-0 flex-1 truncate text-[13.5px] font-medium text-accent">
              {count(changes.length)}, not saved yet
            </span>
            <Button size="sm" variant="solid" onClick={() => setSaved(true)}>
              Save
            </Button>
          </div>
          <p className={cx('sc-tight col-start-1 row-start-1 m-0 flex items-center gap-2 px-3 text-[13.5px] font-medium text-ink-2 transition-opacity duration-400', !saved && 'invisible opacity-0')}>
            <Check size={15} strokeWidth={2.25} className="text-accent" /> Saved. The whole band has it now.
          </p>
        </div>
        <p className="m-0 px-6 pt-3 pb-5 text-[13px] leading-snug text-ink-3">On this page the answers are written in advance. In the app, say whatever you like.</p>
      </div>
    </div>
  )
}

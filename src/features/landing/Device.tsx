import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react'
import { cx, Num } from '@/design/primitives'
import { PlayheadContext, type Playhead } from '@/features/audio/playhead'
import { scoreOf, type Score, type ScoreSection } from '@/features/music/score'
import { transposeKey } from '@/features/music/transpose'
import { ChordsSection } from '@/features/score/ChordsSection'
import { SongMap } from '@/features/score/SongMap'
import type { Marked, ScoreActions } from '@/features/score/types'
import { useNow } from '@/features/score/useNow'
import { glide } from '@/features/score/walk'
import { WordsSection } from '@/features/score/WordsSection'
import type { Song } from '@/content/types'
import { RESTING } from './playheads'
import { useSeen } from './scroll'
import { SONG, type Look } from './story'

/** Only to be looked at. */
export const UNTOUCHED: ScoreActions = { onBar() {}, onLine() {}, onChord() {} }

/** Gives what is inside it the time, as long as it is on the screen. */
export function InTime({ head, children, className }: { head: Playhead; children: ReactNode; className?: string }) {
  const [ref, seen] = useSeen<HTMLDivElement>('120px')
  return (
    <div ref={ref} className={className}>
      <PlayheadContext value={seen ? head : RESTING}>{children}</PlayheadContext>
    </div>
  )
}

/** Draws what is in it `across` pixels wide, and then makes it as large as there is room. */
export function Fit({ across, children, className }: { across: number; children: ReactNode; className?: string }) {
  const frame = useRef<HTMLDivElement>(null)
  const inside = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const fit = () => {
      const k = frame.current!.clientWidth / across
      inside.current!.style.transform = `scale(${k})`
      inside.current!.style.height = `${frame.current!.clientHeight / k}px`
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(frame.current!)
    return () => observer.disconnect()
  }, [across])
  return (
    <div ref={frame} className={cx('relative overflow-hidden', className)}>
      <div ref={inside} inert style={{ width: across }} className="absolute top-0 left-0 origin-top-left">
        {children}
      </div>
    </div>
  )
}

/**
 * Something with a screen. What is on it is drawn at the size that it has on
 * the real one, and then made smaller as a whole: so it is the page that people
 * get, and not a picture that looks like it.
 */
export function Device({ across, children, className, label }: { across: number; children: ReactNode; className?: string; label: string }) {
  return (
    <div role="img" aria-label={label} className={cx('sc-device', className)}>
      <Fit across={across} className="size-full rounded-[inherit] bg-night">
        {children}
      </Fit>
    </div>
  )
}

/** How far down the screen the music is kept. */
const LINE_AT = { words: 0.36, bars: 0.3 }
const GLIDE_S = 0.9

/** A song the way one person reads it, moving along with the music by itself. */
export function Sheet({ look, score, actions = UNTOUCHED, marked }: { look: Look; score: Score; actions?: ScoreActions; marked?: ((section: ScoreSection) => Marked) | undefined }) {
  const { view, size = 30, chords = false, words = false, map = false } = look
  const now = useNow(score)
  const window_ = useRef<HTMLDivElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  const way = useRef({ at: 0, to: 0, speed: 0, raf: 0, last: 0, came: true })

  const lineSection = score.sections.findIndex((s) => s.lines.some((l) => l.id === now.line))
  const at = lineSection >= 0 ? lineSection : score.sections.findIndex((s) => s.id === now.section)

  // A chart moves by its rows of four, words by their lines.
  const place = view === 'words' ? (now.line ?? `rest ${now.section}`) : `${now.section} ${Math.floor(now.bar / 4)}`
  useEffect(() => {
    const going = way.current
    const el = sheet.current?.querySelector<HTMLElement>(view === 'words' ? '[data-now="line"]' : '[data-now="bar"]')
    if (!el || !window_.current || !sheet.current) {
      // Nobody is looking. Whoever comes back finds it where the music is, and not on its way there.
      going.came = true
      return
    }
    const box = sheet.current.getBoundingClientRect()
    const k = box.width / sheet.current.offsetWidth
    const top = (el.getBoundingClientRect().top - box.top) / k
    const room = window_.current.clientHeight
    going.to = -Math.max(0, Math.min(top - room * LINE_AT[view], sheet.current.offsetHeight - room * 0.6))
    if (going.came) {
      cancelAnimationFrame(going.raf)
      Object.assign(going, { at: going.to, speed: 0, raf: 0, came: false })
      sheet.current.style.transform = `translate3d(0, ${going.at}px, 0)`
    }
    if (going.raf || going.at === going.to) return
    going.last = performance.now()
    const step = (time: number) => {
      const seconds = Math.min(0.05, (time - going.last) / 1000)
      going.last = time
      Object.assign(going, glide(going.at, going.to, going.speed, seconds, GLIDE_S))
      const there = Math.abs(going.to - going.at) < 0.2 && Math.abs(going.speed) < 1
      if (there) Object.assign(going, { at: going.to, speed: 0 })
      if (sheet.current) sheet.current.style.transform = `translate3d(0, ${going.at}px, 0)`
      going.raf = there ? 0 : requestAnimationFrame(step)
    }
    going.raf = requestAnimationFrame(step)
  }, [place, view, score])
  useEffect(
    () => () => {
      cancelAnimationFrame(way.current.raf)
      way.current.raf = 0
    },
    [],
  )

  return (
    <div className="flex h-full flex-col">
      {map && <SongMap score={score} now={now} picked={null} actions={actions} />}
      <div ref={window_} className="min-h-0 flex-1 overflow-hidden [mask-image:linear-gradient(to_bottom,transparent,#000_18px,#000_82%,transparent)]">
        <div ref={sheet} className={cx('flex flex-col pt-4', view === 'words' ? 'gap-8 pl-2' : '-mx-2 gap-3')}>
          {score.sections.map((section, i) => {
            const shared = {
              section,
              perBar: score.perBar,
              now: now.section === section.id ? now : null,
              line: i === lineSection ? now.line : null,
              picked: null,
              marked: marked?.(section),
              actions,
            }
            return view === 'words' ? (
              <WordsSection key={section.id} {...shared} size={size} chords={chords} dim={!now.playing || at < 0 ? null : i < at ? 'past' : i > at ? 'ahead' : 'here'} />
            ) : (
              <ChordsSection key={section.id} {...shared} words={words} />
            )
          })}
        </div>
      </div>
    </div>
  )
}

/** The same with its title, its key and its tempo, as it is on a device. */
export function SongPage({ look, song = SONG, marked }: { look: Look; song?: Song; marked?: (section: ScoreSection) => Marked }) {
  const { up = 0 } = look
  const score = useMemo(() => scoreOf(song, up), [song, up])
  return (
    <div className="flex h-full flex-col px-7 pt-8">
      <div className="flex items-baseline gap-3 pb-4">
        <h3 className="sc-tight m-0 min-w-0 flex-1 truncate text-[24px] leading-tight">{song.title}</h3>
        <Num className={cx('text-[16px] font-semibold', up ? 'text-accent' : 'text-ink')}>{transposeKey(song.key, up)}</Num>
        <Num className="text-[14px] text-ink-3">{song.tempo}</Num>
      </div>
      <div className="min-h-0 flex-1">
        <Sheet look={look} score={score} marked={marked} />
      </div>
    </div>
  )
}

import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { usePlayhead } from '@/features/audio/playhead'
import { Gleam } from '@/design/dust/Gleam'
import { cx } from '@/design/primitives'
import type { ScoreChord, ScoreLine, ScoreSection } from '@/features/music/score'
import { tidy } from '@/features/music/words'
import { ChordSymbol } from './ChordSymbol'
import { GrowingText } from './GrowingText'
import { wholeOf } from './marks'
import { SectionHeading } from './SectionHeading'
import { Trail } from './Trail'
import type { Marked, Picked, ScoreActions } from './types'
import type { Now } from './useNow'

/**
 * A section as words, as large as the singer wants them. The chords ride on
 * the words they are played over, so they stay in the right place however the
 * lines break. Where nobody sings, the bars go by in small, and count down to
 * the next word.
 */
export const WordsSection = memo(function WordsSection({
  section,
  perBar,
  size,
  chords,
  now,
  line,
  dim,
  picked,
  marked,
  actions,
}: {
  section: ScoreSection
  perBar: number
  size: number
  chords: boolean
  now: Now | null
  line: string | null
  /** The music is going by: what is not sung now steps back. */
  dim: 'past' | 'here' | 'ahead' | null
  picked: Picked | null
  marked: Marked
  actions: ScoreActions
}) {
  const { edit } = actions
  const whole = wholeOf(section, marked)
  const typing = picked?.kind === 'words' && picked.section === section.id ? picked : null
  const text = { fontSize: `${size}px`, lineHeight: 1.24 }
  // The start of the bar that sounds, to tell what is behind and what is ahead.
  const here = now ? section.from + (now.pass * section.bars.length + now.bar) * perBar : section.from

  return (
    <section data-section={section.id} className="relative">
      <Gleam on={!typing && (whole.lines || (chords && whole.bars))} round={20} out={6} />
      <SectionHeading section={section} now={now} picked={picked} marked={marked} actions={actions} className="-ml-2.5 pb-2.5" />
      {typing && edit ? (
        <Typing label={section.label} line={typing.line} words={edit.wordsOf(section.id)} onChange={(value) => edit.typeWords(section.id, value)} style={text} />
      ) : (
        <div style={text} className="sc-tight flex flex-col gap-[0.42em] font-medium">
          {section.flow.map((item) => {
            if (item.kind === 'rest') {
              return (
                <Rest
                  key={`rest ${item.from}`}
                  section={section}
                  perBar={perBar}
                  from={item.from}
                  to={item.to}
                  now={now}
                  dim={dim !== null && dim !== 'here'}
                  actions={actions}
                />
              )
            }
            const state = item.line.id === line ? 'now' : dim !== 'here' ? dim : item.line.from <= here ? 'past' : 'ahead'
            return <Line key={item.line.id} line={item.line} state={state} marked={state === 'now' && dim === null} changed={!whole.lines && (marked?.lines.has(item.line.index) ?? false)} chords={chords} actions={actions} />
          })}
          {edit && !section.lines.length && (
            <button
              type="button"
              onClick={() => edit.pick({ kind: 'words', section: section.id, line: 0 })}
              className="self-start rounded-full bg-card px-4 py-2 text-[14px] text-ink-3 transition-colors hover:bg-sunk hover:text-ink"
            >
              Add words here
            </button>
          )}
        </div>
      )}
    </section>
  )
})

function Typing({
  label,
  line,
  words,
  onChange,
  style,
}: {
  label: string
  line: number
  words: string
  onChange: (words: string) => void
  style: React.CSSProperties
}) {
  // A space or a new line at the end is not kept with the song, but the next
  // word needs it. Anything else that differs was undone, or is somebody else's.
  const [typed, setTyped] = useState(words)
  return (
    <GrowingText
      autoFocus={line}
      aria-label={`Words of ${label}`}
      placeholder="Type or paste the words, one line for each line that is sung."
      value={tidy(typed) === words ? typed : words}
      onChange={(value) => {
        setTyped(value)
        onChange(value)
      }}
      style={style}
      className="sc-tight -mx-3 rounded-lg bg-card px-3 py-2 font-medium"
    />
  )
}

const Line = memo(function Line({
  line,
  state,
  marked,
  changed,
  chords,
  actions,
}: {
  line: ScoreLine
  state: 'past' | 'now' | 'ahead' | null
  /** Nothing else steps back, so this is what tells it apart. */
  marked: boolean
  changed: boolean
  chords: boolean
  actions: ScoreActions
}) {
  const ref = useRef<HTMLDivElement>(null)
  const head = usePlayhead()
  const { edit } = actions
  const above = chords && (line.after.length > 0 || line.words.some((word) => word.chord))

  // Words light up as they are sung, where somebody placed the line. A guess lights up as a whole.
  useEffect(() => {
    const el = ref.current
    if (state !== 'now' || !line.exact || !el) return
    const words = el.querySelectorAll<HTMLElement>('[data-word]')
    let raf = 0
    const light = () => {
      // Waiting for play to begin here: all of it can be read.
      const beat = head.beat ?? (head.playing ? -Infinity : Infinity)
      words.forEach((word, i) => word.toggleAttribute('data-sung', line.words[i]!.at <= beat + 0.3))
      raf = head.playing ? requestAnimationFrame(light) : 0
    }
    light()
    const leave = head.subscribe(() => {
      if (!raf) light()
    })
    return () => {
      leave()
      cancelAnimationFrame(raf)
      words.forEach((word) => word.removeAttribute('data-sung'))
    }
  }, [state, line, head])

  const chordOver = (chord: ScoreChord) => (
    <button
      type="button"
      tabIndex={-1}
      onClick={(e) => {
        if (chord.bar < 0) return
        e.stopPropagation()
        actions.onChord(chord)
      }}
      className="sc-num block text-[0.44em] leading-none font-semibold whitespace-nowrap text-accent/85 select-none"
    >
      <ChordSymbol symbol={chord.symbol} muted="opacity-65" />
    </button>
  )

  return (
    <div
      ref={ref}
      role="button"
      tabIndex={0}
      // The chords stand between the words, and would be read out among them.
      aria-label={line.text}
      data-line={line.id}
      data-line-index={line.index}
      data-from={line.from}
      data-to={line.to}
      data-now={state === 'now' ? 'line' : undefined}
      data-exact={line.exact || undefined}
      onClick={() => (edit ? edit.pick({ kind: 'words', section: line.owner, line: line.index }) : actions.onLine(line))}
      onKeyDown={(e) => {
        if (e.key === 'Enter') actions.onLine(line)
      }}
      className={cx(
        'sc-line relative cursor-pointer text-balance transition-[opacity,scale] duration-400 ease-[var(--ease-smooth)]',
        state === 'past' && 'opacity-28',
        state === 'ahead' && 'opacity-50',
        state === 'now' && !marked && 'scale-[1.015]',
        // As wide as its words, or the line around it goes around nothing.
        changed && 'self-start',
      )}
    >
      <Gleam on={changed} round={12} out={5} />
      {marked && <span aria-hidden className="absolute top-1 bottom-1 -left-3 w-[3px] rounded-full bg-accent" />}
      {line.words.map((word, i) => (
        <span key={i}>
          <span className={cx(above && 'inline-flex flex-col align-bottom')}>
            {above && <span className="block h-[0.5em]">{word.chord && chordOver(word.chord)}</span>}
            <span data-word>{word.text}</span>
          </span>{' '}
        </span>
      ))}
      {above && line.after.length > 0 && (
        <span className="inline-flex gap-[0.4em] pl-[0.2em] align-middle">{line.after.map((chord) => <span key={chord.at}>{chordOver(chord)}</span>)}</span>
      )}
    </div>
  )
})

/** Bars without words, small, with the way to go until the next ones. */
function Rest({
  section,
  perBar,
  from,
  to,
  now,
  dim,
  actions,
}: {
  section: ScoreSection
  perBar: number
  from: number
  to: number
  now: Now | null
  dim: boolean
  actions: ScoreActions
}) {
  const first = Math.max(0, Math.round((from - section.from) / perBar))
  const count = Math.max(1, Math.round((to - section.from) / perBar) - first)
  const length = section.bars.length
  if (!length) return null
  const at = now ? now.pass * length + now.bar - first : -1
  const here = Boolean(now?.playing && !now.loose && now.line === null && at >= 0 && at < count)

  return (
    <div data-now={here ? 'line' : undefined} data-from={from} data-to={to} className={cx('py-1 transition-opacity duration-400', dim && 'opacity-40')}>
      <div className="grid grid-cols-4 gap-1 text-[14px] leading-none sm:grid-cols-8">
        {Array.from({ length: count }, (_, i) => {
          const bar = section.bars[(first + i) % length]!
          const current = here && i === at
          return (
            <button
              key={i}
              type="button"
              aria-label={`Bar ${bar.index + 1}, ${bar.chords.map((c) => c.symbol).join(' ') || 'empty'}`}
              onClick={() => actions.onBar(section.id, bar.index, section.from + (first + i) * perBar)}
              className={cx(
                'relative flex h-9 min-w-0 items-center gap-1.5 overflow-hidden rounded-xs bg-card px-2.5 transition-[color,opacity] duration-200',
                current ? 'text-accent' : 'text-ink-3 hover:text-ink',
                here && i < at && 'opacity-45',
              )}
            >
              <Trail on={current && !now!.countIn} beats={perBar} className="inset-x-2 bottom-[2px]" />
              {bar.chords.map((chord, c) => (
                <ChordSymbol key={c} symbol={chord.symbol} muted="opacity-65" className="sc-tight font-semibold whitespace-nowrap" />
              ))}
            </button>
          )
        })}
      </div>
      {here && now!.rest !== null && (
        <p role="timer" className="sc-num m-0 pt-2.5 text-[15px] leading-none font-medium text-signal">
          {now!.rest === 1 ? 'Words in the next bar' : `Words in ${now!.rest} bars`}
        </p>
      )}
    </div>
  )
}

/** Keeps the page where the reader was when what is above grows or shrinks. */
export function useHeldPlace(key: unknown): void {
  const held = useRef<{ id: string; top: number } | null>(null)
  const before = useRef(key)

  // Written down on every render, before the browser has moved anything.
  if (typeof document !== 'undefined' && before.current !== key && window.scrollY > 0) {
    const sections = [...document.querySelectorAll<HTMLElement>('[data-section]')]
    const el = sections.findLast((s) => s.getBoundingClientRect().top < window.innerHeight * 0.4) ?? sections[0]
    held.current = el ? { id: el.dataset['section']!, top: el.getBoundingClientRect().top } : null
  }
  before.current = key

  useLayoutEffect(() => {
    if (!held.current) return
    const el = document.querySelector<HTMLElement>(`[data-section="${CSS.escape(held.current.id)}"]`)
    if (el) window.scrollBy(0, el.getBoundingClientRect().top - held.current.top)
    held.current = null
  }, [key])
}

import { Plus } from 'lucide-react'
import { memo, useMemo, useRef, useSyncExternalStore } from 'react'
import { Gleam, Gleams } from '@/design/dust/Gleam'
import { cx } from '@/design/primitives'
import { isWordy, wordsUnder, type ScoreBar, type ScoreSection, type Under } from '@/features/music/score'
import { ChordSymbol } from './ChordSymbol'
import { SectionHeading } from './SectionHeading'
import { runsOf, wholeOf } from './marks'
import { Trail } from './Trail'
import type { Marked, Picked, ScoreActions } from './types'
import type { Now } from './useNow'

/**
 * A section as a chart: bars from left to right, and below them the words that
 * are sung over them. A repeated section is written once, with the words of
 * every time through underneath, the way a hymnal does it.
 */
export const ChordsSection = memo(function ChordsSection({
  section,
  perBar,
  words,
  now,
  line,
  picked,
  marked,
  actions,
}: {
  section: ScoreSection
  perBar: number
  words: boolean
  /** Only while the music is in this section. */
  now: Now | null
  /** The line that is sung, if it is one of these. */
  line: string | null
  picked: Picked | null
  marked: Marked
  actions: ScoreActions
}) {
  const { bars } = section
  const sung = words && section.lines.length > 0
  const narrow = useSyncExternalStore(onResize, isNarrow)
  const [columns, under] = useMemo(() => {
    if (!sung) return [4, []]
    // Two bars over and over leave more room for the words.
    const wide = bars.length <= 2 ? [] : wordsUnder(section, perBar, 4)
    return bars.length <= 2 || (narrow && isWordy(wide)) ? [2, wordsUnder(section, perBar, 2)] : [4, wide]
  }, [section, bars.length, perBar, sung, narrow])
  const { edit } = actions
  const rows = Math.ceil((bars.length + (edit && !section.locked ? 1 : 0)) / columns)
  const template = { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }
  const whole = wholeOf(section, marked)
  const several = under.flat().filter((pass) => pass.length).length > under.length

  return (
    <section data-section={section.id} className="sc-card relative pb-2.5">
      <Gleam on={whole.bars || whole.lines} round={22} />
      <SectionHeading section={section} now={now} picked={picked} marked={marked} actions={actions} />
      {section.locked ? (
        <p className="m-0 px-5 pb-3 text-[13.5px] text-ink-3">{bars.length} bars, played as they were written.</p>
      ) : (
        Array.from({ length: rows }, (_, row) => {
          const notes = bars.slice(row * columns, (row + 1) * columns).flatMap((bar) => bar.notes.map((note) => ({ ...note, column: bar.index % columns })))
          return (
            <div key={row} data-row={`${row * columns} ${Math.min(bars.length, (row + 1) * columns)}`} className="px-2 pt-0.5">
              <div className="relative grid" style={template}>
                <Gleams runs={marked && !whole.bars ? runsOf(marked.bars, row * columns, columns, picked?.kind === 'bars' && picked.section === section.id ? picked : null) : NONE} out={-2} />
                {bars.slice(row * columns, (row + 1) * columns).map((bar) => (
                  <BarCell
                    key={bar.index}
                    bar={bar}
                    last={bar.index % columns === columns - 1}
                    section={section.id}
                    perBar={perBar}
                    now={now?.bar === bar.index ? now : null}
                    picked={
                      picked?.kind === 'bars' && picked.section === section.id && bar.index >= picked.from && bar.index <= picked.to
                        ? picked
                        : null
                    }
                    changed={marked?.bars.has(bar.index) ?? false}
                    actions={actions}
                  />
                ))}
                {edit && row === Math.floor(bars.length / columns) && (
                  <button
                    type="button"
                    aria-label={`Add a bar to ${section.label}`}
                    onClick={() => edit.addBar(section.id)}
                    className="flex min-h-[3.25rem] items-center justify-center rounded-md text-ink-3/60 transition-colors hover:bg-sunk hover:text-ink"
                  >
                    <Plus size={17} strokeWidth={2} />
                  </button>
                )}
              </div>

              {notes.length > 0 && (
                <div className="grid pb-1" style={template}>
                  {notes.map((note, i) => (
                    <button
                      key={note.cue}
                      type="button"
                      onClick={() => actions.onBar(section.id, row * columns + note.column)}
                      style={{ gridColumn: `${note.column + 1} / ${(notes[i + 1]?.column ?? -1) > note.column ? notes[i + 1]!.column + 1 : -1}` }}
                      className="relative px-2.5 text-left text-[12.5px] leading-snug font-medium text-signal"
                    >
                      <Gleam on={marked?.cues.has(note.cue) ?? false} round={10} out={1} />
                      {note.text}
                    </button>
                  ))}
                </div>
              )}

              {under[row]?.map(
                (pass, time) =>
                  pass.length > 0 && (
                    <div
                      key={time}
                      style={template}
                      className={cx(
                        'grid items-start gap-y-0.5 pt-0.5 pb-1 transition-opacity duration-300',
                        now?.playing && !now.loose && several && now.pass !== time && 'opacity-45',
                      )}
                    >
                      {pass.map((words, i) => (
                        <UnderWords
                          key={i}
                          words={words}
                          number={several && i === 0 ? time + 1 : null}
                          active={words.line.id === line}
                          changed={!whole.lines && (marked?.lines.has(words.line.index) ?? false)}
                          picked={picked?.kind === 'line' && picked.section === words.line.owner && picked.line === words.line.index}
                          actions={actions}
                        />
                      ))}
                    </div>
                  ),
              )}
            </div>
          )
        })
      )}
    </section>
  )
})

const NONE: [] = []

const NARROW = '(max-width: 639px)'
const isNarrow = () => window.matchMedia(NARROW).matches
const onResize = (tell: () => void) => {
  const query = window.matchMedia(NARROW)
  query.addEventListener('change', tell)
  return () => query.removeEventListener('change', tell)
}

function UnderWords({
  words: { line, text, from, until, continued },
  number,
  active,
  picked,
  changed,
  actions,
}: {
  words: Under
  number: number | null
  active: boolean
  picked: boolean
  changed: boolean
  actions: ScoreActions
}) {
  const { edit } = actions
  return (
    <button
      type="button"
      onClick={() => (edit ? edit.pick({ kind: 'line', section: line.owner, line: line.index }) : actions.onLine(line))}
      onPointerDown={edit && !continued ? (e) => edit.dragLine(e, line) : undefined}
      style={{ gridColumn: `${from + 1} / ${until + 1}` }}
      className={cx(
        'sc-hold relative rounded-xs px-2.5 text-left text-[13px] [overflow-wrap:anywhere] leading-[1.32] transition-colors duration-200 sm:text-[14.5px]',
        picked ? 'bg-ink py-0.5 font-medium text-bg' : active ? 'font-medium text-ink' : 'text-ink-3 hover:text-ink-2',
      )}
    >
      <Gleam on={changed && !picked} round={8} out={1} />
      {number !== null && <span className="sc-num mr-1.5 text-[10px] text-ink-3/70">{number}</span>}
      {text}
    </button>
  )
}

function BarCell({
  bar,
  last,
  section,
  perBar,
  now,
  picked,
  changed,
  actions,
}: {
  bar: ScoreBar
  last: boolean
  section: string
  perBar: number
  now: Now | null
  picked: Extract<Picked, { kind: 'bars' }> | null
  changed: boolean
  actions: ScoreActions
}) {
  const { edit } = actions
  const live = Boolean(now?.playing && !now.countIn)
  const uneven = bar.chords.some((chord) => Math.abs(chord.beats - bar.chords[0]!.beats) > 0.01) || (bar.chords[0]?.beat ?? 0) > 0
  const size = bar.chords.length > 2 ? 'text-[14px] sm:text-[17px]' : bar.chords.length > 1 || uneven ? 'text-[16px] sm:text-[20px]' : 'text-[21px] sm:text-[23px]'
  const names = bar.chords.map((chord) => chord.symbol).join(' ')
  // A chord that is changed settles in, and does not just stand there. One that was there before does not move.
  const was = useRef({ names, changed, times: 0 })
  if (was.current.names !== names) was.current.times = changed || was.current.changed ? was.current.times + 1 : 0
  Object.assign(was.current, { names, changed })
  const { times } = was.current

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Bar ${bar.index + 1}${names ? `, ${names}` : ', empty'}${changed ? ', changed' : ''}`}
      aria-pressed={edit ? picked !== null : undefined}
      data-bar={`${section}:${bar.index}`}
      data-section-id={section}
      data-index={bar.index}
      data-drop={edit ? 'bar' : undefined}
      data-now={now ? 'bar' : undefined}
      style={{ '--beats': perBar } as React.CSSProperties}
      onClick={(e) => {
        if (edit && e.shiftKey) return edit.reach(section, bar.index)
        actions.onBar(section, bar.index)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') actions.onBar(section, bar.index)
      }}
      className={cx(
        'sc-hold sc-bar relative z-10 flex min-h-[3.25rem] cursor-pointer items-center gap-1 rounded-md px-2.5 py-2.5 outline-offset-[-2px]',
        !last && !picked && 'sc-barline',
        picked ? 'bg-ink text-bg' : 'hover:bg-sunk/70',
      )}
    >
      {/* Where play begins, while it is not playing. */}
      {now && !now.playing && !picked && <span aria-hidden className="absolute top-2.5 bottom-2.5 left-0 w-[3px] rounded-full bg-accent" />}
      <Trail on={live && !picked} beats={perBar} />
      {bar.chords.length === 0 && <span className={cx('text-[15px]', picked ? 'opacity-40' : 'text-ink-3/40')}>·</span>}
      {bar.chords.map((chord, i) => (
        <span
          key={`${i} ${times}`}
          style={{ flexGrow: chord.beats, flexBasis: 0 }}
          className={cx('flex min-w-min items-baseline gap-[0.28em]', times > 0 && 'sc-fresh')}
          onPointerDown={edit ? (e) => edit.dragChord(e, section, bar.index, chord.beat, chord.symbol) : undefined}
        >
          {i === 0 && chord.beat > 0 && <Slashes beats={chord.beat} />}
          <ChordSymbol
            symbol={chord.symbol}
            muted={picked || (live && now!.chord === i) ? 'opacity-65' : 'text-ink-3'}
            className={cx(
              'sc-tight leading-none font-semibold whitespace-nowrap transition-colors duration-200',
              size,
              picked ? '' : live && now!.chord === i ? 'text-accent' : bar.same && 'text-ink-3',
            )}
          />
          {uneven && <Slashes beats={chord.beats - 1} />}
        </span>
      ))}
      {picked && edit && bar.index === picked.to && (
        <span
          aria-hidden
          title="Drag to pick more bars"
          onPointerDown={(e) => stretch(e, section, edit.reach)}
          className="absolute -right-3 bottom-0 z-20 flex h-full w-6 cursor-ew-resize touch-none items-end justify-center pb-1"
        >
          <span className="size-3.5 rounded-full border-[3px] border-bg bg-accent" />
        </span>
      )}
    </div>
  )
}

/** One for every beat a chord is held, where the bar is not split evenly: `C / / G`. */
function Slashes({ beats }: { beats: number }) {
  const count = Math.max(0, Math.round(beats))
  return count ? <span aria-hidden className="text-[11px] tracking-[0.12em] opacity-35">{'/'.repeat(count)}</span> : null
}

/** The knob at the end of what is picked, like the one on selected text. */
function stretch(event: React.PointerEvent, section: string, reach: (section: string, bar: number) => void): void {
  event.stopPropagation()
  event.preventDefault()
  const move = (e: PointerEvent) => {
    const cell = document.elementsFromPoint(e.clientX, e.clientY).map((el) => el.closest<HTMLElement>('[data-bar]')).find(Boolean)
    if (cell?.dataset['sectionId'] === section) reach(section, Number(cell.dataset['index']))
  }
  const up = () => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', up)
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', up)
}

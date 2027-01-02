import { ClipboardPaste, Copy, Eraser, MessageSquarePlus, Piano as PianoIcon, Trash2, Undo2, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { cx, IconButton } from '@/design/primitives'
import { NO_CHORD } from '@/features/music/chart'
import { chordOf, chordParts, chordsInKey, degreeOf, notesOf, QUALITIES } from '@/features/music/chords'
import type { Score } from '@/features/music/score'
import { ChordSymbol } from '@/features/score/ChordSymbol'
import type { Picked } from '@/features/score/types'
import {
  clearBars, copyBars, deleteBars, insertBars, moveChord, readBars, removeChord, setChord, setNote, toggleSame, writeBars, type SongDoc,
} from '../doc'
import type { Change as Changed } from '../changes'
import { pretty, without } from '../stories'
import { startDrag } from './drag'
import { copied, copy } from './hands'
import { Piano } from './Piano'

type BarsPicked = Extract<Picked, { kind: 'bars' }>
type Change = (how: (doc: SongDoc) => SongDoc, tag?: string) => void

const QUALITY_NAMES: Record<string, string> = { '': 'major', m: 'minor' }
const NOTE_IDEAS = ['Stop', 'Hold', 'Build', 'Drums out', 'Everybody in', 'Quiet', 'Watch the singer']

/** Where on a bar something lands: the beat under the finger. */
export const onBeat = (at: number, data: DOMStringMap) => {
  const beats = Number(data['beats'] ?? 4)
  return Math.floor(at * beats) / beats
}

/**
 * Everything that can happen to a bar, in one place under the thumb: the bar
 * itself, beat by beat; the chords this song and this key are made of, to tap
 * or to carry onto the chart; and a keyboard for the ones that are not there.
 */
export function ChordPad({
  doc,
  score,
  picked,
  pick,
  change,
  hear,
  changes,
}: {
  doc: SongDoc
  score: Score
  picked: BarsPicked
  pick: (picked: Picked | null) => void
  change: Change
  hear: (symbol: string) => void
  /** Everything that is not saved yet. */
  changes: Changed[]
}) {
  const [building, setBuilding] = useState(false)
  const [bass, setBass] = useState(false)
  const [noting, setNoting] = useState(false)
  const [problem, setProblem] = useState('')
  const typing = useRef<HTMLInputElement>(null)
  const { perBar } = score
  const section = score.sections.find((s) => s.id === picked.section)
  const bar = section?.bars[picked.from]
  const single = picked.from === picked.to
  const place = `${picked.section}:${picked.from}:${picked.to}`
  useEffect(() => {
    setNoting(false)
    setProblem('')
  }, [place])

  const known = useMemo(() => {
    const count = new Map<string, number>()
    for (const s of score.sections) for (const b of s.bars) for (const c of b.chords) if (c.symbol !== NO_CHORD) count.set(c.symbol, (count.get(c.symbol) ?? 0) + 1)
    const used = [...count].sort((a, b) => b[1] - a[1]).map(([symbol]) => symbol).slice(0, 14)
    return { used, others: chordsInKey(doc.key).filter((symbol) => !count.has(symbol)) }
  }, [score, doc.key])

  if (!section || !bar) return null
  const chord = bar.chords.find((c) => Math.abs(c.beat - picked.beat) < 0.01)
  const parts = chord ? chordParts(chord.symbol) : null
  const notes = chord ? notesOf(chord.symbol) : null

  // What was written here before, one tap away.
  const others = changes.filter(({ where, was }) => was && where.kind === 'bar' && where.section === picked.section && where.bar >= picked.from && where.bar <= picked.to)
  const was = others.length > 1 ? 'how it was' : pretty(others[0]?.before ?? '')

  /** Filling empty bars walks on to the next one. Changing a chord stays, to hear and change again. */
  const put = (symbol: string) => {
    const wasEmpty = bar.chords.length === 0
    change((d) => setChord(d, picked.section, picked.from, picked.beat, symbol))
    hear(symbol)
    const next = section.bars[picked.from + 1]
    if (wasEmpty && picked.beat === 0 && next && !next.chords.length) step(1)
  }
  const step = (by: number) => {
    const to = Math.min(section.bars.length - 1, Math.max(0, picked.to + by))
    pick({ ...picked, from: to, to, beat: 0 })
  }
  const type = (text: string) => {
    const read = readBars(text, doc.meter)
    if ('problem' in read) return setProblem(`“${read.problem}” is not a chord I know.`)
    if (!read.bars.length) return
    setProblem('')
    const first = read.bars[0]!.chords[0]?.symbol
    // One chord goes on the beat that is picked, as if its chip was tapped. `C F` fills
    // this bar. With a | in it, it is a run of bars.
    const single = !text.includes('|') && read.bars.length === 1 && read.bars[0]!.chords.length === 1
    change((d) => (single && first ? setChord(d, picked.section, picked.from, picked.beat, first) : writeBars(d, picked.section, picked.from, read.bars)))
    if (first) hear(first)
    typing.current!.value = ''
    // On to the bar after, or the last one that was written.
    const after = picked.from + read.bars.length
    const next = after < section.bars.length ? after : after - 1
    pick({ ...picked, from: next, to: next, beat: 0 })
  }
  const carry = (event: React.PointerEvent, symbol: string) =>
    startDrag(event, {
      label: symbol,
      onto: ['bar'],
      snap: onBeat,
      onDrop: ({ data, at }) => {
        const to = { section: data['sectionId']!, bar: Number(data['index']), beat: Math.round(at * perBar) }
        change((d) => setChord(d, to.section, to.bar, to.beat, symbol))
        hear(symbol)
        pick({ kind: 'bars', section: to.section, from: to.bar, to: to.bar, beat: to.beat })
      },
    })
  const remove = () => {
    if (single && chord && bar.chords.length > 1) change((d) => removeChord(d, picked.section, picked.from, picked.beat))
    else change((d) => clearBars(d, picked))
  }

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex h-8 items-center gap-2">
        <span className="sc-label min-w-0 shrink truncate">
          <b className="font-medium text-ink">{single ? `Bar ${picked.from + 1}` : `Bars ${picked.from + 1}–${picked.to + 1}`}</b> · {section.label}
        </span>
        <input
          ref={typing}
          data-type-chord
          aria-label="Type chords"
          placeholder="Am7  or  | Am | C F |"
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="next"
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Enter' || e.key === 'Tab') {
              if (e.key === 'Tab' && !e.currentTarget.value) return
              e.preventDefault()
              if (e.currentTarget.value.trim()) type(e.currentTarget.value)
              else step(1)
            }
            if (e.key === 'Escape') e.currentTarget.blur()
          }}
          className="sc-num ml-auto h-8 w-[10.5rem] min-w-0 rounded-full bg-sunk px-3.5 text-[16px] placeholder:text-[12px] placeholder:text-ink-3 sm:w-64 sm:text-[14px]"
        />
        <IconButton size="sm" aria-label="Done with this bar" onClick={() => pick(null)}>
          <X size={15} strokeWidth={2.25} />
        </IconButton>
      </div>
      {problem && (
        <p role="alert" className="m-0 text-[13px] font-medium text-accent">
          {problem}
        </p>
      )}

      {single && !noting && (
        <BarStrip
          section={picked.section}
          bar={picked.from}
          chords={bar.chords}
          same={bar.same}
          perBar={perBar}
          beat={picked.beat}
          onBeat={(beat) => {
            pick({ ...picked, beat })
            const there = bar.chords.find((c) => Math.abs(c.beat - beat) < 0.01)
            if (there) hear(there.symbol)
          }}
          onMove={(from, symbol, event) =>
            startDrag(event, {
              label: symbol,
              onto: ['bar'],
              snap: onBeat,
              onDrop: ({ data, at }, copy) => {
                const to = { section: data['sectionId']!, bar: Number(data['index']), beat: Math.round(at * perBar) }
                change((d) => moveChord(d, { section: picked.section, bar: picked.from, beat: from }, to, copy))
                pick({ kind: 'bars', section: to.section, from: to.bar, to: to.bar, beat: to.beat })
              },
            })
          }
        />
      )}

      {noting ? (
        <NoteField
          notes={bar.notes}
          onChange={(text, cue) => change((d) => setNote(d, { at: picked.section, bar: picked.from }, text, cue), `note ${place}`)}
          onDone={() => setNoting(false)}
        />
      ) : (
        single && (
          <div className="sc-scroll-x -mx-3 flex items-stretch gap-1.5 overflow-x-auto px-3">
            {known.used.map((symbol) => (
              <ChordChip key={symbol} symbol={symbol} songKey={doc.key} active={chord?.symbol === symbol} onTap={() => put(symbol)} onCarry={(e) => carry(e, symbol)} />
            ))}
            {known.used.length > 0 && known.others.length > 0 && <span aria-hidden className="sc-barline my-1 w-px shrink-0" />}
            {known.others.map((symbol) => (
              <ChordChip key={symbol} symbol={symbol} songKey={doc.key} quiet active={false} onTap={() => put(symbol)} onCarry={(e) => carry(e, symbol)} />
            ))}
          </div>
        )
      )}

      {building && single && !noting && (
        <div className="flex flex-col gap-2 sm:grid sm:grid-cols-[1.1fr_1fr] sm:items-center sm:gap-4">
          <Piano2
            songKey={doc.key}
            bass={bass}
            setBass={setBass}
            chosen={bass ? (notes?.bass ?? null) : (notes?.root ?? null)}
            lit={notes?.all}
            onNote={(name) => {
              if (bass && parts) put(chordOf(parts.root, parts.quality, name))
              else put(chordOf(name, parts?.quality ?? '', null))
            }}
          />
          <div className="sc-scroll-x -mx-3 flex gap-1.5 overflow-x-auto px-3 sm:mx-0 sm:flex-wrap sm:px-0">
            {QUALITIES.map((quality) => (
              <button
                key={quality}
                type="button"
                disabled={!parts}
                aria-pressed={parts?.quality === quality}
                onClick={() => parts && put(chordOf(parts.root, quality, parts.bass))}
                className={cx(
                  'sc-num h-8 shrink-0 rounded-full px-3 text-[13px] font-medium transition-colors disabled:opacity-35',
                  parts?.quality === quality ? 'bg-ink text-bg' : 'bg-sunk text-ink-2 hover:text-ink',
                )}
              >
                {QUALITY_NAMES[quality] ?? quality.replace('b', '♭').replace('#', '♯')}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="sc-scroll-x -mx-3 flex gap-1.5 overflow-x-auto px-3">
        {others.length > 0 && (
          <Tool label={`Back to ${was}`} onClick={() => change((d) => without(d, { changes: others }))}>
            <Undo2 size={14} strokeWidth={2.1} /> {was}
          </Tool>
        )}
        {single && (
          <Tool label="Any chord" active={building} onClick={() => setBuilding((b) => !b)}>
            <PianoIcon size={15} /> Any chord
          </Tool>
        )}
        <Tool label="Same as the bar before" active={section.bars.slice(picked.from, picked.to + 1).every((b) => b.same)} disabled={picked.to === 0} onClick={() => change((d) => toggleSame(d, picked))}>
          <span className="sc-num text-[15px] font-semibold">%</span> Same
        </Tool>
        {single && (
          <Tool label="No chord" active={chord?.symbol === NO_CHORD} onClick={() => put(NO_CHORD)}>
            <span className="sc-num text-[13px] font-semibold">N.C.</span>
          </Tool>
        )}
        {single && (
          <Tool label="Note on this bar" active={noting || bar.notes.length > 0} onClick={() => setNoting((n) => !n)}>
            <MessageSquarePlus size={15} /> Note
          </Tool>
        )}
        <Tool
          label="Copy"
          onClick={() => {
            copy(copyBars(doc, picked))
            pick({ ...picked })
          }}
        >
          <Copy size={14} /> Copy
        </Tool>
        {copied().length > 0 && (
          <Tool label="Paste" onClick={() => change((d) => writeBars(d, picked.section, picked.from, copied()))}>
            <ClipboardPaste size={14} /> Paste {copied().length > 1 && copied().length}
          </Tool>
        )}
        <Tool label="Insert a bar before" onClick={() => change((d) => insertBars(d, picked.section, picked.from, [{ chords: [] }]))}>
          <span className="sc-num text-[15px] font-semibold">+▯</span> Insert
        </Tool>
        <Tool label={chord && bar.chords.length > 1 && single ? 'Clear this chord' : 'Clear'} onClick={remove}>
          <Eraser size={14} /> Clear
        </Tool>
        <Tool
          label={single ? 'Delete this bar' : 'Delete these bars'}
          onClick={() => {
            const left = section.bars.length - (picked.to - picked.from + 1)
            change((d) => deleteBars(d, picked))
            const at = Math.min(picked.from, left - 1)
            pick(left > 0 ? { ...picked, from: at, to: at, beat: 0 } : { kind: 'section', section: picked.section })
          }}
        >
          <Trash2 size={14} /> Delete
        </Tool>
      </div>
    </div>
  )
}

function Piano2({ bass, setBass, ...piano }: { bass: boolean; setBass: (bass: boolean) => void } & Omit<React.ComponentProps<typeof Piano>, 'label'>) {
  return (
    <div>
      <div className="mb-1.5 flex gap-1.5">
        {([false, true] as const).map((which) => (
          <button
            key={String(which)}
            type="button"
            aria-pressed={bass === which}
            onClick={() => setBass(which)}
            className={cx('sc-label h-6 rounded-full px-2.5', bass === which ? 'bg-sunk !text-ink' : 'hover:!text-ink')}
          >
            {which ? 'Bass note' : 'Chord'}
          </button>
        ))}
      </div>
      <Piano {...piano} label={bass ? 'Bass note' : 'Root of the chord'} />
    </div>
  )
}

export function Tool({
  label,
  active = false,
  disabled,
  onClick,
  children,
}: {
  label: string
  active?: boolean
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={cx(
        'sc-tight flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium whitespace-nowrap transition-colors disabled:opacity-30',
        active ? 'bg-accent-soft text-accent' : 'bg-sunk text-ink-2 hover:bg-lift hover:text-ink',
      )}
    >
      {children}
    </button>
  )
}

function ChordChip({
  symbol,
  songKey,
  active,
  quiet = false,
  onTap,
  onCarry,
}: {
  symbol: string
  songKey: string | null
  active: boolean
  quiet?: boolean
  onTap: () => void
  onCarry: (event: React.PointerEvent) => void
}) {
  return (
    <button
      type="button"
      aria-label={`Put ${symbol} here`}
      onClick={onTap}
      onPointerDown={onCarry}
      className={cx(
        // Sideways it scrolls, upwards it comes along onto the chart.
        'sc-hold flex h-12 min-w-12 shrink-0 cursor-grab touch-pan-x flex-col items-center justify-center rounded-sm px-2.5 transition-colors',
        active ? 'bg-ink text-bg' : quiet ? 'bg-sunk/55 text-ink-2 hover:text-ink' : 'bg-sunk text-ink hover:bg-lift hover:text-ink',
      )}
    >
      <ChordSymbol symbol={symbol} muted="opacity-65" className="sc-tight text-[17px] leading-tight font-semibold whitespace-nowrap" />
      <span className="sc-num text-[10px] leading-tight opacity-55">{degreeOf(symbol, songKey) ?? '\u00a0'}</span>
    </button>
  )
}

/** One bar, large, with a place for a chord on every beat. */
function BarStrip({
  section,
  bar,
  chords,
  same,
  perBar,
  beat,
  onBeat: pickBeat,
  onMove,
}: {
  section: string
  bar: number
  chords: Array<{ symbol: string; beat: number; beats: number }>
  same: boolean
  perBar: number
  beat: number
  onBeat: (beat: number) => void
  onMove: (beat: number, symbol: string, event: React.PointerEvent) => void
}) {
  const share = (beats: number) => `${(beats / perBar) * 100}%`
  return (
    <div>
      <div
        data-drop="bar"
        data-section-id={section}
        data-index={bar}
        data-beats={perBar}
        style={{ '--beats': perBar } as React.CSSProperties}
        className="sc-bar relative flex h-12 overflow-hidden rounded-sm bg-bg"
      >
        {Array.from({ length: perBar }, (_, i) => (
          <button
            key={i}
            type="button"
            aria-label={`Beat ${i + 1}`}
            aria-pressed={beat === i}
            onClick={() => pickBeat(i)}
            className="sc-barline flex-1 last:bg-none"
          />
        ))}
        {chords.map((chord) => {
          const on = Math.abs(chord.beat - beat) < 0.01
          return (
            <span
              key={chord.beat}
              style={{ left: share(chord.beat), width: share(chord.beats) }}
              className={cx('pointer-events-none absolute inset-y-0 p-[3px] transition-[left,width] duration-200', same && 'opacity-60')}
            >
              <span className={cx('flex h-full items-center rounded-[7px]', on ? 'bg-ink text-bg' : 'bg-accent-soft/90 text-ink')}>
                <button
                  type="button"
                  aria-label={`${chord.symbol} on beat ${Math.round(chord.beat * 100) / 100 + 1}`}
                  onClick={() => pickBeat(chord.beat)}
                  onPointerDown={(e) => onMove(chord.beat, chord.symbol, e)}
                  style={{ maxWidth: share(1) === '100%' ? '100%' : `${100 / Math.max(1, chord.beats)}%` }}
                  className="sc-hold pointer-events-auto flex h-full min-w-10 cursor-grab touch-none items-center px-2.5"
                >
                  <ChordSymbol symbol={chord.symbol} muted="opacity-65" className="sc-tight text-[18px] leading-none font-semibold whitespace-nowrap" />
                </button>
              </span>
            </span>
          )
        })}
        {!chords.some((chord) => Math.abs(chord.beat - beat) < 0.01) && (
          <span aria-hidden style={{ left: share(beat), width: share(1) }} className="pointer-events-none absolute inset-y-0 p-[3px]">
            <span className="flex h-full items-center justify-center rounded-[7px] bg-ink/25 text-[17px] text-ink">+</span>
          </span>
        )}
      </div>
      <div aria-hidden className="sc-num flex pt-1 text-[10px] leading-none text-ink-3">
        {Array.from({ length: perBar }, (_, i) => (
          <span key={i} className={cx('flex-1 pl-2.5', beat === i && 'text-ink')}>
            {i + 1}
          </span>
        ))}
      </div>
    </div>
  )
}

export function NoteField({
  notes,
  onChange,
  onDone,
  placeholder = 'What to remember here',
}: {
  notes: Array<{ cue: number; text: string }>
  onChange: (text: string, cue: number | undefined) => void
  onDone: () => void
  placeholder?: string
}) {
  // The note as it was opened: while it is typed it may be empty for a moment.
  const [text, setText] = useState(notes[0]?.text ?? '')
  const field = useRef<HTMLInputElement>(null)
  // Known by what it says: its number changes when another one goes.
  const mine = text ? notes.findLast((note) => note.text === text) : undefined
  const write = (next: string) => {
    setText(next)
    onChange(next, mine?.cue)
  }
  const open = (next: string) => {
    setText(next)
    field.current?.focus()
  }
  return (
    <div className="flex flex-col gap-2">
      {notes.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {(notes.length > 1 || !mine) &&
            notes.map((note) => (
              <button
                key={note.cue}
                type="button"
                aria-pressed={note === mine}
                onClick={() => open(note.text)}
                className={cx(
                  'max-w-full truncate rounded-full px-3 py-1 text-[12.5px] font-medium transition-colors',
                  note === mine ? 'bg-signal text-bg' : 'bg-sunk text-signal hover:bg-lift hover:text-ink',
                )}
              >
                {note.text}
              </button>
            ))}
          {mine && (
            <button type="button" onClick={() => open('')} className="rounded-full bg-sunk px-3 py-1 text-[12.5px] font-medium text-ink-2 transition-colors hover:text-ink">
              + Another note
            </button>
          )}
        </div>
      )}
      <input
        ref={field}
        autoFocus
        aria-label="Note"
        value={text}
        placeholder={placeholder}
        maxLength={200}
        onChange={(e) => write(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Enter' || e.key === 'Escape') onDone()
        }}
        className="h-11 w-full rounded-sm bg-sunk px-3.5 text-[16px] text-signal placeholder:text-ink-3"
      />
      <div className="sc-scroll-x -mx-3 flex gap-1.5 overflow-x-auto px-3">
        {NOTE_IDEAS.map((idea) => (
          <Tool
            key={idea}
            label={idea}
            onClick={() => {
              write(idea)
              onDone()
            }}
          >
            {idea}
          </Tool>
        ))}
      </div>
    </div>
  )
}

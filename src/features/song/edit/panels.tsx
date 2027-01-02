import { ArrowLeft, ArrowRight, CopyPlus, Hand, ListPlus, Rows3, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Note } from 'tonal'
import { cx, IconButton } from '@/design/primitives'
import { engine } from '@/features/audio/engine'
import { useTransport } from '@/features/audio/useBand'
import { guessKey } from '@/features/music/chords'
import { pickup, type Score, type ScoreLine } from '@/features/music/score'
import { parseKey, transposeKey } from '@/features/music/transpose'
import type { Picked } from '@/features/score/types'
import {
  addSection, duplicateSection, moveSection, nextLabel, placeLine, removeSection, renameSection, sectionsFromWords, setCue, setKey, setNote,
  setRepeat, setWords, unfoldSection, wordsOfSection, type SongDoc,
} from '../doc'
import { NoteField, Tool } from './ChordPad'
import { Piano } from './Piano'

type Pick = (picked: Picked | null) => void
type Change = (how: (doc: SongDoc) => SongDoc, tag?: string) => void

const KINDS = ['Intro', 'Verse', 'Pre-chorus', 'Chorus', 'Bridge', 'Solo', 'Break', 'Outro']

export function PanelHead({ children, onClose, closeLabel = 'Done', beside }: { children: React.ReactNode; onClose: () => void; closeLabel?: string; /** Next to the way out. */ beside?: React.ReactNode }) {
  return (
    <div className="flex h-8 items-center gap-2">
      <span className="sc-label min-w-0 flex-1 truncate">{children}</span>
      {beside}
      <IconButton size="sm" aria-label={closeLabel} onClick={onClose}>
        <X size={15} strokeWidth={2.25} />
      </IconButton>
    </div>
  )
}

const FIELD = 'h-10 min-w-0 rounded-full bg-sunk px-4 text-[16px] placeholder:text-ink-3'
/** Typing in a panel is not a shortcut for the page. */
const quiet = (e: React.KeyboardEvent<HTMLInputElement>) => {
  e.stopPropagation()
  if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur()
}

export function SectionPanel({ doc, score, id, pick, change }: { doc: SongDoc; score: Score; id: string; pick: Pick; change: Change }) {
  const index = doc.sections.findIndex((s) => s.id === id)
  const section = doc.sections[index]
  const [label, setLabel] = useState(section?.label ?? '')
  const [noting, setNoting] = useState(false)
  useEffect(() => {
    setLabel(section?.label ?? '')
    setNoting(false)
  }, [id, section?.label])
  if (!section) return null
  const notes = score.sections[index]?.notes ?? []
  const firstLine = score.lines.findIndex((l) => l.owner === id)

  return (
    <div className="flex flex-col gap-2.5">
      <PanelHead onClose={() => pick(null)}>Section</PanelHead>
      {noting ? (
        <NoteField
          notes={notes}
          onChange={(text, cue) => change((d) => setNote(d, { at: id }, text, cue), `note ${id}`)}
          onDone={() => setNoting(false)}
        />
      ) : (
        <>
          <div className="flex gap-2">
            <input
              aria-label="Name of the section"
              value={label}
              maxLength={60}
              onChange={(e) => {
                setLabel(e.target.value)
                // Without a name it keeps the old one until there is a new one.
                if (e.target.value.trim()) change((d) => renameSection(d, id, e.target.value.trimStart()), `name ${id}`)
              }}
              onBlur={() => setLabel(section.label)}
              onKeyDown={quiet}
              className={cx(FIELD, 'flex-1 font-medium')}
            />
            <Times value={section.repeat} onChange={(repeat) => change((d) => setRepeat(d, id, repeat), `times ${id}`)} />
          </div>
          <input
            aria-label="How to play it"
            placeholder="How to play it, e.g. Drums out"
            value={section.cue ?? ''}
            maxLength={200}
            onChange={(e) => change((d) => setCue(d, id, e.target.value), `cue ${id}`)}
            onKeyDown={quiet}
            className={FIELD}
          />
        </>
      )}
      <div className="sc-scroll-x -mx-3 flex gap-1.5 overflow-x-auto px-3">
        <Tool
          label="Duplicate"
          onClick={() => {
            const next = duplicateSection(doc, id)
            change(() => next.doc)
            pick({ kind: 'section', section: next.id })
          }}
        >
          <CopyPlus size={14} /> Duplicate
        </Tool>
        <Tool label="Add a section after" onClick={() => pick({ kind: 'add', after: id })}>
          <ListPlus size={15} /> Add after
        </Tool>
        <Tool label="Move earlier" disabled={index === 0} onClick={() => change((d) => moveSection(d, id, index - 1))}>
          <ArrowLeft size={14} /> Earlier
        </Tool>
        <Tool label="Move later" disabled={index === doc.sections.length - 1} onClick={() => change((d) => moveSection(d, id, index + 1))}>
          Later <ArrowRight size={14} />
        </Tool>
        {firstLine >= 0 && (
          <Tool label="Tap the words in" onClick={() => pick({ kind: 'tapping', from: firstLine })}>
            <Hand size={14} /> Tap words in
          </Tool>
        )}
        <Tool label="Note on this section" active={noting || notes.length > 0} onClick={() => setNoting((n) => !n)}>
          Note
        </Tool>
        {section.repeat > 1 && (
          <Tool label="Write out every time through" onClick={() => change((d) => unfoldSection(d, id))}>
            <Rows3 size={14} /> Write out ×{section.repeat}
          </Tool>
        )}
        <Tool
          label="Delete this section"
          onClick={() => {
            change((d) => removeSection(d, id))
            pick(null)
          }}
        >
          <Trash2 size={14} /> Delete
        </Tool>
      </div>
    </div>
  )
}

function Times({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const arrow = 'flex w-9 items-center justify-center text-[17px] text-ink-3 transition-colors hover:text-ink disabled:opacity-25'
  return (
    <div role="group" aria-label="Times played" className="flex h-10 shrink-0 items-stretch rounded-full bg-sunk">
      <button type="button" aria-label="Once less" disabled={value <= 1} onClick={() => onChange(value - 1)} className={arrow}>
        −
      </button>
      <span className="sc-num flex min-w-7 items-center justify-center text-[16px] font-semibold">×{value}</span>
      <button type="button" aria-label="Once more" disabled={value >= 99} onClick={() => onChange(value + 1)} className={arrow}>
        +
      </button>
    </div>
  )
}

export function AddPanel({ doc, after, pick, change }: { doc: SongDoc; after: string | null; pick: Pick; change: Change }) {
  const before = doc.sections.find((s) => s.id === after)
  const add = (label: string) => {
    const next = addSection(doc, label, after)
    change(() => next.doc)
    const made = next.doc.sections.find((s) => s.id === next.id)!
    pick(
      made.bars.every((bar) => !bar.chords.length && !bar.simile)
        ? { kind: 'bars', section: next.id, from: 0, to: 0, beat: 0 }
        : { kind: 'section', section: next.id },
    )
  }
  return (
    <div className="flex flex-col gap-2.5">
      <PanelHead onClose={() => pick(null)}>{before ? <>What comes after <b className="font-medium text-ink">{before.label}</b>?</> : 'What does the song begin with?'}</PanelHead>
      <div className="flex flex-wrap gap-1.5">
        {!doc.sections.length && doc.lyrics.trim() && (
          <Tool
            label="Make the sections from the words"
            active
            onClick={() => {
              change(sectionsFromWords)
              pick(null)
            }}
          >
            Everything the words have
          </Tool>
        )}
        {KINDS.map((kind) => (
          <Tool key={kind} label={`Add ${nextLabel(doc, kind)}`} onClick={() => add(kind)}>
            {nextLabel(doc, kind)}
          </Tool>
        ))}
      </div>
      <p className="m-0 text-[12.5px] text-ink-3">One like another part of the song starts with the same chords.</p>
    </div>
  )
}

export function KeyPanel({ doc, pick, change, hear }: { doc: SongDoc; pick: Pick; change: Change; hear: (symbol: string) => void }) {
  const [along, setAlong] = useState(true)
  const now = parseKey(doc.key ?? undefined)
  const minor = now?.minor ?? false
  const guess = guessKey(doc.sections.flatMap((s) => s.bars.flatMap((bar) => bar.chords.map((c) => c.symbol))))
  const set = (tonic: string, isMinor: boolean, chordsToo: boolean) => {
    // By the name that everybody uses for it: Eb, never D#.
    const key = transposeKey(tonic + (isMinor ? 'm' : ''), 0)!
    change((d) => setKey(d, key, chordsToo))
    hear(key)
  }
  const chosen = now ? (Note.chroma(now.tonic) ?? null) : null

  return (
    <div className="flex flex-col gap-2.5">
      <PanelHead onClose={() => pick(null)}>
        Key for the whole band{doc.key && <>: <b className="font-medium text-ink">{doc.key}</b></>}
      </PanelHead>
      <Piano songKey={doc.key} chosen={chosen} label="Key" onNote={(tonic) => set(tonic, minor, along)} />
      <div className="flex flex-wrap items-center gap-1.5">
        <Tool label="Major" active={now !== null && !minor} onClick={() => now && set(now.tonic, false, false)}>
          Major
        </Tool>
        <Tool label="Minor" active={minor} onClick={() => now && set(now.tonic, true, false)}>
          Minor
        </Tool>
        <span className="mx-1 text-ink-3/50">·</span>
        <Tool label="Chords move along" active={along} onClick={() => setAlong(true)}>
          Chords move along
        </Tool>
        <Tool label="Only the name was wrong" active={!along} onClick={() => setAlong(false)}>
          Only the name was wrong
        </Tool>
      </div>
      {/* A key that the band chose is not up for discussion. */}
      {guess && !doc.key && (
        <button type="button" onClick={() => change((d) => setKey(d, guess, false))} className="self-start text-left text-[13px] text-signal hover:underline">
          The chords look like {guess}. Call it that?
        </button>
      )}
    </div>
  )
}

/** Where a line begins, said the way a band counts. */
function spot(line: ScoreLine, score: Score): string {
  const section = score.sections.findLast((s) => s.beats > 0 && s.from <= line.from + pickup(score.perBar)) ?? score.sections[0]!
  const into = line.from - section.from
  if (into < 0) return `${-into === 1 ? 'a beat' : `${-into} beats`} before ${section.label}`
  const bar = Math.floor(into / score.perBar)
  const pass = section.repeat > 1 ? `, time ${Math.floor(bar / section.bars.length) + 1}` : ''
  return `${section.label}${pass}, bar ${(bar % section.bars.length) + 1}, beat ${into - bar * score.perBar + 1}`
}

export function LinePanel({ score, section, line: index, pick, change }: { score: Score; section: string; line: number; pick: Pick; change: Change }) {
  const line = score.lines.find((l) => l.owner === section && l.index === index)
  const owner = score.sections.find((s) => s.id === section)
  if (!line || !owner) return null
  const place = (beat: number | null) => change((d) => placeLine(d, section, index, beat), `place ${line.id}`)
  const nudge = (by: number) => place(line.from - owner.from + by)
  const rewrite = (text: string) =>
    change((d) => {
      let at = -1
      const lines = wordsOfSection(d, section).split('\n').map((l) => (l.trim() && ++at === index ? text : l))
      return text.trim() ? setWords(d, section, lines.join('\n')) : d
    }, `line ${line.id}`)

  return (
    <div className="flex flex-col gap-2.5">
      <PanelHead onClose={() => pick(null)}>
        {line.exact ? 'Begins at ' : 'Probably begins at '}
        <b className="font-medium text-ink">{spot(line, score)}</b>
      </PanelHead>
      <LineText key={line.id} text={line.text} onChange={rewrite} />
      <div className="sc-scroll-x -mx-3 flex gap-1.5 overflow-x-auto px-3">
        <Tool label="A bar earlier" onClick={() => nudge(-score.perBar)}>
          − bar
        </Tool>
        <Tool label="A beat earlier" onClick={() => nudge(-1)}>
          − beat
        </Tool>
        <Tool label="A beat later" onClick={() => nudge(1)}>
          + beat
        </Tool>
        <Tool label="A bar later" onClick={() => nudge(score.perBar)}>
          + bar
        </Tool>
        <Tool label="Tap in from this line on" onClick={() => pick({ kind: 'tapping', from: score.lines.indexOf(line) })}>
          <Hand size={14} /> Tap in from here
        </Tool>
        {line.exact && (
          <Tool label="Let the app work it out" onClick={() => place(null)}>
            Work it out
          </Tool>
        )}
      </div>
    </div>
  )
}

function LineText({ text, onChange }: { text: string; onChange: (text: string) => void }) {
  const [typed, setTyped] = useState(text)
  return (
    <input
      aria-label="Words of this line"
      value={typed}
      onChange={(e) => {
        setTyped(e.target.value)
        onChange(e.target.value)
      }}
      onKeyDown={quiet}
      className={cx(FIELD, 'font-medium')}
    />
  )
}

/** Fingers are a little late, and never by much. */
const LATE_S = 0.08

/**
 * Singing the words onto the chart: the band plays, and every tap is the start
 * of the next line. Quicker than any dragging, and right for how this band
 * plays it.
 */
export function TapPanel({ score, from, pick, change }: { score: Score; from: number; pick: Pick; change: Change }) {
  const { playing, position } = useTransport()
  // The lines as they were: they move on screen, but not in here.
  const [lines] = useState(() => score.lines.slice(from))
  const [starts] = useState(() => new Map(score.sections.map((s) => [s.id, s.from])))
  const [tapped, setTapped] = useState<number[]>([])
  const at = tapped.length
  const next = lines[at]
  const begun = useRef(false)

  const begin = () => {
    begun.current = true
    engine.stop()
    // A bar of run-up, so that the first line does not come out of nowhere.
    engine.seek(Math.max(0, Math.floor(lines[0]!.from / score.perBar) * score.perBar - score.perBar))
    setTapped([])
    void engine.start()
  }

  const finish = (beats: number[]) => {
    engine.stop()
    if (beats.length) {
      change((doc) => beats.reduce((d, beat, i) => placeLine(d, lines[i]!.owner, lines[i]!.index, beat - starts.get(lines[i]!.owner)!), doc))
    }
    pick(null)
  }

  const tap = () => {
    if (!playing) return begin()
    const beat = engine.beat
    if (beat === null || !position) return
    const beats = [...tapped, Math.max(0, Math.round((beat - LATE_S / position.spb) * 2) / 2)]
    setTapped(beats)
    if (beats.length === lines.length) finish(beats)
  }

  const latest = useRef(tap)
  latest.current = tap
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== ' ' && e.key !== 'Enter') return
      e.preventDefault()
      e.stopPropagation()
      if (!e.repeat) latest.current()
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [])

  // The song came to its end.
  useEffect(() => {
    if (begun.current && !playing && tapped.length) finish(tapped)
  }, [playing])

  if (!next) return null
  const counting = playing && position?.isCountIn
  return (
    <div className="flex flex-col gap-2.5">
      <PanelHead closeLabel="Forget these taps" onClose={() => finish([])}>
        Tap as each line begins {playing && <span className="text-ink">· {at + 1} of {lines.length}</span>}
      </PanelHead>
      <button
        type="button"
        // On the way down: a finger takes a tenth of a second to come up again.
        onPointerDown={(e) => {
          e.preventDefault()
          tap()
        }}
        className={cx(
          'flex min-h-28 touch-manipulation flex-col items-center justify-center gap-1.5 rounded-lg px-5 py-4 text-center transition-colors active:bg-ink active:text-bg',
          playing ? 'bg-accent-soft' : 'bg-accent text-on-accent',
        )}
      >
        <span className="text-[13px] opacity-65">{!playing ? 'Tap to start the band' : counting ? 'count in' : (lines[at - 1]?.text ?? 'wait for it')}</span>
        <span className="sc-tight text-[22px] leading-tight font-medium text-balance">{next.text}</span>
      </button>
      {tapped.length > 0 && (
        <div className="flex gap-1.5">
          <Tool label="Keep what is tapped" active onClick={() => finish(tapped)}>
            Keep these {tapped.length}
          </Tool>
          <Tool label="Start over" onClick={begin}>
            Start over
          </Tool>
        </div>
      )}
    </div>
  )
}

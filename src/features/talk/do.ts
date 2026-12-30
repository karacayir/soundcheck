import { Note } from 'tonal'
import { STYLE_IDS } from '../audio/grooves'
import { beatsPerBar } from '../music/chart'
import type { ChartBar } from '../music/chart-schema'
import { reduce } from '../music/chart-doc'
import { readChord } from '../music/chords'
import { accidentalFor, mod12, parseKey, transposeChord } from '../music/transpose'
import { sungLines } from '../music/words'
import {
  addSection, copyBars, deleteBars, duplicateSection, insertBars, moveSection, readBars, removeSection, renameSection, setCue, setMeter,
  setNote, setRepeat, setWords, transposeDoc, unfoldSection, wordsOfSection, writeBars, type SongDoc,
} from '../song/doc'
import { barsOf } from './sheet'

/** Carries out what the model asks for. Every one of these is a change like those made by hand, so it is marked, and can be undone. */

export interface Call {
  name: string
  arguments: Record<string, unknown>
}
/** The song after it, and what to tell the model. */
export interface Done {
  doc: SongDoc
  said: string
}
/** What the model has to hear when it asks for something that does not work. */
class Impossible extends Error {}

type Args = Record<string, unknown>
const textIn = (args: Args, name: string): string | undefined => (typeof args[name] === 'string' ? (args[name] as string) : undefined)
const numberIn = (args: Args, name: string): number | undefined => {
  const n = typeof args[name] === 'string' ? Number(args[name]) : args[name]
  return typeof n === 'number' && Number.isFinite(n) ? Math.round(n) : undefined
}
const listIn = (args: Args, name: string): string[] => (Array.isArray(args[name]) ? (args[name] as unknown[]).map(String) : typeof args[name] === 'string' ? [args[name] as string] : [])

/** By its id, or by its name when that says which one it is. */
function find(doc: SongDoc, asked: string | undefined) {
  const wanted = (asked ?? '').replace(/^\[|\]$/g, '').trim()
  const named = doc.sections.filter((s) => s.label.toLowerCase() === wanted.toLowerCase())
  const found = doc.sections.find((s) => s.id === wanted) ?? (named.length === 1 ? named[0] : undefined)
  if (!found) throw new Impossible(`There is no section "${wanted}". There are: ${doc.sections.map((s) => s.id).join(', ')}.`)
  return found
}

/** Bars as they are written in the sheet: a question mark is an empty one, and a dot holds on to the chord before. */
function read(doc: SongDoc, typed: string): ChartBar[] {
  const [top, bottom] = doc.meter.split('/').map(Number) as [number, number]
  return typed.split('|').map((cell) => cell.trim()).filter(Boolean).map((cell) => {
    if (cell === '?') return { chords: [] }
    const slots = cell.split(/\s+/)
    const got = readBars(slots.filter((slot) => slot !== '.').join(' '), doc.meter)
    if ('problem' in got) throw new Impossible(`"${got.problem}" is no chord.`)
    const [bar] = got.bars
    if (!bar) throw new Impossible(`"${cell}" is no bar.`)
    if (!slots.includes('.')) return bar
    const at = slots.flatMap((slot, i) => (slot === '.' ? [] : [reduce(i * top, slots.length * bottom)]))
    return { chords: bar.chords.map((chord, i) => ({ ...chord, at: at[i]! })) }
  })
}

/** Where something lands that comes after this section. */
function placeAfter(doc: SongDoc, after: string | undefined, moving?: string): number {
  if (!after || after === 'start') return 0
  const others = doc.sections.filter((s) => s.id !== moving)
  if (after === 'end') return others.length
  const { id } = find(doc, after)
  return others.findIndex((s) => s.id === id) + 1
}

const withBars = (doc: SongDoc, id: string, bars: ChartBar[]): SongDoc => {
  const count = doc.sections.find((s) => s.id === id)!.bars.length
  if (!bars.length) throw new Impossible('A section has at least one bar. Use remove_sections to take it out.')
  const longer = writeBars(doc, id, 0, bars)
  return bars.length < count ? deleteBars(longer, { section: id, from: bars.length, to: count - 1 }) : longer
}

function describe(doc: SongDoc, id: string): string {
  const s = doc.sections.find((section) => section.id === id)!
  const lines = sungLines(wordsOfSection(doc, id)).length
  return `[${s.id}] ${s.label}: ${barsOf(doc, id)}${s.repeat > 1 ? ` ×${s.repeat}` : ''}${lines ? `, ${lines} lines of words` : ''}`
}
const order = (doc: SongDoc) => `The order is now ${doc.sections.map((s) => s.id).join(', ')}.`

const DO: Record<string, (doc: SongDoc, args: Args) => Done> = {
  set_song(doc, args) {
    let next = doc
    const set = (patch: Partial<SongDoc>) => (next = { ...next, ...patch })
    const [title, artist, meter, key, feel, groove, length, notes] = ['title', 'artist', 'meter', 'key', 'feel', 'groove', 'length', 'notes'].map((name) => textIn(args, name))
    const [tempo, countIn] = [numberIn(args, 'tempo'), numberIn(args, 'count_in')]
    if (title?.trim()) set({ title: title.trim() })
    if (artist !== undefined) set({ artist: artist.trim() })
    if (tempo !== undefined) {
      if (tempo < 30 || tempo > 300) throw new Impossible('The tempo has to be between 30 and 300.')
      set({ tempo })
    }
    if (meter) {
      if (!/^\d{1,2}\/(2|4|8|16)$/.test(meter)) throw new Impossible(`"${meter}" is no metre.`)
      next = setMeter(next, meter)
    }
    if (key) {
      if (!parseKey(key)) throw new Impossible(`"${key}" is no key.`)
      set({ key })
    }
    if (feel) set({ feel })
    if (groove) {
      if (!(STYLE_IDS as readonly string[]).includes(groove)) throw new Impossible(`There is no groove "${groove}".`)
      set({ style: groove })
    }
    if (countIn !== undefined) set({ countIn: Math.min(2, Math.max(0, countIn)) })
    if (length) {
      const [, minutes, seconds] = length.match(/^(\d{1,2}):(\d{2})$/) ?? []
      if (!seconds) throw new Impossible('A length looks like 3:45.')
      set({ seconds: Number(minutes) * 60 + Number(seconds) })
    }
    if (notes !== undefined) set({ notes })
    return { doc: next, said: 'Done.' }
  },

  transpose(doc, args) {
    const to = parseKey(textIn(args, 'to_key'))
    const from = parseKey(doc.key ?? undefined)
    let by = numberIn(args, 'semitones')
    if (to) {
      if (!from) throw new Impossible('The key of the song is not known, so say how many semitones.')
      by = mod12(Note.chroma(to.tonic)! - Note.chroma(from.tonic)!)
      // The shorter way round.
      if (by > 6) by -= 12
    }
    if (by === undefined) throw new Impossible('Say to which key, or how many semitones.')
    const ids = listIn(args, 'sections').map((id) => find(doc, id).id)
    if (!ids.length) {
      const next = transposeDoc(doc, by)
      return { doc: next, said: `The song is in ${next.key ?? 'another key'} now.` }
    }
    const accidental = accidentalFor(doc.key ?? undefined, by)
    const sections = doc.sections.map((s) => (!ids.includes(s.id) ? s : { ...s, bars: s.bars.map((bar) => ({ ...bar, chords: bar.chords.map((chord) => ({ ...chord, symbol: transposeChord(chord.symbol, by!, accidental) })) })) }))
    const next = { ...doc, sections }
    return { doc: next, said: ids.map((id) => describe(next, id)).join('\n') }
  },

  change_section(doc, args) {
    const { id } = find(doc, textIn(args, 'section'))
    let next = doc
    const [label, chords, words, note] = ['label', 'chords', 'words', 'note'].map((name) => textIn(args, name))
    const repeat = numberIn(args, 'repeat')
    if (chords !== undefined && chords.trim()) next = withBars(next, id, read(doc, chords))
    if (repeat !== undefined) next = setRepeat(next, id, repeat)
    if (words !== undefined) next = setWords(next, id, words)
    if (note !== undefined) next = setCue(next, id, note)
    if (label?.trim()) next = renameSection(next, id, label.trim())
    return { doc: next, said: describe(next, id) }
  },

  add_section(doc, args) {
    const label = textIn(args, 'label')?.trim()
    if (!label) throw new Impossible('It needs a name.')
    const bars = read(doc, textIn(args, 'chords') ?? '')
    const at = placeAfter(doc, textIn(args, 'after'))
    const added = addSection(doc, label, null)
    let next = moveSection(added.doc, added.id, at)
    if (bars.length) next = withBars(next, added.id, bars)
    const repeat = numberIn(args, 'repeat')
    next = setRepeat(next, added.id, repeat ?? (bars.length ? 1 : (next.sections.find((s) => s.id === added.id)?.repeat ?? 1)))
    const words = textIn(args, 'words')
    if (words?.trim()) next = setWords(next, added.id, words)
    const note = textIn(args, 'note')
    if (note?.trim()) next = setCue(next, added.id, note)
    return { doc: next, said: `${describe(next, added.id)}\n${order(next)}` }
  },

  copy_section(doc, args) {
    const { id } = find(doc, textIn(args, 'section'))
    const copied = duplicateSection(doc, id)
    let next = moveSection(copied.doc, copied.id, placeAfter(copied.doc, textIn(args, 'after'), copied.id))
    if (args['without_words'] === true) next = setWords(next, copied.id, '')
    const label = textIn(args, 'label')?.trim()
    if (label) next = renameSection(next, copied.id, label)
    return { doc: next, said: `${describe(next, copied.id)}\n${order(next)}` }
  },

  move_section(doc, args) {
    const { id } = find(doc, textIn(args, 'section'))
    const next = moveSection(doc, id, placeAfter(doc, textIn(args, 'after'), id))
    return { doc: next, said: order(next) }
  },

  remove_sections(doc, args) {
    const ids = listIn(args, 'sections').map((id) => find(doc, id).id)
    const next = ids.reduce((d, id) => removeSection(d, id), doc)
    return { doc: next, said: next.sections.length ? order(next) : 'There are no sections left.' }
  },

  split_section(doc, args) {
    const { id, bars, repeat } = find(doc, textIn(args, 'section'))
    const whole = repeat > 1 ? unfoldSection(doc, id) : doc
    const at = (numberIn(args, 'bar') ?? 0) - 1
    if (at < 1 || at >= bars.length * repeat) throw new Impossible(`It has ${bars.length * repeat} bars, so the second part can begin with bar 2 to ${bars.length * repeat}.`)
    const perBar = beatsPerBar(doc.meter)
    const lines = sungLines(wordsOfSection(whole, id))
    const timing = whole.timing[id]
    // Nobody said when they are sung: then they are spread over it.
    const beatOf = (i: number) => (timing?.length === lines.length ? timing[i] : null) ?? (i / lines.length) * bars.length * repeat * perBar
    const early = lines.filter((_, i) => beatOf(i) < at * perBar - perBar / 2).length
    const copy = duplicateSection(whole, id)
    const last = bars.length * repeat - 1
    let next = deleteBars(deleteBars(copy.doc, { section: copy.id, from: 0, to: at - 1 }), { section: id, from: at, to: last })
    if (lines.length) {
      next = setWords(setWords(next, id, lines.slice(0, early).join('\n')), copy.id, lines.slice(early).join('\n'))
      if (timing?.length === lines.length) {
        const later = timing.slice(early).map((beat) => (beat === null ? null : beat - at * perBar))
        next = { ...next, timing: { ...next.timing, ...(early ? { [id]: timing.slice(0, early) } : {}), ...(later.length ? { [copy.id]: later } : {}) } }
      }
    }
    next = renameSection(setCue(next, copy.id, ''), copy.id, textIn(args, 'label')?.trim() || 'Part')
    return { doc: next, said: `${describe(next, id)}\n${describe(next, copy.id)}` }
  },

  join_sections(doc, args) {
    const sections = listIn(args, 'sections').map((id) => find(doc, id))
    const places = sections.map((s) => doc.sections.indexOf(s))
    if (sections.length < 2 || places.some((place, i) => i > 0 && place !== places[i - 1]! + 1)) throw new Impossible('They have to follow each other, in the order they are in.')
    const perBar = beatsPerBar(doc.meter)
    const [first, ...rest] = sections.map((s) => s.id)
    let next = sections.reduce((d, s) => (s.repeat > 1 ? unfoldSection(d, s.id) : d), doc)
    for (const id of rest) {
      const [before, bars] = [next.sections.find((s) => s.id === first)!.bars.length, next.sections.find((s) => s.id === id)!.bars.length]
      const [mine, theirs] = [sungLines(wordsOfSection(next, first!)), sungLines(wordsOfSection(next, id))]
      const [when, then] = [next.timing[first!], next.timing[id]]
      const timing = [...mine.map((_, i) => (when?.length === mine.length ? when[i]! : null)), ...theirs.map((_, i) => (then?.length === theirs.length && then[i] !== null ? then[i]! + before * perBar : null))]
      const added = copyBars(next, { section: id, from: 0, to: bars - 1 })
      const notes = next.cues.filter((cue) => cue.at === id).map((cue) => ({ ...cue, at: first!, bar: (cue.bar ?? 0) + before }))
      next = insertBars(removeSection(next, id), first!, before, added)
      next = { ...next, cues: [...next.cues, ...notes] }
      if (theirs.length) next = setWords(next, first!, [...mine, ...theirs].join('\n'))
      if (timing.some((beat) => beat !== null)) next = { ...next, timing: { ...next.timing, [first!]: timing } }
    }
    const label = textIn(args, 'label')?.trim()
    if (label) next = renameSection(next, first!, label)
    return { doc: next, said: describe(next, first!) }
  },

  change_bars(doc, args) {
    const { id, bars } = find(doc, textIn(args, 'section'))
    const [from, to] = [(numberIn(args, 'from') ?? 0) - 1, (numberIn(args, 'to') ?? numberIn(args, 'from') ?? 0) - 1]
    if (from < 0 || to < from || to >= bars.length) throw new Impossible(`That section has bars 1 to ${bars.length}.`)
    const added = read(doc, textIn(args, 'chords') ?? '')
    if (!added.length && from === 0 && to === bars.length - 1) throw new Impossible('That is all of it. Use remove_sections.')
    const same = Math.min(added.length, to - from + 1)
    let next = same ? writeBars(doc, id, from, added.slice(0, same)) : doc
    if (added.length > same) next = insertBars(next, id, from + same, added.slice(same))
    else if (from + same <= to) next = deleteBars(next, { section: id, from: from + same, to })
    return { doc: next, said: describe(next, id) }
  },

  insert_bars(doc, args) {
    const { id, bars } = find(doc, textIn(args, 'section'))
    const at = (numberIn(args, 'before') ?? bars.length + 1) - 1
    const added = read(doc, textIn(args, 'chords') ?? '')
    if (at < 0 || at > bars.length || !added.length) throw new Impossible(`That section has bars 1 to ${bars.length}, and there have to be chords.`)
    const next = insertBars(doc, id, at, added)
    return { doc: next, said: describe(next, id) }
  },

  replace_chord(doc, args) {
    const [from, to] = [readChord(textIn(args, 'from') ?? ''), readChord(textIn(args, 'to') ?? '')]
    if (!from || !to) throw new Impossible('One of them is no chord.')
    const ids = listIn(args, 'sections').map((id) => find(doc, id).id)
    let times = 0
    const sections = doc.sections.map((s) =>
      ids.length && !ids.includes(s.id)
        ? s
        : { ...s, bars: s.bars.map((bar) => ({ ...bar, chords: bar.chords.map((chord) => (chord.symbol === from ? (times++, { ...chord, symbol: to }) : chord)) })) },
    )
    if (!times) throw new Impossible(`${from} is not played there.`)
    return { doc: { ...doc, sections }, said: `Changed ${times} times.` }
  },

  add_note(doc, args) {
    const { id, bars } = find(doc, textIn(args, 'section'))
    const bar = Math.min(bars.length, Math.max(1, numberIn(args, 'bar') ?? 1)) - 1
    return { doc: setNote(doc, { at: id, bar }, textIn(args, 'text') ?? ''), said: 'Done.' }
  },

  remove_notes(doc, args) {
    const { id } = find(doc, textIn(args, 'section'))
    const bar = numberIn(args, 'bar')
    const cues = doc.cues.filter((cue) => cue.at !== id || (bar !== undefined && (cue.bar ?? 0) !== bar - 1))
    if (cues.length < doc.cues.length) return { doc: { ...doc, cues }, said: 'Done.' }
    if (!doc.sections.find((s) => s.id === id)!.cue) throw new Impossible('There is no note there.')
    return { doc: setCue(doc, id, ''), said: 'Done.' }
  },
}

export const canDo = (name: string): boolean => name in DO

export function carryOut(doc: SongDoc, call: Call): Done | { problem: string } {
  try {
    return DO[call.name]!(doc, call.arguments)
  } catch (error) {
    if (error instanceof Impossible) return { problem: error.message }
    throw error
  }
}

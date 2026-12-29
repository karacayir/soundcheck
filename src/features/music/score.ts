import type { Song } from '@/content/types'
import { beatsPerBar, songToChart } from './chart'
import { isUndrawable, UNDRAWABLE } from './chart-doc'
import { parseLyrics, stripChords } from './lyrics'
import { accidentalFor, transposeChord } from './transpose'
import { placeStanzas, runsOnto, splitStanzas, sungLines, syllables, timeLines } from './words'

/**
 * A song the way it goes by: every bar, chord, line and word with the beat it
 * comes on. Both ways of reading a song, the playhead and the editor work from
 * this one description, so they can never disagree about where you are.
 *
 * Beats count from the start of the song with repeats played out, the same way
 * the transport counts them.
 */
export interface Score {
  sections: ScoreSection[]
  /** In the order they are sung. */
  lines: ScoreLine[]
  perBar: number
  /** Bars with repeats played out. */
  bars: number
}

export interface ScoreSection {
  id: string
  index: number
  label: string
  repeat: number
  bars: ScoreBar[]
  from: number
  /** How long it takes, repeats included. */
  beats: number
  cue: string | undefined
  notes: ScoreNote[]
  lines: ScoreLine[]
  /** What there is to read in the words view: lines, and the time nobody sings. */
  flow: Array<{ kind: 'line'; line: ScoreLine } | { kind: 'rest'; from: number; to: number }>
  /** Has words of its own, instead of the last ones running on. */
  ownWords: boolean
  /** Has notation that no screen can draw or change yet. */
  locked: boolean
}

export interface ScoreBar {
  index: number
  chords: Array<{ symbol: string; beat: number; beats: number }>
  /** Written as "the same again". */
  same: boolean
  notes: ScoreNote[]
}

/** A note for the band, with its place in `song.cues`. */
export interface ScoreNote {
  cue: number
  text: string
}

export interface ScoreLine {
  id: string
  /** The section whose words these are, and which line of them. */
  owner: string
  index: number
  text: string
  from: number
  to: number
  /** Somebody placed it. Otherwise it is worked out. */
  exact: boolean
  words: ScoreWord[]
  /** Chords that come after the last word. */
  after: ScoreChord[]
}

export interface ScoreWord {
  text: string
  at: number
  chord?: ScoreChord
}

export interface ScoreChord {
  symbol: string
  at: number
  section: string
  bar: number
}

/** How much of the time until the next line is sung, usually. */
const SUNG = 0.85

/** A line on the last beat of a bar leads into the next one, and is read there. */
export const pickup = (perBar: number) => Math.min(1, perBar / 4)

export function scoreOf(song: Song, keyOffset = 0): Score {
  const perBar = beatsPerBar(song.meter)
  const accidental = accidentalFor(song.key, keyOffset)
  const move = (symbol: string) => transposeChord(symbol, keyOffset, accidental)
  const stanzas = splitStanzas(song.lyrics ?? '')

  let from = 0
  const sections = songToChart(song).map((section, index): ScoreSection => {
    const beats = section.bars.length * section.repeat * perBar
    from += beats
    const source = song.structure[index]!
    const notes = song.cues.flatMap(({ at, bar, text }, cue) => (at === section.id ? [{ bar, cue, text }] : []))
    return {
      id: section.id,
      index,
      label: section.label,
      repeat: section.repeat,
      cue: section.cue,
      from: from - beats,
      beats,
      notes: notes.filter(({ bar }) => bar === undefined || bar >= section.bars.length),
      bars: section.bars.map((bar, i) => ({
        index: i,
        same: bar.same ?? false,
        chords: bar.chords.map((symbol, c) => ({
          symbol: move(symbol),
          beat: bar.at[c]! * perBar,
          beats: ((bar.at[c + 1] ?? 1) - bar.at[c]!) * perBar,
        })),
        notes: notes.filter((note) => note.bar === i),
      })),
      lines: [],
      flow: [],
      ownWords: false,
      locked: isUndrawable(source.exact ?? []) || (source.cue ?? '').includes(UNDRAWABLE),
    }
  })
  // Words that came before anybody wrote a chart are still there to be read.
  if (!sections.length) {
    stanzas.forEach(({ heading }, index) =>
      sections.push({
        id: `words-${index}`, index, label: heading ?? '', repeat: 1, bars: [], from: 0, beats: 0, cue: undefined,
        notes: [], lines: [], flow: [], ownWords: true, locked: false,
      }),
    )
  }

  const places = song.structure.length
    ? placeStanzas(sections.map((s) => s.label), stanzas.map((s) => s.heading)).map(({ at }) => at)
    : stanzas.map((_, i) => i)
  const texts = sections.map((_, i) => stanzas.filter((_, j) => places[j] === i).flatMap(({ text }) => sungLines(text)))
  const chords = chordsOf(sections)

  const lines = texts.flatMap((own, i) => {
    const section = sections[i]!
    if (!own.length) return []
    section.ownWords = true
    let end = section.from + section.beats
    for (let j = i + 1; j < sections.length && !texts[j]!.length && runsOnto(section.label, sections[j]!.label); j++) {
      end = sections[j]!.from + sections[j]!.beats
    }
    const kept = song.timing?.[section.id]
    // Somebody may have changed the words without knowing about the timing.
    const placed = kept?.length === own.length ? kept : []
    const starts = timeLines(own.map(stripChords), placed, end - section.from, perBar)
    return own.map((raw, index) => ({
      owner: section.id,
      index,
      raw,
      text: stripChords(raw).trim(),
      from: section.from + starts[index]!,
      exact: typeof placed[index] === 'number',
    }))
  })
  lines.sort((a, b) => a.from - b.from)

  const total = sections.reduce((sum, s) => sum + s.beats, 0)
  const gaps = lines.slice(1).map((line, i) => line.from - lines[i]!.from).sort((a, b) => a - b)
  const usual = gaps[Math.floor(gaps.length / 2)] ?? 2 * perBar
  const done = lines.map(({ raw, ...line }, i): ScoreLine => {
    const next = lines[i + 1]?.from ?? Math.max(total, line.from)
    const to = Math.min(next, line.from + Math.max(2 * perBar, 2 * usual))
    return { ...line, id: `${line.owner}:${line.index}`, to, ...wordsOf(raw, line.from, to, chords, move) }
  })

  const early = pickup(perBar)
  for (const line of done) {
    const owner = sections.find((s) => s.id === line.owner)!
    const inside = line.from >= owner.from - perBar && line.from < owner.from + Math.max(owner.beats, 1)
    const here = inside ? owner : (sections.findLast((s) => s.beats > 0 && s.from - early <= line.from) ?? owner)
    here.lines.push(line)
  }
  for (const section of sections) section.flow = flowOf(section, perBar)

  return { sections, lines: done, perBar, bars: total / perBar }
}

/** Every change of chord, with repeats played out. The same chord again is no change. */
function chordsOf(sections: ScoreSection[]): ScoreChord[] {
  const out: ScoreChord[] = []
  for (const section of sections) {
    const pass = section.beats / section.repeat
    const perBar = pass / Math.max(1, section.bars.length)
    for (let time = 0; time < section.repeat; time++) {
      for (const bar of section.bars) {
        for (const { symbol, beat } of bar.chords) {
          if (out.at(-1)?.symbol === symbol) continue
          out.push({ symbol, at: section.from + time * pass + bar.index * perBar + beat, section: section.id, bar: bar.index })
        }
      }
    }
  }
  return out
}

/** The words of a line, each with its beat, and the chords above the words they are played on. */
function wordsOf(
  raw: string, from: number, to: number, chords: ScoreChord[], move: (symbol: string) => string,
): Pick<ScoreLine, 'words' | 'after'> {
  const written = parseLyrics(raw)[0]?.lines[0]
  const words: ScoreWord[] = []
  const inline = new Map<number, string>()
  let trailing: string | undefined
  for (const chunk of written?.chunks ?? []) {
    const parts = chunk.text.split(/\s+/).filter(Boolean)
    if (chunk.chord !== undefined) {
      if (parts.length) inline.set(words.length, move(chunk.chord))
      else trailing = move(chunk.chord)
    }
    for (const text of parts) words.push({ text, at: from })
  }
  const weights = words.map((word) => syllables(word.text))
  const all = weights.reduce((a, b) => a + b, 0)
  let sung = 0
  words.forEach((word, i) => {
    word.at = from + (sung / Math.max(1, all)) * (to - from) * SUNG
    sung += weights[i]!
  })

  // Chords that somebody typed between the words know better than any clock.
  if (inline.size || trailing !== undefined) {
    const at = (symbol: string, when: number): ScoreChord => ({ symbol, at: when, section: '', bar: -1 })
    for (const [i, symbol] of inline) words[i]!.chord = at(symbol, words[i]!.at)
    return { words, after: trailing === undefined ? [] : [at(trailing, to)] }
  }

  const during = chords.filter((chord) => chord.at > from && chord.at < to)
  const sounding = chords.findLast((chord) => chord.at <= from)
  // One about to change under a pickup is not worth reading.
  if (sounding && !(sounding.at < from && during[0] && during[0].at - from <= 1)) during.unshift(sounding)
  const after: ScoreChord[] = []
  for (const chord of during) {
    const word = words.find((w) => w.at >= chord.at - 0.3 && !w.chord) ?? (chord === sounding ? words[0] : undefined)
    if (word) word.chord = chord
    else after.push(chord)
  }
  return { words, after }
}

function flowOf(section: ScoreSection, perBar: number): ScoreSection['flow'] {
  const flow: ScoreSection['flow'] = []
  let at = section.from
  const rest = (to: number) => {
    if (to - at >= 2 * perBar - 0.01 || (section.lines.length === 0 && to > at)) flow.push({ kind: 'rest', from: at, to })
  }
  for (const line of section.lines) {
    rest(line.from)
    flow.push({ kind: 'line', line })
    at = line.to
  }
  rest(section.from + section.beats)
  return flow
}

/* ------------------------------------------------------- where is a beat -- */

export interface Place {
  section: ScoreSection
  /** Which time through a repeated section, from 0. */
  pass: number
  bar: number
  /** Beats into the bar. */
  beat: number
}

export function placeAt(score: Score, beat: number): Place | null {
  const section = score.sections.findLast((s) => s.beats > 0 && s.from <= beat)
  if (!section || beat >= section.from + section.beats) return null
  const bar = Math.floor((beat - section.from) / score.perBar)
  return {
    section,
    pass: Math.floor(bar / section.bars.length),
    bar: bar % section.bars.length,
    beat: beat - section.from - bar * score.perBar,
  }
}

/** The beat a bar starts on. In a repeated section that is playing, the time through that is going on. */
export function beatOf(score: Score, sectionId: string, bar: number, now?: Place | null): number {
  const section = score.sections.find((s) => s.id === sectionId)
  if (!section) return 0
  const pass = now?.section.id === sectionId ? now.pass : 0
  return section.from + (pass * section.bars.length + bar) * score.perBar
}

/* ------------------------------------------------- words under the bars -- */

/** Part of a line, under the bars it is sung in. Columns count from 0, `until` is not included. */
/**
 * Whether the words of a section would stand in tall thin columns on a phone,
 * four bars to a row. Then two to a row are easier to read.
 */
export function isWordy(under: Under[][][]): boolean {
  const cells = under.flat(2)
  // Three lines under one bar there hold about this many letters.
  const tall = cells.filter(({ text, from, until }) => text.length / (until - from) > 27)
  return tall.length > 0 && tall.length * 2 >= cells.length
}

export interface Under {
  line: ScoreLine
  text: string
  from: number
  until: number
  /** The rest of a line that began in the row above. */
  continued: boolean
}

/**
 * The words below each row of bars, for every time through: `rows[row][pass]`.
 * As in a hymnal, a repeated section is written once with all its verses below.
 */
export function wordsUnder(section: ScoreSection, perBar: number, columns = 4): Under[][][] {
  const length = section.bars.length
  if (!length) return []
  const all = length * section.repeat
  const early = pickup(perBar)
  const barOf = (beat: number) => Math.min(all - 1, Math.max(0, Math.floor((beat - section.from + early) / perBar)))
  const rows: Under[][][] = Array.from({ length: Math.ceil(length / columns) }, () =>
    Array.from({ length: section.repeat }, () => []),
  )
  const starts = section.lines.map((line) => barOf(line.from))

  section.lines.forEach((line, i) => {
    const next = starts.slice(i + 1).find((bar) => bar > starts[i]!) ?? all
    const end = Math.max(starts[i]! + 1, Math.min(next, Math.ceil((line.to - section.from) / perBar - 0.01)))
    const parts: Array<{ bar: number; until: number; words: string[] }> = []
    for (let bar = starts[i]!; bar < end; ) {
      const column = (bar % length) % columns
      const until = Math.min(end, bar + columns - column, bar + length - (bar % length))
      parts.push({ bar, until, words: [] })
      bar = until
    }
    for (const word of line.words) {
      const bar = Math.max(starts[i]!, barOf(word.at))
      ;(parts.findLast((part) => part.bar <= bar) ?? parts[0]!).words.push(word.text)
    }
    // Nobody wants to look for a single word in the next row.
    for (let p = parts.length - 1; p > 0; p--) {
      if (parts[p]!.words.length < 2) parts[p - 1]!.words.push(...parts.splice(p, 1)[0]!.words)
    }
    parts.forEach(({ bar, until, words }, p) => {
      const inPass = bar % length
      const column = inPass % columns
      rows[Math.floor(inPass / columns)]![Math.floor(bar / length)]!.push({
        line, text: words.join(' '), from: column, until: column + until - bar, continued: p > 0,
      })
    })
  })
  return rows
}

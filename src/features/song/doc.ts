import { clock, type SongRow } from '@/content/from-database'
import type { Cue, Song } from '@/content/types'
import { beatsPerBar, isCompound } from '@/features/music/chart'
import { barsFromString, chartFromSong, reduce, songPartsFromChart } from '@/features/music/chart-doc'
import type { ChartBar, ChartDoc, ChartSectionDoc, Frac, Timing } from '@/features/music/chart-schema'
import { accidentalFor, parseKey, transposeChord, transposeKey } from '@/features/music/transpose'
import { readChord } from '@/features/music/chords'
import { readSongText, wordsOfParts } from '@/features/music/song-text'
import { joinStanzas, placeStanzas, splitStanzas, sungLines, tidy, type Stanza } from '@/features/music/words'
import { Note } from 'tonal'

/**
 * A song while somebody changes it. Every change is a function from one
 * document to the next, which is what makes undo, and hearing it right away,
 * come for free. Chords, notes and words belong together: whatever moves bars
 * takes along what is written on them.
 */
export interface SongDoc {
  title: string
  artist: string
  key: string | null
  meter: string
  tempo: number | null
  feel: string
  style: string
  countIn: number
  seconds: number | null
  notes: string
  transitionIn: string
  transitionOut: string
  sections: ChartSectionDoc[]
  cues: Cue[]
  timing: Timing
  lyrics: string
}

/* --------------------------------------------------- database and screen -- */

export function docFromRow(row: SongRow, lyrics: string): SongDoc {
  const chart = row.chart as unknown as ChartDoc
  return {
    title: row.title,
    artist: row.artist ?? '',
    key: row.key,
    meter: row.meter,
    tempo: row.tempo,
    feel: row.feel,
    style: row.style,
    countIn: row.count_in,
    seconds: row.duration_seconds,
    notes: row.notes ?? '',
    transitionIn: row.transition_in ?? '',
    transitionOut: row.transition_out ?? '',
    sections: chart.sections,
    cues: chart.cues,
    timing: chart.timing ?? {},
    lyrics,
  }
}

const orNull = (text: string) => text.trim() || null

function chartOf(doc: SongDoc): ChartDoc {
  const timing = Object.fromEntries(Object.entries(doc.timing).filter(([, beats]) => beats.some((beat) => beat !== null)))
  return { schema: 1, sections: doc.sections, cues: doc.cues, ...(Object.keys(timing).length ? { timing } : {}) }
}

/** The document as database columns. */
export function rowFromDoc(doc: SongDoc) {
  return {
    title: doc.title.trim(),
    artist: orNull(doc.artist),
    key: orNull(doc.key ?? ''),
    meter: doc.meter,
    tempo: doc.tempo,
    feel: doc.feel,
    style: doc.style,
    count_in: doc.countIn,
    duration_seconds: doc.seconds,
    notes: orNull(doc.notes),
    transition_in: orNull(doc.transitionIn),
    transition_out: orNull(doc.transitionOut),
    chart: chartOf(doc),
  }
}

/** The document as the screens and the band read it. */
export function songFromDoc(doc: SongDoc, song: Song): Song {
  const { timing: _timing, ...kept } = song
  return {
    ...kept,
    title: doc.title,
    artist: doc.artist || undefined,
    key: doc.key ?? undefined,
    meter: doc.meter,
    tempo: doc.tempo ?? undefined,
    feel: doc.feel as Song['feel'],
    style: doc.style as Song['style'],
    countIn: doc.countIn,
    duration: clock(doc.seconds) ?? undefined,
    notes: doc.notes || undefined,
    transitions: { in: doc.transitionIn || undefined, out: doc.transitionOut || undefined },
    lyrics: doc.lyrics || undefined,
    ...songPartsFromChart(chartOf(doc), doc.meter),
  }
}

/** The other way round, for reading what is on screen. Editing starts from the database, which knows it better. */
export function docFromSong(song: Song): SongDoc {
  const { sections, cues, timing = {} } = chartFromSong(song)
  const [minutes, seconds] = song.duration?.split(':').map(Number) ?? []
  return {
    title: song.title,
    artist: song.artist ?? '',
    key: song.key ?? null,
    meter: song.meter,
    tempo: song.tempo ?? null,
    feel: song.feel,
    style: song.style,
    countIn: song.countIn,
    seconds: minutes === undefined || seconds === undefined ? null : minutes * 60 + seconds,
    notes: song.notes ?? '',
    transitionIn: song.transitions.in ?? '',
    transitionOut: song.transitions.out ?? '',
    sections,
    cues,
    timing,
    lyrics: song.lyrics ?? '',
  }
}

/* ---------------------------------------------------------------- basics -- */

const change = (doc: SongDoc, id: string, how: (section: ChartSectionDoc) => ChartSectionDoc): SongDoc => ({
  ...doc,
  sections: doc.sections.map((section) => (section.id === id ? how(section) : section)),
})
const sectionOf = (doc: SongDoc, id: string) => doc.sections.find((section) => section.id === id)

/** One beat as a fraction of a whole note: a quarter in 4/4, three eighths in 6/8. */
function beatUnit(meter: string): Frac {
  const bottom = Number(meter.split('/')[1])
  return isCompound(meter) ? [3, bottom] : [1, bottom]
}

function fractionOf(beat: number, meter: string): Frac {
  const [n, d] = beatUnit(meter)
  // Twelfths hold halves, thirds and quarters of a beat exactly.
  return reduce(Math.round(beat * 12) * n, 12 * d)
}

export function beatIn(at: Frac, meter: string): number {
  const [n, d] = beatUnit(meter)
  return (at[0] / at[1]) * (d / n)
}

/** What a bar sounds like, with "the same again" written out. */
export function resolved(bars: ChartBar[], index: number): ChartBar['chords'] {
  for (let i = index; i >= 0; i--) if (!bars[i]!.simile) return bars[i]!.chords
  return []
}

export type Bars = { section: string; from: number; to: number }

/* ---------------------------------------------------------------- chords -- */

const withChords = (bar: ChartBar, chords: ChartBar['chords']): ChartBar => {
  const { simile: _simile, ...rest } = bar
  return { ...rest, chords }
}

function changeBar(doc: SongDoc, section: string, bar: number, how: (chords: ChartBar['chords']) => ChartBar['chords']): SongDoc {
  return change(doc, section, (s) => ({
    ...s,
    bars: s.bars.map((b, i) => (i === bar ? withChords(b, how(resolved(s.bars, bar))) : b)),
  }))
}

const near = (a: number, b: number) => Math.abs(a - b) < 0.01

export function setChord(doc: SongDoc, section: string, bar: number, beat: number, symbol: string): SongDoc {
  return changeBar(doc, section, bar, (chords) =>
    [...chords.filter(({ at }) => !near(beatIn(at, doc.meter), beat)), { at: fractionOf(beat, doc.meter), symbol }].sort(
      (a, b) => a.at[0] / a.at[1] - b.at[0] / b.at[1],
    ),
  )
}

export function removeChord(doc: SongDoc, section: string, bar: number, beat: number): SongDoc {
  return changeBar(doc, section, bar, (chords) => chords.filter(({ at }) => !near(beatIn(at, doc.meter), beat)))
}

export interface Spot {
  section: string
  bar: number
  beat: number
}

export function moveChord(doc: SongDoc, from: Spot, to: Spot, copy = false): SongDoc {
  const section = sectionOf(doc, from.section)
  const chord = section && resolved(section.bars, from.bar).find(({ at }) => near(beatIn(at, doc.meter), from.beat))
  if (!chord) return doc
  const left = copy ? doc : removeChord(doc, from.section, from.bar, from.beat)
  return setChord(left, to.section, to.bar, to.beat, chord.symbol)
}

/** The same as the bar before, or its own chords again. */
export function toggleSame(doc: SongDoc, { section, from, to }: Bars): SongDoc {
  return change(doc, section, (s) => {
    const all = s.bars.slice(from, to + 1).every((bar, i) => bar.simile || from + i === 0)
    return {
      ...s,
      bars: s.bars.map((bar, i) => {
        if (i < from || i > to || i === 0) return bar
        return all ? withChords(bar, resolved(s.bars, i)) : { ...withChords(bar, []), simile: true as const }
      }),
    }
  })
}

export function clearBars(doc: SongDoc, { section, from, to }: Bars): SongDoc {
  return change(doc, section, (s) => ({ ...s, bars: s.bars.map((bar, i) => (i < from || i > to ? bar : withChords(bar, []))) }))
}

/** As typed: `Am`, `C F`, `| Am | % | C G |`. Null, with what it stumbled on, when it cannot be read. */
export function readBars(typed: string, meter: string): { bars: ChartBar[] } | { problem: string } {
  const bars = barsFromString(typed, meter)
  for (const bar of bars) {
    for (const chord of bar.chords) {
      const symbol = readChord(chord.symbol)
      if (symbol === null) return { problem: chord.symbol }
      chord.symbol = symbol
    }
  }
  return { bars }
}

/** Writes bars over what is there, from a bar on. A section grows when they reach past its end. */
export function writeBars(doc: SongDoc, section: string, at: number, bars: ChartBar[]): SongDoc {
  return change(doc, section, (s) => {
    const next = [...s.bars]
    bars.forEach((bar, i) => {
      const { simile, chords } = bar
      const old = next[at + i]
      const written = old ? withChords(old, chords) : { chords }
      next[at + i] = simile && at + i > 0 ? { ...written, simile } : written
    })
    return { ...s, bars: next }
  })
}

/** What goes on the clipboard: it has to make sense anywhere. */
export function copyBars(doc: SongDoc, { section, from, to }: Bars): ChartBar[] {
  const bars = sectionOf(doc, section)?.bars ?? []
  return bars.slice(from, to + 1).map((bar, i) => (i === 0 && bar.simile ? { chords: resolved(bars, from) } : withoutPlace(bar)))
}
const withoutPlace = ({ simile, chords }: ChartBar): ChartBar => (simile ? { simile, chords } : { chords })

/**
 * Bars added or taken out. `origin` says for every new bar which one it was, or
 * null. Notes stay on their bar, and the words stay over theirs.
 */
function rebar(doc: SongDoc, id: string, bars: ChartBar[], origin: Array<number | null>): SongDoc {
  const section = sectionOf(doc, id)
  if (!section) return doc
  const perBar = beatsPerBar(doc.meter)
  const [was, is] = [section.bars.length, bars.length]
  const now = (bar: number) => origin.indexOf(bar)
  const moved = (beat: number | null): number | null => {
    if (beat === null || beat < 0 || !is) return beat
    const bar = Math.floor(beat / perBar)
    const to = now(bar % was)
    return to === -1 ? null : (Math.floor(bar / was) * is + to) * perBar + (beat - bar * perBar)
  }
  const timing = doc.timing[id]
  return {
    ...change(doc, id, (s) => ({ ...s, bars })),
    cues: doc.cues.flatMap((cue) => {
      if (cue.at !== id || cue.bar === undefined) return [cue]
      const bar = now(cue.bar)
      return bar === -1 ? [] : [{ ...cue, bar }]
    }),
    timing: timing ? { ...doc.timing, [id]: timing.map(moved) } : doc.timing,
  }
}

export function insertBars(doc: SongDoc, id: string, at: number, added: ChartBar[]): SongDoc {
  const section = sectionOf(doc, id)
  if (!section) return doc
  const old = section.bars.map((_, i) => i)
  const bars = [...section.bars]
  // "The same again" must go on meaning the bar it meant.
  const after = bars[at]
  if (after?.simile) bars[at] = withChords(after, resolved(section.bars, at))
  return rebar(
    doc, id,
    [...bars.slice(0, at), ...added, ...bars.slice(at)],
    [...old.slice(0, at), ...added.map(() => null), ...old.slice(at)],
  )
}

export function deleteBars(doc: SongDoc, { section: id, from, to }: Bars): SongDoc {
  const section = sectionOf(doc, id)
  if (!section) return doc
  const bars = [...section.bars]
  const after = bars[to + 1]
  if (after?.simile) bars[to + 1] = withChords(after, resolved(section.bars, to + 1))
  const keep = section.bars.map((_, i) => i).filter((i) => i < from || i > to)
  return rebar(doc, id, keep.map((i) => bars[i]!), keep)
}

/* -------------------------------------------------------------- sections -- */

const freeId = (doc: SongDoc, label: string) => {
  const base = label.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'section'
  let id = base
  for (let n = 2; sectionOf(doc, id); n++) id = `${base}-${n}`
  return id
}

interface Placed extends Stanza {
  section: string
  /** It belongs there, by its name or because somebody timed it there. The others only fill a gap. */
  bound: boolean
}

/** Every stanza with the section it is sung in. */
function placed(doc: SongDoc): Placed[] {
  const stanzas = splitStanzas(doc.lyrics)
  const places = placeStanzas(doc.sections.map((s) => s.label), stanzas.map((s) => s.heading))
  return stanzas.map((stanza, i) => {
    const section = places[i] && doc.sections[places[i].at]
    return {
      ...stanza,
      section: section?.id ?? '',
      bound: section !== undefined && (places[i]!.named || doc.timing[section.id] !== undefined),
    }
  })
}

/**
 * The words in the order that the sections are in now, with headings that lead
 * every bound stanza back to its own section.
 */
function reorderWords(doc: SongDoc, stanzas: Placed[]): string {
  const order = new Map(doc.sections.map((section, i) => [section.id, i]))
  const labels = doc.sections.map((s) => s.label)
  let place = -1
  const words = stanzas
    // What only fills a gap stays behind the one before it.
    .map((stanza) => ({ stanza, place: (place = stanza.bound ? (order.get(stanza.section) ?? place) : place) }))
    .sort((a, b) => a.place - b.place)
    .map(({ stanza }) => stanza)

  for (let tries = 0; tries < 2 * (labels.length + words.length); tries++) {
    const got = placeStanzas(labels, words.map((s) => s.heading)).map((place) => place.at)
    const at = words.findIndex((s, i) => s.bound && got[i] !== order.get(s.section))
    if (at === -1) break
    const stanza = words[at]!
    const before = words[at - 1]
    const want = order.get(stanza.section)!
    if (before?.section === stanza.section) {
      words.splice(at - 1, 2, { ...before, text: [before.text, stanza.text].filter(Boolean).join('\n') })
    } else if (stanza.heading !== labels[want]) words[at] = { ...stanza, heading: labels[want]! }
    else if (got[at]! < want) {
      // An earlier section of the same name has no words. An empty heading says so.
      const empty = doc.sections[got[at]!]!
      words.splice(at, 0, { heading: empty.label, text: '', section: empty.id, bound: true })
    } else break
  }
  const text = joinStanzas(words)
  return text === joinStanzas(splitStanzas(doc.lyrics)) ? doc.lyrics : text
}

export function moveSection(doc: SongDoc, id: string, to: number): SongDoc {
  const from = doc.sections.findIndex((s) => s.id === id)
  if (from < 0 || from === to) return doc
  const stanzas = placed(doc)
  const sections = [...doc.sections]
  sections.splice(to, 0, ...sections.splice(from, 1))
  const next = { ...doc, sections }
  return { ...next, lyrics: stanzas.length ? reorderWords(next, stanzas) : doc.lyrics }
}

const kind = (label: string) => label.toLowerCase().replace(/\s*\d+$/, '').trim()

/** A name for one more of these: after Verse 1 comes Verse 2. */
export function nextLabel(doc: SongDoc, label: string): string {
  const same = doc.sections.filter((s) => kind(s.label) === kind(label))
  if (kind(label) !== 'verse' && !same.some((s) => /\d$/.test(s.label))) return label
  const highest = Math.max(0, ...same.map((s) => Number(s.label.match(/(\d+)$/)?.[1] ?? 1)))
  return `${label.replace(/\s*\d+$/, '')} ${highest + 1}`
}

/** A new section. When the song has one like it, the chords are the same ones again. */
export function addSection(doc: SongDoc, label: string, after: string | null): { doc: SongDoc; id: string } {
  const like = doc.sections.findLast((s) => kind(s.label) === kind(label))
  const name = nextLabel(doc, label)
  const id = freeId(doc, name)
  const section: ChartSectionDoc = {
    id,
    label: name,
    repeat: like?.repeat ?? 1,
    bars: like ? like.bars : Array.from({ length: 4 }, () => ({ chords: [] })),
  }
  const at = after === null ? doc.sections.length : doc.sections.findIndex((s) => s.id === after) + 1
  const stanzas = placed(doc)
  const next = { ...doc, sections: [...doc.sections.slice(0, at), section, ...doc.sections.slice(at)] }
  return { doc: { ...next, lyrics: stanzas.length ? reorderWords(next, stanzas) : doc.lyrics }, id }
}

/**
 * The words are there and the chart is not: a section for every part of them,
 * with the chords that were written over the words, or else with room for some.
 */
export function sectionsFromWords(doc: SongDoc): SongDoc {
  const parts = readSongText(doc.lyrics, doc.meter)
  // Only a tab, for instance. What somebody wrote does not vanish because of that.
  if (!parts.length) return doc
  return parts.reduce<SongDoc>(
    (next, { label, lines, bars }) => {
      // Room for a line in every two bars, in whole rows.
      const room = Math.max(4, Math.ceil(lines.length / 2) * 4)
      const section = { id: freeId(next, label), label, repeat: 1, bars: bars.length ? bars : Array.from({ length: room }, () => ({ chords: [] })) }
      return { ...next, sections: [...next.sections, section] }
    },
    { ...doc, lyrics: wordsOfParts(parts) },
  )
}

/** Once more right after it: chords, notes, words and all. */
export function duplicateSection(doc: SongDoc, id: string): { doc: SongDoc; id: string } {
  const at = doc.sections.findIndex((s) => s.id === id)
  const section = doc.sections[at]
  if (!section) return { doc, id }
  const copy = { ...section, id: freeId(doc, section.label) }
  const stanzas = placed(doc)
  const own = stanzas.filter((s) => s.section === id).map((s) => ({ ...s, section: copy.id }))
  const timing = doc.timing[id]
  const next: SongDoc = {
    ...doc,
    sections: [...doc.sections.slice(0, at + 1), copy, ...doc.sections.slice(at + 1)],
    cues: [...doc.cues, ...doc.cues.filter((cue) => cue.at === id).map((cue) => ({ ...cue, at: copy.id }))],
    timing: timing ? { ...doc.timing, [copy.id]: timing } : doc.timing,
  }
  const last = stanzas.findLastIndex((s) => s.section === id)
  const all = [...stanzas.slice(0, last + 1), ...own, ...stanzas.slice(last + 1)]
  return { doc: { ...next, lyrics: own.length ? reorderWords(next, all) : doc.lyrics }, id: copy.id }
}

export function removeSection(doc: SongDoc, id: string): SongDoc {
  const stanzas = placed(doc)
  const { [id]: _gone, ...timing } = doc.timing
  const next = {
    ...doc,
    sections: doc.sections.filter((s) => s.id !== id),
    cues: doc.cues.filter((cue) => cue.at !== id),
    timing,
  }
  return { ...next, lyrics: stanzas.length ? reorderWords(next, stanzas.filter((s) => s.section !== id)) : doc.lyrics }
}

/** The heading over its words is renamed with it, so they stay together. */
export function renameSection(doc: SongDoc, id: string, label: string): SongDoc {
  const old = sectionOf(doc, id)?.label
  const stanzas = placed(doc)
  const next = change(doc, id, (s) => ({ ...s, label }))
  if (!stanzas.length) return next
  return { ...next, lyrics: reorderWords(next, stanzas.map((s) => (s.section === id && s.heading === old ? { ...s, heading: label } : s))) }
}

export function setRepeat(doc: SongDoc, id: string, repeat: number): SongDoc {
  const section = sectionOf(doc, id)
  if (!section || repeat < 1 || repeat > 99) return doc
  const end = section.bars.length * repeat * beatsPerBar(doc.meter)
  const timing = doc.timing[id]?.map((beat) => (beat !== null && beat >= end ? null : beat))
  return { ...change(doc, id, (s) => ({ ...s, repeat })), timing: timing ? { ...doc.timing, [id]: timing } : doc.timing }
}

/** ×4 written out as sixteen bars, so that the last time can be different. */
export function unfoldSection(doc: SongDoc, id: string): SongDoc {
  return change(doc, id, (s) => ({
    ...s,
    repeat: 1,
    bars: Array.from({ length: s.repeat }, () => s.bars).flat(),
  }))
}

export function setCue(doc: SongDoc, id: string, cue: string): SongDoc {
  return change(doc, id, ({ cue: _old, ...s }) => (cue.trim() ? { ...s, cue } : s))
}

/* ----------------------------------------------------------------- notes -- */

/** Adds a note, changes one, or takes it away when nothing is left of it. */
export function setNote(doc: SongDoc, where: { at?: string; bar?: number }, text: string, cue?: number): SongDoc {
  if (cue === undefined) return text.trim() ? { ...doc, cues: [...doc.cues, { ...where, text }] } : doc
  return { ...doc, cues: text.trim() ? doc.cues.map((c, i) => (i === cue ? { ...c, text } : c)) : doc.cues.filter((_, i) => i !== cue) }
}

/* ----------------------------------------------------------------- words -- */

export function wordsOfSection(doc: SongDoc, id: string): string {
  return wordsBySection(doc).get(id) ?? ''
}

/** The words of every section that has any. */
export function wordsBySection(doc: SongDoc): Map<string, string> {
  const out = new Map<string, string>()
  for (const { section, text } of placed(doc)) if (text) out.set(section, out.has(section) ? `${out.get(section)}\n${text}` : text)
  return out
}

/** New words for a section. Lines that are still there keep their place in the music. */
export function setWords(doc: SongDoc, id: string, text: string): SongDoc {
  const section = sectionOf(doc, id)
  if (!section) return doc
  const stanzas = placed(doc)
  const before = sungLines(wordsOfSection(doc, id))
  const words = tidy(text)
  const first = stanzas.findIndex((s) => s.section === id)
  let next: Placed[]
  if (first >= 0) {
    next = stanzas.flatMap((s, i) => (s.section !== id ? [s] : i === first && words ? [{ ...s, text: words }] : []))
  } else {
    if (!words) return doc
    next = [...stanzas, { heading: section.label, text: words, section: id, bound: true }]
  }
  const timing = doc.timing[id]
  const kept = timing?.length === before.length ? carry(before, timing, sungLines(words)) : undefined
  const { [id]: _old, ...others } = doc.timing
  return { ...doc, lyrics: reorderWords(doc, next), timing: kept ? { ...others, [id]: kept } : others }
}

function carry(before: string[], timing: Array<number | null>, after: string[]): Array<number | null> {
  // Corrected spelling, same lines.
  if (before.length === after.length) return timing
  let from = 0
  return after.map((line) => {
    const at = before.indexOf(line, from)
    if (at === -1) return null
    from = at + 1
    return timing[at]!
  })
}

/** Puts the start of a line on a beat, counted from the start of its section. Null lets the app work it out again. */
export function placeLine(doc: SongDoc, id: string, line: number, beat: number | null): SongDoc {
  const count = sungLines(wordsOfSection(doc, id)).length
  const old = doc.timing[id]
  const timing: Array<number | null> = old?.length === count ? [...old] : new Array<number | null>(count).fill(null)
  if (line >= count) return doc
  timing[line] = beat
  // Lines are sung in order, so whatever contradicts this one was wrong.
  if (beat !== null) {
    timing.forEach((other, i) => {
      if (other !== null && ((i < line && other > beat) || (i > line && other < beat))) timing[i] = null
    })
  }
  return { ...doc, timing: { ...doc.timing, [id]: timing } }
}

/* ------------------------------------------------------------ whole song -- */

const moveInline = (lyrics: string, move: (symbol: string) => string) =>
  lyrics
    .split('\n')
    .map((line) => (/^\s*\[[^\]]+\]\s*$/.test(line) ? line : line.replace(/\[([^\]]+)\]/g, (_, symbol: string) => `[${move(symbol)}]`)))
    .join('\n')

/** The band plays it higher or lower from now on. */
export function transposeDoc(doc: SongDoc, semitones: number, to = transposeKey(doc.key ?? undefined, semitones)): SongDoc {
  const accidental = to ? accidentalFor(to, 0) : accidentalFor(undefined, semitones)
  const move = (symbol: string) => transposeChord(symbol, semitones, accidental)
  return {
    ...doc,
    key: to ?? doc.key,
    sections: doc.sections.map((s) => ({
      ...s,
      bars: s.bars.map((bar) => ({ ...bar, chords: bar.chords.map((chord) => ({ ...chord, symbol: move(chord.symbol) })) })),
    })),
    lyrics: moveInline(doc.lyrics, move),
  }
}

/** Another key. The chords go along, unless only its name was wrong. */
export function setKey(doc: SongDoc, key: string, chordsToo: boolean): SongDoc {
  const [from, to] = [parseKey(doc.key ?? undefined), parseKey(key)]
  if (!chordsToo || !from || !to) return { ...doc, key }
  let semitones = (Note.chroma(to.tonic)! - Note.chroma(from.tonic)! + 12) % 12
  if (semitones > 6) semitones -= 12
  return semitones ? transposeDoc(doc, semitones, key) : { ...doc, key }
}

/** Another time signature. Bars stay bars, and chords stay on their beat as far as there is one. */
export function setMeter(doc: SongDoc, meter: string): SongDoc {
  const [was, is] = [beatsPerBar(doc.meter), beatsPerBar(meter)]
  const moveBeat = (beat: number) => {
    const bar = Math.floor(beat / was)
    return bar * is + Math.min(beat - bar * was, is - 0.5)
  }
  return {
    ...doc,
    meter,
    sections: doc.sections.map((s) => ({
      ...s,
      bars: s.bars.map((bar) => {
        const beats = bar.chords.map(({ at }) => beatIn(at, doc.meter))
        const even = beats.every((beat, i) => near(beat, (i * was) / beats.length))
        return {
          ...bar,
          chords: bar.chords.flatMap((chord, i) => {
            const beat = even ? (i * is) / beats.length : beats[i]!
            return beat < is ? [{ ...chord, at: fractionOf(beat, meter) }] : []
          }),
        }
      }),
    })),
    timing: Object.fromEntries(Object.entries(doc.timing).map(([id, beats]) => [id, beats.map((b) => (b === null ? null : moveBeat(b)))])),
  }
}

/**
 * Turns what listen.py measured into verdicts a musician can act on. Three
 * answers, never two: right, wrong, and "nobody has checked this yet".
 */
import type { Section, Song } from '../../src/content/types.ts'
import { beatsPerBar, isCompound, parseChords } from '../../src/features/music/chart.ts'
import { transposeKey } from '../../src/features/music/transpose.ts'
import { plain, type Stanza } from './sections.ts'

export type Verdict = 'right' | 'wrong' | 'unsure' | 'unchecked'

export interface HeardChord {
  written: string
  heard: string
  /** How much better the heard chord explains the sound than the written one. */
  ahead: number
  sameRoot: boolean
}
export interface HeardBar {
  section: number
  bar: number
  times: number
  chords: HeardChord[]
}
export interface Loop {
  label: string | null
  from: number
  bars: number
  of: number
  alike: number
  chords: string
}
/** One preview, as listen.py writes it. */
export interface Measured {
  name: string
  seconds: number
  bpm: number
  /** How clearly the bars have three beats, and four. */
  counts?: Record<'3' | '4', number>
  /** How regularly notes fall halfway between beats, and on thirds of a beat. */
  divides?: Record<'2' | '3', number>
  /** An earlier preview with the same 30 seconds in it. */
  sameAs?: string
  /** Second in the song where the preview begins; null when the words did not tell. */
  starts: number | null
  wordsSung?: number
  texts?: Array<{ id: number; fit: number }>
  /** Fit of the chart moved up by 0 to 11 semitones. */
  keys?: number[]
  /** Semitones the recording is above the chart. The chords heard are written in the chart's key all the same. */
  shift?: number
  /** Share of what any chart could explain that this one does, in the bars where a chord can be made out. */
  fit?: number
  /** How many bars those are, of how many. Drums and a voice alone say nothing about a chart. */
  clear?: [number, number]
  bars?: HeardBar[]
  heard: Loop[]
  /** Every bar by itself, with the second it starts at, and which bar of the chart it is if the chart fits. */
  read: Array<{ at: number; chords: string; row?: number | null }>
}

/* ----------------------------------------------------------------- tempo -- */

/** The tempo at the level people count it, or null when the measurements disagree. */
export function agreedTempo(measured: Pick<Measured, 'bpm'>[], catalogue?: number): number | null {
  const [first, ...rest] = measured.map((m) => m.bpm)
  if (first === undefined) return null
  const same = (a: number, b: number) => Math.abs(a - b) <= 0.6
  if (!rest.every((bpm) => same(bpm, first))) return null
  // The catalogue may count twice or half as fast; that is still a second opinion.
  const backed = catalogue !== undefined && [0.5, 1, 2].some((x) => same(catalogue * x, first))
  return rest.length || backed ? [first, ...rest].reduce((a, b) => a + b) / (rest.length + 1) : null
}

export function tempoVerdict(written: number | undefined, agreed: number | null): Verdict {
  if (agreed === null) return 'unsure'
  return written !== undefined && Math.abs(written - agreed) <= 0.75 ? 'right' : 'wrong'
}

/** Only tells three beats from four, or from two. */
export function meterVerdict(meter: string, measured: Pick<Measured, 'counts'>[]): { verdict: Verdict; heard: 3 | 4 | null } {
  const all = measured.flatMap((m) => (m.counts ? [m.counts] : []))
  const [three, four] = (['3', '4'] as const).map((n) => all.reduce((sum, c) => sum + c[n], 0) / all.length)
  const beats = beatsPerBar(meter)
  const written = beats % 3 === 0 ? 3 : beats % 4 === 0 || beats === 2 ? 4 : null
  if (!all.length || written === null || Math.abs(three! - four!) < 1.5) return { verdict: 'unsure', heard: null }
  const heard = three! > four! ? 3 : 4
  return { verdict: heard === written ? 'right' : 'wrong', heard }
}

/**
 * Whether the beats divide the way the song is written: in three in 6/8 and in a
 * shuffle, in two elsewhere. In the band's songs the two are 0.1 apart or more.
 * A swing may also be one of sixteenths, which this does not hear.
 */
export function divisionVerdict(song: Pick<Song, 'meter' | 'feel'>, measured: Pick<Measured, 'divides'>[]): { verdict: Verdict; heard: 2 | 3 | null } {
  const all = measured.flatMap((m) => (m.divides ? [m.divides[3] - m.divides[2]] : []))
  const lead = all.reduce((sum, x) => sum + x, 0) / all.length
  if (!all.length || Math.abs(lead) < 0.08) return { verdict: 'unsure', heard: null }
  const heard = lead > 0 ? 3 : 2
  if (isCompound(song.meter)) return { verdict: heard === 3 ? 'right' : 'wrong', heard }
  if (song.feel === 'swing' || song.feel === 'shuffle') return { verdict: heard === 3 ? 'right' : 'unsure', heard }
  return { verdict: heard === 2 ? 'right' : 'wrong', heard }
}

/* ------------------------------------------------------------------- key -- */

export function keyVerdict(measured: Measured[]): { verdict: Verdict; shift: number } {
  const keys = measured.filter((m) => m.keys)
  if (!keys.length) return { verdict: 'unchecked', shift: 0 }
  const mean = Array.from({ length: 12 }, (_, i) => keys.reduce((sum, m) => sum + m.keys![i]!, 0) / keys.length)
  const best = mean.indexOf(Math.max(...mean))
  const lead = mean[best]! - Math.max(...mean.filter((_, i) => i !== best))
  const shift = best > 6 ? best - 12 : best
  // A fifth or a fourth out still shares most notes, and a preview may hold only the part after a
  // key change. So as long as the chart also fits where it is written, that proves nothing.
  if (lead < 0.05 || (shift !== 0 && mean[0]! > 0.8 * mean[best]!)) return { verdict: 'unsure', shift }
  return { verdict: shift === 0 ? 'right' : 'wrong', shift }
}

/** The key the notes give for the record, for a song the band plays in another one on purpose. */
export function keyInNotes(notes: string | undefined): string | null {
  return transposeKey(notes?.match(/\b[Rr]ecord is in ([A-G][#b]?m?)(?![\w#])/)?.[1], 0)
}

/** How many bars the record plays before the chart begins, when the notes say that the band leaves them out. */
export function leftOutInNotes(notes: string | undefined): number {
  return Number(notes?.match(/\bleaves out the record's first (\d+) bars\b/)?.[1] ?? 0)
}

/* ---------------------------------------------------------------- chords -- */

/**
 * The limits come from the band's own charts, which are known to be right: what
 * was off in them had nearly always been heard only once. The third is easily
 * lost under a distorted guitar, so the same root counts as right.
 */
export function chordVerdict(chord: HeardChord, times: number): Verdict {
  if (chord.sameRoot || chord.ahead < (times > 1 ? 0.15 : 0.3)) return 'right'
  return times > 1 && chord.ahead >= 0.3 ? 'wrong' : 'unsure'
}

/** Correct charts explain 77 to 98% of what any chart could, wrong ones 45 to 59%. */
export function fitVerdict(measured: Measured[]): { verdict: Verdict; fit: number } {
  const all = measured.filter((m) => m.fit !== undefined)
  if (!all.length) return { verdict: 'unchecked', fit: 0 }
  const clear = all.filter((m) => !m.clear || m.clear[0] * 2 >= m.clear[1])
  const fits = (clear.length ? clear : all).map((m) => m.fit!)
  const fit = fits.reduce((a, b) => a + b) / fits.length
  return { verdict: !clear.length ? 'unsure' : fit >= 0.75 ? 'right' : fit >= 0.6 ? 'unsure' : 'wrong', fit }
}

export interface SectionReport {
  section: Section
  verdict: Verdict
  /** Bars that were actually heard, of all bars in the section. */
  heard: number
  bars: number
  problems: Array<{ bar: number; written: string; heard: string; verdict: Verdict }>
  /** For an unchecked section: one with the same chords that was heard, and is right. */
  like?: string
}

export function chordReport(song: Song, measured: Measured[]): SectionReport[] {
  const reports = song.structure.map<SectionReport>((section, index) => {
    const found = new Map<number, HeardBar>()
    for (const bar of measured.flatMap((m) => m.bars ?? [])) {
      const known = found.get(bar.bar)
      // Two recordings of the same bar: keep the one that heard it more often.
      if (bar.section === index && (!known || bar.times > known.times)) found.set(bar.bar, bar)
    }
    const problems = [...found.values()].flatMap((bar) =>
      bar.chords
        .map((c) => ({ bar: bar.bar + 1, written: c.written, heard: c.heard, verdict: chordVerdict(c, bar.times) }))
        .filter((c) => c.verdict !== 'right'),
    )
    const bars = parseChords(section.chords).length || section.bars || 0
    const verdict: Verdict = !found.size
      ? 'unchecked'
      : problems.some((p) => p.verdict === 'wrong')
        ? 'wrong'
        : problems.length || found.size < bars
          ? 'unsure'
          : 'right'
    return { section, verdict, heard: found.size, bars, problems }
  })
  const chords = (s: Section) => parseChords(s.chords).map((bar) => bar.chords.join(' ')).join('|')
  let bar = 1
  const places = song.structure.map((s) => {
    const place = `${s.label} in bar ${bar}`
    bar += barsIn(s) * s.repeat
    return place
  })
  return reports.map((r) => {
    if (r.verdict !== 'unchecked' || !r.section.chords) return r
    const twin = reports.findIndex((t) => t.verdict === 'right' && chords(t.section) === chords(r.section))
    return twin < 0 ? r : { ...r, like: places[twin]! }
  })
}

/* ------------------------------------------------------------------ form -- */

export interface TimedLine {
  at: number
  text: string
}

/** `[01:23.45] line`; an empty line is where the singing stops. */
export function parseTimed(timed: string): TimedLine[] {
  return timed.split('\n').flatMap((line) => {
    const m = line.match(/^\s*\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/)
    return m ? [{ at: Number(m[1]) * 60 + Number(m[2]), text: m[3]!.trim() }] : []
  })
}

/**
 * Each timed line with the stanza it belongs to, and which line of the whole text it is. The timed
 * version may break its lines elsewhere, and somebody may have corrected a word since, so this
 * follows the words and not the lines.
 */
export function lineUp(timed: TimedLine[], stanzas: Stanza[]): Array<TimedLine & { stanza: number; line: number | null }> {
  const words = stanzas
    .flatMap((s, stanza) => s.lines.map((text) => ({ text, stanza })))
    .flatMap(({ text, stanza }, line) => plain(text).split(' ').map((word) => ({ word, stanza, line })))
  let next = 0
  return timed
    .filter((line) => plain(line.text))
    .map((line) => {
      const sung = plain(line.text).split(' ')
      let best = { at: -1, score: 0.4 }
      for (let at = next; at < Math.min(words.length, next + 40); at++) {
        const same = sung.filter((word, i) => words[at + i]?.word === word).length / sung.length
        // Refrains come back: the nearest good match is the right one, not a perfect one further on.
        const score = same < 0.6 ? 0 : same - 0.01 * (at - next)
        if (score > best.score) best = { at, score }
      }
      const owner = words[best.at] ?? words[Math.max(0, next - 1)]
      if (best.at >= 0) next = best.at + sung.length
      return { ...line, stanza: owner?.stanza ?? 0, line: best.at >= 0 ? owner!.line : null }
    })
}

export interface FormPart {
  /** null while nobody sings. */
  label: string | null
  from: number
  to: number
  /** First bar, counted from 1, and how many. */
  bar: number
  bars: number
}

/**
 * How long everything lasts, from when each line is sung. Singers start a
 * little before or after the bar line, but mostly by the same amount, so what
 * they have in common is taken off before rounding to whole bars.
 */
export function formFromTiming(
  timed: TimedLine[],
  stanzas: Stanza[],
  seconds: number,
  bpm: number,
  beats: number,
): FormPart[] {
  const bar = (60 / bpm) * beats
  const lines = lineUp(timed, stanzas)
  if (!lines.length) return []
  const starts = lines.filter((line, i) => i === 0 || lines[i - 1]!.stanza !== line.stanza)
  const angle = starts.reduce(
    ([x, y], { at }) => [x + Math.cos((2 * Math.PI * at) / bar), y + Math.sin((2 * Math.PI * at) / bar)] as const,
    [0, 0] as readonly [number, number],
  )
  const early = (Math.atan2(angle[1], angle[0]) / (2 * Math.PI)) * bar
  const barOf = (at: number) => Math.max(0, Math.round((at - early) / bar))

  const silent = timed.filter((line) => !plain(line.text)).map((line) => line.at)
  const cuts: Array<{ label: string | null; at: number }> = []
  if (barOf(starts[0]!.at) > 0) cuts.push({ label: null, at: 0 })
  starts.forEach((start, i) => {
    cuts.push({ label: stanzas[start.stanza]!.label, at: start.at })
    const end = starts[i + 1]?.at ?? seconds
    const last = lines.filter((line) => line.at < end).at(-1)!
    // Where the words stop, if the band plays on for more than two bars.
    const stop = silent.find((at) => at > last.at && at < end)
    if (stop !== undefined && end - stop > 2.2 * bar) {
      const whole = Math.ceil((stop - early) / bar - 0.25)
      const sung = whole - barOf(start.at)
      // Bands play in twos and fours; a held last note does not make a third bar.
      cuts.push({ label: null, at: early + (barOf(start.at) + 2 * Math.ceil(sung / 2)) * bar })
    }
  })
  const end = Math.max(1, Math.round((seconds - early) / bar))
  const parts = cuts
    .map((cut, i) => {
      const from = barOf(cut.at)
      const to = cuts[i + 1] ? barOf(cuts[i + 1]!.at) : end
      return { label: cut.label, from: cut.at, to: cuts[i + 1]?.at ?? seconds, bar: from + 1, bars: to - from }
    })
    .filter((part) => part.bars > 0)
  // Two stanzas of one chorus are one section to whoever plays it.
  return parts.reduce<FormPart[]>((out, part) => {
    const last = out.at(-1)
    if (last && last.label === part.label) {
      last.to = part.to
      last.bars += part.bars
    } else out.push({ ...part })
    return out
  }, [])
}

/**
 * What was heard bar by bar, under the section that is being sung. In a preview
 * the place in the song comes from the words, which can be a bar out.
 */
export function readAlong(m: Measured, form: FormPart[]): Array<{ label: string | null; bar: number; chords: string[] }> {
  if (m.starts === null) return [{ label: null, bar: 0, chords: m.read.map((b) => b.chords) }]
  const out: Array<{ label: string | null; bar: number; chords: string[] }> = []
  let current: FormPart | undefined
  for (const { at, chords } of m.read) {
    const time = at + m.starts
    const length = m.read.length > 1 ? (m.read.at(-1)!.at - m.read[0]!.at) / (m.read.length - 1) : 2
    // A singer who comes in early is already in the next section during its last half bar.
    const part = form.findLast((p) => p.from <= time + length / 2) ?? form[0]
    if (part !== current || !out.length) {
      const into = part ? Math.max(0, Math.round((time - part.from) / length)) : 0
      out.push({ label: part?.label ?? null, bar: (part?.bar ?? 1) + into, chords: [] })
      current = part
    }
    out.at(-1)!.chords.push(chords)
  }
  return out
}

/** The same for a chart of the whole song, which knows by itself where every bar belongs. */
export function readByChart(song: Song, m: Measured): Array<{ label: string | null; bar: number; chords: string[] }> {
  const owners = song.structure.flatMap((s, i) => Array.from({ length: s.repeat * barsIn(s) }, () => i))
  const out: Array<{ label: string | null; bar: number; chords: string[] }> = []
  let last: number | null = null
  m.read.forEach(({ row = null, chords }, i) => {
    const goesOn = row === null ? last === null : last !== null && row === last + 1 && owners[row] === owners[last]
    if (i === 0 || !goesOn) out.push({ label: row === null ? null : song.structure[owners[row]!]!.label, bar: row === null ? 0 : row + 1, chords: [] })
    out.at(-1)!.chords.push(chords)
    last = row
  })
  return out
}

/** A section of the chart as it is played, with the words that are sung in it. */
export interface SungSection {
  label: string
  /** First bar, counted from 1. */
  bar: number
  /** Bars from there to the first word; below zero for a pick-up. Null while nobody sings. */
  enters: number | null
  /** An empty line where a new stanza begins. */
  lines: string[]
}

/**
 * Lays the words along a chart of the whole song by the second each line is sung at. If the bar
 * counts are right, singing starts where sections do, and every chorus gets the same words.
 */
export function singAlong(song: Song, timed: TimedLine[], stanzas: Stanza[], bpm: number, beats: number): SungSection[] {
  const bar = (60 / bpm) * beats
  let next = 0
  const sections = song.structure.map((s) => {
    const passes = Array.from({ length: s.repeat }, (_, i) => next + i * barsIn(s))
    next += s.repeat * barsIn(s)
    return { label: s.label, passes }
  })
  const starts = sections.flatMap((s) => s.passes)
  const lines = lineUp(timed, stanzas)
  const opens = (i: number) => i === 0 || lines[i - 1]!.stanza !== lines[i]!.stanza

  // Recordings begin with a breath of silence or a pick-up, so where bar one is has to be found.
  const cost = (one: number) =>
    lines.reduce((sum, line, i) => {
      if (!opens(i)) return sum
      const at = (line.at - one) / bar
      return sum + Math.min(1, ...starts.map((start) => (start - at) ** 2))
    }, 0)
  const tries = Array.from({ length: 51 }, (_, i) => (i / 20 - 1) * bar)
  const one = tries.reduce((best, t) => (cost(t) < cost(best) - 1e-9 ? t : best), 0)

  const place = lines.map((line, i) => {
    const at = (line.at - one) / bar
    // The first line of a stanza may start well before the bar line, any other only just.
    const early = opens(i) ? 1.3 : 0.6
    const section = sections.findLastIndex((s) => s.passes[0]! <= at + early)
    return { at, section: Math.max(0, section) }
  })

  const text = stanzas.flatMap((s, stanza) => s.lines.map((line) => ({ line, stanza })))
  const sectionOf = new Array<number | undefined>(text.length)
  lines.forEach((line, i) => {
    if (line.line !== null) sectionOf[line.line] = place[i]!.section
  })
  const out = sections.map<SungSection>((s, i) => {
    const first = place.find((p) => p.section === i)
    return { label: s.label, bar: s.passes[0]! + 1, enters: first ? first.at - s.passes[0]! : null, lines: [] }
  })
  let current = sectionOf.find((s) => s !== undefined) ?? 0
  text.forEach(({ line, stanza }, i) => {
    // A line nobody timed goes with the one before it.
    current = Math.max(current, sectionOf[i] ?? current)
    const { lines } = out[current]!
    if (lines.length && text[i - 1]!.stanza !== stanza) lines.push('')
    lines.push(line)
  })
  return out
}

const SUNG = /^(verse|pre-?chorus|chorus|rap)\b/i

/** What does not add up between the chart and the words; empty when all of it does. */
export function formProblems(sections: SungSection[]): string[] {
  const kind = (label: string) => label.toLowerCase().replace(/[\s\d]+$/, '')
  return sections.flatMap((s, i) => {
    const where = `${s.label} in bar ${s.bar}`
    if (s.enters === null) return SUNG.test(s.label) ? [`${where}: nobody sings`] : []
    const twin = sections.find((t, j) => j < i && t.enters !== null && kind(t.label) === kind(s.label))
    const out: string[] = []
    const late = s.enters - (twin?.enters ?? 0)
    if (SUNG.test(s.label) && Math.abs(late) > 1.5) out.push(`${where}: the words start ${Math.round(Math.abs(late))} bars ${late > 0 ? 'late' : 'early'}`)
    // Verses have new words every time, and what leads into a chorus may; a chorus does not.
    if (twin && /^chorus/i.test(s.label)) {
      const [a, b] = [plain(twin.lines.join(' ')).split(' '), plain(s.lines.join(' ')).split(' ')]
      const [short, long] = a.length < b.length ? [a, b] : [b, a]
      const shared = short.filter((word) => long.includes(word)).length / short.length
      if (shared < 0.6) out.push(`${where}: other words than the ${kind(s.label)} in bar ${twin.bar}`)
    }
    return out
  })
}

const barsIn = (s: Section) => parseChords(s.chords).length || s.bars || 0

/** False for a break without chords, and for bars nobody has written chords for yet. */
export const hasChords = (s: Section) => parseChords(s.chords).some((bar) => bar.chords.some((c) => c !== 'N.C.'))

/** Bars in the chart as played, next to bars in the recording. */
export function coverage(song: Song, seconds: number, bpm: number, beats: number): { chart: number; recording: number } {
  const chart = song.structure.reduce((sum, s) => sum + barsIn(s) * s.repeat, 0)
  return { chart, recording: Math.round((seconds * bpm) / 60 / beats) }
}

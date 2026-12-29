import type { Section, Song } from '@/content/types'
import type { ChartBar } from './chart-schema'

/**
 * Chart format: one line per section.
 *
 *   "| Am | C F | Am | C G |"
 *
 * Bars are separated by `|`. Multiple chords in a bar are separated by spaces
 * and split the bar evenly. `%` repeats the previous bar. `N.C.` means no chord.
 *
 * Deliberately the simplest thing a band member can type correctly at 2am.
 */

export interface Bar {
  /** Chord symbols in this bar, in order. Empty means that nobody has written any. */
  chords: string[]
  /** Where in the bar each of them is played, from 0 to just under 1. */
  at: number[]
  /** Written as `%`: the bar before, again. */
  same?: true
  /** 1-based bar number within the section, before repeats are expanded. */
  index: number
}

export interface ChartSection {
  id: string
  label: string
  cue?: string
  repeat: number
  bars: Bar[]
}

export const NO_CHORD = 'N.C.'

const REPEAT_TOKENS = new Set(['%', '/', '-'])
const NO_CHORD_TOKENS = new Set(['n.c.', 'nc', 'n.c', 'nochord'])

/** Splits a bar string into bars. Returns `[]` for empty or missing input. */
export function parseChords(input: string | undefined): Bar[] {
  if (!input) return []

  const cells = input
    .split('|')
    .map((cell) => cell.trim())
    .filter((cell) => cell.length > 0)

  const bars: Bar[] = []
  for (const cell of cells) {
    const tokens = cell.split(/\s+/).filter(Boolean)

    if (tokens.length === 1 && REPEAT_TOKENS.has(tokens[0]!)) {
      bars.push(again(bars))
      continue
    }

    const chords = tokens.map((t) => (NO_CHORD_TOKENS.has(t.toLowerCase()) ? NO_CHORD : t))
    bars.push({ chords, at: chords.map((_, i) => i / chords.length), index: bars.length + 1 })
  }
  return bars
}

function again(bars: Bar[]): Bar {
  const before = bars.at(-1)
  return { chords: [...(before?.chords ?? [])], at: [...(before?.at ?? [])], same: true, index: bars.length + 1 }
}

/** The bars of a chart document, with every chord on its own beat. */
export function barsFromDoc(doc: ChartBar[], meter: string): Bar[] {
  const [top, bottom] = meter.split('/').map(Number)
  const bars: Bar[] = []
  for (const { simile, chords } of doc) {
    if (simile) bars.push(again(bars))
    else {
      bars.push({
        chords: chords.map((chord) => chord.symbol),
        at: chords.map(({ at: [n, d] }) => (n / d) * (bottom! / top!)),
        index: bars.length + 1,
      })
    }
  }
  return bars
}

/** 6/8, 9/8 and 12/8: counted in dotted beats, each worth three eighths. */
export function isCompound(meter: string): boolean {
  const [top, bottom] = meter.split('/').map(Number)
  return bottom === 8 && top! > 3 && top! % 3 === 0
}

/** Beats per bar as a band counts them, so two in `6/8`. The tempo is that of these beats. */
export function beatsPerBar(meter: string): number {
  const [top] = meter.split('/')
  const n = Number(top)
  if (!Number.isFinite(n) || n <= 0) return 4
  return isCompound(meter) ? n / 3 : n
}

export function sectionToChart(section: Section, meter = '4/4'): ChartSection {
  const bars = section.exact ? barsFromDoc(section.exact, meter) : parseChords(section.chords)
  return {
    id: section.id,
    label: section.label,
    ...(section.cue ? { cue: section.cue } : {}),
    repeat: section.repeat,
    // An explicit `bars:` with no chords still deserves a grid to look at.
    bars: bars.length > 0 ? bars : emptyBars(section.bars ?? 0),
  }
}

function emptyBars(count: number): Bar[] {
  return Array.from({ length: count }, (_, i) => ({ chords: [], at: [], index: i + 1 }))
}

export function songToChart(song: Song): ChartSection[] {
  return song.structure.map((section) => sectionToChart(section, song.meter))
}

/** Total bars in the song with repeats expanded — used for the playback timeline. */
export function totalBars(sections: ChartSection[]): number {
  return sections.reduce((sum, s) => sum + s.bars.length * s.repeat, 0)
}

/** Flattens sections + repeats into the exact bar sequence that gets played. */
export function flattenBars(sections: ChartSection[]): Array<Bar & { sectionId: string }> {
  const out: Array<Bar & { sectionId: string }> = []
  for (const section of sections) {
    for (let pass = 0; pass < section.repeat; pass++) {
      for (const bar of section.bars) out.push({ ...bar, sectionId: section.id })
    }
  }
  return out
}

/** Rough runtime in seconds, for the setlist's running total. */
export function estimateSeconds(song: Song): number | null {
  if (song.duration) {
    const [m, s] = song.duration.split(':').map(Number)
    if (Number.isFinite(m) && Number.isFinite(s)) return m! * 60 + s!
  }
  if (!song.tempo || song.structure.length === 0) return null
  const bars = totalBars(songToChart(song))
  if (bars === 0) return null
  return Math.round((bars * beatsPerBar(song.meter) * 60) / song.tempo)
}

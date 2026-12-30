import { Note } from 'tonal'
import { readChord } from '../music/chords.ts'
import { plain } from '../music/stanzas.ts'
import { accidentalFor, mod12, parseKey, transposeChord, transposeKey } from '../music/transpose.ts'
import type { HeardChords, Known } from './types.ts'

/** What is known about a song, made to fit what was heard of it. */

/** The chords that somebody wrote for one bar. What is no chord is left out. */
export function chordsIn(bar: string): string[] {
  return bar.split(/[\s|]+/).flatMap((typed) => readChord(typed.replace(/[(),]|[x×]\d+$/g, '')) ?? [])
}

/** Bars as they were written, with "the same again" written out. */
export function barsIn(bars: string[]): string[][] {
  const out: string[][] = []
  for (const bar of bars) {
    const chords = chordsIn(bar)
    if (chords.length) out.push(chords)
    else if (out.length) out.push(out.at(-1)!)
  }
  return out
}

const rootOf = (symbol: string) => Note.chroma(symbol.match(/^[A-G][#b]?/)?.[0] ?? '') ?? null
const isMinor = (symbol: string) => /^[A-G][#b]?(m(?!aj)|dim)/.test(symbol)
/** Every chord by how much of the song it is, as 24 numbers: major ones, then minor ones. */
function colours(chords: Array<{ symbol: string; weight: number }>): number[] {
  const out = new Array<number>(24).fill(0)
  for (const { symbol, weight } of chords) {
    const root = rootOf(symbol)
    if (root !== null) out[root + (isMinor(symbol) ? 12 : 0)]! += weight
  }
  const size = Math.hypot(...out) || 1
  return out.map((n) => n / size)
}
const home = (key: string | null | undefined) => {
  const parsed = parseKey(key ?? undefined)
  return parsed && { tonic: Note.chroma(parsed.tonic)!, minor: parsed.minor }
}

/**
 * How many semitones lie between what is known and what was heard: people write
 * a song down in other keys, and call A minor C. So the chords say it, and the
 * names of the keys only where the chords leave it open.
 */
export function shiftTo(heard: HeardChords[], known: Known): number {
  if (!heard.length) return 0
  const there = colours(heard.flatMap(({ chords }) => chords.map((c) => ({ symbol: c.symbol, weight: c.to - c.from }))))
  const here = colours(known.sections.flatMap(({ bars }) => barsIn(bars).flatMap((bar) => bar.map((symbol) => ({ symbol, weight: 1 / bar.length })))))
  const [a, b] = [home(known.key), home(heard.find((h) => h.key)?.key)]
  const byName = a && b ? mod12(b.tonic + (b.minor ? 3 : 0) - a.tonic - (a.minor ? 3 : 0)) : 0
  let best = { shift: 0, fit: -1 }
  for (let shift = 0; shift < 12; shift++) {
    const fit = here.reduce((sum, n, i) => sum + n * there[((i % 12) + shift) % 12 + (i >= 12 ? 12 : 0)]!, 0) + (shift === byName ? 0.12 : 0) + (shift === 0 ? 0.08 : 0)
    if (fit > best.fit) best = { shift, fit }
  }
  return best.shift
}

export function moved(known: Known, by: number): Known {
  const key = transposeKey(known.key, by) ?? known.key
  const accidental = accidentalFor(key, 0)
  return { ...known, key, sections: known.sections.map((s) => ({ ...s, bars: barsIn(s.bars).map((bar) => bar.map((symbol) => transposeChord(symbol, by, accidental)).join(' ')) })) }
}

const BAND = /^(intro|outro|ending|solo|interlude|instrumental|break|hook|riff|turnaround|coda)/
const kindOf = (label: string) => plain(label).replace(/\s*\d+$/, '').replace(/^pre chorus/, 'prechorus')

/** The bars that a part like this one goes round in. What nobody wrote down goes like the nearest thing to it. */
export function barsLike(label: string, known: Known): string[] | null {
  const all = known.sections.flatMap((s) => (s.bars.length ? [{ kind: kindOf(s.label), bars: s.bars }] : []))
  const kind = kindOf(label)
  const first = kind.split(' ')[0]!
  const found =
    all.find((s) => s.kind === kind) ??
    all.find((s) => s.kind.split(' ')[0] === first) ??
    (BAND.test(kind) ? (all.find((s) => BAND.test(s.kind)) ?? all.find((s) => s.kind.startsWith('verse'))) : undefined) ??
    all.find((s) => s.kind.startsWith('verse')) ??
    all.find((s) => s.kind.startsWith('chorus')) ??
    all[0]
  return found?.bars ?? null
}

import type { Song } from '@/content/types'
import { beatsPerBar, isCompound, NO_CHORD, songToChart } from '@/features/music/chart'
import { accidentalFor, transposeChord } from '@/features/music/transpose'
import { grooveOf, type Drums, type Groove, type Piece } from './grooves'
import { bassKey, harmonyOf, voicingOf } from './harmony'

/**
 * What the band plays in a bar. Pure: a song and a bar number in, notes out.
 * `sampler.ts` turns the notes into sound.
 */

export interface PlayedBar {
  chords: string[]
  /** Where in the bar each chord comes, from 0 to just under 1. */
  at: number[]
  loud: boolean
  /** The whole band stops, and only the click goes on. */
  silent: boolean
  /** Bars since the section began, repeats included, and bars left after this one. */
  since: number
  left: number
}

export interface Arrangement {
  groove: Groove
  beats: number
  /** 6/8 and the like, where a beat has three parts instead of four. */
  compound: boolean
  feel: string
  tempo: number
  bars: PlayedBar[]
}

/** Times and lengths are in beats, times from the start of the bar. */
export type PlayedNote = { at: number; force: number } & (
  | { part: 'drums'; piece: Piece }
  | { part: 'bass' | 'guitar' | 'keys'; sound: string; key: number; length: number; cut?: number }
)

const LOUD = /chorus|nakarat|hook|solo|sax|riff|hits|outro|instrumental|interlude|band|drop|final/i
const HELD_BACK = /pre-?chorus|breakdown|slow|quiet/i
const SILENT = /^(stop|dur|es)$/i

/** The band plays out in this section. */
export const isLoud = (label: string) => LOUD.test(label) && !HELD_BACK.test(label)

export function arrange(song: Song, style: string, keyOffset: number, tempo: number): Arrangement {
  const accidental = accidentalFor(song.key, keyOffset)
  return {
    groove: grooveOf(style),
    beats: beatsPerBar(song.meter),
    compound: isCompound(song.meter),
    feel: song.feel,
    tempo,
    bars: songToChart(song).flatMap(({ label, bars, repeat }) => {
      const count = bars.length * repeat
      return Array.from({ length: count }, (_, i) => ({
        chords: bars[i % bars.length]!.chords.map((chord) => transposeChord(chord, keyOffset, accidental)),
        at: bars[i % bars.length]!.at,
        loud: isLoud(label),
        silent: SILENT.test(label.trim()),
        since: i,
        left: count - 1 - i,
      }))
    }),
  }
}

const FORCE: Record<string, number> = {
  X: 1, x: 0.65, o: 0.32,
  D: 0.95, U: 0.8, d: 0.6, u: 0.5, m: 0.8,
}
/** Seconds between one string and the next. */
const STRUM = { 'guitar-acoustic': 0.011, 'guitar-clean': 0.007 } as Record<string, number>
/** Palm on the strings. */
const PALM_CUT = 750

const PERCUSSION = new Set<Piece>(['shaker', 'tambourine', 'conga', 'tumba', 'claves', 'cowbell'])
const BACKBEAT = new Set<Piece>(['kick', 'snare', 'rim', 'clap'])

const cells = new Map<string, string>()
function cellsOf(pattern: string): string {
  let clean = cells.get(pattern)
  if (clean === undefined) cells.set(pattern, (clean = pattern.replaceAll(' ', '')))
  return clean
}

/** Always the same number for the same place, so that nothing is quite even but a song is the same every time. */
function loose(...place: number[]): number {
  let h = 7
  for (const n of place) h = Math.imul(h ^ (n + 0x9e3779b9), 0x5bd1e995) ^ (h >>> 13)
  return ((h >>> 0) % 1000) / 500 - 1
}

export function playBar(song: Arrangement, index: number): PlayedNote[] {
  const bar = song.bars[index]
  if (!bar || bar.silent) return []
  const last = index === song.bars.length - 1 && index > 0
  const out = last ? finalHit(song, bar) : [...drums(song, bar, index), ...pitched(song, bar, index)]
  return out
    .map((note, i) => ({
      ...note,
      // A few milliseconds and a few percent off, like hands.
      at: Math.max(0, note.at + (loose(index, i, 1) * 0.004 * song.tempo) / 60),
      force: note.force * (1 + 0.07 * loose(index, i, 2)),
    }))
    .sort((a, b) => a.at - b.at)
}

/** Steps to a beat. */
const stepsOf = (song: Arrangement) => (song.compound ? 3 : 4)

/** Where a step of a beat falls, swung as the groove or the song wants it. */
function moment(song: Arrangement, beat: number, step: number): number {
  if (song.compound) return beat + step / 3
  const long = { shuffle: 2 / 3, swing: 0.62 }[song.feel]
  const even = song.groove.swing ?? 0.5
  const at = long ? step / 4 : (step >> 1) / 2 + (step % 2) * (even / 2)
  if (!long) return beat + at
  return beat + (at < 0.5 ? at * 2 * long : long + (at - 0.5) * 2 * (1 - long))
}

/** The character of a pattern for this beat and step. Meters other than 4/4 and 6/8 leave out or repeat beats. */
function cell(song: Arrangement, pattern: string, since: number, beat: number, step: number): string {
  const clean = cellsOf(pattern)
  const steps = stepsOf(song)
  const own = song.compound ? 2 : 4
  const beats = clean.length / steps
  const inBar = song.beats === 3 && !song.compound ? [0, 1, 3][beat]! : song.beats > own ? beat % beats : beat
  const from = song.beats > own ? 0 : (since * own) % beats
  return clean[((from + inBar) % beats) * steps + step] ?? '-'
}

/** Too fast for hands: the soft notes in between go. */
function hurried(song: Arrangement, step: number, sign: string): boolean {
  if (song.compound) return song.tempo > 105 && step === 1 && !/[XDU]/.test(sign)
  return song.tempo > 140 && step % 2 === 1 && !/[XDU]/.test(sign)
}

function drums(song: Arrangement, bar: PlayedBar, index: number): PlayedNote[] {
  const { groove, beats, compound } = song
  const steps = stepsOf(song)
  const part = compound ? (bar.loud ? groove.loud6 : groove.quiet6) : bar.loud ? groove.loud : groove.quiet
  const fill = compound ? groove.fill6 : groove.fill
  const next = song.bars[index + 1]
  const fills = bar.left === 0 && bar.since >= 3 && next && !next.silent && (bar.loud || next.loud)
  const fillSteps = Math.min(beats * steps, cellsOf(Object.values(fill)[0]!).length)
  const fillFrom = fills ? beats * steps - fillSteps : Infinity
  const crash = bar.since === 0 && index > 0 && (bar.loud || song.bars[index - 1]!.loud)

  const out: PlayedNote[] = []
  const hit = (piece: Piece, at: number, force: number) => out.push({ part: 'drums', piece, at, force })

  for (const [name, pattern] of Object.entries(part.drums) as Array<[Piece, string]>) {
    for (let n = 0; n < beats * steps; n++) {
      if (n >= fillFrom && (!PERCUSSION.has(name) || fill[name])) break
      const [beat, step] = [Math.floor(n / steps), n % steps]
      const sign = BACKBEAT.has(name) ? backbeat(song, pattern, bar.since, n) : cell(song, pattern, bar.since, beat, step)
      const force = FORCE[sign]
      if (!force || hurried(song, step, sign)) continue
      // Room for the cymbal.
      if (crash && n === 0 && ['hat', 'ride', 'open', 'bell'].includes(name)) continue
      // The hat opens into every fifth bar.
      const opens = name === 'hat' && !bar.loud && !compound && !fills && bar.since % 4 === 3 && n === beats * steps - 2
      hit(opens ? 'open' : name, moment(song, beat, step), opens ? 0.5 : force)
    }
  }
  if (crash) hit('crash', 0, bar.loud ? 0.9 : 0.55)
  if (fills) {
    for (const [name, pattern] of Object.entries(fill as Drums) as Array<[Piece, string]>) {
      const clean = cellsOf(pattern)
      for (let i = 0; i < fillSteps; i++) {
        const n = fillFrom + i
        const force = FORCE[clean[clean.length - fillSteps + i]!]
        if (force) hit(name, moment(song, Math.floor(n / steps), n % steps), force)
      }
    }
  }
  return out
}

/** Kick and snare, at half or at double speed when the song says so. */
function backbeat(song: Arrangement, pattern: string, since: number, n: number): string {
  const steps = stepsOf(song)
  if (song.compound || (song.feel !== 'halftime' && song.feel !== 'double')) {
    return cell(song, pattern, since, Math.floor(n / steps), n % steps)
  }
  const bar = song.beats * steps
  if (song.feel === 'double') return cellsOf(pattern)[(n * 2) % 16] ?? '-'
  const at = (since % 2) * bar + n
  return at % 2 ? '-' : (cellsOf(pattern)[(at / 2) % 16] ?? '-')
}

/** The chord at a step, and the one after it. Null where nobody plays one. */
function chordsAt(song: Arrangement, bar: PlayedBar, index: number, n: number): { chord: string | null; next: string | null } {
  const named = (symbol: string | undefined) => (symbol && symbol !== NO_CHORD && harmonyOf(symbol) ? symbol : null)
  if (bar.chords.length === 0) return { chord: null, next: null }
  // A third of a bar never falls on a step exactly.
  const at = bar.at.findLastIndex((from) => from * song.beats * stepsOf(song) <= n + 0.001)
  // Until the first chord of a bar comes, the one before it holds.
  const chord = at < 0 ? song.bars[index - 1]?.chords.at(-1) : bar.chords[at]
  return { chord: named(chord), next: named(bar.chords[at + 1] ?? song.bars[index + 1]?.chords[0]) }
}

function pitched(song: Arrangement, bar: PlayedBar, index: number): PlayedNote[] {
  const { groove, beats, compound } = song
  const steps = stepsOf(song)
  const total = beats * steps
  const part = compound ? (bar.loud ? groove.loud6 : groove.quiet6) : bar.loud ? groove.loud : groove.quiet
  const at = (n: number) => (n >= total ? beats : moment(song, Math.floor(n / steps), n % steps))
  const chords = Array.from({ length: total }, (_, n) => chordsAt(song, bar, index, n))
  const changes = (n: number) => n > 0 && chords[n]!.chord !== chords[n - 1]!.chord
  const out: PlayedNote[] = []

  for (const name of ['bass', 'guitar', 'keys'] as const) {
    const plucked = /[1-6]-/.test(cellsOf(part[name]))
    const signs = chords.map((_, n) => {
      const sign = cell(song, part[name], bar.since, Math.floor(n / steps), n % steps)
      if (sign !== '.' && sign !== '-' && hurried(song, n % steps, sign)) return '.'
      return sign === '.' && changes(n) ? (name === 'bass' ? '1' : 'd') : sign
    })
    signs.forEach((sign, n) => {
      const { chord, next } = chords[n]!
      if (sign === '.' || sign === '-' || !chord) return
      let end = n + 1
      while (end < total && signs[end] === '.') end++
      let chordEnd = n + 1
      while (chordEnd < total && !changes(chordEnd)) chordEnd++
      const start = at(n)

      if (name === 'bass') {
        const key = bassKey(sign, chord, next)
        if (key === null) return
        const accent = n % steps === 0 ? 1 : 0.86
        out.push({ part: 'bass', sound: groove.bass, key, at: start, length: (at(end) - start) * 0.94, force: accent, ...(groove.bassCut ? { cut: groove.bassCut } : {}) })
        return
      }

      const { sound, voicing } = groove[name]
      const keys = voicingOf(chord, voicing)
      const digit = Number(sign)
      if (digit) {
        // One string of the chord. On a guitar it rings on with the others, unless they are all stopped.
        const rings = name === 'guitar' && !plucked
        const key = keys[(digit - 1) % keys.length]! + 12 * Math.floor((digit - 1) / keys.length)
        const played = plucked && sound === 'guitar-clean' ? 'guitar-muted' : sound
        out.push({ part: name, sound: played, key, at: start, length: (rings ? at(chordEnd) : at(end)) - start, force: n % steps === 0 ? 1.45 : 1.2 })
        return
      }
      out.push(...strike(song, name, sound, keys, sign, start, at(end) - start))
    })
  }
  return out
}

/** A whole chord: the strings one after the other, or all keys at once. */
function strike(
  song: Arrangement, part: 'guitar' | 'keys', sound: string, keys: number[], sign: string, at: number, length: number,
): PlayedNote[] {
  const up = sign === 'U' || sign === 'u'
  const muted = sign === 'x'
  // The hand turns before it reaches the low strings.
  const strings = part === 'keys' ? keys : up ? keys.slice(-4).reverse() : keys
  const gap = part === 'keys' ? 0 : ((STRUM[sound] ?? 0.005) * song.tempo) / 60
  // The more notes, the softer each.
  const force = (muted ? 0.45 : FORCE[sign]!) * Math.sqrt(3 / strings.length)
  return strings.map((key, i) => ({
    part,
    sound,
    key,
    at: at + i * gap,
    length: muted ? (0.028 * song.tempo) / 60 : sign === 'm' ? Math.min(length, 0.45) : length * 0.97,
    force,
    ...(sign === 'm' ? { cut: PALM_CUT } : {}),
  }))
}

/** The last bar: everybody together on the one, and let it ring. */
function finalHit(song: Arrangement, bar: PlayedBar): PlayedNote[] {
  const { groove, beats } = song
  const out: PlayedNote[] = [
    { part: 'drums', piece: 'kick', at: 0, force: 1 },
    { part: 'drums', piece: 'crash', at: 0, force: 0.9 },
  ]
  const chord = chordsAt(song, bar, song.bars.length - 1, 0).chord
  if (!chord) return out
  const key = bassKey('1', chord, null)
  if (key !== null) out.push({ part: 'bass', sound: groove.bass, key, at: 0, length: beats, force: 1, ...(groove.bassCut ? { cut: groove.bassCut } : {}) })
  for (const part of ['guitar', 'keys'] as const) {
    out.push(...strike(song, part, groove[part].sound, voicingOf(chord, groove[part].voicing), 'D', 0, beats))
  }
  return out
}

/** The recordings a groove needs. */
export function instrumentsOf(groove: Groove): string[] {
  const parts = [groove.quiet, groove.loud, groove.quiet6, groove.loud6]
  const plucks = groove.guitar.sound === 'guitar-clean' && parts.some((part) => /[1-6]-/.test(cellsOf(part.guitar)))
  return [groove.kit, 'percussion', groove.bass, groove.guitar.sound, ...(plucks ? ['guitar-muted'] : []), groove.keys.sound]
}

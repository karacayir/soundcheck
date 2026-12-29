import { Chord, Note } from 'tonal'
import type { Voicing } from './grooves'

/** From chord symbols to the keys that each instrument plays. */

const QUALITY_FALLBACK: Array<[RegExp, number[]]> = [
  [/^(?:min|m|-)(?:maj|Maj|M)7/, [0, 3, 7, 11]],
  [/^(?:maj|M|\^)7/, [0, 4, 7, 11]],
  [/^(?:maj|M)/, [0, 4, 7]],
  [/^(?:min|m|-)7/, [0, 3, 7, 10]],
  [/^(?:min|m|-)6/, [0, 3, 7, 9]],
  [/^(?:min|m|-)/, [0, 3, 7]],
  [/^(?:dim|o)7/i, [0, 3, 6, 9]],
  [/^(?:dim|o)/i, [0, 3, 6]],
  [/^(?:aug|\+)/i, [0, 4, 8]],
  [/^sus2/i, [0, 2, 7]],
  [/^sus/i, [0, 5, 7]],
  [/^7/, [0, 4, 7, 10]],
  [/^6/, [0, 4, 7, 9]],
  [/^9/, [0, 4, 7, 10, 14]],
]

const CHORD_RE = /^([A-G][#b]{0,2})(.*?)(?:\/([A-G][#b]{0,2}))?$/

export interface Harmony {
  /** 0 is C, 11 is B. */
  root: number
  /** The lowest note: the root, or what is written after the slash. */
  bass: number
  third: number
  fifth: number
  /** A seventh or a sixth, when the chord has one. */
  seventh: number | null
  /** Everything in the chord, in semitones above the root, without the slash bass. */
  tones: number[]
}

/**
 * Reads a chord symbol. Falls back to guessing the intervals, so oddities like
 * `Am#5` still make a sound rather than a hole in the arrangement.
 */
export function harmonyOf(symbol: string): Harmony | null {
  const match = symbol.match(CHORD_RE)
  if (!match) return null
  const root = Note.chroma(match[1]!)
  const bass = Note.chroma(match[3] ?? match[1]!)
  if (root === undefined || bass === undefined) return null
  const quality = match[2] ?? ''
  const tones = [...new Set(intervalsFromTonal(match[1]! + quality, root) ?? intervalsFromFallback(quality).map((n) => n % 12))]
  const first = (...wanted: number[]) => wanted.find((n) => tones.includes(n))
  return {
    root,
    bass,
    third: first(4, 3, 5, 2) ?? 7,
    fifth: first(7, 6, 8) ?? 7,
    seventh: first(10, 11, 9) ?? null,
    tones,
  }
}

const mod12 = (n: number) => ((n % 12) + 12) % 12
/** The lowest key of this name from `from` upwards. */
const above = (from: number, chroma: number) => from + mod12(chroma - from)

/** The stack of these notes, in whichever order lies nearest to `middle`. Neighbouring chords so move little. */
function stackNear(chromas: number[], middle: number): number[] {
  let best: number[] = []
  let off = Infinity
  for (let i = 0; i < chromas.length; i++) {
    const order = [...chromas.slice(i), ...chromas.slice(0, i)]
    for (let low = above(middle - 24, order[0]!); low < middle + 6; low += 12) {
      const stack = [low]
      for (const chroma of order.slice(1)) stack.push(above(stack.at(-1)! + 1, chroma))
      const distance = Math.abs(stack.reduce((sum, key) => sum + key, 0) / stack.length - middle)
      if (distance < off) [best, off] = [stack, distance]
    }
  }
  return best
}

/** Bottom note of the guitar and of the bass, as MIDI keys. */
const LOW_E = 40
const BASS_LOW_E = 28

/** The keys a chord is played with, from the bottom. */
export function voicingOf(symbol: string, voicing: Voicing): number[] {
  const harmony = harmonyOf(symbol)
  if (!harmony) return []
  const { root, bass, third, fifth, seventh, tones } = harmony
  if (voicing === 'power') {
    const low = above(LOW_E, root)
    return [low, low + fifth, low + 12]
  }
  if (voicing === 'barre') {
    const low = above(LOW_E, root)
    // Below A the shape of E, with six strings; from A up that of A, with five.
    const shape = [low, low + fifth, low + (seventh ?? 12), low + 12 + third, low + 12 + fifth]
    return low < 45 ? [...shape, low + 24] : shape
  }
  // With a seventh the bass can have the root to itself.
  const spare = tones.length > 3 && voicing !== 'wide' ? tones.filter((n) => n !== 0).slice(0, 4) : tones.slice(0, 4)
  const chord = spare.map((n) => mod12(root + n))
  if (voicing === 'top') return stackNear(chord.slice(0, 3), 66)
  const hand = stackNear(chord, 64)
  return voicing === 'wide' ? [above(36, bass), ...hand] : hand
}

/**
 * A step of the bass line: 1 3 5 7 of the chord, 8 the octave, `n` the next
 * chord's root and `a` the note that leads into it.
 */
export function bassKey(step: string, symbol: string, next: string | null): number | null {
  const harmony = harmonyOf(symbol)
  if (!harmony) return null
  const low = above(BASS_LOW_E, harmony.bass)
  const tone = (semitones: number) => above(low, harmony.root + semitones)
  const following = next && harmonyOf(next)
  switch (step) {
    case '3':
      return tone(harmony.third)
    case '7':
      // Without a seventh in the chord: the one that fits a minor chord, the sixth over a major one.
      return tone(harmony.seventh ?? (harmony.third === 3 ? 10 : 9))
    case '8':
      return low + 12
    case 'n':
      return following ? above(BASS_LOW_E, following.bass) : low
    case 'a': {
      const target = following ? above(BASS_LOW_E, following.bass) : low
      if (target !== low && target - 1 !== low) return target > BASS_LOW_E ? target - 1 : target + 11
      return tone(harmony.fifth)
    }
    case '5':
      return tone(harmony.fifth)
    default:
      return low
  }
}

function intervalsFromTonal(symbol: string, rootChroma: number): number[] | null {
  const chord = Chord.get(symbol)
  if (chord.empty || chord.notes.length === 0) return null
  const semis = chord.notes
    .map((note) => Note.chroma(note))
    .filter((c): c is number => c !== undefined)
    .map((c) => (((c - rootChroma) % 12) + 12) % 12)
  return semis.length ? semis : null
}

function intervalsFromFallback(quality: string): number[] {
  for (const [re, intervals] of QUALITY_FALLBACK) {
    if (re.test(quality)) return applyAlterations(intervals, quality)
  }
  return applyAlterations([0, 4, 7], quality)
}

function applyAlterations(intervals: number[], quality: string): number[] {
  let out = [...intervals]
  if (/#5|\+5/.test(quality)) out = out.map((i) => (i === 7 ? 8 : i))
  if (/b5/.test(quality)) out = out.map((i) => (i === 7 ? 6 : i))
  return out
}

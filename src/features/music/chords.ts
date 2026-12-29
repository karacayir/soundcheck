import { Chord, Note } from 'tonal'
import { harmonyOf } from '@/features/audio/harmony'
import { NO_CHORD } from './chart'
import { accidentalFor, mod12, parseKey, transposeChord } from './transpose'

/** What a musician means by what they typed, and which chords they are likely to want next. */

const SPOKEN: Array<[RegExp, string]> = [
  [/^(?:maj7|ma7|M7|\^7?|Δ7?)$/, 'maj7'],
  [/^(?:maj|M)$/, ''],
  [/^(?:min|mi|-)(?!or)/, 'm'],
  [/^(?:ø7?|h7?|m7\(b5\)|m7-5)$/, 'm7b5'],
  [/^(?:°7|o7)$/, 'dim7'],
  [/^(?:°|o)$/, 'dim'],
]
const FAMILY = /^(?:m(?!a)|maj|dim|aug|sus|add|\d|[#b(+])/

/** `am7` → `Am7`, `bb` → `Bb`, `c-7/g` → `Cm7/G`, `nc` → `N.C.`. Null when it is no chord. */
export function readChord(typed: string): string | null {
  const text = typed.trim().replaceAll('♯', '#').replaceAll('♭', 'b')
  if (/^(?:n\.?c\.?|nochord|x)$/i.test(text)) return NO_CHORD
  const match = text.match(/^([a-g])([#b]?)([^/\s]*)(?:\/([a-g])([#b]?))?$/i)
  if (!match) return null
  const [, letter, accidental, rest, bassLetter, bassAccidental] = match
  const quality = SPOKEN.reduce((q, [said, meant]) => q.replace(said, meant), rest!)
  const root = letter!.toUpperCase() + accidental!
  if (quality && !FAMILY.test(quality) && Chord.get(root + quality).empty) return null
  if (quality.length > 12) return null
  return root + quality + (bassLetter ? `/${bassLetter.toUpperCase()}${bassAccidental}` : '')
}

/** The endings a player reaches for, most wanted first. */
export const QUALITIES = ['', 'm', '7', 'm7', 'maj7', 'sus4', 'sus2', '5', '6', 'm6', '9', 'm9', 'add9', '7sus4', 'dim', 'dim7', 'm7b5', 'aug', '7#9', '7b9']

const PARTS = /^([A-G][#b]{0,2})(.*?)(?:\/([A-G][#b]{0,2}))?$/

export function chordParts(symbol: string): { root: string; quality: string; bass: string | null } | null {
  const match = symbol === NO_CHORD ? null : symbol.match(PARTS)
  return match ? { root: match[1]!, quality: match[2]!, bass: match[3] ?? null } : null
}

export const chordOf = (root: string, quality: string, bass: string | null) =>
  root + quality + (bass && Note.chroma(bass) !== Note.chroma(root) ? `/${bass}` : '')

const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']

/** The twelve notes, called what this key calls them. */
export function noteNames(key: string | null | undefined): string[] {
  return accidentalFor(key ?? undefined, 0) === 'flat' ? FLATS : SHARPS
}

/** From `N.C.` nothing, otherwise the notes as 0 (C) to 11 (B). */
export function notesOf(symbol: string): { root: number; bass: number; all: Set<number> } | null {
  const harmony = harmonyOf(symbol)
  if (!harmony) return null
  return { root: harmony.root, bass: harmony.bass, all: new Set(harmony.tones.map((n) => mod12(harmony.root + n))) }
}

const NUMERALS = ['I', '♭II', 'II', '♭III', 'III', 'IV', '♯IV', 'V', '♭VI', 'VI', '♭VII', 'VII']
/** In a minor key the third, sixth and seventh are low by nature. */
const MINOR_NUMERALS = ['I', '♭II', 'II', 'III', '♯III', 'IV', '♯IV', 'V', 'VI', '♯VI', 'VII', '♯VII']

/** `F` in C is IV, `Am` is vi. Null without a key. */
export function degreeOf(symbol: string, key: string | null | undefined): string | null {
  const tonic = parseKey(key ?? undefined)
  const harmony = chordParts(symbol) && harmonyOf(symbol)
  if (!tonic || !harmony) return null
  const numeral = (tonic.minor ? MINOR_NUMERALS : NUMERALS)[mod12(harmony.root - Note.chroma(tonic.tonic)!)]!
  if (harmony.third !== 3) return numeral
  const small = numeral.toLowerCase()
  return harmony.fifth === 6 ? `${small}°` : small
}

/** The chords that belong to a key, the home chord first. A minor key also has its major five. */
export function chordsInKey(key: string | null | undefined): string[] {
  const parsed = parseKey(key ?? undefined)
  if (!parsed) return []
  const inC = parsed.minor ? ['Cm', 'Ddim', 'Eb', 'Fm', 'Gm', 'G', 'Ab', 'Bb'] : ['C', 'Dm', 'Em', 'F', 'G', 'Am', 'Bdim']
  const up = Note.chroma(parsed.tonic)!
  const names = noteNames(key)
  return inC.map((symbol) => {
    const { root, quality } = chordParts(symbol)!
    return names[mod12(Note.chroma(root)! + up)]! + quality
  })
}

/** The key that most of these chords belong to, leaning towards the first and the last one. */
export function guessKey(symbols: string[]): string | null {
  const real = symbols.filter((symbol) => chordParts(symbol))
  if (real.length < 2) return null
  const plain = (symbol: string) => {
    const harmony = harmonyOf(symbol)
    return harmony ? `${harmony.root}${harmony.third === 3 ? 'm' : ''}` : ''
  }
  let best: { key: string; score: number } | null = null
  for (const minor of [false, true]) {
    for (let tonic = 0; tonic < 12; tonic++) {
      const key = transposeChord(minor ? 'Cm' : 'C', tonic, [1, 3, 5, 8, 10].includes(tonic) ? 'flat' : 'sharp')
      const own = new Set(chordsInKey(key).map(plain))
      const home = plain(key)
      const score =
        real.filter((symbol) => own.has(plain(symbol))).length / real.length +
        (plain(real[0]!) === home ? 0.15 : 0) +
        (plain(real.at(-1)!) === home ? 0.15 : 0) +
        (real.filter((symbol) => plain(symbol) === home).length / real.length) * 0.3
      if (!best || score > best.score) best = { key, score }
    }
  }
  return best!.score >= 0.8 ? best!.key : null
}

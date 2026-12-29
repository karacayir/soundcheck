import type { Cue, Section, Song } from '../../content/types.ts'
import type { ChartBar, ChartDoc, Frac, Timing } from './chart-schema.ts'

/** Shown in place of chords this version of the app cannot draw. */
export const UNDRAWABLE = 'Notation this version cannot show yet'

const SIMILE = new Set(['%', '/', '-'])
const NO_CHORD = new Set(['n.c.', 'nc', 'n.c', 'nochord'])

export function reduce(n: number, d: number): Frac {
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b))
  const g = gcd(n, d)
  return [n / g, d / g]
}

function meterParts(meter: string): [number, number] {
  const [top, bottom] = meter.split('/').map(Number)
  return [top!, bottom!]
}

/** `"| Am | C F |"` → bars, with several chords in a bar splitting it evenly. */
export function barsFromString(input: string | undefined, meter: string): ChartBar[] {
  const [top, bottom] = meterParts(meter)
  return (input ?? '')
    .split('|')
    .map((cell) => cell.trim())
    .filter(Boolean)
    .map((cell) => {
      const tokens = cell.split(/\s+/)
      if (tokens.length === 1 && SIMILE.has(tokens[0]!)) return { simile: true, chords: [] }
      return {
        chords: tokens.map((token, i) => ({
          at: reduce(i * top, tokens.length * bottom),
          symbol: NO_CHORD.has(token.toLowerCase()) ? 'N.C.' : token,
        })),
      }
    })
}

/**
 * Bars → bar string, or null when the string form cannot say what the bars
 * say. Callers must handle null rather than show a simplified chart.
 */
export function barsToString(bars: ChartBar[], meter: string): string | null {
  const [top, bottom] = meterParts(meter)
  const cells: string[] = []
  for (const bar of bars) {
    const { simile, chords, ...rest } = bar
    if (Object.values(rest).some((value) => value !== undefined)) return null
    if (simile) {
      cells.push('%')
      continue
    }
    if (chords.length === 0) return null
    const even = chords.every((chord, i) => {
      const [n, d] = reduce(i * top, chords.length * bottom)
      return chord.at[0] === n && chord.at[1] === d
    })
    if (!even) return null
    cells.push(chords.map((chord) => chord.symbol).join(' '))
  }
  return cells.length ? `| ${cells.join(' | ')} |` : null
}

/** Bars that are only counted: no chords, and nothing else marked on them. */
export function isBlank(bars: ChartBar[]): boolean {
  return bars.every(({ chords, ...rest }) => chords.length === 0 && Object.keys(rest).length === 0)
}

/** Bars with more on them than chords: another meter, an ending, a jump. No screen draws those yet. */
export function isUndrawable(bars: ChartBar[]): boolean {
  return bars.some(({ chords: _chords, simile: _simile, ...rest }) => Object.values(rest).some((value) => value !== undefined))
}

export function chartFromSong(song: Pick<Song, 'structure' | 'cues' | 'meter' | 'timing'>): ChartDoc {
  return {
    schema: 1,
    sections: song.structure.map((section) => {
      const bars = section.exact ?? barsFromString(section.chords, song.meter)
      return {
        id: section.id,
        label: section.label,
        repeat: section.repeat,
        ...(section.cue === undefined ? {} : { cue: section.cue }),
        bars: bars.length
          ? bars
          : Array.from({ length: section.bars ?? 0 }, () => ({ chords: [] })),
      }
    }),
    cues: song.cues,
    ...(song.timing === undefined ? {} : { timing: song.timing }),
  }
}

/**
 * The shape the screens read. A section they cannot draw yet comes out as
 * its number of empty bars with a note, never as a simplified, wrong chart.
 */
export function songPartsFromChart(
  chart: ChartDoc,
  meter: string,
): { structure: Section[]; cues: Cue[]; timing?: Timing } {
  return {
    structure: chart.sections.map((section) => {
      const blank = isBlank(section.bars)
      const chords = blank ? undefined : barsToString(section.bars, meter)
      if (chords === null && !isUndrawable(section.bars)) {
        return {
          id: section.id,
          label: section.label,
          repeat: section.repeat,
          ...(section.cue === undefined ? {} : { cue: section.cue }),
          exact: section.bars,
        }
      }
      if (chords === null) {
        return {
          id: section.id,
          label: section.label,
          repeat: section.repeat,
          cue: [section.cue, UNDRAWABLE].filter(Boolean).join(' · '),
          bars: section.bars.length,
        }
      }
      return {
        id: section.id,
        label: section.label,
        repeat: section.repeat,
        ...(section.cue === undefined ? {} : { cue: section.cue }),
        ...(chords === undefined ? {} : { chords }),
        ...(blank && section.bars.length ? { bars: section.bars.length } : {}),
      }
    }),
    cues: chart.cues,
    ...(chart.timing === undefined ? {} : { timing: chart.timing }),
  }
}

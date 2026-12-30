import type { Song } from '../../src/content/types.ts'
import type { ChartDoc, Timing } from '../../src/features/music/chart-schema.ts'
import { scoreOf, type ScoreLine } from '../../src/features/music/score.ts'
import { alike } from '../../src/features/music/stanzas.ts'
import type { Text } from './research.ts'

/**
 * When each line is sung, for the chart: from the texts that somebody timed
 * against the record. It only works for a chart that is as long as the record.
 */

interface Timed {
  seconds: number
  text: string
}

export function timedLines(timed: string): Timed[] {
  return timed.split('\n').flatMap((line) => {
    const match = line.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/)
    return match?.[3]?.trim() ? [{ seconds: Number(match[1]) * 60 + Number(match[2]), text: match[3] }] : []
  })
}

/** Which timed line is which of ours, both in the order they are sung. */
function pair(ours: string[], timed: Timed[]): Array<number | null> {
  const same = ours.map((line) => timed.map(({ text }) => alike(line, text)))
  const best = Array.from({ length: ours.length + 1 }, () => new Array<number>(timed.length + 1).fill(0))
  const ENOUGH = 0.6
  for (let i = ours.length - 1; i >= 0; i--) {
    for (let j = timed.length - 1; j >= 0; j--) {
      const here = same[i]![j]!
      best[i]![j] = Math.max(best[i + 1]![j]!, best[i]![j + 1]!, here > ENOUGH ? here + best[i + 1]![j + 1]! : 0)
    }
  }
  const out = new Array<number | null>(ours.length).fill(null)
  for (let i = 0, j = 0; i < ours.length && j < timed.length; ) {
    const here = same[i]![j]!
    if (here > ENOUGH && best[i]![j] === here + best[i + 1]![j + 1]!) out[i++] = timed[j++]!.seconds
    else if (best[i]![j] === best[i + 1]![j]) i++
    else j++
  }
  return out
}

const middle = (numbers: number[]) => [...numbers].sort((a, b) => a - b)[Math.floor(numbers.length / 2)] ?? 0

export interface Timed4Chart {
  timing: Timing
  lines: number
  placed: number
  /** How far the first lines of the sections are from the start of theirs, in beats: the middle one. */
  off: number
}

export function timingFor(song: Song, texts: Text[]): Timed4Chart | null {
  const { timing: _timing, ...plainly } = song
  const score = scoreOf(plainly)
  if (!score.bars || !score.lines.length || !song.tempo) return null
  // As they are written, not as they were estimated.
  const written = score.sections.flatMap((s) => score.lines.filter((l) => l.owner === s.id).sort((a, b) => a.index - b.index))
  const ours = written.map((line) => line.text)
  const seconds = texts
    .map((text) => pair(ours, timedLines(text.timed ?? '')))
    .sort((a, b) => b.filter((s) => s !== null).length - a.filter((s) => s !== null).length)[0]
  const placed = seconds?.filter((s) => s !== null).length ?? 0
  if (!seconds || placed < ours.length * 0.6) return null

  // Sections begin with their first line, give or take a pickup. That says when the record
  // begins and how fast it really is.
  const start = new Map(score.sections.map((s) => [s.id, s.from]))
  const firsts = written.flatMap((line, i) => (line.index === 0 && seconds[i] !== null ? [{ at: seconds[i]!, beat: start.get(line.owner)! }] : []))
  let best = { miss: Infinity, pace: 60 / song.tempo, zero: 0 }
  for (let permille = -25; permille <= 25; permille++) {
    const pace = (60 / song.tempo) * (1 + permille / 1000)
    const zero = middle(firsts.map(({ at, beat }) => at - beat * pace))
    const miss = firsts.reduce((sum, { at, beat }) => sum + Math.min(8, Math.abs((at - zero) / pace - beat)), Math.abs(permille) / 100)
    if (miss < best.miss) best = { miss, pace, zero }
  }
  const beatOf = (at: number) => (at - best.zero) / best.pace

  const timing: Timing = {}
  const all = score.bars * score.perBar
  let before = -Infinity
  written.forEach((line: ScoreLine, i) => {
    const at = seconds[i] === null ? null : Math.round(beatOf(seconds[i]!) * 2) / 2
    // Out of order or past the end: something was matched wrongly.
    const good = at !== null && at >= before && at < all
    if (good) before = at
    ;(timing[line.owner] ??= [])[line.index] = good ? at - start.get(line.owner)! : null
  })
  return { timing, lines: ours.length, placed, off: middle(firsts.map(({ at, beat }) => Math.abs(beatOf(at) - beat))) }
}

/** Lines that somebody placed in the app stay where they are. This only fills in the sections nobody touched. */
export function addTiming(chart: ChartDoc, found: Timing): ChartDoc {
  const placed = (lines: Array<number | null> | undefined) => lines?.some((beat) => beat !== null) ?? false
  const fresh = Object.entries(found).filter(([id, lines]) => placed(lines) && !placed(chart.timing?.[id]))
  return fresh.length ? { ...chart, timing: { ...chart.timing, ...Object.fromEntries(fresh) } } : chart
}

/** A draft that says nothing about it does not mean that it should go. */
export function keepTiming(next: ChartDoc, saved: ChartDoc | undefined): ChartDoc {
  if (next.timing || !saved?.timing) return next
  const kept = Object.entries(saved.timing).filter(([id]) => next.sections.some((s) => s.id === id))
  return kept.length ? { ...next, timing: Object.fromEntries(kept) } : next
}

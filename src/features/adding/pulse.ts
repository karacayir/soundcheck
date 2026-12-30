import type { HeardChords } from './types.ts'

/** How a recording is counted. */
export interface Pulse {
  meter: string
  /** Seconds. */
  bar: number
  /** Beats of a bar as the band counts them, so two in 6/8. */
  beats: number
  /** One of its bar lines, in seconds. */
  line: number
}

const middle = (numbers: number[]) => [...numbers].sort((a, b) => a - b)[numbers.length >> 1] ?? 0

/** The straight line through evenly spaced moments, also when a few are missing. */
export function steady(times: number[]): { every: number; from: number } | null {
  if (times.length < 4) return null
  const step = middle(times.slice(1).map((t, i) => t - times[i]!))
  let index = 0
  const at = times.map((t, i) => (i ? [(index += Math.max(1, Math.round((t - times[i - 1]!) / step))), t] : [0, t]) as [number, number])
  const [mx, my] = [0, 1].map((k) => at.reduce((sum, p) => sum + p[k]!, 0) / at.length) as [number, number]
  const every = at.reduce((sum, [x, y]) => sum + (x - mx) * (y - my), 0) / at.reduce((sum, [x]) => sum + (x - mx) ** 2, 0)
  return { every, from: my - every * mx }
}

/** Most songs are counted at this tempo or near it. */
const USUAL = 112
/** Hardly anybody counts faster or slower than this. */
const [SLOW, FAST] = [58, 165]
const unusual = (bpm: number) => Math.abs(Math.log2(bpm / USUAL)) + (bpm > FAST || bpm < SLOW ? 1 : 0)

/**
 * Beats can be heard twice as fast as people count them, or half as fast. The
 * shop's own number has the same trouble, but both seldom at once.
 */
export function pulseOf(heard: Pick<HeardChords, 'beats' | 'downs'>, shop: number | null): Pulse | null {
  const beat = steady(heard.beats)
  if (!beat || heard.downs.length < 2) return null
  const each = heard.downs.slice(1).map((down, i) => heard.beats.filter((b) => b >= heard.downs[i]! - 0.02 && b < down - 0.02).length)
  const count = middle(each)
  const line = heard.downs[0]!
  const bpm = 60 / beat.every
  const bar = beat.every * count
  if (count === 6) return { meter: '6/8', bar, beats: 2, line }
  if (count === 3) return bpm > 165 ? { meter: '6/8', bar: 2 * bar, beats: 2, line } : { meter: '3/4', bar, beats: 3, line }
  const beside = (a: number) => shop !== null && Math.abs(a / shop - 1) < 0.04
  const [best] = [1, 2, 0.5]
    .map((times) => ({ times, doubt: unusual(bpm * times) + (times === 1 ? 0 : 0.35) - (beside(bpm * times) ? 0.2 : 0) }))
    .sort((a, b) => a.doubt - b.doubt)
  return { meter: '4/4', bar: (beat.every * 4) / best!.times, beats: 4, line }
}

/** How a song is counted that nobody has heard yet, by what is known about it. */
export function counted(meter: string | undefined, bpm: number | null): Pulse {
  const [, top, bottom] = meter?.match(/^(\d{1,2})\/([48])$/) ?? []
  const n = Number(top)
  // Two beats of three in 6/8. Two in a bar is written as four.
  const threes = bottom === '8' && n % 3 === 0
  const known = threes ? { meter: `${n}/8`, beats: n / 3 } : bottom === '4' && n > 2 ? { meter: `${n}/4`, beats: n } : { meter: '4/4', beats: 4 }
  const tempo = bpm === null ? 110 : bpm > 165 ? bpm / 2 : bpm < (threes ? 40 : 62) ? bpm * 2 : bpm
  return { ...known, bar: (60 / tempo) * known.beats, line: 0 }
}

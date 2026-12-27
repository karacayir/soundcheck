import { rgb, type Ink } from './palette'

/**
 * Grain: a gradient printed as dust.
 *
 * It is a dither, not noise laid over a blur. Every cell works out how far
 * along the gradient it sits, gets knocked off that position at random, and
 * takes the colour of wherever it lands. Neighbouring inks scatter into each
 * other while the middle of each band stays solid.
 */

/** `clear` lets the page through, so grain settles into it without an edge. */
export type GrainInk = Ink | 'clear'

/** Position along the gradient (0–1) for each ink. */
export type Stops = ReadonlyArray<readonly [at: number, ink: GrainInk]>

/**
 * - `sweep`: an arc climbing from lower left to upper right.
 * - `across`: the same bands laid left to right, for wide, short strips.
 * - `down`: straight top to bottom, for the seam between two colours.
 */
export type Field = 'sweep' | 'across' | 'down'

const FIELDS: Record<Field, (u: number, v: number) => number> = {
  sweep: (u, v) => (v - 0.4 * (1 - u) ** 1.7) / (0.6 + 0.12 * u),
  across: (u, v) => u + (v - 0.5) * 0.22 * Math.sin(Math.PI * u),
  down: (_u, v) => v,
}

export interface GrainOptions {
  stops: Stops
  field: Field
  /** How far a cell can be knocked along the gradient. */
  spread: number
}

/** Small seeded PRNG, so a redraw never makes the texture shimmer. */
function mulberry32(seed: number): () => number {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const LUT_SIZE = 512

/** The gradient as a flat RGBA table, so the per-cell loop is only a lookup. */
function buildLut(stops: Stops): Uint8ClampedArray {
  const lut = new Uint8ClampedArray(LUT_SIZE * 4)
  const inks = stops.map(([at, ink], i) => {
    if (ink !== 'clear') return { at, color: [...rgb(ink), 255] }
    // Clear borrows its neighbour's colour: only the opacity should fade.
    const neighbour = [stops[i + 1], stops[i - 1]].find((s) => s && s[1] !== 'clear')
    return { at, color: [...(neighbour ? rgb(neighbour[1] as Ink) : [0, 0, 0]), 0] }
  })
  let i = 0
  for (let n = 0; n < LUT_SIZE; n++) {
    const t = n / (LUT_SIZE - 1)
    while (i < inks.length - 2 && t > inks[i + 1]!.at) i++
    const from = inks[i]!
    const to = inks[Math.min(i + 1, inks.length - 1)]!
    const k = to.at === from.at ? 0 : Math.min(1, Math.max(0, (t - from.at) / (to.at - from.at)))
    for (let c = 0; c < 4; c++) {
      lut[n * 4 + c] = from.color[c]! + (to.color[c]! - from.color[c]!) * k
    }
  }
  return lut
}

/** RGBA pixels for a `width` × `height` field of grain. */
export function renderGrain(
  width: number,
  height: number,
  { stops, field, spread }: GrainOptions,
): Uint8ClampedArray<ArrayBuffer> {
  const pixels = new Uint8ClampedArray(width * height * 4)
  const lut = buildLut(stops)
  const position = FIELDS[field]
  const random = mulberry32(0x5ca1ab1e)

  for (let y = 0; y < height; y++) {
    const v = height > 1 ? y / (height - 1) : 0
    for (let x = 0; x < width; x++) {
      const u = width > 1 ? x / (width - 1) : 0
      // Three uniforms summed: close enough to a bell curve, and bounded.
      const knock = (random() + random() + random() - 1.5) / 1.5
      const t = Math.min(1, Math.max(0, position(u, v) + knock * spread))
      const n = Math.round(t * (LUT_SIZE - 1)) * 4
      const o = (y * width + x) * 4
      pixels[o] = lut[n]!
      pixels[o + 1] = lut[n + 1]!
      pixels[o + 2] = lut[n + 2]!
      pixels[o + 3] = lut[n + 3]!
    }
  }
  return pixels
}

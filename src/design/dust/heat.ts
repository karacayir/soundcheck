/**
 * Colour is tempo. Slow songs are blue, the middle of the road is red, fast
 * ones are orange — everywhere dust appears, so once you have learned it on
 * the setlist you can read it on a song.
 */
const COOL_BPM = 70
const HOT_BPM = 150

/** 0 (slow, blue) to 1 (fast, orange). Unknown tempos sit in the middle. */
export function tempoHeat(bpm: number | null | undefined): number {
  if (!bpm) return 0.5
  return Math.min(1, Math.max(0, (bpm - COOL_BPM) / (HOT_BPM - COOL_BPM)))
}

/** One stretch of a set, measured in whatever unit the caller lays it out in. */
export interface Stretch {
  from: number
  to: number
  /** null is silence: a break, where the dust clears. */
  heat: number | null
  /** 0–1. How present this stretch is; songs you sit out are fainter. */
  presence: number
}

export const RIVER_SAMPLES = 64

/**
 * Resamples a set into an RGBA strip the shader can read: R is heat, G is how
 * wide the river runs, B is how dense it is.
 */
export function riverSamples(stretches: Stretch[], length: number): Uint8Array {
  const out = new Uint8Array(RIVER_SAMPLES * 4)
  for (let i = 0; i < RIVER_SAMPLES; i++) {
    const at = ((i + 0.5) / RIVER_SAMPLES) * length
    const here = stretches.find((s) => at >= s.from && at < s.to)
    const heat = here?.heat ?? null
    const presence = here && heat !== null ? here.presence : 0
    // Through a break the colour carries on underneath, so the edges of the
    // gap fade in the neighbouring song's colour instead of flashing blue.
    const shown = heat ?? nearestHeat(stretches, at)
    out[i * 4] = Math.round(shown * 255)
    out[i * 4 + 1] = Math.round(presence * (0.45 + 0.55 * shown) * 255)
    out[i * 4 + 2] = Math.round(presence * 255)
    out[i * 4 + 3] = 255
  }
  return blur(blur(out))
}

/** Songs run into each other; only a break is allowed to look like a gap. */
function blur(strip: Uint8Array): Uint8Array {
  return strip.map((here, i) => {
    const before = strip[i - 4] ?? here
    const after = strip[i + 4] ?? here
    return Math.round((before + 2 * here + after) / 4)
  })
}

function nearestHeat(stretches: Stretch[], at: number): number {
  let best = 0.5
  let bestDistance = Infinity
  for (const s of stretches) {
    if (s.heat === null) continue
    const distance = Math.max(s.from - at, at - s.to, 0)
    if (distance < bestDistance) {
      bestDistance = distance
      best = s.heat
    }
  }
  return best
}

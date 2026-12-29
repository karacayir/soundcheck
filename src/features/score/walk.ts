/**
 * Going through a song next to a band that plays it. Nobody hears this and
 * nothing listens, so it only knows how long each part takes, and what the
 * reader tells it: by scrolling, roughly, or by a tap, exactly.
 */
export interface Walk {
  /** The song was on this beat at `since`, in milliseconds. */
  beat: number
  since: number
  running: boolean
  bpm: number
  /** The tempo that somebody set. What is learnt stays close to it. */
  set: number
  /** The last time that somebody said exactly where the band is. */
  known: { beat: number; at: number } | null
}

export const walkAt = (bpm: number): Walk => ({ beat: 0, since: 0, running: false, bpm, set: bpm, known: null })

export const beatAt = (walk: Walk, now: number) => (walk.running ? walk.beat + ((now - walk.since) / 60_000) * walk.bpm : walk.beat)

export const start = (walk: Walk, now: number): Walk => ({ ...walk, since: now, running: true, known: { beat: walk.beat, at: now } })

export const pause = (walk: Walk, now: number): Walk => ({ ...walk, beat: beatAt(walk, now), running: false, known: null })

/** Scrolled to here. Near enough to go on from, and not to learn from. */
export const moved = (walk: Walk, beat: number, now: number): Walk => ({ ...walk, beat, since: now, known: null })

/** By hand. */
export const paced = (walk: Walk, bpm: number, now: number): Walk => ({
  ...walk,
  beat: beatAt(walk, now),
  since: now,
  bpm,
  set: bpm,
  known: walk.known && { beat: beatAt(walk, now), at: now },
})

const LEARN_FROM_BARS = 8
/** After this many bars between two taps, the tempo between them is the tempo. */
const SURE_AFTER_BARS = 32
const FARTHEST = 0.15

/** The band is on this beat right now. Twice in a row also tells how fast it plays. */
export function exactly(walk: Walk, beat: number, now: number, perBar: number): Walk {
  const next = { ...walk, beat, since: now }
  if (!walk.running) return next
  const { known } = walk
  const bars = known ? (beat - known.beat) / perBar : 0
  const bpm = known && now > known.at ? ((beat - known.beat) / (now - known.at)) * 60_000 : 0
  // Farther off than that, they did not play it as it is written, or it was a slip of the finger.
  const fits = bars >= LEARN_FROM_BARS && Math.abs(bpm / walk.set - 1) <= FARTHEST
  const sure = Math.min(1, bars / SURE_AFTER_BARS)
  return { ...next, known: { beat, at: now }, bpm: fits ? walk.bpm + (bpm - walk.bpm) * sure : walk.bpm }
}

/* ------------------------------------------------------------ on the page -- */

/** What is played over these beats is written between these heights of the page. */
export interface Stretch {
  from: number
  to: number
  top: number
  bottom: number
}

/** The top of what is played stays in sight, with this much room above it. */
const ROOM = 12

/** A row of bars. The chords stand at its top, above any number of words, and are needed until the row is over. */
export const row = (from: number, to: number, top: number, bottom: number, line: number): Stretch => ({ from, to, top, bottom: Math.min(bottom, top + line - ROOM) })

/**
 * A part that is written once and played several times: `rows` are those of the
 * first time. Going all the way back up for every time through would only
 * confuse. So the page settles where all of it can be seen, waits, and leaves
 * with the last row of the last time. When it is taller than the screen, it
 * moves from row to row by what is missing, and no more. `line` and `free` are
 * measured on the screen.
 */
export function repeated(part: Stretch, times: number, rows: Stretch[], line: number, free: number): Stretch[] {
  const room = line - ROOM
  const tall = part.bottom - part.top
  if (tall <= room) return [part]
  const once = (part.to - part.from) / times
  const rest = part.top + room
  const more = Math.max(0, tall - (free - 2 * ROOM))
  const [first, last] = [rows[0]!, rows.at(-1)!]
  const arriving = (beat: number) => part.top + ((beat - part.from) / once) * (room + more)
  return Array.from({ length: times }, (_, time) =>
    rows.map((row): Stretch => {
      const beats = { from: row.from + time * once, to: row.to + time * once }
      if (!time) return { ...beats, top: arriving(row.from), bottom: Math.max(arriving(row.from), Math.min(arriving(row.to), row.top + room)) }
      const top = rest + (last.top > first.top ? (more * (row.top - first.top)) / (last.top - first.top) : 0)
      return { ...beats, top, bottom: time === times - 1 && row === last ? Math.max(top, row.bottom) : top }
    }),
  ).flat()
}

const mix = (a: number, b: number, t: number) => a + (b - a) * Math.min(1, Math.max(0, t))

export function heightOf(stretches: Stretch[], beat: number): number {
  const at = stretches.findLastIndex((s) => s.from <= beat)
  if (at < 0) return stretches[0]?.top ?? 0
  const here = stretches[at]!
  const next = stretches[at + 1]
  const to = next ? Math.min(here.to, next.from) : here.to
  if (beat <= to) return mix(here.top, here.bottom, to > here.from ? (beat - here.from) / (to - here.from) : 0)
  return next ? mix(here.bottom, next.top, (beat - to) / (next.from - to)) : here.bottom
}

/** What is played there. The same lines can come more than once: then the time that is closest to `near`. */
export function beatAtHeight(stretches: Stretch[], height: number, near: number): number {
  let best = { off: Infinity, away: Infinity, beat: near }
  for (const s of stretches) {
    const off = Math.max(s.top - height, height - s.bottom, 0)
    const beat = s.from + (s.to - s.from) * (s.bottom > s.top ? Math.min(1, Math.max(0, (height - s.top) / (s.bottom - s.top))) : 0)
    const away = Math.abs(beat - near)
    if (off < best.off - 0.5 || (off <= best.off + 0.5 && away < best.away)) best = { off, away, beat }
  }
  return best.beat
}

/** Pairs of a height of the page, and how far it has to be scrolled for it. Both only grow. */
export type Rail = Array<[height: number, scroll: number]>

/**
 * The place in the song is kept at one line of the screen. The first and the
 * last lines cannot get there, as the page ends. So at both ends the page moves
 * half as fast as the song, and is on its way from the very first bar.
 */
export function railOf({ first, last, line, end }: { first: number; last: number; line: number; end: number }): Rail {
  if (end <= 0 || last <= first) return [[first, 0], [Math.max(last, first + 1), 0]]
  const above = line - first
  const below = last - end - line
  const from: [number, number] = above > 0 ? [first + 2 * above, above] : [first, Math.min(end, -above)]
  const to: [number, number] = below > 0 ? [last - 2 * below, end - below] : [last, Math.max(0, Math.min(end, last - line))]
  if (from[0] >= to[0]) return [[first, 0], [last, end]]
  return [[first, above > 0 ? 0 : from[1]], from, to, [last, below > 0 ? end : to[1]]]
}

function along(rail: Rail, value: number, x: 0 | 1, y: 0 | 1): number {
  if (value <= rail[0]![x]) return rail[0]![y]
  for (let i = 1; i < rail.length; i++) {
    const [a, b] = [rail[i - 1]!, rail[i]!]
    if (value <= b[x]) return b[x] > a[x] ? mix(a[y], b[y], (value - a[x]) / (b[x] - a[x])) : b[y]
  }
  return rail.at(-1)![y]
}

export const scrollFor = (rail: Rail, height: number) => along(rail, height, 0, 1)
export const heightAt = (rail: Rail, scroll: number) => along(rail, scroll, 1, 0)

/** One step of a page that has weight: it speeds up and slows down, and never overshoots. */
export function glide(at: number, to: number, speed: number, seconds: number, time = 0.45): { at: number; speed: number } {
  const w = 2 / time
  const x = w * seconds
  const k = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x)
  const off = at - to
  const t = (speed + w * off) * seconds
  return { at: to + (off + t) * k, speed: (speed - w * t) * k }
}

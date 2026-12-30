import type { ChartBar, ChartDoc, ChartSectionDoc, Timing } from '../music/chart-schema.ts'
import { beatsPerBar } from '../music/chart.ts'
import { reduce } from '../music/chart-doc.ts'
import { labelStanzas, plain } from '../music/stanzas.ts'
import { accidentalFor, transposeChord, transposeKey } from '../music/transpose.ts'
import { barsIn, barsLike, moved, shiftTo } from './known.ts'
import { counted as countedAs, pulseOf, type Pulse } from './pulse.ts'
import type { HeardChords, HeardPart, Known, Sheet, SungLine, Words, Written } from './types.ts'

/**
 * Makes a chart out of what was found out about a performance: the words, what
 * the listener heard, and what the chord reader made of a piece of the record.
 * Nothing here knows where any of it came from, and any of it may be missing.
 * What was heard goes before what is known, and that before a guess. No bar
 * stays empty, and the chart says which of its parts nobody heard.
 */
export interface Evidence {
  /** How long the performance is, in seconds. */
  seconds: number
  words: Words | null
  /** What was heard in it. Null: only the words of the record are known. */
  parts: HeardPart[] | null
  /** It is another performance than the record, with a tempo of its own. */
  another: boolean
  clips: Clip[]
  /** What the shop says. */
  bpm: number | null
  /** What is known about the song without listening, best first. */
  known?: Known[]
  /** Chords for every bar, by somebody who had this very chart in front of them. */
  written?: { layout: string; by: Written } | null
  /** Leave the holes in it. */
  bare?: boolean
}

/** A piece of the record, or all of the performance itself when somebody had a recording. */
export interface Clip {
  heard: HeardChords
  /** The lines that are sung in it, by its own clock. */
  sung: SungLine[]
  whole?: boolean
}

export interface Composed {
  key: string | null
  tempo: number | null
  meter: string
  chart: ChartDoc
  lyrics: string
  /** Seconds at which every section begins, for playing the video along. */
  starts: number[]
  /** Where the chords of a section come from, by its id, when most of them were not heard. */
  unheard: Record<string, 'known' | 'guess'>
  /** The names of the parts and how long they are. A chart that was filled in fits only this. */
  layout: string
  /** Which sections are from another song. */
  songs: Record<string, string>
}

/** Every different line of the words once, in the order they first come: what `n` counts. */
export function linesOf(words: Words | null): string[] {
  const seen = new Set<string>()
  return (words?.text ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => {
      const key = plain(line)
      return key && !/^\[[^\]]*\]$/.test(line) && !seen.has(key) && Boolean(seen.add(key))
    })
}

/* ----------------------------------------------------------------- parts -- */

/** The words of the record with the times that somebody gave them, as numbers of `linesOf`. */
function timedLines(words: Words | null): SungLine[] {
  const numbers = new Map(linesOf(words).map((line, i) => [plain(line), i + 1]))
  return (words?.timed ?? '').split('\n').flatMap((line) => {
    const m = line.match(/^\s*\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/)
    const n = m && numbers.get(plain(m[3]!))
    return n ? [{ n, at: Number(m[1]) * 60 + Number(m[2]) }] : []
  })
}

/** The parts as far as the words alone give them away. */
export function partsFromWords(words: Words | null, seconds: number): HeardPart[] | null {
  const timed = timedLines(words)
  const all = linesOf(words)
  if (timed.length < 4) return null
  const text = timed.map(({ n }) => all[n - 1]!)
  const parts: HeardPart[] = []
  let next = 0
  for (const { label, lines } of labelStanzas(withStanzas(words!.text, text))) {
    const sung = timed.slice(next, (next += lines.length))
    if (sung.length) parts.push({ label, from: sung[0]!.at, note: '', sung })
  }
  // Where nobody sings for long, something else happens.
  const out: HeardPart[] = parts[0]!.from > 4 ? [{ label: 'Intro', from: 0, note: '', sung: [] }] : []
  parts.forEach((part, i) => {
    out.push(part)
    const last = part.sung.at(-1)!.at
    const line = part.sung.length > 1 ? (last - part.from) / (part.sung.length - 1) : 4
    const end = parts[i + 1]?.from ?? seconds
    if (end - last - line > 9) out.push({ label: parts[i + 1] ? 'Interlude' : 'Outro', from: last + line, note: '', sung: [] })
  })
  return out
}

/** The lines as they are sung, with the empty lines that the text has between them. */
function withStanzas(text: string, sung: string[]): string {
  const breaks = new Set<string>()
  let before = ''
  for (const line of text.split('\n').map((l) => plain(l))) {
    if (!line && before) breaks.add(before)
    before = line
  }
  return sung.map((line, i) => (breaks.has(plain(line)) && plain(sung[i + 1] ?? '') !== plain(line) ? `${line}\n` : line)).join('\n')
}

const NOBODY_PLAYS = /^(talk|speech|applause|silence|crowd|end$|announce)/i
const kind = (label: string) => plain(label).replace(/\s*\d+$/, '')

/** The names a band would use, and nothing before the first note or after the last. */
function tidyParts(heard: HeardPart[], seconds: number): { parts: HeardPart[]; end: number } {
  const plays = heard.map((p) => !NOBODY_PLAYS.test(p.label) || p.sung.length > 0)
  const [first, last] = [plays.indexOf(true), plays.lastIndexOf(true)]
  if (first < 0) return { parts: [], end: seconds }
  const end = heard[last + 1]?.from ?? seconds
  const parts: HeardPart[] = []
  for (const part of heard.slice(first, last + 1)) {
    const before = parts.at(-1)
    // What a medley takes from another song goes by the name of that song.
    if (part.song) {
      if (before && before.song === part.song && plain(before.note) === plain(part.label)) before.sung = [...before.sung, ...part.sung]
      else parts.push({ ...part, label: part.song, note: [part.label.replace(/\s*\d+$/, ''), part.note].filter(Boolean).join(' · '), sung: [...part.sung] })
      continue
    }
    // Verses have numbers, everything else comes back under its own name.
    const label = NOBODY_PLAYS.test(part.label) ? 'Break' : /^verse/i.test(part.label) ? part.label.trim() : part.label.replace(/\s*\d+$/, '').trim()
    // A chorus twice in a row is one section to whoever plays it.
    if (before && plain(before.label) === plain(label)) {
      before.sung = [...before.sung, ...part.sung]
      before.note = [before.note, part.note].filter(Boolean).join(' · ')
    } else parts.push({ ...part, label, sung: [...part.sung] })
  }
  let verses = 0
  for (const part of parts) if (/^verse/i.test(part.label)) part.label = `Verse ${(verses += 1)}`
  return { parts, end }
}

/** Lines of the record that the listener missed go where the record has them. */
function fillIn(parts: HeardPart[], words: Words | null): void {
  const timed = timedLines(words)
  const all = parts.flatMap((p) => p.sung)
  const pairs = timed.flatMap((line) => {
    const near = all.filter((s) => s.n === line.n && Math.abs(s.at - line.at) < 3).sort((a, b) => Math.abs(a.at - line.at) - Math.abs(b.at - line.at))[0]
    return near ? [near.at - line.at] : []
  })
  // Only when they are clearly the same recording.
  if (pairs.length < 0.7 * timed.length) return
  const off = middle(pairs)
  for (const line of timed) {
    const at = line.at + off
    if (all.some((s) => s.n === line.n && Math.abs(s.at - at) < 2)) continue
    const part = parts.findLast((p) => (p.sung[0]?.at ?? p.from) <= at + 0.5)
    if (!part?.sung.length) continue
    part.sung = [...part.sung, { n: line.n, at }].sort((a, b) => a.at - b.at)
  }
}

const middle = (numbers: number[]) => [...numbers].sort((a, b) => a - b)[numbers.length >> 1] ?? 0

/* ------------------------------------------------------------------ bars -- */

/**
 * Bands play in fours and eights. How odd it is that a part has this many bars,
 * next to how much it costs to be off by some part of a bar. These numbers, and
 * the others down here, are the ones that came closest to the band's own charts.
 */
const odd = (bars: number) => (bars % 8 === 0 ? 0 : bars % 4 === 0 ? 0.1 : bars % 2 === 0 ? 0.9 : 1.6)
const off = (bars: number) => (bars * 1.5) ** 2
/** A recording fades out, or rings on. Where it ends says little. */
const END = { off: 0.1, odd: 0.6 }
/** How soon the count goes along with a band that speeds up. */
const GIVE = 0.45
/** Singers come in before the bar does: by this part of it. */
const EARLY = 0.1

interface Laid {
  /** Bars of every part. */
  bars: number[]
  /** When its first one begins, in seconds. */
  starts: number[]
}

/**
 * How many whole bars every part has. A part is heard to begin within half a
 * bar or so of where it does, so the lengths alone would add up wrongly: this
 * looks for the counts that fit all the beginnings at once, and lets the band
 * speed up or slow down a little on the way.
 */
export function layBars(heard: number[], end: number, bar: number): Laid {
  const from = heard.map((at, i) => (i ? at + EARLY * bar : at))
  type Way = { cost: number; at: number; bars: number[]; starts: number[] }
  let ways: Way[] = [{ cost: 0, at: from[0]!, bars: [], starts: [from[0]!] }]
  const edges = [...from.slice(1), end]
  edges.forEach((edge, i) => {
    const last = i === edges.length - 1
    ways = ways.flatMap((way) => {
      const near = Math.round((edge - way.at) / bar)
      return [near - 2, near - 1, near, near + 1, near + 2]
        .filter((bars) => bars >= 1)
        .map((bars) => {
          const even = way.at + bars * bar
          const miss = (edge - even) / bar
          const at = even + (last ? 0 : GIVE * miss * bar)
          const cost = way.cost + (last ? END.off * off(miss) + END.odd * odd(bars) : off(miss) + odd(bars))
          return { cost, at, bars: [...way.bars, bars], starts: [...way.starts, at] }
        })
    })
    ways = ways.sort((a, b) => a.cost - b.cost).slice(0, 150)
  })
  const best = ways[0]!
  return { bars: best.bars, starts: best.starts.slice(0, -1) }
}

/** The same with a recording of all of it, where every bar line was heard. */
function layOnLines(from: number[], end: number, lines: number[]): Laid {
  const bar = middle(lines.slice(1).map((t, i) => t - lines[i]!))
  const all = [...lines, lines.at(-1)! + bar]
  type Way = { cost: number; at: number; edges: number[] }
  const near = (time: number) => all.reduce((best, t, i) => (Math.abs(t - time) < Math.abs(all[best]! - time) ? i : best), 0)
  const start = near(from[0]!)
  let ways: Way[] = [{ cost: 0, at: start, edges: [start] }]
  for (const [i, edge] of [...from.slice(1), end].entries()) {
    const last = i === from.length - 1
    ways = ways
      .flatMap((way) =>
        [-2, -1, 0, 1, 2]
          .map((by) => near(edge) + by)
          .filter((to) => to > way.at && to < all.length)
          .map((to) => {
            const miss = off((edge - all[to]!) / bar)
            const cost = way.cost + (last ? END.off * miss + END.odd * odd(to - way.at) : miss + odd(to - way.at))
            return { cost, at: to, edges: [...way.edges, to] }
          }),
      )
      .sort((a, b) => a.cost - b.cost)
      .slice(0, 150)
  }
  const { edges } = ways[0] ?? { edges: [start, ...from.map((_, i) => start + i + 1)] }
  return { bars: from.map((_, i) => edges[i + 1]! - edges[i]!), starts: from.map((_, i) => all[edges[i]!] ?? all.at(-1)!) }
}

/** How much slower this performance is than the record: by how long the same lines take. */
export function slower(record: SungLine[], here: SungLine[]): number {
  const steps: Array<[number, number]> = []
  for (let i = 1; i < record.length; i++) {
    for (let j = 1; j < here.length; j++) {
      if (record[i]!.n !== here[j]!.n || record[i - 1]!.n !== here[j - 1]!.n) continue
      const [a, b] = [record[i]!.at - record[i - 1]!.at, here[j]!.at - here[j - 1]!.at]
      if (a > 0.8 && b > 0.8 && b / a > 0.6 && b / a < 1.6) steps.push([a, b])
    }
  }
  if (steps.length < 4) return 1
  const usual = middle(steps.map(([a, b]) => b / a))
  const good = steps.filter(([a, b]) => Math.abs(b / a / usual - 1) < 0.25)
  return good.reduce((sum, [, b]) => sum + b, 0) / good.reduce((sum, [a]) => sum + a, 0)
}

/** Where a clip begins in the performance, by the lines that are sung in both. Null when too few are. */
export function placeClip(clip: SungLine[], here: SungLine[], pace: number): number | null {
  const lines = clip.filter((l) => l.n)
  let best = { agree: 0, miss: Infinity, from: 0 }
  for (const a of lines) {
    for (const b of here) {
      if (a.n !== b.n) continue
      const from = b.at - a.at * pace
      const off = lines.flatMap((l) => {
        const misses = here.filter((h) => h.n === l.n).map((h) => h.at - l.at * pace - from).filter((m) => Math.abs(m) < 1.3)
        return misses.length ? [misses.sort((x, y) => Math.abs(x) - Math.abs(y))[0]!] : []
      })
      const miss = off.reduce((sum, m) => sum + Math.abs(m), 0) / off.length
      if (off.length > best.agree || (off.length === best.agree && miss < best.miss - 0.05)) best = { agree: off.length, miss, from: from + middle(off) }
    }
  }
  return best.agree >= Math.min(3, Math.max(2, lines.length)) ? best.from : null
}

/* ---------------------------------------------------------------- chords -- */

type Bar = Array<{ beat: number; symbol: string }>

/** What is played in the bar that begins here, on whole beats. */
function barAt(chords: HeardChords['chords'], from: number, length: number, beats: number): Bar {
  const beat = length / beats
  const out: Bar = []
  for (let i = 0; i < beats; i++) {
    const [a, b] = [from + i * beat, from + (i + 1) * beat]
    const most = chords
      .map((c) => ({ symbol: c.symbol, share: Math.min(b, c.to) - Math.max(a, c.from) }))
      .sort((x, y) => y.share - x.share)[0]
    if (!most || most.share <= 0) continue
    if (out.at(-1)?.symbol !== most.symbol) out.push({ beat: i, symbol: most.symbol })
  }
  // A change that was heard a beat late or early leaves one beat of the chord before or after.
  const around = (time: number) => chords.find((c) => c.from <= time && time < c.to)?.symbol
  if (out.length > 1 && out[1]!.beat === 1 && beats > 2 && out[0]!.symbol === around(from - beat)) out.splice(0, 2, { ...out[1]!, beat: 0 })
  if (out.length > 1 && out.at(-1)!.beat === beats - 1 && beats > 2 && out.at(-1)!.symbol === around(from + length + beat)) out.pop()
  return out
}

const same = (a: Bar, b: Bar) => a.length === b.length && a.every((c, i) => c.symbol === b[i]!.symbol && c.beat === b[i]!.beat)
const root = (symbol: string) => symbol.match(/^[A-G][#b]?/)?.[0] ?? symbol
const alike = (a: Bar, b: Bar) => root(a[0]?.symbol ?? '') === root(b[0]?.symbol ?? '')

/** The bar that most of these are. */
function usual(bars: Bar[]): Bar {
  const votes = bars.map((bar) => bars.filter((other) => same(bar, other)).length + 0.5 * bars.filter((other) => alike(bar, other)).length)
  return bars[votes.indexOf(Math.max(...votes))]!
}

/** Bars of one kind of section, by their place in it, with everything that was heard there. */
type Pool = Map<number, Bar[]>

/** The bars that what was heard goes round in, if it does. */
function roundOf(pool: Pool, bars: number): Bar[] | null {
  const known = [...pool.entries()]
  const places = new Set(known.map(([at]) => at))
  for (const round of [1, 2, 4, 8, 16]) {
    if (places.size < Math.max(4, round)) break
    const turns = Array.from({ length: round }, (_, i) => known.filter(([at]) => at % round === i).flatMap(([, heard]) => heard))
    if (turns.some((turn) => !turn.length)) continue
    const fits = turns.map((turn) => ({ all: turn.length, fit: turn.filter((bar) => alike(bar, usual(turn))).length }))
    const share = fits.reduce((sum, t) => sum + t.fit, 0) / fits.reduce((sum, t) => sum + t.all, 0)
    // Once through, and a little more: otherwise it may as well go on in another way.
    if (share < 0.85 || (round < bars && places.size < 1.5 * round)) continue
    return turns.map(usual)
  }
  return null
}

/** Fills a section of this many bars, as far as what was heard goes round in it. */
function goRound(pool: Pool, bars: number): Array<Bar | null> {
  const round = roundOf(pool, bars)
  return Array.from({ length: bars }, (_, i) => (pool.has(i) ? usual(pool.get(i)!) : (round?.[i % round.length] ?? null)))
}

/**
 * Some songs are the same few bars from beginning to end. One is when a part
 * goes round in them, and nothing that was heard of the other parts disagrees.
 */
function roundOfAll(pools: Map<string, Pool>): Bar[] | null {
  const [most, ...others] = [...pools.values()].sort((a, b) => b.size - a.size)
  const round = most && roundOf(most, Infinity)
  if (!round || round.length > 4) return null
  const bars = others.flatMap((pool) => [...pool].flatMap(([at, heard]) => heard.map((bar) => alike(bar, round[at % round.length]!))))
  const enough = bars.length >= 4 || (bars.length > 0 && most.size >= 3 * round.length)
  return enough && bars.filter(Boolean).length >= 0.85 * bars.length ? round : null
}

/* ----------------------------------------------------------------- whole -- */

const fraction = (beat: number, beats: number, meter: string) => {
  const [top, bottom] = meter.split('/').map(Number) as [number, number]
  return reduce(beat * (top / beats), bottom)
}

function asBar(bar: Bar | null, pulse: Pulse, name: (symbol: string) => string): ChartBar {
  return { chords: (bar ?? []).map(({ beat, symbol }) => ({ at: fraction(beat, pulse.beats, pulse.meter), symbol: name(symbol) })) }
}

/** Chords that somebody wrote for a bar, on its beats. Of three in a bar of four, the first is the long one. */
const onBeats = (chords: string[], beats: number): Bar => chords.slice(0, beats).map((symbol, i, all) => ({ beat: Math.ceil((i * beats) / all.length), symbol }))

/** The same bars again and again, as many as there is room for. */
const round = (bars: string[][] | null, count: number, beats: number): Array<Bar | null> =>
  Array.from({ length: count }, (_, i) => (bars?.length ? onBeats(bars[i % bars.length]!, beats) : null))

const idOf = (label: string, taken: Set<string>) => {
  const base = plain(label).replaceAll(' ', '-') || 'part'
  let id = base
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`
  taken.add(id)
  return id
}

export function compose({ seconds, words, parts: heard, another, clips, bpm: shop, known = [], written = null, bare = false }: Evidence): Composed | null {
  const record = timedLines(words)
  const { parts, end } = tidyParts(heard ?? partsFromWords(words, seconds) ?? [], seconds)
  if (!parts.length) return null
  if (!another) fillIn(parts, words)
  const sung = parts.flatMap((p) => p.sung)
  const pace = another ? slower(record, sung) : 1

  // Who knows the song counts it better than a shop does.
  const itself = known.filter((k) => !k.song)
  const bpm = itself.find((k) => k.tempo >= 40 && k.tempo <= 240)?.tempo ?? shop
  // Of several clips, the one with the most beats in it says how it is counted.
  const counted = clips.map((clip) => ({ clip, pulse: pulseOf(clip.heard, bpm) })).sort((a, b) => b.clip.heard.beats.length - a.clip.heard.beats.length)
  const best = counted.find((c) => c.pulse)
  const guess = countedAs(itself[0]?.meter, bpm)
  const pulse: Pulse = best?.pulse ? { ...best.pulse, bar: best.pulse.bar * pace } : { ...guess, bar: guess.bar * pace }

  const placed = clips.flatMap((clip) => {
    const from = clip.whole ? 0 : placeClip(clip.sung, sung, pace)
    return from === null ? [] : [{ clip, from }]
  })
  const whole = clips.find((clip) => clip.whole)
  const froms = parts.map((p) => p.from)
  const laid = whole ? layOnLines(froms, end, barLines(whole.heard, pulse.bar)[0]!) : layBars(froms, end, pulse.bar)
  const beat = pulse.bar / pulse.beats

  /* What was heard, by the kind of section and the place in it. */
  const pools = new Map<string, Pool>()
  const own = new Map<number, Pool>()
  for (const { clip, from } of placed) {
    for (const { part, index, line, length } of onto(barLines(clip.heard, pulse.bar / pace), from, pace, pulse.bar, laid)) {
      // The record goes on there, but this performance went over into another song.
      if (another && !clip.whole && parts[part]!.song) continue
      const bar = barAt(clip.heard.chords, line, length, pulse.beats)
      if (!bar.length) continue
      for (const [pool, key] of [[pools, kind(parts[part]!.label)], [own, part]] as Array<[Map<string | number, Pool>, string | number]>) {
        const places = pool.get(key) ?? new Map<number, Bar[]>()
        places.set(index, [...(places.get(index) ?? []), bar])
        pool.set(key, places)
      }
    }
  }
  const everywhere = roundOfAll(pools)
  /* What is known, in the key that was heard. */
  const sounds = clips.map((clip) => clip.heard)
  const fitted = known.map((k) => (k.song ? k : moved(k, shiftTo(sounds, k))))
  const mainly = fitted.find((k) => !k.song)
  const heardKey = best?.clip.heard.key ?? null
  // Half a minute can sound like another key than the song has. When everybody who knows it agrees, they are right.
  const names = new Set(fitted.flatMap((k) => (k.song ? [] : [transposeKey(k.key, 0) ?? k.key])))
  const key = (names.size === 1 && fitted.length > 1 ? mainly?.key : null) ?? heardKey ?? mainly?.key ?? null
  const layout = parts.map((part, i) => `${part.label} ${laid.bars[i]}`).join(', ')
  const filled = written?.layout === layout ? new Map(written.by.sections.map((s) => [s.n, s])) : null
  const accidental = accidentalFor(key ?? undefined, 0)
  const name = (symbol: string) => transposeChord(symbol, 0, accidental)
  const taken = new Set<string>()
  const timing: Timing = {}
  const unheard: Composed['unheard'] = {}
  const songs: Composed['songs'] = {}
  const all = linesOf(words)
  const lyrics: string[] = []
  const sections = parts.map<ChartSectionDoc>((part, i) => {
    const id = idOf(part.label, taken)
    const count = laid.bars[i]!
    if (part.song) songs[id] = part.song
    const mine = own.get(i)
    const pool = pools.get(kind(part.label))
    // What was heard in this very section goes before what others like it have.
    const direct = mine && goRound(mine, count)
    const shared = pool && goRound(pool, count)
    const bars = Array.from({ length: count }, (_, at) => (mine?.has(at) ? direct![at]! : (shared?.[at] ?? (part.song ? null : everywhere?.[at % everywhere.length]) ?? null)))
    const missing = bars.filter((bar) => !bar).length
    if (missing) {
      const about = part.song ? fitted.find((k) => k.song && plain(k.song) === plain(part.song!)) : mainly
      const theirs = filled?.get(i + 1)
      const like = about ? barsLike(part.song ? part.note : part.label, about) : null
      const sources = [round(theirs ? barsIn(theirs.bars) : null, count, pulse.beats), round(like && barsIn(like), count, pulse.beats)]
      bars.forEach((bar, at) => (bars[at] = bar ?? sources[0]![at] ?? sources[1]![at] ?? null))
      if (missing > count / 2) unheard[id] = theirs ? (theirs.known ? 'known' : 'guess') : like ? 'known' : 'guess'
    }
    const known = part.sung.filter((line) => line.n)
    if (known.length) {
      lyrics.push(`[${part.label}]\n${known.map((line) => all[line.n - 1]!).join('\n')}`)
      timing[id] = known.map((line) => Math.round(((line.at - laid.starts[i]!) / beat) * 2) / 2 || 0)
    }
    return { id, label: part.label, repeat: 1, ...(part.note ? { cue: part.note } : {}), bars: bars.map((bar) => asBar(bar, pulse, name)) }
  })
  if (!bare) leaveNoHoles(sections, key)
  return {
    key: key && name(key),
    tempo: best?.pulse || bpm !== null ? Math.round(60 / beat) : null,
    meter: pulse.meter,
    chart: { schema: 1, sections, cues: [], ...(Object.keys(timing).length ? { timing } : {}) },
    lyrics: lyrics.length ? lyrics.join('\n\n') : (words?.text ?? ''),
    starts: laid.starts,
    unheard,
    layout,
    songs,
  }
}

/** Nobody knows this song, and a part of it was never heard: then it goes like the part before it. A band corrects a chord faster than it finds one. */
function leaveNoHoles(sections: ChartSectionDoc[], key: string | null): void {
  const whole = sections.filter((s) => s.bars.some((bar) => bar.chords.length))
  if (!whole.length && !key) return
  const home: ChartBar = { chords: key ? [{ at: [0, 1], symbol: key }] : [] }
  sections.forEach((section, i) => {
    const full = section.bars.filter((bar) => bar.chords.length)
    const from = full.length ? full : (whole.findLast((s) => sections.indexOf(s) < i) ?? whole[0])?.bars.filter((bar) => bar.chords.length)
    section.bars = section.bars.map((bar, at) => (bar.chords.length ? bar : (from?.[at % from.length] ?? home)))
  })
}

/** The chart as somebody gets it who is to fill its holes. Only what was heard is in it. */
export function sheetOf(evidence: Evidence, about: Pick<Sheet, 'title' | 'artist' | 'version'>): { layout: string; sheet: Sheet; holes: number } | null {
  const heard = compose({ ...evidence, written: null, known: (evidence.known ?? []).map((k) => ({ ...k, sections: [] })), bare: true })
  if (!heard) return null
  const beats = beatsPerBar(heard.meter)
  const words = heard.lyrics.split(/\n\n/)
  let next = 0
  const sections = heard.chart.sections.map((section) => {
    const timing = heard.chart.timing?.[section.id]
    const lines = timing ? words[next++]!.split('\n').slice(1) : []
    const song = heard.songs[section.id]
    return {
      label: section.label,
      ...(song ? { song } : {}),
      bars: section.bars.map((bar) => bar.chords.map((chord) => chord.symbol).join(' ')),
      // How a line begins is enough to know which one it is.
      sung: lines.map((line, i) => ({ bar: Math.max(1, Math.floor((timing![i] ?? 0) / beats + 0.26) + 1), words: line.split(/\s+/).slice(0, 5).join(' ') })),
    }
  })
  const shifted = (evidence.known ?? []).map((k) => (k.song ? k : moved(k, shiftTo(evidence.clips.map((c) => c.heard), k))))
  return {
    layout: heard.layout,
    holes: sections.reduce((sum, s) => sum + s.bars.filter((bar) => !bar).length, 0),
    sheet: { ...about, key: heard.key, tempo: heard.tempo, meter: heard.meter, sections, known: shifted },
  }
}

/**
 * The bar lines that were heard in a clip, by its own clock, for bars of this
 * length. When it was counted twice as fast, every other one is one, and which
 * of them cannot be told yet: so there may be two ways.
 */
function barLines(heard: HeardChords, bar: number): number[][] {
  const { downs } = heard
  const step = middle(downs.slice(1).map((t, i) => t - downs[i]!)) || bar
  const every = Math.max(1, Math.round(bar / step))
  return Array.from({ length: every }, (_, k) => {
    const out: number[] = []
    for (const line of downs.slice(k).filter((_, i) => i % every === 0)) {
      // One that was missed.
      while (out.length && line - out.at(-1)! > 1.5 * bar) out.push(out.at(-1)! + bar)
      if (step > 1.5 * bar) out.push(line, line + step / 2)
      else out.push(line)
    }
    while (out.length && out[0]! - bar > -0.3 * bar) out.unshift(out[0]! - bar)
    return out
  })
}

/** Lays the bars of a clip over those of the performance: which bar of which part each of them is. */
function onto(ways: number[][], from: number, pace: number, bar: number, laid: Laid): Array<{ part: number; index: number; line: number; length: number }> {
  const place = (at: number) => {
    const part = Math.max(0, laid.starts.findLastIndex((start) => start <= at + 0.02 * bar))
    return { part, x: (at - laid.starts[part]!) / bar }
  }
  const tries = ways.map((lines) => {
    // How far off its lines are, as one number for all of them. They go round, so as an angle.
    const angles = lines.map((line) => 2 * Math.PI * place(from + line * pace).x)
    const off = Math.atan2(angles.reduce((sum, a) => sum + Math.sin(a), 0), angles.reduce((sum, a) => sum + Math.cos(a), 0)) / (2 * Math.PI)
    return { lines, off }
  })
  const { lines, off } = tries.sort((a, b) => Math.abs(a.off) - Math.abs(b.off))[0]!
  return lines.flatMap((line, i) => {
    const { part, x } = place(from + line * pace - off * bar)
    const index = Math.round(x)
    const next = lines[i + 1]
    return index < 0 || index >= laid.bars[part]! ? [] : [{ part, index, line, length: next && next - line < 1.5 * (bar / pace) ? next - line : bar / pace }]
  })
}

import type { HeardPart, SungLine } from './types.ts'

/** What the listener writes, read while it is still writing. */

export function secondsOf(time: string): number {
  return time.split(':').reduce((sum, part) => sum * 60 + Number(part), 0)
}

/** JSON that stops in the middle, up to the last thing in it that is complete. */
export function readSoFar(text: string): unknown {
  const open: string[] = []
  let quoted = false
  let good = ''
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!
    if (quoted) {
      if (c === '\\') i++
      else if (c === '"') quoted = false
    } else if (c === '"') quoted = true
    else if (c === '{' || c === '[') {
      open.push(c === '{' ? '}' : ']')
      if (c === '[') good = text.slice(0, i + 1) + [...open].reverse().join('')
    } else if (c === '}' || c === ']') {
      open.pop()
      good = text.slice(0, i + 1) + [...open].reverse().join('')
    }
  }
  try {
    return JSON.parse(good)
  } catch {
    return null
  }
}

/** Everything in it may be missing, or be something else. */
type Loose = Record<string, unknown>
const objects = (value: unknown): Loose[] => (Array.isArray(value) ? value.filter((v): v is Loose => typeof v === 'object' && v !== null) : [])
const inside = (text: string, name: string) => objects((readSoFar(text) as Loose | null)?.[name])
const words = (value: unknown) => (typeof value === 'string' ? value.trim() : '')
const timeOf = (value: unknown) => (typeof value === 'string' && value ? secondsOf(value) : NaN)

const linesOf = (sung: Loose[], known: number): SungLine[] =>
  sung.flatMap(({ n, at }) => (typeof n !== 'number' || !Number.isFinite(timeOf(at)) ? [] : [{ n: n >= 1 && n <= known ? n : 0, at: timeOf(at) }]))

/** The parts that are there so far. `known`: how many lines it was given to choose from. */
export function readParts(text: string, known: number): HeardPart[] {
  const parts: HeardPart[] = []
  for (const { label, song, from, note, sung } of inside(text, 'parts')) {
    const lines = linesOf(objects(sung), known)
    const at = from === undefined ? (lines[0]?.at ?? NaN) : timeOf(from)
    if (!words(label) || !Number.isFinite(at)) continue
    // Time does not go backwards.
    parts.push({ label: words(label), ...(words(song) ? { song: words(song) } : {}), from: Math.max(at, parts.at(-1)?.from ?? 0), note: words(note), sung: lines })
  }
  return parts
}

export const readStyle = (text: string): string | null => text.match(/"style"\s*:\s*"(\w+)"/)?.[1] ?? null

export const readLines = (text: string, known: number): SungLine[] => linesOf(inside(text, 'sung'), known)

/** How far it has listened, in seconds. */
export function heardUntil(text: string): number {
  const times = text.match(/"\d+:\d{2}(?:\.\d+)?"/g)
  return times ? secondsOf(times.at(-1)!.slice(1, -1)) : 0
}

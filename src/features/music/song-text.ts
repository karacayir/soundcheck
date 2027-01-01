import type { ChartBar } from './chart-schema'
import { barsFromString } from './chart-doc'
import { readChord } from './chords'
import { labelStanzas } from './stanzas'
import { joinStanzas } from './words'

/**
 * A song the way people have it written down: words alone, words with the
 * chords on the line above, or with `[Am]` between them. Headings may be there
 * or not. Every chord becomes a bar, unless the text has bar lines of its own.
 * That is a guess, and the quickest way to a chart that somebody can correct.
 */
export interface TextPart {
  label: string
  lines: string[]
  /** None: the text says nothing about what is played here. */
  bars: ChartBar[]
}

/** Stricter than for what is typed into the chart: "Go", "Ah" and "Be" are words here. */
const CHORD = /^[A-G][#b♯♭]?(?:maj|min|dim|aug|sus|add|m|M|°|ø|\+|-)?\d{0,2}(?:(?:maj|sus|add|[#b+-])\d{1,2}|sus|\([^)\s]{1,8}\))*(?:\/[A-G][#b♯♭]?)?$/
const SILENCE = /^(?:N\.?C\.?)$/
const TIMES = /^(?:\(?[x×](\d)\)?|\(?(\d)[x×]\)?)$/i
/** Bar lines, dashes and dots between chords. */
const BETWEEN = /^(?:\|+:?|:\|+|[-–—/.,*]+)$/
const isChord = (word: string) => SILENCE.test(word) || (CHORD.test(word) && readChord(word) !== null)

const PART = '(?:intro|verse|pre-?\\s?chorus|chorus|refrain|hook|bridge|middle 8|solo|interlude|instrumental|break(?:down)?|coda|ending|outro|giriş|kıta|nakarat|köprü|ara|çıkış)'
/** `[Chorus]`, `Chorus:`, `VERSE 2`, `Chorus x2`, and `Intro: Am F`, where the chords follow on the same line. */
const IN_BRACKETS = /^\s*\[([^\][]{1,60})\]\s*:?\s*$/
const WITH_COLON = new RegExp(`^\\s*(${PART}(?:\\s+\\d+)?)\\s*(?:\\(?[x×]\\d\\)?\\s*)?:\\s*(.*)$`, 'i')
const ALONE = new RegExp(`^\\s*\\(?(${PART.replace('|ara|', '|')}(?:\\s+\\d+)?)\\)?\\s*(?:\\(?[x×]\\d\\)?)?\\s*$`, 'i')
/** `[Verse 1: Somebody]`, as some pages say who sings it. */
const SUNG_BY = new RegExp(`^(${PART}(?:\\s+\\d+)?)\\s*:.*$`, 'i')
/** The six strings of a guitar, and what programs for singers write for themselves. */
const TAB = /^\s*[A-Ga-g]?[#b]?\s*[|:]?(?=(?:.*-){4})[-\d\s|hpbrxst/\\~()*.^]+$/
const DIRECTIVE = /^\s*\{.*\}\s*$/

type Row = { kind: 'heading'; label: string } | { kind: 'gap' } | { kind: 'line'; words: string; bars: ChartBar[] }

/** The bars of a line that has nothing but chords on it. Null when there are words on it. */
function chordsOnly(line: string, meter: string): ChartBar[] | null {
  const tokens = line.replaceAll('|', ' | ').split(/\s+/).filter(Boolean).map((t) => t.replace(/^[([](.+)[)\]]$/, '$1'))
  const times = Number(tokens.map((t) => t.match(TIMES)).find(Boolean)?.slice(1).find(Boolean) ?? 1)
  const rest = tokens.filter((t) => !TIMES.test(t))
  if (!rest.some(isChord) || !rest.every((t) => isChord(t) || BETWEEN.test(t) || t === '%')) return null
  const named = rest.map((t) => (isChord(t) ? readChord(t)! : t))
  const typed = named.includes('|')
    ? named.filter((t) => t === '|' || t === '%' || !BETWEEN.test(t)).join(' ')
    : named.filter((t) => !BETWEEN.test(t)).join(' | ')
  const bars = barsFromString(typed, meter)
  return Array.from({ length: Math.max(1, times) }, () => bars).flat()
}

const BRACKETS = /\[([^\][]+)\]/g
const capital = (label: string) => (label === label.toUpperCase() ? label[0] + label.slice(1).toLowerCase() : label[0]!.toUpperCase() + label.slice(1))

function rowsOf(text: string, meter: string): Row[] {
  return text.replace(/\r\n?/g, '\n').replaceAll('\t', '    ').split('\n').flatMap((line): Row[] => {
    if (!line.trim()) return [{ kind: 'gap' }]
    if (TAB.test(line) || DIRECTIVE.test(line)) return []
    const inside = line.match(IN_BRACKETS)?.[1]?.trim()
    // `[A]` is how many bands call a part. `[Am]` can only be a chord.
    if (inside && !(inside.length > 1 && isChord(inside))) return [{ kind: 'heading', label: inside.replace(SUNG_BY, '$1') }]
    const colon = line.match(WITH_COLON)
    if (colon) {
      const label: Row = { kind: 'heading', label: capital(colon[1]!) }
      return colon[2]!.trim() ? [label, ...rowsOf(colon[2]!, meter)] : [label]
    }
    const alone = line.match(ALONE)?.[1]
    if (alone) return [{ kind: 'heading', label: capital(alone) }]
    const bars = chordsOnly(line, meter)
    if (bars) return [{ kind: 'line', words: '', bars }]
    const inline = [...line.matchAll(BRACKETS)].flatMap(([, word]) => (isChord(word!.trim()) ? [readChord(word!.trim())!] : []))
    const words = line.replace(BRACKETS, (all, word: string) => (isChord(word.trim()) ? '' : all)).trim()
    return [{ kind: 'line', words, bars: barsFromString(inline.join(' | '), meter) }]
  })
}

const kindOf = (label: string) => label.toLowerCase().replace(/\s*\d+$/, '').trim()

/** The parts of a song, by their headings or, without any, by what comes back. */
export function readSongText(text: string, meter: string): TextPart[] {
  const rows = rowsOf(text, meter)
  const parts = rows.some((row) => row.kind === 'heading') ? byHeadings(rows) : byStanzas(rows)
  return parts.flatMap((part, i) => {
    const before = parts.slice(0, i)
    const same = before.findLast((other) => other.label === part.label && other.lines.length)
    // "[Chorus]" and nothing below it: the same one again.
    const again = !part.lines.length && !part.bars.length ? same : undefined
    // Whoever wrote the chords over the first verse did not write them over the others.
    const like = part.bars.length ? part : before.findLast((other) => kindOf(other.label) === kindOf(part.label) && other.bars.length)
    const bars = (like?.bars ?? []).map((bar, at) => (bar.simile && at === 0 ? { chords: [] } : bar))
    return [{ label: part.label, lines: again?.lines ?? part.lines, bars }]
  })
}

function byHeadings(rows: Row[]): TextPart[] {
  const parts: TextPart[] = []
  for (const row of rows) {
    if (row.kind === 'heading') parts.push({ label: row.label, lines: [], bars: [] })
    if (row.kind !== 'line') continue
    // Before the first heading.
    if (!parts.length) parts.push({ label: '', lines: [], bars: [] })
    const part = parts.at(-1)!
    if (row.words) part.lines.push(row.words)
    part.bars.push(...row.bars)
  }
  const [first] = parts
  if (first && !first.label) first.label = first.lines.length ? 'Verse 1' : 'Intro'
  return parts
}

function byStanzas(rows: Row[]): TextPart[] {
  /* Chords with nothing sung to them before the next empty line are a part without words. */
  const blocks: Array<Extract<Row, { kind: 'line' }>[]> = [[]]
  for (const row of rows) {
    if (row.kind === 'gap') blocks.push([])
    else if (row.kind === 'line') blocks.at(-1)!.push(row)
  }
  const real = blocks.filter((block) => block.length)
  const sung = real.filter((block) => block.some((line) => line.words))
  const stanzas = labelStanzas(sung.map((block) => block.flatMap((line) => line.words || []).join('\n')).join('\n\n'))
  const parts: TextPart[] = []
  let [stanza, line] = [0, 0]
  real.forEach((block, i) => {
    if (!sung.includes(block)) {
      parts.push({ label: !stanza && !line ? 'Intro' : real.slice(i).some((b) => sung.includes(b)) ? 'Interlude' : 'Outro', lines: [], bars: block.flatMap((l) => l.bars) })
      return
    }
    let waiting: ChartBar[] = []
    for (const { words, bars } of block) {
      waiting = [...waiting, ...bars]
      if (!words) continue
      const { label, lines } = stanzas[stanza]!
      if (!line) parts.push({ label, lines: [], bars: [] })
      const part = parts.at(-1)!
      part.lines.push(words)
      part.bars.push(...waiting)
      waiting = []
      line += 1
      if (line === lines.length) [stanza, line] = [stanza + 1, 0]
    }
    // What is played after its last line.
    parts.at(-1)!.bars.push(...waiting)
  })
  return parts
}

/** The words alone, as they are kept with a song. */
export const wordsOfParts = (parts: TextPart[]): string => joinStanzas(parts.filter((part) => part.lines.length).map(({ label, lines }) => ({ heading: label, text: lines.join('\n') })))

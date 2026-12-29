/**
 * Where the words go on the chart.
 *
 * The words are plain text under `[Verse 1]` headings, and the chart is a list
 * of sections with names of its own. Nobody has to connect the two: a heading
 * belongs to the section of the same name, in the order they are played. Inside
 * a section every line has a beat it begins on. Somebody may have placed it;
 * the rest are worked out from how many lines share how many bars.
 *
 * Measured on the February set against the records, a line that nobody placed
 * is off by a quarter of a bar in the middle case, and 4 out of 5 are within
 * one bar.
 */

const HEADING = /^\s*\[([^\]]{1,60})\]\s*$/

/** Small letters without accents or dashes, so that "Pre-Chorus" is "prechorus". */
function plainLabel(label: string): string {
  return label
    .toLocaleLowerCase('en')
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .replace(/ı/g, 'i')
    .replace(/(?<=\p{L})-(?=\p{L})/gu, '')
    .trim()
}

/** "Chorus (slow)" and "Chorus — out" are kinds of "chorus". */
const kindOf = (label: string) => plainLabel(label).replace(/\s*[(—–-].*$/, '')
const withoutNumber = (kind: string) => kind.replace(/\s*\d+$/, '')

/** How sure it is that a heading means this section. 0: it does not. */
function likeness(section: string, heading: string | null): number {
  if (!heading) return 0
  if (plainLabel(section) === plainLabel(heading)) return 3
  if (kindOf(section) === kindOf(heading)) return 2.5
  return withoutNumber(kindOf(section)) === withoutNumber(kindOf(heading)) ? 1 : 0
}

/**
 * Which section each stanza is sung in, both in the order they come. Every
 * stanza gets one, as long as there are sections at all. Several can share one.
 * `named`: found by its name, and not only because there was room.
 */
export function placeStanzas(sections: string[], headings: Array<string | null>): Array<{ at: number; named: boolean }> {
  if (!sections.length) return []
  const [n, m] = [sections.length, headings.length]
  // The most agreement that is left from section i and stanza j on.
  const left = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      const here = likeness(sections[i]!, headings[j]!)
      left[i]![j] = Math.max(left[i + 1]![j]!, left[i]![j + 1]!, here ? here + left[i + 1]![j + 1]! : 0)
    }
  }
  const at = new Array<number>(m).fill(-1)
  for (let i = 0, j = 0; i < n && j < m; ) {
    const here = likeness(sections[i]!, headings[j]!)
    if (here && left[i]![j] === here + left[i + 1]![j + 1]!) at[j++] = i++
    else if (left[i]![j] === left[i + 1]![j]) i++
    else j++
  }

  // A heading that is not on the chart goes into a section nobody claimed, or else runs on from the one before.
  const named = at.map((i) => i !== -1)
  let taken = -1
  for (let j = 0; j < m; j++) {
    if (at[j] === -1) {
      const next = at.slice(j).find((i) => i !== -1) ?? n
      at[j] = taken + 1 < next ? taken + 1 : Math.max(0, taken)
    }
    taken = at[j]!
  }
  return at.map((i, j) => ({ at: i, named: named[j]! }))
}

/** The words of "Chorus" also run through "Chorus (fast)" after it, when that has none of its own. */
export function runsOnto(from: string, next: string): boolean {
  return kindOf(next) === kindOf(from) || plainLabel(next).startsWith(`${plainLabel(from)} `)
}

export function syllables(text: string): number {
  return Math.max(1, text.toLocaleLowerCase('tr').match(/[aeıioöuüyâîû]+/g)?.length ?? 1)
}

/** Where lines begin that nobody has placed, in beats, when they share this many beats. */
function spread(lines: string[], beats: number, perBar: number): number[] {
  const bars = beats / perBar
  // Most songs give every line the same whole number of bars, and rest at the end.
  for (const each of [8, 4, 2, 1, 0.5]) {
    const needed = lines.length * each
    if (needed <= bars + 0.01 && needed >= bars * 0.7) return lines.map((_, i) => i * each * perBar)
  }
  // Otherwise half by the number of lines, half by how much there is to sing.
  const weights = lines.map(syllables)
  const all = weights.reduce((a, b) => a + b, 0)
  let sung = 0
  return lines.map((_, i) => {
    const share = (i / lines.length + sung / all) / 2
    sung += weights[i]!
    return Math.round((share * beats) / (perBar / 2)) * (perBar / 2)
  })
}

/** The beat each line begins on. What somebody placed stays put, and the rest is spread out in between. */
export function timeLines(lines: string[], placed: Array<number | null>, beats: number, perBar: number): number[] {
  const known = lines.map((_, i) => placed[i] ?? null)
  const out: number[] = []
  let from = 0
  while (from < lines.length) {
    let until = from + 1
    while (until < lines.length && known[until] === null) until++
    const start = known[from] ?? 0
    const end = until < lines.length ? known[until]! : Math.max(beats, start)
    for (const at of spread(lines.slice(from, until), Math.max(0, end - start), perBar)) {
      out.push(Math.max(out.at(-1) ?? -Infinity, start + at))
    }
    from = until
  }
  return out
}

export interface Stanza {
  heading: string | null
  /** The lines as they were typed, without empty ones around them. */
  text: string
}

/** Words the way they are kept: no empty lines before them, nothing after them. */
export const tidy = (text: string) => text.replace(/\r\n/g, '\n').replace(/^(\s*\n)+/, '').trimEnd()

export function splitStanzas(body: string): Stanza[] {
  const out: Stanza[] = []
  let lines: string[] = []
  let heading: string | null = null
  const close = () => {
    const text = tidy(lines.join('\n'))
    if (heading !== null || text) out.push({ heading, text })
    lines = []
  }
  for (const line of body.replace(/\r\n/g, '\n').split('\n')) {
    const match = line.match(HEADING)
    if (match) {
      close()
      heading = match[1]!.trim()
    } else lines.push(line)
  }
  close()
  return out
}

export function joinStanzas(stanzas: Stanza[]): string {
  return stanzas.map(({ heading, text }) => [heading === null ? '' : `[${heading}]`, text].filter(Boolean).join('\n')).join('\n\n')
}

/** The lines that are sung. Empty ones only make room. */
export const sungLines = (text: string) => text.split('\n').filter((line) => line.trim())

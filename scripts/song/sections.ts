/**
 * Puts `[Verse 1]`, `[Chorus]` headings on plain lyrics.
 *
 * Lyrics databases separate stanzas with blank lines at best, and never say
 * what each one is. Repetition does: words that come back are the chorus, what
 * always leads into it is the pre-chorus, the rest are verses. It is a proposal
 * to read through, so it prefers a dull right answer to a clever wrong one.
 */

export interface Stanza {
  label: string
  lines: string[]
}

const HEADING = /^\s*\[([^\]]{1,60})\]\s*$/

/** Letters and digits only, so that commas and capitals never hide a repeat. */
export function plain(text: string): string {
  return text
    .toLocaleLowerCase('tr')
    .replace(/ı/g, 'i')
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/** Share of words two passages have in common, in the same order: 0 to 1. */
export function alike(a: string, b: string): number {
  const x = plain(a).split(' ')
  const y = plain(b).split(' ')
  let row = new Array<number>(y.length + 1).fill(0)
  for (const word of x) {
    const next = [0]
    for (let j = 1; j <= y.length; j++) {
      next[j] = word === y[j - 1] ? row[j - 1]! + 1 : Math.max(row[j]!, next[j - 1]!)
    }
    row = next
  }
  return (2 * row[y.length]!) / (x.length + y.length)
}

/** Stanzas from the blank lines or, without any, from the lines that come back. */
export function splitStanzas(text: string): string[][] {
  const blocks = text
    .replace(/\r\n/g, '\n')
    .split(/\n\s*\n/)
    .map((block) => block.split('\n').map((line) => line.trim()).filter(Boolean))
    .filter((block) => block.length > 0)
  return blocks.length > 1 ? blocks : splitByRepeats(blocks[0] ?? [])
}

/** Cuts wherever a run of lines that occurs more than once begins or ends. */
function splitByRepeats(lines: string[]): string[][] {
  const ids = lines.map(plain)
  const cuts = new Set([0, lines.length])
  const taken = new Array<boolean>(lines.length).fill(false)
  for (;;) {
    let best = { size: 1, at: [] as number[] }
    for (let i = 0; i < ids.length; i++) {
      for (let size = best.size + 1; i + size <= ids.length; size++) {
        const at: number[] = []
        for (let j = 0; j + size <= ids.length; j++) {
          const free = !taken.slice(j, j + size).some(Boolean)
          // One line sung over and over is a refrain of that line, not a stanza.
          const varied = new Set(ids.slice(i, i + size)).size > 1
          if (free && varied && ids.slice(j, j + size).every((id, k) => id === ids[i + k])) {
            at.push(j)
            j += size - 1
          }
        }
        if (at.length < 2 || !at.includes(i)) break
        best = { size, at }
      }
    }
    if (best.at.length < 2) break
    for (const start of best.at) {
      cuts.add(start).add(start + best.size)
      taken.fill(true, start, start + best.size)
    }
  }
  const edges = [...cuts].sort((a, b) => a - b)
  return edges.slice(1).map((end, i) => lines.slice(edges[i], end))
}

export function labelStanzas(text: string): Stanza[] {
  if (text.split('\n').some((line) => HEADING.test(line))) return keepHeadings(text)
  const stanzas = splitStanzas(text)

  // Which stanzas are the same one coming back.
  const group: number[] = []
  stanzas.forEach((stanza, i) => {
    const earlier = stanzas.findIndex((s, j) => j < i && alike(s.join(' '), stanza.join(' ')) >= 0.6)
    group[i] = earlier < 0 ? i : group[earlier]!
  })
  const times = (g: number) => group.filter((other) => other === g).length

  // Sung most often; between equals the later one, because a pre-chorus comes back as often.
  const repeated = [...new Set(group)].filter((g) => times(g) > 1)
  // It comes back after something else; what is only said twice in a row is an ending.
  const returns = (g: number) => group.lastIndexOf(g) - group.indexOf(g) >= times(g)
  const chorus = repeated.sort((a, b) => Number(returns(b)) - Number(returns(a)) || times(b) - times(a) || b - a)[0]
  const lastChorus = chorus === undefined ? stanzas.length : group.lastIndexOf(chorus)
  // A verse can lead into every chorus too; a pre-chorus also has something sung before it.
  const between = (i: number) => i > 0 && group[i - 1] !== chorus && group[i + 1] === chorus
  const leadsIn = (g: number) =>
    g !== chorus && times(g) > 1 && group.every((other, i) => other !== g || between(i))

  let verse = 0
  let choruses = 0
  const numbers = new Map<number, number>()
  return stanzas.map((lines, i) => {
    const g = group[i]!
    if (g === chorus) {
      // A line of it up front is a teaser, not a chorus that has been and gone.
      if (verse > 0) choruses += 1
      return { label: 'Chorus', lines }
    }
    if (leadsIn(g)) return { label: 'Pre-chorus', lines }
    if (i > lastChorus && !group.slice(0, lastChorus).includes(g)) return { label: 'Outro', lines }
    // What leads into a pre-chorus is one more verse, however late it comes.
    const next = group[i + 1]
    if (times(g) === 1 && choruses >= 2 && !(next !== undefined && leadsIn(next))) return { label: 'Bridge', lines }
    if (!numbers.has(g)) numbers.set(g, (verse += 1))
    return { label: `Verse ${numbers.get(g)}`, lines }
  })
}

/** Somebody already labelled these: keep every word of it. */
function keepHeadings(text: string): Stanza[] {
  const out: Stanza[] = []
  for (const line of text.replace(/\r\n/g, '\n').split('\n')) {
    const heading = line.match(HEADING)
    if (heading) out.push({ label: heading[1]!.trim(), lines: [] })
    else if (line.trim()) (out.at(-1) ?? out[out.push({ label: 'Verse 1', lines: [] }) - 1]!).lines.push(line.trim())
  }
  return out.filter((stanza) => stanza.lines.length > 0)
}

export function writeStanzas(stanzas: Stanza[]): string {
  return `${stanzas.map(({ label, lines }) => `[${label}]\n${lines.join('\n')}`).join('\n\n')}\n`
}

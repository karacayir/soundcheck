import { Note } from 'tonal'
import { transposeChord } from '@/features/music/transpose'
import type { Change, Where } from './changes'
import type { SongDoc } from './doc'

/**
 * What was changed, as somebody in a band would say it: "Last chorus and outro,
 * up a half step", and not "12 changes". What belongs together is one story,
 * and can be taken back as one.
 */
export interface Story {
  id: string
  title: string
  /** What happened to it. */
  text: string
  from: string
  to: string
  where: Where
  /** The sections that it is about. */
  sections: string[]
  changes: Change[]
}

/* ------------------------------------------------------------------ how far it went -- */

const sound = (symbol: string) => transposeChord(transposeChord(symbol, 1, 'sharp'), -1, 'sharp')
/** Null for what has no root, as N.C. */
function chroma(symbol: string): number | null {
  const root = /^[A-G][#b]*/.exec(symbol)?.[0]
  return root ? Note.chroma(root) : null
}

/** In half steps, the short way: -5 to 6. */
export function stepsUp(was: string, is: string): number {
  const [a, b] = [chroma(was), chroma(is)]
  if (a === null || b === null) return 0
  const up = (b - a + 12) % 12
  return up > 6 ? up - 12 : up
}
const INTERVALS = ['', 'a half step', 'a whole step', 'a minor third', 'a major third', 'a fourth', 'a tritone']
export const inWords = (up: number) => `${up > 0 ? 'up' : 'down'} ${INTERVALS[Math.abs(up)]}`

/** If all of these went the same way, how far. Otherwise 0. */
function alike(bars: Change[]): number {
  const [first] = bars
  const up = first?.was?.[0] && first.is?.[0] ? stepsUp(first.was[0], first.is[0]) : 0
  const all = up && bars.every(({ was, is }) => was && is && was.length === is.length && was.every((symbol, i) => sound(transposeChord(symbol, up, 'sharp')) === sound(is[i]!)))
  return all ? up : 0
}

/* ------------------------------------------------------------------------- in words -- */

/** Chords as they are written on the page. */
export const pretty = (text: string) => text.replaceAll('#', '♯').replace(/([A-G])b/g, '$1♭').replace(/b(\d)/g, '♭$1')
const NUMBERS = ['', 'once', 'twice', 'three times', 'four times']
const often = (n: number) => NUMBERS[n] ?? `${n} times`
const list = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)!.replace(/^[A-Z](?=[a-z])/, (letter) => letter.toLowerCase())}`)
const some = (n: number, one: string) => (n === 1 ? `a ${one}` : `${n} ${one}s`)
const firstBars = (bars: string[][]) => pretty(bars.slice(0, 4).map((chords) => chords.join(' ') || '–').join('  '))

/** One after the other, as far as they belong together. */
function runsOf(changes: Change[], follows: (a: Change, b: Change) => boolean): Change[][] {
  const out: Change[][] = []
  for (const change of changes) {
    const last = out.at(-1)
    if (last && follows(last.at(-1)!, change)) last.push(change)
    else out.push([change])
  }
  return out
}
const isGone = (change: Change) => change.gap !== undefined
const kindOf = (change: Change) => (isGone(change) ? 'gone' : change.was ? 'other' : 'new')

/** All of it, in the order that it stands on the page. `changes` are what is different between the two. */
export function storiesOf(changes: Change[], after: SongDoc): Story[] {
  const out: Story[] = []
  const indexOf = (id: string) => after.sections.findIndex((s) => s.id === id)
  const labelOf = (id: string) => after.sections[indexOf(id)]?.label || 'Section'
  const tell = (changes: Change[], story: Partial<Story> & Pick<Story, 'title' | 'text'>) => {
    const [first] = changes
    const { where } = first!
    out.push({ id: first!.id, from: '', to: '', where, sections: 'section' in where && where.section ? [where.section] : [], changes, ...story })
  }

  for (const change of changes) {
    const { kind, what, before, after: now, where } = change
    const section = 'section' in where ? (where.section ?? '') : ''
    if (kind === 'field') {
      const faster = Number(now) > Number(before)
      const text = before === '' ? 'new' : now === '' ? 'taken out' : change.id === 'tempo' ? (faster ? 'faster' : 'slower') : change.id === 'key' ? 'another key' : 'changed'
      const chord = change.id === 'key' ? pretty : (value: string) => value
      tell([change], { title: what, text, from: chord(before), to: chord(now) })
    }
    if (kind === 'along') {
      const up = stepsUp(before, now)
      tell([change], { title: 'The whole song', text: up ? inWords(up) : 'another key', from: pretty(before), to: pretty(now), sections: after.sections.map((s) => s.id) })
    }
    if (kind === 'order') {
      const [id, ...others] = change.moved!
      const behind = after.sections[indexOf(id!) - 1]
      const title = list(change.moved!.map(labelOf))
      tell([change], { title, text: others.length ? 'in another place' : behind ? `now after ${behind.label || 'the part before'}` : 'now at the beginning', sections: change.moved! })
    }
    if (kind === 'new') {
      const made = after.sections[indexOf(section)]
      tell([change], { title: what, text: 'new', to: firstBars((made?.bars ?? []).map((bar) => (bar.simile ? ['%'] : bar.chords.map((chord) => chord.symbol)))).replace(/^[– ]+$/, '') })
    }
    if (kind === 'gone') tell([change], { title: what || 'A section', text: 'taken out', sections: [] })
    if (kind === 'name') tell([change], { title: now || 'Section', text: 'another name', from: before, to: now })
    if (kind === 'times') tell([change], { title: what, text: `played ${often(Number(now.slice(1)))}`, from: before, to: now })
    if (kind === 'cue') tell([change], { title: labelOf(section), text: 'how to play it', from: before, to: now })
    if (kind === 'timing') tell([change], { title: what, text: 'on other beats' })
    if (kind === 'rest') tell([change], { title: what, text: 'changed' })
    if (kind === 'note') {
      const bar = where.kind === 'note' ? where.bar : undefined
      tell([change], {
        title: section ? `${labelOf(section)}${bar === undefined ? '' : `, bar ${bar + 1}`}` : 'The whole song',
        text: !change.was ? 'a note' : !change.is ? 'a note taken out' : 'another note',
        from: before, to: change.is ? now : '',
      })
    }
  }

  /** The part before this one, if all of it went up or down. */
  let last = null as { story: Story; up: number } | null
  for (const [i, { id, label, bars }] of after.sections.entries()) {
    const mine = changes.filter((change) => 'section' in change.where && change.where.section === id)
    // Where something was taken out, it comes before what stands there now.
    const inBars = mine.filter(({ kind }) => kind === 'bar').sort((a, b) => (a.gap ?? a.place!) - (b.gap ?? b.place!) || Number(isGone(b)) - Number(isGone(a)) || a.place! - b.place!)
    const other = inBars.filter((change) => kindOf(change) === 'other')
    const played = bars.filter((bar) => bar.simile || bar.chords.some((chord) => chroma(chord.symbol) !== null)).length
    const up = other.length > 1 && other.length === inBars.length && other.length >= played ? alike(other) : 0
    const before = last as { story: Story; up: number } | null
    last = null
    if (up) {
      if (before && before.up === up && before.story.sections.at(-1) === after.sections[i - 1]?.id) {
        // It goes on in the next part, and that is still one thing.
        const { story } = before
        story.sections.push(id)
        story.changes.push(...other)
        story.title = list(story.sections.map(labelOf))
        last = before
      } else {
        tell(other, { title: label || 'Section', text: inWords(up), from: pretty(other[0]!.before), to: pretty(other[0]!.after) })
        last = { story: out.at(-1)!, up }
      }
    } else {
      for (const run of runsOf(inBars, (a, b) => kindOf(a) === kindOf(b) && a.gap === b.gap && b.place === a.place! + 1)) {
        const [first, n, kind] = [run[0]!, run.length, kindOf(run[0]!)]
        const [was, is] = [run.map((bar) => bar.before), run.map((bar) => bar.after)].map((all) => pretty(all.join('  ')))
        if (kind === 'gone') tell(run, { title: label || 'Section', text: `${some(n, 'bar')} taken out`, from: was! })
        else if (kind === 'new') tell(run, { title: label || 'Section', text: `${some(n, 'bar')} added`, to: is!.replace(/^(empty *)+$/, '') })
        else {
          const sameChords = run.every((bar) => String(bar.was) === String(bar.is))
          const wasEmpty = run.every((bar) => !bar.was!.length)
          const text = sameChords ? (n > 1 ? 'on other beats' : 'on another beat') : run.every((bar) => !bar.is!.length) ? 'empty now' : wasEmpty ? (n > 1 ? 'chords' : 'a chord') : n > 1 ? 'other chords' : 'another chord'
          tell(run, { title: `${label || 'Section'}, ${n > 1 ? `bars ${first.place! + 1}–${run.at(-1)!.place! + 1}` : `bar ${first.place! + 1}`}`, text, from: wasEmpty ? '' : was!, to: is! })
        }
      }
    }

    const lines = mine.filter(({ kind }) => kind === 'line')
    if (lines.length) {
      const n = lines.length
      const text = lines.every((line) => !line.was) ? (n > 1 ? `${n} new lines` : 'a new line') : lines.every((line) => !line.is) ? `${some(n, 'line')} taken out` : `${some(n, 'line')} changed`
      const one = n === 1 ? lines[0]! : null
      tell(lines, { title: label || 'Words', text, from: one?.was?.[0] ?? '', to: (one ?? lines.find((line) => line.is))?.is?.[0] ?? '' })
    }
  }

  const place = ({ where, sections }: Story) =>
    where.kind === 'field' ? -2
    : where.kind === 'gone' ? (where.behind === null ? -0.5 : indexOf(where.behind) + 0.5)
    : sections[0] ? indexOf(sections[0]) : -1
  return out.map((story, i) => ({ story, i, at: place(story) })).sort((a, b) => a.at - b.at || a.i - b.i).map(({ story }) => story)
}

/** The song without one of them. */
export const without = (doc: SongDoc, { changes }: Pick<Story, 'changes'>): SongDoc =>
  // From the last one to the first: what comes before it stays in its place.
  changes.reduceRight((now, change) => change.undo(now), doc)

/** In one line, where there is room for no more. */
export const sentence = ({ title, text }: Pick<Story, 'title' | 'text'>) => `${title}: ${text}`

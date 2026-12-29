import type { ChartSectionDoc } from '@/features/music/chart-schema'
import type { SongDoc } from './doc'

/** Comparing two versions of a song, and putting together what two people did to the same one. */

/** As text that is the same for the same thing: the database hands fields back in an order of its own. */
const plain = (value: unknown) =>
  JSON.stringify(value, (_, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v))

export const same = (a: unknown, b: unknown) => a === b || plain(a) === plain(b)

/**
 * What two lists have in common, in order: pairs of places. The way with the
 * fewest steps, where one thing that became another is a single step: `F G`
 * and `G G` have the second one in common.
 */
export function align<T>(a: readonly T[], b: readonly T[]): Array<[number, number]> {
  const [x, y] = [a.map(plain), b.map(plain)]
  // Steps from here to the end of both.
  const steps = Array.from({ length: x.length + 1 }, (_, i) => Array.from({ length: y.length + 1 }, (_, j) => x.length - i + y.length - j))
  for (let i = x.length - 1; i >= 0; i--) {
    for (let j = y.length - 1; j >= 0; j--) {
      const both = steps[i + 1]![j + 1]!
      steps[i]![j] = x[i] === y[j] ? both : 1 + Math.min(both, steps[i + 1]![j]!, steps[i]![j + 1]!)
    }
  }
  const out: Array<[number, number]> = []
  for (let i = 0, j = 0; i < x.length && j < y.length; ) {
    const left = steps[i]![j]! - 1
    if (x[i] === y[j]) out.push([i++, j++])
    else if (steps[i + 1]![j + 1] === left) [i, j] = [i + 1, j + 1]
    else if (steps[i + 1]![j] === left) i++
    else j++
  }
  return out
}

/** This many items from `a` on became this many from `b` on. */
export interface Run {
  a: number
  b: number
  gone: number
  come: number
}

/** What lies between the pairs of two lists that are this long. */
export function between(pairs: Array<[number, number]>, a: number, b: number): Run[] {
  const out: Run[] = []
  let [i, j] = [0, 0]
  for (const [m, n] of [...pairs, [a, b] as [number, number]]) {
    if (m > i || n > j) out.push({ a: i, b: j, gone: m - i, come: n - j })
    ;[i, j] = [m + 1, n + 1]
  }
  return out
}

/** Where two lists differ. */
export const runs = <T>(a: readonly T[], b: readonly T[]) => between(align(a, b), a.length, b.length)

type Whose = 'mine' | 'theirs'

class Merge {
  /** Both changed the same thing, each in another way. */
  clash = false
  constructor(private readonly wins: Whose) {}

  one<T>(before: T, mine: T, theirs: T): T {
    if (same(mine, before) || same(mine, theirs)) return theirs
    if (same(theirs, before)) return mine
    this.clash = true
    return this.wins === 'mine' ? mine : theirs
  }

  /** `together`: things that both added at the same place can both stay. */
  list<T>(before: T[], mine: T[], theirs: T[], together = false): T[] {
    const [toMine, toTheirs] = [new Map(align(before, mine)), new Map(align(before, theirs))]
    const out: T[] = []
    let [b, m, t] = [0, 0, 0]
    for (let next = 0; next <= before.length; next++) {
      const end = next === before.length
      const [nextMine, nextTheirs] = end ? [mine.length, theirs.length] : [toMine.get(next), toTheirs.get(next)]
      // Only what nobody touched holds the three together.
      if (nextMine === undefined || nextTheirs === undefined) continue
      out.push(...this.piece(before.slice(b, next), mine.slice(m, nextMine), theirs.slice(t, nextTheirs), together))
      if (!end) out.push(before[next]!)
      ;[b, m, t] = [next + 1, nextMine + 1, nextTheirs + 1]
    }
    return out
  }

  private piece<T>(before: T[], mine: T[], theirs: T[], together: boolean): T[] {
    if (same(mine, before) || same(mine, theirs)) return theirs
    if (same(theirs, before)) return mine
    if (mine.length === before.length && theirs.length === before.length) return before.map((item, i) => this.one(item, mine[i]!, theirs[i]!))
    if (together && !before.length) return [...theirs, ...mine]
    this.clash = true
    return this.wins === 'mine' ? mine : theirs
  }

  sections(before: ChartSectionDoc[], mine: ChartSectionDoc[], theirs: ChartSectionDoc[]): ChartSectionDoc[] {
    const find = (list: ChartSectionDoc[], id: string) => list.find((s) => s.id === id)
    const stays = (id: string): boolean => {
      const [b, m, t] = [find(before, id), find(mine, id), find(theirs, id)]
      if ((m && t) || !b) return true
      // One took it out while the other was working on it.
      if (!m && !t) return false
      if (same(m ?? t, b)) return false
      this.clash = true
      return Boolean(this.wins === 'mine' ? m : t)
    }
    const common = (list: ChartSectionDoc[]) => list.map((s) => s.id).filter((id) => find(before, id) && find(mine, id) && find(theirs, id))
    const [lead, other] = same(common(mine), common(before)) ? [theirs, mine] : [mine, theirs]
    const order = lead.map((s) => s.id)
    // What only the other one has goes behind the same section as there.
    other.forEach(({ id }, i) => {
      if (!order.includes(id)) order.splice(i === 0 ? 0 : order.indexOf(other[i - 1]!.id) + 1, 0, id)
    })
    return order.filter(stays).map((id) => {
      const [b, m, t] = [find(before, id), find(mine, id), find(theirs, id)]
      if (!m || !t) return (m ?? t)!
      const cue = this.one(b?.cue, m.cue, t.cue)
      const { cue: _cue, ...rest } = t
      return {
        ...rest,
        label: this.one(b?.label, m.label, t.label)!,
        repeat: this.one(b?.repeat, m.repeat, t.repeat)!,
        bars: this.list(b?.bars ?? [], m.bars, t.bars),
        ...(cue === undefined ? {} : { cue }),
      }
    })
  }

  song(before: SongDoc, mine: SongDoc, theirs: SongDoc): SongDoc {
    const doc = { ...theirs }
    for (const field of Object.keys(theirs) as Array<keyof SongDoc>) {
      if (field !== 'sections' && field !== 'cues' && field !== 'timing' && field !== 'lyrics') {
        Object.assign(doc, { [field]: this.one<unknown>(before[field], mine[field], theirs[field]) })
      }
    }
    doc.sections = this.sections(before.sections, mine.sections, theirs.sections)
    doc.cues = this.list(before.cues, mine.cues, theirs.cues, true).filter((cue) => !cue.at || doc.sections.some((s) => s.id === cue.at))
    doc.lyrics = this.list(before.lyrics.split('\n'), mine.lyrics.split('\n'), theirs.lyrics.split('\n')).join('\n')
    doc.timing = {}
    for (const { id } of doc.sections) {
      const beats = this.one(before.timing[id], mine.timing[id], theirs.timing[id])
      if (beats) doc.timing[id] = beats
    }
    return doc
  }
}

export interface Merged {
  /** Where both changed the same thing, this has mine. */
  doc: SongDoc
  /** And this has theirs. The two only differ where there is a choice to make. */
  theirs: SongDoc
  clash: boolean
}

/**
 * Two people changed a song at once. Only the same bar, line or value, changed
 * in two different ways, is a clash. Everything else fits together.
 */
export function mergeDocs(before: SongDoc, mine: SongDoc, theirs: SongDoc): Merged {
  const [first, second] = [new Merge('mine'), new Merge('theirs')]
  const doc = first.song(before, mine, theirs)
  const other = second.song(before, mine, theirs)
  // Timing only counts for the words it was made for, and is worked out again without.
  return { doc, theirs: first.clash ? other : doc, clash: first.clash && !same(doc, other) }
}

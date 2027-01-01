import type { Dataset, SetlistEntry } from '../../content/types'

/** The running order of an event, and what changes in it when somebody moves a song or takes one off. */

/** Names that nothing else in the list has. Two breaks that are called the same are counted, and it makes no difference which is which. */
export function apartFrom(names: string[]): string[] {
  const seen = new Map<string, number>()
  return names.map((name) => {
    const n = (seen.get(name) ?? 0) + 1
    seen.set(name, n)
    return n > 1 ? `${name} ${n}` : name
  })
}
/** What an entry is called while others move around it. */
export const keysOf = (setlist: readonly SetlistEntry[]): string[] =>
  apartFrom(setlist.map((entry) => (entry.kind === 'song' ? `song ${entry.song}` : `break ${entry.title} ${entry.minutes ?? ''}`)))

const isSegue = (entry: SetlistEntry | undefined) => entry?.kind === 'song' && entry.segue

/**
 * The setlist with one entry somewhere else. A song that ran straight into the
 * next one only does so as long as that is still the next one.
 */
export function moved(setlist: readonly SetlistEntry[], from: number, to: number): { setlist: SetlistEntry[]; apart: SetlistEntry[] } {
  const next = [...setlist]
  next.splice(to, 0, ...next.splice(from, 1))
  const apart = setlist.filter((entry, i) => isSegue(entry) && setlist[i + 1] !== next[next.indexOf(entry) + 1])
  return { setlist: next.map((entry) => (apart.includes(entry) ? { ...entry, segue: false } : entry) as SetlistEntry), apart }
}

/** The setlist without one entry. A song that ran straight into it does not run into the one that comes now. */
export function without(setlist: readonly SetlistEntry[], key: string): { setlist: SetlistEntry[]; apart: SetlistEntry | null } {
  const at = keysOf(setlist).indexOf(key)
  const before = at > 0 ? setlist[at - 1]! : undefined
  const apart = before && isSegue(before) ? before : null
  return { apart, setlist: setlist.flatMap((entry, i) => (i === at ? [] : entry === apart ? { ...entry, segue: false } : entry) as SetlistEntry) }
}

/** Without a song, however often it is played. */
export function withoutSong(setlist: readonly SetlistEntry[], song: string): SetlistEntry[] {
  const key = `song ${song}`
  let left = [...setlist]
  while (keysOf(left).includes(key)) left = without(left, key).setlist
  return left
}

/**
 * With it again: behind whatever it was behind, wherever that is by now. Two
 * songs run into each other again as long as they are still next to each other.
 */
export function withAgain(setlist: readonly SetlistEntry[], key: string, before: readonly SetlistEntry[]): SetlistEntry[] {
  const [have, was] = [keysOf(setlist), keysOf(before)]
  const from = was.indexOf(key)
  if (from < 0 || have.includes(key)) return [...setlist]
  const behind = was.slice(0, from).findLast((other) => have.includes(other))
  const to = behind === undefined ? 0 : have.indexOf(behind) + 1
  const next = [...setlist]
  const entry = before[from]!
  next.splice(to, 0, entry.kind === 'song' && have[to] !== was[from + 1] ? { ...entry, segue: false } : entry)
  const last = next[to - 1]
  if (last?.kind === 'song' && behind === was[from - 1] && isSegue(before[from - 1])) next[to - 1] = { ...last, segue: true }
  return next
}

/** Something done to the setlist of one event. */
export const inSetlist =
  (concert: string, how: (setlist: SetlistEntry[]) => SetlistEntry[]) =>
  (dataset: Dataset): Dataset => ({ ...dataset, concerts: dataset.concerts.map((c) => (c.slug === concert ? { ...c, setlist: how(c.setlist) } : c)) })

/** The same event in this order, as far as it still has the same songs. */
export const inOrder = (dataset: Dataset, concert: string, wanted: SetlistEntry[]): Dataset => ({
  ...dataset,
  concerts: dataset.concerts.map((c) => {
    if (c.slug !== concert) return c
    const [have, want] = [keysOf(c.setlist), keysOf(wanted)]
    const place = new Map(want.map((key, i) => [key, i]))
    // What came in meanwhile stays behind whatever it was behind.
    let last = -1
    const setlist = c.setlist
      .map((entry, i) => ({ entry: withSegue(entry, wanted[place.get(have[i]!) ?? -1]), at: (last = place.get(have[i]!) ?? last), i }))
      .sort((a, b) => a.at - b.at || a.i - b.i)
      .map(({ entry }) => entry)
    return { ...c, setlist }
  }),
})
const withSegue = (entry: SetlistEntry, like: SetlistEntry | undefined): SetlistEntry =>
  entry.kind === 'song' && like?.kind === 'song' && entry.segue !== like.segue ? { ...entry, segue: like.segue } : entry

/** Room between two places, for whatever is put there later. */
const ROOM = 1024

export interface Placed {
  id: string
  position: number
}
export type Step = { id: string; position: number }

/**
 * What to write so that `id` comes right after `after`. Usually that is one
 * number. Where there is no room, everything behind it moves up first, the last
 * one first: whoever looks in between sees the old order or the new one, and a
 * phone that loses its connection leaves nothing in disorder.
 */
export function stepsTo(rows: Placed[], id: string, after: string | null): Step[] {
  const others = rows.filter((row) => row.id !== id)
  const at = others.findIndex((row) => row.id === after) + 1
  const low = others[at - 1]?.position ?? -1
  const next = others[at]
  if (!next) return [{ id, position: Math.max(low, ...rows.map((row) => row.position)) + ROOM }]
  if (next.position - low > 1) return [{ id, position: Math.floor((low + next.position) / 2) }]
  const behind = rows.filter((row) => row.position >= next.position).reverse()
  return [...behind.map((row) => ({ id: row.id, position: row.position + ROOM })), { id, position: Math.floor((low + next.position + ROOM) / 2) }]
}

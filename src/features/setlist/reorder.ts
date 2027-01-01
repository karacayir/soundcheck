import { getContent } from '@/content'
import { changeContent } from '@/content/changes'
import type { RemoteIds, SetlistEntry } from '@/content/types'
import { inOrder, keysOf, stepsTo } from './order'
import { codeOf, openStored, TAKEN } from './stored'

/** On this device now, and in the database a moment later. When that fails it is put back, and the promise says why. */
export function reorder(concert: string, setlist: SetlistEntry[]): Promise<void> {
  const { remote, getConcert } = getContent()
  const before = getConcert(concert)!.setlist
  return changeContent({
    how: (dataset) => inOrder(dataset, concert, setlist),
    store: () => store(remote!, concert, before, setlist),
    back: (dataset) => inOrder(dataset, concert, before),
  }).stored
}

async function store(remote: RemoteIds, concert: string, before: readonly SetlistEntry[], after: SetlistEntry[]): Promise<void> {
  const { read, write } = await openStored(remote, concert)
  const [was, is] = [keysOf(before), keysOf(after)]
  for (let tries = 0; ; tries++) {
    const rows = await read()
    try {
      for (const [i, entry] of after.entries()) {
        const row = rows.find((r) => r.key === is[i])
        if (row && entry.kind === 'song' && row.segue !== entry.segue) await write(row.id, { segue: entry.segue })
      }
      // Only one thing was moved, so only that one has to find its place.
      const from = was.findIndex((key, i) => key !== is[i])
      if (from < 0) return
      const key = was[from] === is[from + 1] ? is[from]! : was[from]!
      const row = rows.find((r) => r.key === key)
      if (!row) return
      const behind = is.slice(0, is.indexOf(key)).findLast((k) => rows.some((r) => r.key === k))
      for (const step of stepsTo(rows, row.id, rows.find((r) => r.key === behind)?.id ?? null)) await write(step.id, { position: step.position })
      return
    } catch (error) {
      if (codeOf(error) !== TAKEN || tries === 3) throw error
    }
  }
}

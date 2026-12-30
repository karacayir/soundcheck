import { getContent, keepOnTop, nowAt, patchContent } from '@/content'
import type { RemoteIds, SetlistEntry } from '@/content/types'
import { supabase } from '@/lib/backend'
import { apartFrom, inOrder, keysOf, stepsTo } from './order'

/** Every change that the database does not have yet, oldest first. */
const pending: Array<{ band: string; concert: string; setlist: SetlistEntry[] }> = []

keepOnTop((dataset) => pending.reduce((all, { band, concert, setlist }) => (nowAt(band) === dataset.band.slug ? inOrder(all, concert, setlist) : all), dataset))

let queue: Promise<unknown> = Promise.resolve()

/** On this device now, and in the database a moment later. When that fails it is put back, and the promise says why. */
export function reorder(concert: string, setlist: SetlistEntry[]): Promise<void> {
  const { band: { slug: band }, remote, getConcert } = getContent()
  const before = getConcert(concert)!.setlist
  const change = { band, concert, setlist }
  pending.push(change)
  patchContent((dataset) => inOrder(dataset, concert, setlist))
  const stored = queue.then(() => store(remote!, concert, before, setlist))
  queue = stored.catch(() => {})
  return stored.then(
    () => void pending.splice(pending.indexOf(change), 1),
    (error: unknown) => {
      pending.splice(pending.indexOf(change), 1)
      patchContent((dataset) => inOrder(dataset, concert, before), band)
      throw error
    },
  )
}

const TAKEN = '23505'

async function store(remote: RemoteIds, concert: string, before: readonly SetlistEntry[], after: SetlistEntry[]): Promise<void> {
  const db = await supabase()
  const event = await db.from('events').select('setlist_id').eq('id', remote.events[concert]!).single()
  if (event.error) throw event.error
  const slugs = new Map(Object.entries(remote.songs).map(([slug, id]) => [id, slug]))
  const write = async (id: string, change: { position?: number; segue?: boolean }) => {
    const { data, error } = await db.from('setlist_items').update(change).eq('id', id).select('id')
    if (error) throw error
    // Not one of the band, or somebody took it off just now.
    if (!data.length) throw { code: '42501' }
  }
  const [was, is] = [keysOf(before), keysOf(after)]
  for (let tries = 0; ; tries++) {
    const { data, error } = await db.from('setlist_items').select('id, position, kind, song_id, segue, break_title, break_minutes').eq('setlist_id', event.data.setlist_id!).order('position')
    if (error) throw error
    const keys = apartFrom(data.map((row) => (row.kind === 'song' ? `song ${slugs.get(row.song_id!) ?? row.song_id}` : `break ${row.break_title} ${row.break_minutes ?? ''}`)))
    const rows = data.map((row, i) => ({ ...row, key: keys[i]! }))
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
      // Somebody else moved or added something at the same moment.
      if ((error as { code?: string }).code !== TAKEN || tries === 3) throw error
    }
  }
}

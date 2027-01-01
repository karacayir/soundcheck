import { getContent } from '@/content'
import { changeContent } from '@/content/changes'
import type { SongEntry } from '@/content/types'
import { lineupRows } from '@/features/adding/book'
import { doneAdding, isStored, leaveSetlist, returnToSetlist } from '@/features/adding/job'
import { inSetlist, keysOf, stepsTo, withAgain, without } from './order'
import { codeOf, openStored, TAKEN } from './stored'

/** Something that was just removed, and can come back. */
export interface Removed {
  /** When the database knows. When that fails it is here again, and this says why. */
  stored: Promise<void>
  putBack: () => Promise<void>
}

/** Off the setlist, and off nothing else: it stays one of the band's songs. */
export function takeOff(concert: string, key: string): Removed {
  const { band: { slug: band }, remote: ids, getConcert } = getContent()
  const remote = ids!
  const before = getConcert(concert)!.setlist
  const was = keysOf(before)
  const at = was.indexOf(key)
  const entry = before[at] as SongEntry
  const songId = remote.songs[entry.song]!
  /** The same row again when it comes back. */
  let id: string = crypto.randomUUID()
  // It can still be on its way there.
  const adding = leaveSetlist(entry.song, concert, band)

  const off = changeContent({
    how: inSetlist(concert, (setlist) => without(setlist, key).setlist),
    store: async () => {
      if (!(await isStored(entry.song, band))) return
      const { db, read, write } = await openStored(remote, concert)
      const rows = await read()
      const row = rows.findIndex((r) => r.key === key)
      // Somebody else was faster, and wanted the same.
      if (row < 0) return
      const { id: gone } = rows[row]!
      const last = rows[row - 1]
      // First, so that a lost connection never leaves a song running into the wrong one.
      if (last?.segue) await write(last.id, { segue: false })
      const { data, error } = await db.from('setlist_items').delete().eq('id', gone).select('id')
      if (error && last?.segue) await write(last.id, { segue: true }).catch(() => {})
      if (error) throw error
      if (!data.length && (await read()).some((r) => r.id === gone)) throw { code: '42501' }
      id = gone
    },
    back: inSetlist(concert, (setlist) => withAgain(setlist, key, before)),
  })
  off.stored.then(
    () => adding && doneAdding(entry.song, band),
    () => adding && returnToSetlist(entry.song, concert, band),
  )

  const putBack = () => {
    off.over()
    if (adding) returnToSetlist(entry.song, concert, band)
    return changeContent(
      {
        how: inSetlist(concert, (setlist) => withAgain(setlist, key, before)),
        store: async () => {
          // It goes onto the setlist by itself as soon as it is in the book.
          if (!(await isStored(entry.song, band))) return
          const { db, setlist, read, write } = await openStored(remote, concert)
          for (let tries = 0; ; tries++) {
            const rows = await read()
            const behind = was.slice(0, at).findLast((k) => rows.some((r) => r.key === k))
            const after = rows.findIndex((r) => r.key === behind)
            if (!rows.some((r) => r.key === key)) {
              try {
                for (const step of stepsTo(rows, id, rows[after]?.id ?? null)) {
                  if (step.id !== id) {
                    await write(step.id, { position: step.position })
                    continue
                  }
                  const made = await db.from('setlist_items').insert({
                    id, band_id: remote.bandId, setlist_id: setlist, position: step.position, kind: 'song', song_id: songId,
                    notes: entry.notes ?? null, segue: entry.segue && rows[after + 1]?.key === was[at + 1],
                  })
                  if (made.error) throw made.error
                }
              } catch (error) {
                // Or it arrived the last time, and only the answer got lost. Then the next look finds it.
                if (codeOf(error) !== TAKEN || tries === 3) throw error
                continue
              }
              const people = await lineupRows(id, entry.lineup, band)
              if (people.length) {
                const { error } = await db.from('setlist_lineup').insert(people)
                if (error) throw error
              }
            }
            const last = before[at - 1]
            if (last?.kind === 'song' && last.segue && behind === was[at - 1] && !rows[after]!.segue) await write(rows[after]!.id, { segue: true })
            return
          }
        },
        back: inSetlist(concert, (setlist) => without(setlist, key).setlist),
      },
      band,
    ).stored
  }
  return { stored: off.stored, putBack }
}

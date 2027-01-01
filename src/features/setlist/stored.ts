import type { RemoteIds } from '@/content/types'
import { supabase } from '@/lib/backend'
import { apartFrom } from './order'

/** Somebody else put something in the same place at the same moment. */
export const TAKEN = '23505'
export const codeOf = (error: unknown): string | undefined => (error as { code?: string } | null)?.code

/** A running order as the database has it, and how to write to it. Each row has the name that it has here (see `keysOf`). */
export async function openStored(remote: RemoteIds, concert: string) {
  const db = await supabase()
  const event = await db.from('events').select('setlist_id').eq('id', remote.events[concert]!).single()
  if (event.error) throw event.error
  const setlist = event.data.setlist_id!

  const read = async () => {
    const { data, error } = await db.from('setlist_items').select('id, position, kind, song_id, segue, break_title, break_minutes').eq('setlist_id', setlist).order('position')
    if (error) throw error
    const slugs = new Map(Object.entries(remote.songs).map(([slug, id]) => [id, slug]))
    const keys = apartFrom(data.map((row) => (row.kind === 'song' ? `song ${slugs.get(row.song_id!) ?? row.song_id}` : `break ${row.break_title} ${row.break_minutes ?? ''}`)))
    return data.map((row, i) => ({ ...row, key: keys[i]! }))
  }
  const write = async (id: string, change: { position?: number; segue?: boolean }) => {
    const { data, error } = await db.from('setlist_items').update(change).eq('id', id).select('id')
    if (error) throw error
    // Not one of the band, or somebody took it off just now.
    if (!data.length) throw { code: '42501' }
  }
  return { db, setlist, read, write }
}

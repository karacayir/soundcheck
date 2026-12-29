/** The band's songs and setlists as the database has them. Reading needs no sign-in, like on a phone. */
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { loadContent } from '../../build/load-content.ts'
import type { SongRow } from '../../src/content/from-database.ts'
import { backendFor } from '../../src/lib/backend.ts'
import type { Database } from '../../src/lib/database.types.ts'

type Db = SupabaseClient<Database>

/** The live site's or the development site's. Or one of your own, named the same way as for db:verify. */
export function openDatabase(live: boolean): { db: Db; place: string; site: string } {
  const { SUPABASE_URL: ownUrl, SUPABASE_PUBLISHABLE_KEY: ownKey } = process.env
  const own = ownUrl && ownKey ? { url: ownUrl, key: ownKey, name: new URL(ownUrl).host } : null
  const { url, key } = own ?? backendFor(live ? 'soundcheck-live.pages.dev' : 'localhost')
  return {
    db: createClient<Database>(url, key, { auth: { persistSession: false } }),
    place: own?.name ?? (live ? 'live' : 'dev'),
    site: own?.name ?? (live ? 'the LIVE site' : 'the development site'),
  }
}

export function must<T>(what: string, result: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (result.error) throw new Error(`${what}: ${result.error.message}`)
  return result.data as NonNullable<T>
}

export interface Setlist {
  id: string
  slug: string
  /** In the order they are played. Breaks have no song. */
  items: Array<{ id: string; position: number; song?: string; segue?: boolean }>
}

export interface Book {
  bandId: string
  band: string
  songs: Map<string, SongRow>
  setlists: Setlist[]
}

export async function readBook(db: Db): Promise<Book> {
  const { slug } = loadContent().band
  const band = must('finding the band', await db.from('bands').select('id, name').eq('slug', slug).single())
  const [songs, lists, items] = await Promise.all([
    db.from('songs').select('*').eq('band_id', band.id).is('archived_at', null),
    db.from('setlists').select('id, slug').eq('band_id', band.id).is('archived_at', null),
    db.from('setlist_items').select('id, setlist_id, song_id, position, segue').eq('band_id', band.id).order('position'),
  ])
  const rows = must('reading the songs', songs)
  const slugs = new Map(rows.map((row) => [row.id, row.slug]))
  const all = must('reading the setlists', items)
  return {
    bandId: band.id,
    band: band.name,
    songs: new Map(rows.map((row) => [row.slug, row])),
    setlists: must('reading the setlists', lists).map((list) => ({
      ...list,
      items: all
        .filter((item) => item.setlist_id === list.id)
        .map(({ id, position, song_id, segue }) => ({ id, position, song: slugs.get(song_id ?? ''), segue })),
    })),
  }
}

export function setlistCalled(book: Book, name: string): Setlist {
  const list = book.setlists.find((l) => l.slug === name)
  if (!list) throw new Error(`no setlist "${name}"; there is ${book.setlists.map((l) => l.slug).join(', ') || 'none'}`)
  return list
}

export const songsOn = (list: Setlist) => list.items.flatMap((item) => item.song ?? [])

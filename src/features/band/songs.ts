import { getContent } from '@/content'
import { refreshContent } from '@/content/sync'
import { getAccount } from '@/features/account/account'
import { slugOf } from '@/features/adding/slug'
import type { Json } from '@/lib/database.types'
import { supabase } from '@/lib/backend'

/** Of whoever is signed in: where their own songs are. */
export const ownBook = (): string | undefined => getAccount().memberships.find((m) => m.band.personal)?.band.slug

/** Whether they have it already, by what it is called and who it is by. */
export function isMine(title: string, artist: string | undefined): boolean {
  const book = ownBook()
  const same = (song: { title: string; artist?: string }) => slugOf(song.title) === slugOf(title) && (song.artist ?? '') === (artist ?? '')
  return book ? Object.values(getContent(book).songs).some(same) : false
}

/**
 * A copy and not a pointer: how somebody plays it at home is no business of the
 * band's, and leaving the band must not take their songs away.
 */
export async function copyToMine(songId: string): Promise<void> {
  const book = ownBook()
  if (!book) throw { code: '42501' }
  if (!getContent(book).remote) await refreshContent(book)
  const { remote, songs } = getContent(book)
  const db = await supabase()
  const [song, words] = await Promise.all([
    db.from('songs').select('slug, title, artist, key, meter, tempo, feel, style, count_in, duration_seconds, notes, links, tags, chart').eq('id', songId).single(),
    db.from('song_lyrics').select('body').eq('song_id', songId).maybeSingle(),
  ])
  if (song.error ?? words.error) throw song.error ?? words.error
  const { links, chart, ...rest } = song.data!
  const id = crypto.randomUUID()
  let slug = rest.slug
  for (let n = 2; songs[slug]; n++) slug = `${rest.slug}-${n}`
  const made = await db.from('songs').insert({ ...rest, id, slug, band_id: remote!.bandId, links: links as NonNullable<Json>, chart: chart as NonNullable<Json> })
  if (made.error) throw made.error
  if (words.data?.body) {
    const added = await db.from('song_lyrics').insert({ song_id: id, band_id: remote!.bandId, body: words.data.body })
    if (added.error) throw added.error
  }
  await refreshContent(book)
}

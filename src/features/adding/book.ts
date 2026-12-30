import { getContent } from '@/content'
import type { SongRow } from '@/content/from-database'
import type { Song } from '@/content/types'
import type { Json } from '@/lib/database.types'
import { supabase } from '@/lib/backend'
import { docFromRow, rowFromDoc, type SongDoc } from '@/features/song/doc'
import { mergeDocs, same } from '@/features/song/merge'
import { UNCHECKED } from './unchecked'

/** Writing a new song into the band's book, and onto a setlist. */

const TAKEN = '23505'

interface NewSong {
  id: string
  slug: string
  doc: SongDoc
}

/** Gives the number it got. Safe to do twice: a phone that lost its connection does not know whether it arrived. */
export async function insertSong({ id, slug, doc }: NewSong, band: string): Promise<number> {
  const db = await supabase()
  const { data: made, error } = await db
    .from('songs')
    .insert({
      id,
      band_id: getContent(band).remote!.bandId,
      slug,
      ...rowFromDoc(doc),
      chart: rowFromDoc(doc).chart as unknown as NonNullable<Json>,
      tags: [UNCHECKED],
    })
    .select('number')
    .single()
  if (!error) return made.number
  if (error.code !== TAKEN) throw error
  const { data } = await db.from('songs').select('number').eq('id', id).maybeSingle()
  if (!data) throw error
  return data.number
}

/** At the end of the setlist of an event. Whoever plays the same thing in all of its songs is put down for this one too. */
export async function insertOnSetlist(itemId: string, songId: string, event: string, ofBand: string): Promise<void> {
  const db = await supabase()
  const { remote, band, getConcert } = getContent(ofBand)
  const eventId = remote!.events[event]!
  const { data: found, error } = await db.from('events').select('setlist_id, title, slug').eq('id', eventId).single()
  if (error) throw error
  let setlist = found.setlist_id
  if (!setlist) {
    setlist = crypto.randomUUID()
    const made = await db.from('setlists').insert({ id: setlist, band_id: remote!.bandId, slug: `${found.slug}-${setlist.slice(0, 8)}`, title: found.title })
    if (made.error) throw made.error
    const linked = await db.from('events').update({ setlist_id: setlist }).eq('id', eventId)
    if (linked.error) throw linked.error
  }
  for (let tries = 0; ; tries++) {
    const last = await db.from('setlist_items').select('position').eq('setlist_id', setlist).order('position', { ascending: false }).limit(1)
    if (last.error) throw last.error
    const { error } = await db.from('setlist_items').insert({
      id: itemId, band_id: remote!.bandId, setlist_id: setlist, position: (last.data[0]?.position ?? -1) + 1, kind: 'song', song_id: songId,
    })
    if (!error) break
    if (error.code !== TAKEN) throw error
    const { data } = await db.from('setlist_items').select('id').eq('id', itemId).maybeSingle()
    // It is there already. Otherwise somebody else took that place just now.
    if (data) return
    if (tries === 3) throw error
  }
  const usual = usualLineup(getConcert(event)?.setlist ?? [])
  const { data: roles } = await db.from('band_roles').select('id, slug').eq('band_id', remote!.bandId)
  const rows = Object.entries(usual).flatMap(([role, people]) => {
    const role_id = roles?.find((r) => r.slug === role)?.id
    return role_id && band.roles.some((r) => r.id === role)
      ? people.map((member, position) => ({ item_id: itemId, role_id, member_id: remote!.members[member]!, band_id: remote!.bandId, position }))
      : []
  })
  // The song is on the list. Who plays it is only a guess, and can wait.
  if (rows.length) await db.from('setlist_lineup').insert(rows)
}

type Entries = ReadonlyArray<{ kind: 'song'; song: string; lineup: Record<string, string[]> } | { kind: 'break' }>

/** The roles that the same people have in every song of a setlist. */
export function usualLineup(setlist: Entries): Record<string, string[]> {
  const lineups = setlist.flatMap((entry) => (entry.kind === 'song' && Object.keys(entry.lineup).length ? [entry.lineup] : []))
  if (lineups.length < 3) return {}
  return Object.fromEntries(Object.entries(lineups[0]!).filter(([role, people]) => lineups.every((lineup) => same(lineup[role], people))))
}

/** What the database had when this device last wrote to it. */
export interface Base {
  doc: SongDoc
  song: number
  words: number | null
}

const CHANGED_MEANWHILE = 'PT409'

/** Writes what was found out. What somebody changed by hand in the meantime stays the way they have it. */
export async function updateSong(id: string, doc: SongDoc, base: Base): Promise<Base> {
  if (same(doc, base.doc)) return base
  const db = await supabase()
  const { error } = await db.rpc('save_song', {
    song: id,
    base_version: base.song,
    fields: rowFromDoc(doc) as unknown as Json,
    lyrics: doc.lyrics,
    base_lyrics_version: base.words ?? undefined,
  })
  if (!error) {
    const wordsToo = doc.lyrics !== base.doc.lyrics
    return {
      doc,
      song: base.song + (same(rowFromDoc(doc), rowFromDoc(base.doc)) ? 0 : 1),
      words: wordsToo ? (base.words ?? 0) + 1 : base.words,
    }
  }
  if (error.code !== CHANGED_MEANWHILE) throw error
  const newest = await load(id)
  const merged = mergeDocs(base.doc, doc, newest.doc)
  return updateSong(id, merged.clash ? merged.theirs : merged.doc, newest)
}

export async function load(id: string): Promise<Base> {
  const db = await supabase()
  const [song, lyrics] = await Promise.all([
    db.from('songs').select('*').eq('id', id).single(),
    db.from('song_lyrics').select('body, version').eq('song_id', id).maybeSingle(),
  ])
  if (song.error ?? lyrics.error) throw song.error ?? lyrics.error
  return { doc: docFromRow(song.data as SongRow, lyrics.data?.body ?? ''), song: song.data!.version, words: lyrics.data?.version ?? null }
}

/** Where it can be watched, or who has looked at it. Gives the version that the song has after it. */
export async function updateAbout(id: string, about: { links?: Song['links']; tags?: string[] }): Promise<number> {
  const { data, error } = await (await supabase()).from('songs').update(about as { links?: NonNullable<Json>; tags?: string[] }).eq('id', id).select('version')
  if (error) throw error
  if (!data[0]) throw { code: '42501' }
  return data[0].version
}

/** Off the setlist again. A song that was only just made goes with it, and leaves its address free. */
export async function takeBack(itemId: string, made: { id: string; slug: string } | null): Promise<void> {
  const db = await supabase()
  const { error } = await db.from('setlist_items').delete().eq('id', itemId)
  if (error) throw error
  if (!made) return
  const gone = await db.from('songs').update({ archived_at: new Date().toISOString(), slug: `${made.slug.slice(0, 50)}-${made.id.slice(0, 8)}` }).eq('id', made.id)
  if (gone.error) throw gone.error
}

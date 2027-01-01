import { getContent, keyOf } from '@/content'
import { changeContent } from '@/content/changes'
import { refreshContent } from '@/content/sync'
import type { Dataset } from '@/content/types'
import { putAway } from '@/features/adding/book'
import { goOnAdding, isStored, stopAdding } from '@/features/adding/job'
import { keysOf, withAgain, withoutSong } from '@/features/setlist/order'
import type { Removed } from '@/features/setlist/remove'
import { codeOf, TAKEN } from '@/features/setlist/stored'
import { drafts, type Draft } from '@/features/song/edit/session'
import { supabase } from '@/lib/backend'

/**
 * Out of the band's book, and off every setlist. The database only puts it
 * away, with all that belongs to it, so it can come back as it was.
 */
export function deleteSong(slug: string): Removed {
  const { band: { slug: band }, remote, songs, concerts } = getContent()
  const id = remote!.songs[slug]!
  const song = songs[slug]!
  const key = keyOf(slug, band)
  const job = stopAdding(slug, band)
  // The next song with this name must not find what was meant for this one.
  const draft = drafts.get()[key]
  const setDraft = (to: Draft | undefined) => drafts.set(({ [key]: now, ...others }) => (to ? { ...others, [key]: now ?? to } : others))
  setDraft(undefined)

  const away = (dataset: Dataset): Dataset => {
    const { [slug]: _song, ...others } = dataset.songs
    return { ...dataset, songs: others, concerts: dataset.concerts.map((c) => ({ ...c, setlist: withoutSong(c.setlist, slug) })) }
  }
  const again = (dataset: Dataset): Dataset => {
    // It is there already, or another one that has its name by now.
    if (dataset.songs[slug]) return dataset
    return {
      ...dataset,
      songs: { ...dataset.songs, [slug]: song },
      remote: dataset.remote && { ...dataset.remote, songs: { ...dataset.remote.songs, [slug]: id } },
      concerts: dataset.concerts.map((c) => {
        const before = concerts.find((other) => other.slug === c.slug)?.setlist ?? []
        const places = keysOf(before).filter((_, i) => isIt(before[i]!))
        return { ...c, setlist: places.reduce((setlist, place) => withAgain(setlist, place, before), c.setlist) }
      }),
    }
  }
  const isIt = (entry: { kind: string; song?: string }) => entry.kind === 'song' && entry.song === slug

  const write = async (fields: { archived_at: string | null; slug?: string }) => {
    const { data, error } = await (await supabase()).from('songs').update(fields).eq('id', id).select('id')
    if (error) throw error
    // One that is only just being added does not have to be there yet.
    if (!data.length && (!job || job.stored)) throw { code: '42501' }
  }
  const goOn = () => {
    setDraft(draft)
    return job ? goOnAdding(job) : undefined
  }

  const gone = changeContent({
    how: away,
    store: async () => {
      await isStored(slug, band)
      await write(putAway({ id, slug }))
    },
    back: again,
  })
  gone.stored.catch(goOn)

  const putBack = () => {
    gone.over()
    return changeContent(
      {
        how: again,
        store: async () => {
          try {
            await write({ archived_at: null, slug })
          } catch (error) {
            if (codeOf(error) !== TAKEN) throw error
            // It keeps the address that it was put away under.
            await write({ archived_at: null })
            void refreshContent(band).catch(() => {})
          }
          void goOn()
        },
        back: away,
      },
      band,
    ).stored
  }
  return { stored: gone.stored, putBack }
}

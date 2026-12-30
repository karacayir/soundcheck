import { useCallback, useRef, useState } from 'react'
import { getContent, patchSong } from '@/content'
import type { Song } from '@/content/types'
import { useAccount } from '@/features/account/account'
import { explain, supabase } from '@/lib/backend'

/** By number of bars. */
export const COUNT_INS = ['None', '1 bar', '2 bars']

type Sound = Pick<Song, 'style' | 'countIn'>

/**
 * How the band plays a song: its groove and its count-in. What somebody in the
 * band chooses is saved for everybody. Anybody else tries it out on their own
 * phone, until they leave the song.
 */
export function useSongSound(song: Song) {
  const { membership } = useAccount()
  const [tried, setTried] = useState<Partial<Sound>>({})
  const [note, setNote] = useState('')
  const saving = useRef<Promise<void>>(Promise.resolve())

  // A copy kept from before there were count-ins has none.
  const written: Sound = { style: song.style, countIn: song.countIn ?? 1 }
  const now = { ...written, ...tried }
  const isMember = Boolean(membership)

  const change = useCallback(
    (patch: { style?: string; countIn?: number }) => {
      const chosen = patch as Partial<Sound>
      setTried((before) => ({ ...before, ...chosen }))
      if (!isMember) return setNote('Only on this phone, until you leave this song.')
      setNote('Saving…')
      const { band, remote } = getContent()
      // One after the other, so that the last choice is also the last one saved.
      saving.current = saving.current.then(async () => {
        try {
          await save(remote?.songs[song.id], chosen)
          patchSong(song.id, chosen, band.slug)
          setNote('Saved for the whole band.')
        } catch (error) {
          setNote(`Not saved, so only you hear it. ${explain(error)}`)
        }
      })
    },
    [isMember, song.id],
  )

  return {
    ...now,
    /** What sounds different here from what the band has saved. */
    onlyHere: { style: now.style !== written.style, countIn: now.countIn !== written.countIn },
    note,
    change,
  }
}

async function save(id: string | undefined, { style, countIn }: Partial<Sound>): Promise<void> {
  if (!id) throw { message: 'network' }
  const { data, error } = await (await supabase())
    .from('songs')
    .update({ ...(style === undefined ? {} : { style }), ...(countIn === undefined ? {} : { count_in: countIn }) })
    .eq('id', id)
    .select('id')
  if (error) throw error
  if (data.length === 0) throw { code: '42501' }
}

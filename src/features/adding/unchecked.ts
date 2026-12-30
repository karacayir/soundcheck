import type { Song } from '@/content/types'

/** The label of a song that the app filled in and nobody has looked through yet. */
export const UNCHECKED = 'unchecked'

export const isUnchecked = (song: Pick<Song, 'tags'>) => song.tags?.includes(UNCHECKED) ?? false

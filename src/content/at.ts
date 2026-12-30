import { ALL_SONGS, eventPath, isNumber, songInShow, songPath, type Numbered } from '@/lib/paths'
import type { Content } from '.'
import type { Concert, Song } from './types'

/** What there is at an address below a band. */
export interface Here {
  /** For a song by itself, the whole book. */
  concert: Concert
  /** Somebody passed on the running order, and not the event. */
  setlistOnly: boolean
  /** What the song is called in the app. */
  song?: string
  /** Where it is now. Not always how somebody got there. */
  path: string
}

export const numbered = ({ id, number }: Song): Numbered => ({ slug: id, number })
/** A setlist that has no number yet is found by its event. */
export const setlistPath = (band: string, { slug, number, setlistNumber }: Concert): string => eventPath(band, { slug, number: setlistNumber ?? number })

/**
 * By number, and by the names that were in links before there were numbers.
 * Null when this device knows nothing of it, which does not mean that there is
 * nothing.
 */
export function whatIsAt({ band, concerts, songs, getConcert }: Content, item: string, song?: string): Here | null {
  const songAt = (asked: string) => Object.values(songs).find((s) => String(s.number) === asked) ?? (Object.hasOwn(songs, asked) ? songs[asked] : undefined)
  const alone = (found: Song): Here => ({ concert: getConcert(ALL_SONGS)!, setlistOnly: false, song: found.id, path: songPath(band.slug, numbered(found)) })

  const event = concerts.find((c) => String(c.number) === item)
  const setlist = event ? undefined : concerts.find((c) => String(c.setlistNumber) === item)
  const concert = event ?? setlist ?? concerts.find((c) => c.slug === item)
  if (concert) {
    const path = setlist ? setlistPath(band.slug, concert) : eventPath(band.slug, concert)
    const show = { concert, setlistOnly: Boolean(setlist), path }
    if (song === undefined) return show
    const found = songAt(song)
    if (!found) return null
    const plays = concert.setlist.some((entry) => entry.kind === 'song' && entry.song === found.id)
    // It was taken off the setlist since. The song itself is still there.
    return plays ? { ...show, song: found.id, path: songInShow(path, numbered(found)) } : alone(found)
  }
  if (item === ALL_SONGS) {
    if (song === undefined) return { concert: getConcert(ALL_SONGS)!, setlistOnly: false, path: `/${band.slug}/${ALL_SONGS}` }
    const found = songAt(song)
    return found ? alone(found) : null
  }
  const found = song === undefined && isNumber(item) ? songAt(item) : undefined
  return found ? alone(found) : null
}

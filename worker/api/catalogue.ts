import type { Clips, Found } from '../../src/features/adding/types.ts'
import { plain } from '../../src/features/music/stanzas.ts'
import { askFor } from './http.ts'

/** What the shops know. Neither of them asks for a key. */

const HOUR = 3600
const q = encodeURIComponent

interface DeezerTrack {
  id: number
  title: string
  duration: number
  rank: number
  bpm?: number
  preview?: string
  artist: { name: string }
  album?: { cover_medium?: string }
}
interface AppleTrack {
  trackName: string
  artistName: string
  trackTimeMillis: number
  previewUrl?: string
}

/** What shops write behind a title that nobody would call part of it. */
const EXTRA = /\s*[([-]\s*(?:[^()[\]]*\b(?:feat|ft|with|remaster(?:ed)?|radio edit|album version|single version|original mix|mono|stereo|explicit|deluxe|bonus)\b[^()[\]]*)[)\]]?\s*$/i
export function tidyTitle(title: string): string {
  let tidy = title
  while (EXTRA.test(tidy)) tidy = tidy.replace(EXTRA, '')
  return tidy.replace(/\s+(feat|ft)\.? .*$/i, '').trim() || title
}
export const leadOf = (artist: string) => artist.replace(/\s*(,|&|\b(ft|feat)\b\.?).*$/i, '')

/** Somebody else's idea of the song. It is still found when it is asked for. */
const NOT_THE_SONG = /\b(karaoke|tribute|made famous|in the style of|originally performed|instrumental version|backing track|cover version|8.?bit|lullaby|ringtone|sped up|slowed|nightcore)\b/i

export async function findSongs(query: string): Promise<Found[]> {
  const { data = [] } = await askFor<{ data?: DeezerTrack[] }>('The song catalogue', `https://api.deezer.com/search?q=${q(query)}&limit=40`, { keep: 24 * HOUR, patience: 5000 })
  const out = new Map<string, Found>()
  // Deezer sorts by how well it fits and how popular it is. The first of each song is the one people know.
  for (const track of data) {
    const title = tidyTitle(track.title)
    if (NOT_THE_SONG.test(`${track.title} ${track.artist.name}`) && !NOT_THE_SONG.test(query)) continue
    const key = `${plain(title)}|${plain(track.artist.name)}`
    if (!out.has(key)) out.set(key, { title, artist: track.artist.name, seconds: track.duration, art: track.album?.cover_medium })
  }
  return [...out.values()].slice(0, 20)
}

/** The previews of a record. Two shops often publish different parts of it. */
export async function clipsOf(title: string, artist: string, seconds: number): Promise<Clips> {
  const lead = leadOf(artist)
  const right = (name: string, by: string, length: number) =>
    plain(tidyTitle(name)).startsWith(plain(title)) && plain(by).includes(plain(lead).slice(0, 8)) && Math.abs(length - seconds) <= 3
  const [deezer, apple] = await Promise.all([
    askFor<{ data?: DeezerTrack[] }>('The song catalogue', `https://api.deezer.com/search?q=${q(`artist:"${lead}" track:"${title.replace(/"/g, '')}"`)}&limit=40`, { patience: 5000 })
      .then(({ data = [] }) => data.filter((t) => t.preview && right(t.title, t.artist.name, t.duration)).sort((a, b) => b.rank - a.rank)[0]),
    askFor<{ results: AppleTrack[] }>('The other song catalogue', `https://itunes.apple.com/search?term=${q(`${lead} ${title}`)}&entity=song&limit=50&country=TR`, { keep: 24 * HOUR, patience: 4000 })
      .then(({ results }) => results.find((t) => t.previewUrl && right(t.trackName, t.artistName, t.trackTimeMillis / 1000)))
      .catch(() => undefined),
  ])
  // The number that says how fast it is only comes with a song that is asked for by itself.
  const track = deezer && (await askFor<DeezerTrack>('The song catalogue', `https://api.deezer.com/track/${deezer.id}`, { patience: 4000 }).catch(() => null))
  return { urls: [deezer?.preview, apple?.previewUrl].flatMap((url) => url || []), bpm: track?.bpm || null }
}

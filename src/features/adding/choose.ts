import { plain } from '../music/stanzas.ts'
import type { Found, Meant, Video } from './types.ts'

/** Not the record. */
const ANOTHER = /\b(live|canlı|konser|concert|tour|unplugged|acoustic|akustik|cover|karaoke|instrumental|remix|reaction|tutorial|lesson|piano|drum|bass|guitar|sped up|slowed|nightcore|8d|mashup|rehearsal|festival|session|performance|performs)\b/i

const about = (video: Video, title: string) => ` ${plain(video.title)} `.includes(` ${plain(title.replace(/\s*[([].*$/, ''))} `)

/** The videos with the record in them, best first: the same song, as long as the record, give or take a logo at the start. */
export function videosOfRecord(videos: Video[], song: Pick<Found, 'title' | 'artist' | 'seconds'>): Video[] {
  const off = (v: Video) => Math.abs(v.seconds - song.seconds)
  return videos.filter((v) => about(v, song.title) && off(v) <= 5 && (!ANOTHER.test(v.title) || ANOTHER.test(song.title))).sort((a, b) => off(a) - off(b))
}

/** Of several people who play together, the one who is named first. */
const leadOf = (artist: string) => plain(artist.replace(/\s*(,|&|\+|\b(ft|feat|featuring|with|and)\b\.?).*$/i, ''))

/** Which performance it is, in words. Empty: the record. Who plays it may be all that is known about it. */
export const versionOf = ({ artist, by = '', version = '' }: { artist: string; by?: string; version?: string }): string =>
  version || (by && leadOf(by) !== leadOf(artist) ? `the one by ${by}` : '')

/** What people make out of a performance, or do before it. */
const MADE_OF_IT = /\b(rehears\w*|prova|remake|cover\w*|karaoke|instrumental|remix|react\w*|tutorial|lesson|sped up|slowed|nightcore|8d|mashup|piano|drums?|bass|guitar|only)\b/gi
const SMALL = new Set(['the', 'a', 'at', 'in', 'of', 'on', 'by', 'from', 'and', 'with', 'ft', 'feat'])

/**
 * The videos of a certain performance, the likeliest first. YouTube likes to
 * begin with a rehearsal or somebody's remake of it. Those come last, unless
 * that is what was asked for, and before them whatever has most of the words.
 */
export function byLikeness(videos: Video[], meant: Meant, typed: string): Video[] {
  const asked = `${typed} ${meant.title} ${meant.by ?? ''} ${meant.version}`.toLowerCase()
  const words = [...new Set(plain(`${meant.title} ${meant.by || meant.artist} ${meant.version}`).split(' '))].filter((word) => !SMALL.has(word))
  const judged = videos.map((video) => {
    const has = new Set(plain(`${video.title} ${video.channel}`).split(' '))
    const other = [...video.title.matchAll(MADE_OF_IT)].some(([word]) => !asked.includes(word.toLowerCase()))
    return { video, other, fit: words.filter((word) => has.has(word)).length }
  })
  return judged.sort((a, b) => Number(a.other) - Number(b.other) || b.fit - a.fit).map(({ video }) => video)
}

const NOT_A_NAME = /\b(official|lyrics?|music video|video|audio|hd|hq|4k|\d{3,4}p|remaster(ed)?|full song)\b/gi
/** What a video is of, by its name alone: "Somebody - Blue Lamp (Official Video)". For when nobody can be asked who knows music. */
export function guessedFrom(video: Video): Pick<Found, 'title' | 'artist'> {
  const tidy = (name: string) => name.replace(/\s*[([][^)\]]*[)\]]?/g, ' ').replace(/(\S)(,\s*live\b|\s+live\s+(at|from|in|on|@)).*$/i, '$1').replace(NOT_A_NAME, ' ').replace(/["“”]/g, '').replace(/\s+/g, ' ').trim()
  const [first = '', second = ''] = video.title.split(/\s+[-–—|~:]+\s+|:\s+/).map(tidy).filter(Boolean)
  if (second) return { title: second, artist: first }
  return { title: first || video.title, artist: video.channel.replace(/\s*(- topic|vevo|official)$/i, '').trim() }
}

/** Whether a video is a performance of its own, with its own length and tempo. */
export const isAnother = (video: Video, song: Pick<Found, 'title' | 'seconds'>, version: string): boolean =>
  version !== '' || !song.seconds || Math.abs(video.seconds - song.seconds) > 5 || (ANOTHER.test(video.title) && !ANOTHER.test(song.title))

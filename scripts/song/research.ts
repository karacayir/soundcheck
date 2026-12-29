/**
 * Finds out what the public catalogues know about a song: which recording it
 * is, how long, how fast, the words, and the 30-second previews the shops
 * publish. Everything lands in `songs.local/<slug>/`, which git ignores: the
 * words belong to their writers and this repository is public.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { plain } from './sections.ts'

export const WORK_DIR = join(process.cwd(), 'songs.local')

export interface Wanted {
  slug: string
  title: string
  artist: string
  /** Picks the recording when there are several. */
  seconds?: number
}

export interface Recording {
  title: string
  artist: string
  album: string
  seconds: number
  isrc?: string
  /** What the catalogue says, sometimes twice or half of what people count. */
  bpm?: number
  deezer: number
  /** Another shop sells a recording of the same length. */
  confirmed: boolean
  /** The other lengths this song exists in. */
  others: string[]
}

/** One version of the words. */
export interface Text {
  id: number
  /** How many entries say exactly this. They copy each other, so this is not proof. */
  copies: number
  text: string
  /** `[01:23.45] line`, when somebody timed it. */
  timed?: string
}

export interface Research {
  wanted: Wanted
  recording: Recording
  texts: Text[]
  previews: string[]
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** A refused request must never look like "not found": wait as told, then fail out loud. */
async function get(url: string): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(url, { signal: AbortSignal.timeout(15_000) })
    if (response.ok) return response
    const busy = response.status === 429 || response.status >= 500
    if (!busy || attempt === 4) throw new Error(`${new URL(url).host} answered ${response.status}`)
    await pause((Number(response.headers.get('retry-after')) || 2 ** attempt) * 1000)
  }
}
const json = async <T>(url: string) => (await (await get(url)).json()) as T
const q = encodeURIComponent

export const clock = (seconds: number) => `${Math.floor(Math.round(seconds) / 60)}:${String(Math.round(seconds) % 60).padStart(2, '0')}`

interface DeezerTrack {
  id: number
  title: string
  duration: number
  rank: number
  isrc?: string
  bpm?: number
  preview?: string
  artist: { name: string }
  album: { title: string }
}

/** Not the record itself, unless that is what was asked for. */
const VERSION = /\b(live|canlı|remix|karaoke|acoustic|akustik|sped up|instrumental|senfonik|cover|reimagined|demo)\b/i

async function findRecording(wanted: Wanted) {
  const artist = wanted.artist.replace(/\s+(ft|feat)\..*$/i, '')
  const title = wanted.title.replace(/[?!]/g, '')
  const search = async (query: string) =>
    (await json<{ data?: DeezerTrack[] }>(`https://api.deezer.com/search?q=${q(query)}&limit=40`)).data ?? []
  let found = await search(`artist:"${artist}" track:"${title}"`)
  if (!found.length) found = await search(`${artist} ${title}`)

  const right = found.filter(
    (t) =>
      plain(t.title).startsWith(plain(title)) &&
      (plain(t.artist.name).includes(plain(artist)) || plain(artist).includes(plain(t.artist.name))),
  )
  const near = (t: DeezerTrack) => wanted.seconds === undefined || Math.abs(t.duration - wanted.seconds) <= 3
  const [best] = right
    .filter(near)
    .sort((a, b) => Number(VERSION.test(a.title)) - Number(VERSION.test(b.title)) || b.rank - a.rank)
  if (!best) {
    const lengths = [...new Set(right.map((t) => clock(t.duration)))].join(', ')
    throw new Error(
      right.length
        ? `no recording of "${wanted.title}" is ${clock(wanted.seconds!)} long; it exists as ${lengths}`
        : `"${wanted.title}" by ${wanted.artist} is not in the catalogue; check the spelling`,
    )
  }
  const track = await json<DeezerTrack>(`https://api.deezer.com/track/${best.id}`)

  const apple = await json<{ results: AppleTrack[] }>(
    `https://itunes.apple.com/search?term=${q(`${artist} ${title}`)}&entity=song&limit=50&country=TR`,
  )
  const same = apple.results.find(
    (t) =>
      plain(t.trackName).startsWith(plain(title)) &&
      plain(t.artistName).includes(plain(artist).slice(0, 8)) &&
      Math.abs(t.trackTimeMillis / 1000 - track.duration) <= 3,
  )
  const others = new Set(right.filter((t) => Math.abs(t.duration - track.duration) > 3).map((t) => clock(t.duration)))
  return { track, apple: same, others: [...others].sort() }
}
interface AppleTrack {
  trackName: string
  artistName: string
  trackTimeMillis: number
  previewUrl?: string
}

let turn: Promise<unknown> = Promise.resolve()
/** The lyrics database turns away anyone who hurries, so its requests wait for each other. */
function inTurn<T>(task: () => Promise<T>): Promise<T> {
  const result = turn.then(task)
  turn = result.catch(() => {})
  return result
}

/** Every different text for this length. Another length is another edit, with other words. */
async function findTexts(wanted: Wanted, seconds: number): Promise<Text[]> {
  interface Entry {
    id: number
    duration: number
    plainLyrics?: string
    syncedLyrics?: string
  }
  const artist = wanted.artist.replace(/\s+(ft|feat)\..*$/i, '')
  const title = wanted.title.replace(/\?/g, '')
  const ask = (query: string) => inTurn(() => json<Entry[]>(`https://lrclib.net/api/search?${query}`))
  let entries = await ask(`track_name=${q(title)}&artist_name=${q(artist)}`)
  if (!entries.length) entries = await ask(`q=${q(`${artist} ${title}`)}`)

  const texts: Text[] = []
  const nearest = (e: Entry) => Math.abs(e.duration - seconds)
  for (const entry of entries.sort((a, b) => nearest(a) - nearest(b))) {
    if (!entry.plainLyrics?.trim() || nearest(entry) > 4) continue
    const twin = texts.find((t) => plain(t.text) === plain(entry.plainLyrics!))
    if (twin) {
      twin.copies += 1
      twin.timed ??= entry.syncedLyrics || undefined
      // Same words, but this one kept the blank lines between stanzas.
      if (entry.plainLyrics.split(/\n\s*\n/).length > twin.text.split(/\n\s*\n/).length) twin.text = entry.plainLyrics
    } else {
      texts.push({ id: entry.id, copies: 1, text: entry.plainLyrics, timed: entry.syncedLyrics || undefined })
    }
  }
  return texts.sort((a, b) => Number(Boolean(b.timed)) - Number(Boolean(a.timed)) || b.copies - a.copies)
}

/** Asks the network once; after that it reads what is in the folder. `again` starts over. */
export async function research(wanted: Wanted, again = false): Promise<Research> {
  const dir = join(WORK_DIR, wanted.slug)
  const file = join(dir, 'research.json')
  if (existsSync(file) && !again) return JSON.parse(readFileSync(file, 'utf8')) as Research

  const { track, apple, others } = await findRecording(wanted)
  mkdirSync(dir, { recursive: true })
  const previews: string[] = []
  for (const [name, url] of [
    ['preview-deezer.mp3', track.preview],
    ['preview-apple.m4a', apple?.previewUrl],
  ] as const) {
    if (!url) continue
    writeFileSync(join(dir, name), Buffer.from(await (await get(url)).arrayBuffer()))
    previews.push(name)
  }
  const result: Research = {
    wanted,
    recording: {
      title: track.title,
      artist: track.artist.name,
      album: track.album.title,
      seconds: track.duration,
      isrc: track.isrc,
      bpm: track.bpm || undefined,
      deezer: track.id,
      confirmed: Boolean(apple),
      others,
    },
    texts: await findTexts(wanted, track.duration),
    previews,
  }
  writeFileSync(file, JSON.stringify(result, null, 2))
  return result
}

/** The same address the database would give it (see fill_song_slug in the migrations). */
export function slugOf(title: string): string {
  const from = 'çğıöşüâîûÇĞİÖŞÜÂÎÛ'
  const to = 'cgiosuaiuCGIOSUAIU'
  const ascii = [...title].map((c) => (from.includes(c) ? to[from.indexOf(c)]! : c)).join('')
  return ascii.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60).replace(/-$/, '') || 'song'
}

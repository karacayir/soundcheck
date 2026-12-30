import { useEffect, useMemo, useRef, useState } from 'react'
import { plain } from '../music/stanzas'
import { api, ApiError } from './api'
import { byLikeness, versionOf } from './choose'
import type { Found, Meant, Video } from './types'

/* ------------------------------------------------------- what was typed -- */

/** The id in any address that YouTube gives a video. */
export function videoIn(text: string): string | null {
  return text.match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^\s#]*&)?v=|shorts\/|live\/|embed\/|v\/))([\w-]{11})(?![\w-])/i)?.[1] ?? null
}

const ASKS = /^(?:(?:please|can you|could you|lütfen)\s+)?(?:add|play|put|find|get me|ekle|bul)\s+(?:the\s+(?:song\s+)?)?(?=\S+\s)|\s+(?:ekle|bul)$/i
const VERSION = /\b(live|canlı|konser\w*|concert|unplugged|acoustic|akustik|festival|tour|awards?|grammys?|session|cover|version|versiyon\w*|performance|from|performed)\b/i

/** Without "add the" around it. "Get Lucky" stays a title. */
export const withoutAsking = (text: string) => text.trim().replace(ASKS, '').trim() || text.trim()

/** Whether somebody wants more than a title says: then it takes a better listener than a catalogue. */
export const isRequest = (text: string) => withoutAsking(text) !== text.trim() || (VERSION.test(text) && text.trim().split(/\s+/).length > 2)

/* ------------------------------------------------------------ the shops -- */

const words = (text: string) => plain(text).split(' ').filter(Boolean)
const ALTERED = /\b(remix|mix|karaoke|sped up|slowed|instrumental|acapella|edit|dub|medley|tribute|nightcore)\b/i

export const songKey = ({ title, artist }: Pick<Found, 'title' | 'artist'>) => `${plain(title)}|${plain(artist).split(' ').slice(0, 2).join(' ')}`

/** Whether everything that was typed begins some word of it. */
export function fits(query: string, song: Pick<Found, 'title' | 'artist'>): boolean {
  const has = words(`${song.title} ${song.artist}`)
  return words(query).every((word) => has.some((w) => w.startsWith(word)))
}

/** One list out of several: what fits first, in the order that the shops gave, every song once. */
export function rank(query: string, lists: Found[][]): Found[] {
  const typed = plain(query)
  const out = new Map<string, { song: Found; at: number }>()
  for (const list of lists) {
    list.forEach((song, i) => {
      const title = plain(song.title)
      const at =
        i +
        (fits(query, song) ? 0 : 100) +
        (title === typed ? -4 : title.startsWith(typed) ? -2 : 0) +
        (ALTERED.test(song.title) && !ALTERED.test(query) ? 8 : 0)
      const before = out.get(songKey(song))
      if (!before || at < before.at) out.set(songKey(song), { song: { ...song, art: song.art ?? before?.song.art }, at })
    })
  }
  return [...out.values()].sort((a, b) => a.at - b.at).map(({ song }) => song)
}

interface AppleSong {
  trackName: string
  artistName: string
  trackTimeMillis: number
  artworkUrl100?: string
}
/** The Turkish shop, which knows what the big catalogue ranks far down. Asked by the browser, which it allows. */
async function askApple(query: string, signal: AbortSignal): Promise<Found[]> {
  const response = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=song&limit=15&country=TR`, { signal })
  if (!response.ok) return []
  const { results } = (await response.json()) as { results: AppleSong[] }
  return results.map((s) => ({
    title: s.trackName.replace(/\s*[([](?:feat|ft|with)\b[^)\]]*[)\]]/i, ''),
    artist: s.artistName,
    seconds: Math.round(s.trackTimeMillis / 1000),
    art: s.artworkUrl100?.replace('100x100', '250x250'),
  }))
}

const answers = new Map<string, Found[]>()
/** Every song that was seen while typing. The next letter can already choose from them. */
const seen = new Map<string, Found>()

const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms)
    signal.addEventListener('abort', () => (clearTimeout(timer), reject(signal.reason as Error)))
  })

export interface Suggestions {
  songs: Found[]
  /** Nothing is known yet for what is typed now. */
  waiting: boolean
  problem: string
}

/** Songs for what is typed, from the first letter on: at once from what is known, then from the shops. */
export function useSuggestions(typed: string): Suggestions {
  const query = withoutAsking(typed)
  const key = plain(query)
  const [, setRound] = useState(0)
  const [problem, setProblem] = useState('')
  const [asked, setAsked] = useState('')

  useEffect(() => {
    if (key.length < 2 || videoIn(typed)) return
    const stop = new AbortController()
    const { signal } = stop
    const take = (from: string, songs: Found[]) => {
      if (signal.aborted) return
      answers.set(`${from} ${key}`, songs)
      for (const song of songs) seen.set(songKey(song), { ...seen.get(songKey(song)), ...song })
      setRound((n) => n + 1)
    }
    const go = async () => {
      if (!answers.has(`shop ${key}`)) {
        await pause(70, signal)
        take('shop', await api.songs(query, signal))
      }
      setProblem('')
      setAsked(key)
      // Only when somebody stops to look: this one does not like to be asked for every letter.
      if (!answers.has(`apple ${key}`)) {
        await pause(260, signal)
        take('apple', await askApple(query, signal).catch(() => []))
      }
    }
    go().catch((error: unknown) => {
      if (signal.aborted) return
      setProblem(error instanceof ApiError ? error.message : 'No connection. The songs of the band are still here.')
      setAsked(key)
    })
    return () => stop.abort()
  }, [key, query, typed])

  const shop = answers.get(`shop ${key}`)
  const apple = answers.get(`apple ${key}`)
  return useMemo(() => {
    if (key.length < 2) return { songs: [], waiting: false, problem: '' }
    const known = [...seen.values()].filter((song) => fits(query, song))
    const songs = rank(query, [shop ?? [], apple ?? [], shop ? [] : known])
    const good = songs.filter((song) => fits(query, song))
    // A misspelt title fits nothing and is found all the same. A whole sentence is not a title.
    return { songs: (good.length || isRequest(typed) ? good : songs).slice(0, 8), waiting: !shop && asked !== key, problem }
  }, [key, query, typed, shop, apple, asked, problem])
}

/* ------------------------------------------------ a request, or a link -- */

export interface Wanted {
  /** The video that was pasted. Null until it is known. */
  video: Video | null
  /** Which song that is about. */
  meant: Meant | null
  versions: Video[]
  waiting: boolean
  problem: string
}
const NOTHING: Wanted = { video: null, meant: null, versions: [], waiting: false, problem: '' }
const wants = new Map<string, Wanted>()

const reason = (error: unknown) => (error instanceof ApiError ? error.message : 'No connection. Try again when you are online.')

/** The shops have answered, and none of their songs has everything in it that was typed: "Stevie Wonder & Sting - Fragile". */
function isUnsure(typed: string): boolean {
  const query = withoutAsking(typed)
  const [shop, apple] = [answers.get(`shop ${plain(query)}`), answers.get(`apple ${plain(query)}`)]
  return shop !== undefined && words(query).length > 1 && ![...shop, ...(apple ?? [])].some((song) => fits(query, song))
}

/** What only a model can read: "Get Lucky from the Grammys", who plays with whom, or which song a video is of. */
export function useWanted(typed: string): Wanted {
  const id = videoIn(typed)
  const key = id ?? ((isRequest(typed) || isUnsure(typed)) && plain(typed).length > 6 ? plain(typed) : '')
  const [found, setFound] = useState<{ key: string; wanted: Wanted }>({ key: '', wanted: NOTHING })
  const latest = useRef(typed)
  latest.current = typed

  useEffect(() => {
    if (!key || wants.has(key)) return
    const stop = new AbortController()
    const { signal } = stop
    const say = (wanted: Wanted) => {
      if (signal.aborted) return
      if (!wanted.waiting && !wanted.problem) wants.set(key, wanted)
      setFound({ key, wanted })
    }
    const go = async () => {
      if (id) {
        const video = await api.video(id, signal)
        say({ ...NOTHING, video, waiting: true })
        const meant = await api.meant(`${video.title} (${video.channel})`, signal).catch(() => null)
        // Without a name it can be added all the same. It is asked once more after that.
        return say({ ...NOTHING, video, meant: meant?.title ? meant : null })
      }
      await pause(450, signal)
      const wish = latest.current
      const meant = await api.meant(wish, signal).catch(() => null)
      // YouTube makes something of these words too.
      if (!meant) return say({ ...NOTHING, versions: (await api.videos(withoutAsking(wish), signal)).slice(0, 5) })
      if (!meant.title) return say(NOTHING)
      // Not the record, by what they play or by who plays it.
      const another = versionOf(meant) !== ''
      say({ ...NOTHING, meant, waiting: another })
      if (!another) return
      const query = `${meant.by || meant.artist} ${meant.title} ${meant.version}`.trim()
      const found = await api.videos(query, signal).catch((error: unknown) => {
        // The record is still there to be picked.
        say({ ...NOTHING, meant, problem: `${reason(error)} You can take the record for now.` })
        return null
      })
      if (found) say({ ...NOTHING, meant, versions: byLikeness(found, meant, wish) })
    }
    go().catch((error: unknown) => {
      if (!signal.aborted) say({ ...NOTHING, problem: reason(error) })
    })
    return () => stop.abort()
  }, [key, id])

  if (!key) return NOTHING
  return wants.get(key) ?? (found.key === key ? found.wanted : { ...NOTHING, waiting: true })
}

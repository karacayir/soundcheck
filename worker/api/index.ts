import type { ChordsAnswer, Clips, Found, Known, Meant, OtherSong, Sheet, SongLines, Source, Video, Written } from '../../src/features/adding/types.ts'
import { chordReader } from './chords.ts'
import { clipsOf, findSongs } from './catalogue.ts'
import { Refused } from './http.ts'
import { known, write } from './known.ts'
import { listen, songsIn, understand } from './listen.ts'
import { listenFor, lookUp, talk } from './talk.ts'
import type { Turn } from '../../src/features/talk/turns.ts'
import { searchVideos, videosById } from './youtube.ts'

/**
 * What the app cannot do by itself when somebody adds a song: ask services that
 * want a key. The keys stay here. Every question is small and stands alone, so
 * nothing has to be remembered between them, and the app can ask again.
 */
export interface Keys {
  GEMINI_API_KEY?: string
  YOUTUBE_API_KEY?: string
  WAVESPEED_API_KEY?: string
}

/** Whether whoever sends this token may edit songs. */
export type MayEdit = (token: string) => Promise<boolean>

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
const need = (key: string | undefined, what: string): string => {
  if (!key) throw new Refused(503, `${what} is not set up on this server.`)
  return key
}
const text = (value: unknown, most: number): string => {
  if (typeof value !== 'string' || !value.trim() || value.length > most) throw new Refused(400, 'That question makes no sense.')
  return value.trim()
}
const VIDEO = /^[\w-]{11}$/

export async function answer(request: Request, keys: Keys, mayEdit: MayEdit): Promise<Response> {
  try {
    const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/)?.[1]
    if (!token || !(await mayEdit(token))) return json({ message: 'Only members of the band can add songs. Are you signed in?' }, 403)
    return await route(request, keys)
  } catch (error) {
    if (error instanceof Refused) return json({ message: error.message }, error.status)
    console.error(error)
    return json({ message: 'Something went wrong. Try again.' }, 502)
  }
}

async function route(request: Request, keys: Keys): Promise<Response> {
  const url = new URL(request.url)
  const query = (name: string, most = 200) => text(url.searchParams.get(name), most)
  /** What may be missing. */
  const more = (name: string) => url.searchParams.get(name)?.slice(0, 200) ?? ''
  const reader = () => {
    const found = chordReader(keys)
    if (!found) throw new Refused(503, 'The chord reader is not set up on this server.')
    return found
  }

  /** Nobody sends a book. */
  const body = async (most: number): Promise<unknown> => {
    const sent = await request.text()
    if (sent.length > most) throw new Refused(413, 'That is too long.')
    try {
      return JSON.parse(sent)
    } catch {
      throw new Refused(400, 'That question makes no sense.')
    }
  }

  switch (`${request.method} ${url.pathname}`) {
    case 'GET /api/songs':
      return json({ songs: await findSongs(query('q')) } satisfies { songs: Found[] })
    case 'GET /api/meant':
      return json((await understand(need(keys.GEMINI_API_KEY, 'The listener'), query('q', 400))) satisfies Meant)
    case 'GET /api/others':
      return json({ others: await songsIn(need(keys.GEMINI_API_KEY, 'The listener'), { title: query('title'), artist: more('artist') }, query('performance', 500)) } satisfies { others: OtherSong[] })
    case 'GET /api/known': {
      const song = { title: query('title'), artist: more('artist'), version: more('version') }
      return json((await known(need(keys.GEMINI_API_KEY, 'The listener'), song, url.searchParams.has('thorough'))) satisfies Known)
    }
    case 'POST /api/write': {
      const sheet = (await body(60_000)) as Sheet
      if (!Array.isArray(sheet.sections) || !Array.isArray(sheet.known) || sheet.sections.length > 80) throw new Refused(400, 'That is no chart.')
      return json((await write(need(keys.GEMINI_API_KEY, 'The listener'), sheet)) satisfies Written)
    }
    case 'GET /api/videos':
      return json({ videos: await searchVideos(query('q'), need(keys.YOUTUBE_API_KEY, 'YouTube')) } satisfies { videos: Video[] })
    case 'GET /api/video': {
      const id = query('id')
      const [video] = VIDEO.test(id) ? await videosById([id], need(keys.YOUTUBE_API_KEY, 'YouTube')) : []
      if (!video) throw new Refused(404, 'That video cannot be opened.')
      return json(video)
    }
    case 'GET /api/clips':
      return json((await clipsOf(query('title'), query('artist'), Number(query('seconds')))) satisfies Clips)
    case 'POST /api/listen': {
      const { source, songs, clip } = (await body(120_000)) as { source: Source; songs: SongLines[]; clip?: boolean }
      if (!Array.isArray(songs) || songs.length > 8 || !songs.every((song) => Array.isArray(song.lines))) throw new Refused(400, 'Those are not the words of a song.')
      const checked = songs.map(({ title, lines }) => ({ title: text(title, 200), lines: lines.map((line) => text(line, 400)) }))
      const heard = await listen(need(keys.GEMINI_API_KEY, 'The listener'), allowed(source), checked, clip === true)
      return new Response(heard, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' } })
    }
    case 'POST /api/talk': {
      const { song, turns } = (await body(400_000)) as { song: string; turns: Turn[] }
      if (!Array.isArray(turns) || !turns.length) throw new Refused(400, 'Nobody said anything.')
      const said = await talk(need(keys.GEMINI_API_KEY, 'The assistant'), text(song, 60_000), turns)
      return new Response(said, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' } })
    }
    case 'POST /api/ask': {
      const { question, song, video, from, to } = (await body(70_000)) as { question: string; song: string; video?: string; from?: number; to?: number }
      const key = need(keys.GEMINI_API_KEY, 'The assistant')
      const asked = text(question, 1000)
      if (video && !VIDEO.test(video)) throw new Refused(400, 'That cannot be listened to.')
      const answer = video ? await listenFor(key, video, text(song, 60_000), asked, from ?? null, to ?? null) : await lookUp(key, asked)
      return json({ answer })
    }
    case 'POST /api/chords': {
      const { audio } = (await body(4000)) as { audio: string }
      allowed({ audio })
      return json({ id: await reader().start(audio) })
    }
    case 'GET /api/chords':
      return json((await reader().result(query('id'))) satisfies ChordsAnswer)
    case 'POST /api/recording': {
      const type = request.headers.get('content-type') ?? ''
      if (!request.body || !type.startsWith('multipart/form-data')) throw new Refused(400, 'There is no recording in that.')
      return json({ audio: await reader().upload(request.body, type) })
    }
    default:
      return json({ message: 'There is nothing here.' }, 404)
  }

  /** Only what we gave out ourselves, or nobody could stop others from listening to anything at our expense. */
  function allowed(source: Source): Source {
    if ('video' in source && VIDEO.test(source.video)) return { video: source.video }
    if ('audio' in source && URL.canParse(source.audio)) {
      const address = new URL(source.audio)
      const shop = /(^|\.)(dzcdn\.net|itunes\.apple\.com)$/.test(address.hostname)
      if (address.protocol === 'https:' && (shop || chordReader(keys)?.isOurs(address))) return { audio: address.href }
    }
    throw new Refused(400, 'That cannot be listened to.')
  }
}

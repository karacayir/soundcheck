import { supabase } from '@/lib/backend'
import type { Said, Turn } from '@/features/talk/turns'
import { asMeant } from './answers'
import type { ChordsAnswer, Clips, Found, Known, Meant, OtherSong, Sheet, SongLines, Source, Video, Written } from './types'

/** Our own server's part of it (see `worker/api/`). It only answers members of the band. */

/** What the server said, in words for a person. `final`: asking again will not help. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly final: boolean,
  ) {
    super(message)
  }
}

const pass = async () => `Bearer ${(await (await supabase()).auth.getSession()).data.session?.access_token ?? ''}`
const call = async (path: string, init: RequestInit = {}): Promise<Response> =>
  answered(await fetch(`/api/${path}`, { ...init, headers: { ...init.headers, Authorization: await pass() } }))

/** The same for something large. Only this older way of asking says how much of it is through. */
async function send(path: string, body: FormData, onSent: (share: number) => void, signal?: AbortSignal): Promise<Response> {
  const may = await pass()
  signal?.throwIfAborted()
  return answered(
    await new Promise<Response>((resolve, reject) => {
      const request = new XMLHttpRequest()
      request.open('POST', `/api/${path}`)
      request.setRequestHeader('Authorization', may)
      request.upload.onprogress = (event) => event.lengthComputable && onSent(event.loaded / event.total)
      request.onload = () => resolve(new Response(request.responseText, { status: request.status, headers: { 'content-type': request.getResponseHeader('content-type') ?? '' } }))
      request.onerror = () => reject(new TypeError('The network gave up.'))
      signal?.addEventListener('abort', () => (request.abort(), reject(signal.reason as Error)), { once: true })
      request.send(body)
    }),
  )
}

async function answered(response: Response): Promise<Response> {
  // Anything that is no answer of ours, such as the app's own page, means that there is no server there.
  const ours = /json|text\/plain/.test(response.headers.get('content-type') ?? '')
  if (response.ok && ours) return response
  const { message } = ours ? ((await response.json().catch(() => ({}))) as { message?: string }) : { message: 'This server cannot look up songs yet.' }
  throw new ApiError(message ?? 'Something went wrong. Try again.', !ours || (response.status < 500 && response.status !== 429) || response.status === 503)
}
const get = async <T>(path: string, query: Record<string, string | number>, signal?: AbortSignal): Promise<T> =>
  (await call(`${path}?${new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)]))}`, { signal })).json() as Promise<T>
const post = (path: string, body: unknown, signal?: AbortSignal) =>
  call(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal })

export const api = {
  songs: async (q: string, signal?: AbortSignal) => (await get<{ songs: Found[] }>('songs', { q }, signal)).songs,
  /** Somebody is looking at the list while this is asked, so it has to be soon. */
  meant: async (q: string, signal?: AbortSignal): Promise<Meant> => asMeant(await get('meant', { q }, AbortSignal.any([AbortSignal.timeout(8000), ...(signal ? [signal] : [])]))),
  others: async ({ title, artist }: OtherSong, performance: string) => (await get<{ others: OtherSong[] }>('others', { title, ...(artist ? { artist } : {}), performance })).others,
  videos: async (q: string, signal?: AbortSignal) => (await get<{ videos: Video[] }>('videos', { q }, signal)).videos,
  video: (id: string, signal?: AbortSignal) => get<Video>('video', { id }, signal),
  clips: ({ title, artist, seconds }: Found, signal?: AbortSignal) => get<Clips>('clips', { title, artist, seconds }, signal),
  /** Says what it has written so far, every time there is more. */
  async listen(source: Source, songs: SongLines[], clip: boolean, onText: (text: string) => void, signal?: AbortSignal): Promise<string> {
    const response = await post('listen', { source, songs, clip }, signal)
    let text = ''
    const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return text
      text += value
      onText(text)
    }
  },
  known: ({ title, artist }: OtherSong, version: string, thorough: boolean) =>
    get<Known>('known', { title, ...(artist ? { artist } : {}), ...(version ? { version } : {}), ...(thorough ? { thorough: 1 } : {}) }),
  /** One line for each thing that it says or wants done, as soon as it is there. */
  async talk(song: string, turns: Turn[], signal: AbortSignal, onSaid: (said: Said) => void): Promise<void> {
    const response = await post('talk', { song, turns }, signal)
    const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
    let rest = ''
    for (;;) {
      const { done, value } = await reader.read()
      const lines = (rest + (value ?? '')).split('\n')
      rest = done ? '' : lines.pop()!
      for (const line of lines) if (line) onSaid(JSON.parse(line) as Said)
      if (done) return
    }
  },
  ask: async (question: { question: string; song: string; video?: string; from?: number; to?: number }, signal: AbortSignal) =>
    ((await (await post('ask', question, signal)).json()) as { answer: string }).answer,
  write: async (sheet: Sheet) => (await post('write', sheet)).json() as Promise<Written>,
  chords: async (audio: string, signal?: AbortSignal) => ((await (await post('chords', { audio }, signal)).json()) as { id: string }).id,
  chordsAnswer: (id: string, signal?: AbortSignal) => get<ChordsAnswer>('chords', { id }, signal),
  async recording(file: Blob, name: string, onSent: (share: number) => void = () => {}, signal?: AbortSignal): Promise<string> {
    const form = new FormData()
    form.append('file', file, name)
    return ((await (await send('recording', form, onSent, signal)).json()) as { audio: string }).audio
  },
}

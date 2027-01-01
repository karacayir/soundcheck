import { keepFile, keepOnly, keptFile } from '@/lib/files'
import { api, ApiError } from './api'
import { gatherRecording, insisting, Unanswered, type Gathered, type Helpers } from './gather'
import { NoSound, type Sound } from './sound-file'
import type { Found } from './types'

/** A new song made from a recording: getting it out of the phone, and listened to. */

/* ------------------------------------------------- what still has to be sent -- */

const sounds = new Map<string, Sound>()

/** Also for when the app is closed before all of it is through. `id`: of the song. */
export function keepSound(id: string, sound: Sound): void {
  sounds.set(id, sound)
  void keepFile(id, sound)
}
export const forgetSound = (id: string): boolean => sounds.delete(id)
/** What a song is no longer made of does not take up any room. */
export const keepSoundsOf = (isWanted: (id: string) => boolean): Promise<void> => keepOnly(isWanted)

/** Where it can be listened to, since when. */
export interface Sent {
  audio: string
  at: number
}
/** Nobody promises to keep it for longer. */
const GOOD_FOR_MS = 60 * 60_000

/* --------------------------------------------------------------- listening -- */

/** What there is to say while it is listened to, and how far that is, from 0 to 1. */
export function hearingSaid({ sent = 0, heard, chords }: { sent?: number | undefined; heard: number; chords: boolean }): { said: string; done: number } {
  const percent = (share: number) => `${Math.round(share * 100)}%`
  if (sent < 1) return { said: sent > 0 ? `Sending the recording, ${percent(sent)}` : 'Sending the recording', done: 0.03 + 0.17 * sent }
  return {
    said: heard >= 1 ? 'Reading every chord. This can take a minute.' : heard > 0 ? `Listening to your recording, ${percent(heard)}` : 'Starting to listen',
    done: 0.2 + 0.55 * heard + (chords ? 0.2 : 0),
  }
}

/**
 * Everything that a recording says about a song. It always comes to an end: with
 * a song, with what to try again, or with the reason why there is none.
 */
export async function gatherSound(
  { id, song, seconds, sent }: { id: string; song: Found; seconds: number; sent?: Sent | undefined },
  ask: Helpers,
  say: (now: Gathered) => void,
  onSent: (sent: Sent) => void,
  signal: AbortSignal,
): Promise<Gathered> {
  const now: Gathered = { song: null, style: null, video: null, heard: 0, words: 'waiting', parts: 'waiting', chords: 'waiting', failed: [], sent: 0 }
  const tell = (more: Partial<Gathered>) => say({ ...Object.assign(now, more) })
  tell({})
  try {
    // Without an artist it is a song of their own, and somebody else's with the same name has other words.
    const finding = song.artist ? ask.words(song).catch(() => null) : Promise.resolve(null)
    let audio = sent && Date.now() - sent.at < GOOD_FOR_MS ? sent.audio : null
    if (!audio) {
      const sound = sounds.get(id) ?? (await keptFile<Sound>(id))
      if (!sound) throw new NoSound('The recording was lost when the app was closed. Choose it once more.')
      audio = await insisting(() => api.recording(sound.sound, sound.name, (share) => tell({ sent: Math.min(0.99, share) }), signal), ask)
      if (!audio) throw new Unanswered('The recording could not be sent.')
      onSent({ audio, at: Date.now() })
    }
    const words = await finding
    // Nobody wants it any more. Listening costs something.
    signal.throwIfAborted()
    tell({ sent: 1, words: words ? 'there' : 'none' })
    const got = await gatherRecording(audio, seconds, song.title, words, ask, (heard, read) => tell({ heard, chords: read ? 'there' : 'waiting' }))
    if (!got) throw new NoSound('The app could not make out a song in this recording.')
    tell({ song: got.song, style: got.style, heard: 1, parts: 'there', chords: 'there' })
  } catch (error) {
    const final = error instanceof NoSound ? !(error instanceof Unanswered) : error instanceof ApiError && error.final
    Object.assign(now, { words: 'none', parts: 'none', chords: 'none', ...(final ? { problem: (error as Error).message } : { failed: ['parts', 'chords'] }) } satisfies Partial<Gathered>)
  }
  return { ...now }
}

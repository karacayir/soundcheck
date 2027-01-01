import { getContent, keyOf } from '@/content'
import type { SongDoc } from '@/features/song/doc'
import { drafts, EditSession } from '@/features/song/edit/session'
import { explain } from '@/lib/backend'
import { createStore, useStore } from '@/lib/store'
import { splitStanzas, sungLines } from '../music/words'
import { stripChords } from '../music/lyrics'
import { api, ApiError } from './api'
import { load } from './book'
import { wordsOf } from './find-words'
import { gatherRecording } from './gather'
import { helpers } from './job'
import { NoSound, readyToHear, type Sound } from './sound-file'

/**
 * A chart from a recording that somebody has: a rehearsal, or a file that they
 * bought. All of it can be heard, so it has every bar. It becomes a draft that
 * they look through, and nothing of the band's changes before they save it.
 */
export interface Hearing {
  state: 'working' | 'stuck'
  /** From 0 to 1, like `heard`. */
  sent: number
  heard: number
  chords: boolean
  problem: string
}
const hearings = createStore<Record<string, Hearing>>({})
export const useHearing = (slug: string): Hearing | undefined => useStore(hearings, (all) => all[keyOf(slug)])

const say = (key: string, now: Hearing | null) =>
  hearings.set(({ [key]: before, ...others }) => (now ? { ...others, [key]: { ...before, ...now } } : others))

export const forgetHearing = (slug: string): void => say(keyOf(slug), null)

/** It goes on when somebody leaves the page of the song. */
export async function hearRecording(slug: string, recording: File | Sound): Promise<void> {
  // It takes a while, and another band can be open by then.
  const key = keyOf(slug)
  const id = getContent().remote?.songs[slug]
  const song = getContent().songs[slug]
  if (!id || !song || (hearings.get()[key] && hearings.get()[key]!.state !== 'stuck')) return
  let now: Hearing = { state: 'working', sent: 0, heard: 0, chords: false, problem: '' }
  const tell = (more: Partial<Hearing>) => say(key, (now = { ...now, ...more }))
  tell({})
  try {
    const [{ sound, name, seconds }, stored] = await Promise.all([recording instanceof File ? readyToHear(recording) : recording, load(id)])
    const audio = await api.recording(sound, name, (share) => tell({ sent: Math.min(0.99, share) }))
    tell({ sent: 1 })
    const draft = () => drafts.get()[key] ?? { before: stored.doc, doc: stored.doc }
    // Words that the band has may be corrected already, so they come before anybody else's.
    const own = splitStanzas(draft().doc.lyrics).map(({ text }) => sungLines(text).map(stripChords).join('\n')).join('\n\n').trim()
    const words = own ? { text: own, timed: null } : await wordsOf(song.title, song.artist ?? '', seconds).catch(() => null)
    const got = await gatherRecording(audio, seconds, song.title, words, helpers, (heard, chords) => tell({ heard, chords }))
    if (!got) throw new NoSound('The app could not make out a song in this recording.')
    const { song: made } = got
    const heardIn = (doc: SongDoc): SongDoc => ({
      ...doc,
      key: made.key ?? doc.key,
      tempo: made.tempo ?? doc.tempo,
      meter: made.meter,
      seconds: Math.round(seconds),
      sections: made.chart.sections,
      timing: made.chart.timing ?? {},
      lyrics: made.lyrics || doc.lyrics,
    })
    // Somebody may have taken out the tools meanwhile. Then it is one more step there, which can be undone.
    const open = EditSession.at(key)
    if (open) open.change(heardIn)
    else drafts.set((all) => ({ ...all, [key]: { before: draft().before, doc: heardIn(draft().doc) } }))
    say(key, null)
  } catch (error) {
    tell({ state: 'stuck', problem: error instanceof ApiError || error instanceof NoSound ? error.message : explain(error) })
  }
}

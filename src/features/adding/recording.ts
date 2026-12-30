import { getContent, keyOf } from '@/content'
import { drafts } from '@/features/song/edit/session'
import { explain } from '@/lib/backend'
import { createStore, useStore } from '@/lib/store'
import { splitStanzas, sungLines } from '../music/words'
import { stripChords } from '../music/lyrics'
import { api, ApiError } from './api'
import { load } from './book'
import { wordsOf } from './find-words'
import { gatherRecording } from './gather'
import { helpers } from './job'
import { NoSound, readyToHear } from './sound-file'

/**
 * A chart from a recording that somebody has: a rehearsal, or a file that they
 * bought. All of it can be heard, so it has every bar. It becomes a draft that
 * they look through, and nothing of the band's changes before they save it.
 */
export interface Hearing {
  state: 'sending' | 'listening' | 'stuck'
  heard: number
  chords: boolean
  problem: string
}
const hearings = createStore<Record<string, Hearing>>({})
export const useHearing = (slug: string): Hearing | undefined => useStore(hearings, (all) => all[keyOf(slug)])

const say = (key: string, now: Hearing | null) =>
  hearings.set(({ [key]: before, ...others }) => (now ? { ...others, [key]: { ...before, ...now } } : others))

export const forgetHearing = (slug: string): void => say(keyOf(slug), null)

/** True when there is a draft to look through. */
export async function hearRecording(slug: string, file: File): Promise<boolean> {
  // It takes a while, and another band can be open by then.
  const key = keyOf(slug)
  const id = getContent().remote?.songs[slug]
  const song = getContent().songs[slug]
  if (!id || !song || (hearings.get()[key] && hearings.get()[key]!.state !== 'stuck')) return false
  const now: Hearing = { state: 'sending', heard: 0, chords: false, problem: '' }
  say(key, now)
  try {
    const [{ sound, name, seconds }, stored] = await Promise.all([readyToHear(file), load(id)])
    const audio = await api.recording(sound, name)
    say(key, { ...now, state: 'listening' })
    const mine = drafts.get()[key] ?? { before: stored.doc, doc: stored.doc }
    // Words that the band has may be corrected already, so they come before anybody else's.
    const own = splitStanzas(mine.doc.lyrics).map(({ text }) => sungLines(text).map(stripChords).join('\n')).join('\n\n').trim()
    const words = own ? { text: own, timed: null } : await wordsOf(song.title, song.artist ?? '', seconds).catch(() => null)
    const got = await gatherRecording(audio, seconds, song.title, words, helpers, (heard, chords) => say(key, { ...now, state: 'listening', heard, chords }))
    if (!got) throw new NoSound('The app could not make out a song in this recording.')
    const { song: made } = got
    drafts.set((all) => ({
      ...all,
      [key]: {
        before: mine.before,
        doc: {
          ...mine.doc,
          key: made.key ?? mine.doc.key,
          tempo: made.tempo ?? mine.doc.tempo,
          meter: made.meter,
          seconds: Math.round(seconds),
          sections: made.chart.sections,
          timing: made.chart.timing ?? {},
          lyrics: made.lyrics || mine.doc.lyrics,
        },
      },
    }))
    say(key, null)
    return true
  } catch (error) {
    say(key, { ...now, state: 'stuck', problem: error instanceof ApiError || error instanceof NoSound ? error.message : explain(error) })
    return false
  }
}

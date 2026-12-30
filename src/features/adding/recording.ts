import { getContent } from '@/content'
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
export const useHearing = (slug: string): Hearing | undefined => useStore(hearings, (all) => all[slug])

const say = (slug: string, now: Hearing | null) =>
  hearings.set(({ [slug]: before, ...others }) => (now ? { ...others, [slug]: { ...before, ...now } } : others))

export const forgetHearing = (slug: string): void => say(slug, null)

/** True when there is a draft to look through. */
export async function hearRecording(slug: string, file: File): Promise<boolean> {
  const id = getContent().remote?.songs[slug]
  const song = getContent().songs[slug]
  if (!id || !song || (hearings.get()[slug] && hearings.get()[slug]!.state !== 'stuck')) return false
  const now: Hearing = { state: 'sending', heard: 0, chords: false, problem: '' }
  say(slug, now)
  try {
    const [{ sound, name, seconds }, stored] = await Promise.all([readyToHear(file), load(id)])
    const audio = await api.recording(sound, name)
    say(slug, { ...now, state: 'listening' })
    const mine = drafts.get()[slug] ?? { before: stored.doc, doc: stored.doc }
    // Words that the band has may be corrected already, so they come before anybody else's.
    const own = splitStanzas(mine.doc.lyrics).map(({ text }) => sungLines(text).map(stripChords).join('\n')).join('\n\n').trim()
    const words = own ? { text: own, timed: null } : await wordsOf(song.title, song.artist ?? '', seconds).catch(() => null)
    const got = await gatherRecording(audio, seconds, song.title, words, helpers, (heard, chords) => say(slug, { ...now, state: 'listening', heard, chords }))
    if (!got) throw new NoSound('The app could not make out a song in this recording.')
    const { song: made } = got
    drafts.set((all) => ({
      ...all,
      [slug]: {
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
    say(slug, null)
    return true
  } catch (error) {
    say(slug, { ...now, state: 'stuck', problem: error instanceof ApiError || error instanceof NoSound ? error.message : explain(error) })
    return false
  }
}

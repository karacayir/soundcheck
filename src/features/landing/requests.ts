import { transposeChord } from '@/features/music/transpose'
import { docFromSong, setChord, setRepeat, type SongDoc } from '@/features/song/doc'
import { SONG } from './story'

/**
 * What can be said to the chart on the landing page. In the app a model works
 * out what somebody means. Here nobody is asked: the answers are written down,
 * and only the changes are real, made by the same functions.
 */
export interface Request {
  says: string
  answer: string
  /** The part of the song where it shows. */
  at: string
  change: (doc: SongDoc) => SongDoc
}

export const WRITTEN = docFromSong(SONG)

const CHORUSES = ['chorus-1', 'chorus-2', 'chorus-3']
const chordAt = (doc: SongDoc, section: string, bar: number) => doc.sections.find((s) => s.id === section)?.bars[bar]?.chords[0]?.symbol

export const REQUESTS: readonly Request[] = [
  {
    says: 'Last chorus up a half step',
    answer: 'Done. The last chorus is in E♭ minor now. I took the outro up with it, or everybody falls back down for the last four bars.',
    at: 'chorus-3',
    change: (doc) => ({
      ...doc,
      sections: doc.sections.map((section) =>
        section.id === 'chorus-3' || section.id === 'outro'
          ? { ...section, bars: section.bars.map((bar) => ({ ...bar, chords: bar.chords.map((chord) => ({ ...chord, symbol: transposeChord(chord.symbol, 1, 'flat') })) })) }
          : section,
      ),
    }),
  },
  {
    says: 'Play the intro twice',
    answer: 'The intro is eight bars now, so Ines has time to get to the microphone.',
    at: 'intro',
    change: (doc) => setRepeat(doc, 'intro', 2),
  },
  {
    says: 'End every chorus where it is, no A7',
    answer: 'All three choruses stay on the chord of the bar before. It lands softer that way.',
    at: 'chorus-1',
    change: (doc) => CHORUSES.reduce((next, id) => setChord(next, id, 7, 0, chordAt(next, id, 6) ?? 'F'), doc),
  },
]

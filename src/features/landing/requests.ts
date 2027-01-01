import { transposeChord } from '@/features/music/transpose'
import { docFromSong, setRepeat, type SongDoc } from '@/features/song/doc'
import { SONG } from './story'

/**
 * The conversation on the landing page. In the app a model works out what
 * somebody means. Here nobody is asked: the answers are written down, and only
 * the changes are real, made by the same functions. The last request puts
 * everything back, so it can go round without ever starting over.
 */
export interface Turn {
  says: string
  /** What it says while it is at it. */
  doing: string
  answer: string
  /** The part of the song where it shows. */
  at: string
  before: SongDoc
  /** One after the other, so that it can be followed. The last one is how it stays. */
  steps: readonly SongDoc[]
}

export const WRITTEN = docFromSong(SONG)

const HALF_UP = ['chorus-3', 'outro']
const up: SongDoc = {
  ...WRITTEN,
  sections: WRITTEN.sections.map((section) =>
    HALF_UP.includes(section.id)
      ? { ...section, bars: section.bars.map((bar) => ({ ...bar, chords: bar.chords.map((chord) => ({ ...chord, symbol: transposeChord(chord.symbol, 1, 'flat') })) })) }
      : section,
  ),
}
const twice = setRepeat(up, 'intro', 2)

/** From one version to another, bar by bar, and then whatever else there is. */
export function stepsBetween(before: SongDoc, after: SongDoc): SongDoc[] {
  const steps: SongDoc[] = []
  let doc = before
  after.sections.forEach((section, s) =>
    section.bars.forEach((bar, b) => {
      if (JSON.stringify(doc.sections[s]?.bars[b]) === JSON.stringify(bar)) return
      doc = { ...doc, sections: doc.sections.map((other, i) => (i === s ? { ...other, bars: other.bars.map((old, j) => (j === b ? bar : old)) } : other)) }
      steps.push(doc)
    }),
  )
  return [...steps, after]
}

const turn = (before: SongDoc, after: SongDoc, rest: Pick<Turn, 'says' | 'doing' | 'answer' | 'at'>): Turn => ({ ...rest, before, steps: stepsBetween(before, after) })

export const TURNS: readonly Turn[] = [
  turn(WRITTEN, up, {
    says: 'Last chorus up a half step',
    doing: 'Moving the last chorus',
    answer: 'Done. Gm7 is A♭m7 now, and so on. I took the outro up with it, or you would fall back down for the last four bars.',
    at: 'chorus-3',
  }),
  turn(up, twice, {
    says: 'And play the intro twice',
    doing: 'Changing the intro',
    answer: 'The intro goes round twice now. That is eight bars until the singing starts.',
    at: 'intro',
  }),
  turn(twice, WRITTEN, {
    says: 'Hm, put it all back',
    doing: 'Putting it back',
    answer: 'It is how you wrote it again. Try what you like, nothing gets lost.',
    at: 'chorus-3',
  }),
]

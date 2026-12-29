import type { ScoreChord, ScoreLine } from '@/features/music/score'
import type { SectionMarks } from '@/features/song/changes'

/** What was changed in a section and is not saved yet. */
export type Marked = SectionMarks | null | undefined

/** What somebody has in their hands while editing. */
export type Picked =
  | { kind: 'bars'; section: string; from: number; to: number; beat: number }
  | { kind: 'section'; section: string }
  | { kind: 'line'; section: string; line: number }
  /** Typing the words of a section, starting at one of its lines. */
  | { kind: 'words'; section: string; line: number }
  /** What comes after this section. Null: at the very beginning. */
  | { kind: 'add'; after: string | null }
  | { kind: 'key' }
  | { kind: 'tapping'; from: number }
  /** Everything that was changed, before it is saved. */
  | { kind: 'review' }

/** What the score tells the page. Without `edit` it can only be read, and played from any place. */
export interface ScoreActions {
  onBar: (section: string, bar: number, beat?: number) => void
  onLine: (line: ScoreLine) => void
  onChord: (chord: ScoreChord) => void
  edit?: ScoreEditing | undefined
}

export interface ScoreEditing {
  pick: (picked: Picked | null) => void
  /** Extends what is picked up to this bar. */
  reach: (section: string, bar: number) => void
  addBar: (section: string) => void
  wordsOf: (section: string) => string
  typeWords: (section: string, text: string) => void
  /** Picks up a chord that is on the chart, or a line of the words. */
  dragChord: (event: React.PointerEvent, section: string, bar: number, beat: number, symbol: string) => void
  dragLine: (event: React.PointerEvent, line: ScoreLine) => void
}

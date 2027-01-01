import { GrowingText } from '@/features/score/GrowingText'
import { sectionsFromWords, type SongDoc } from '../doc'
import { Tool } from './ChordPad'

type Change = (how: (doc: SongDoc) => SongDoc, tag?: string) => void

/** Who has a keyboard can begin right away. On a phone it would cover what there is to read first. */
const hasKeyboard = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches

/**
 * A song without a single part. Most people have it somewhere already, in a
 * note or on a web page, so this takes all of it in one go and makes a chart of
 * it, without asking anybody. Who only plays starts with the chords.
 */
export function BlankSheet({ doc, change }: { doc: SongDoc; change: Change }) {
  return (
    <section aria-label="Blank chart" className="rounded-lg bg-card p-5 sm:p-6" style={{ animation: 'sc-fade 240ms ease-out' }}>
      {/* Chords stand over the words that they are played on, so every letter is as wide as the next. */}
      <GrowingText
        aria-label="Words and chords"
        placeholder="Write or paste the song here"
        value={doc.lyrics}
        onChange={(lyrics) => change((d) => ({ ...d, lyrics }), 'words')}
        autoFocus={!doc.lyrics && hasKeyboard() ? 0 : undefined}
        className="min-h-[9.5rem] font-mono text-[16px] leading-[1.7] sm:text-[14.5px]"
      />
      <p className="m-0 mt-4 text-[13px] leading-relaxed text-pretty text-ink-3">
        Leave an empty line between the parts. A line like [Chorus] gives one its name, and chords above the words go into the chart.
      </p>
    </section>
  )
}

/** What to do with it, always within reach of the thumb, however long the song is. */
export function BlankTools({ doc, change, onChords }: { doc: SongDoc; change: Change; onChords: () => void }) {
  const hasWords = doc.lyrics.trim() !== ''
  return (
    <div className="flex flex-wrap gap-1.5">
      {hasWords && (
        <Tool label="Make the chart" active onClick={() => change(sectionsFromWords)}>
          Make the chart
        </Tool>
      )}
      <Tool label="Start with the chords" active={!hasWords} onClick={onChords}>
        Start with the chords
      </Tool>
    </div>
  )
}

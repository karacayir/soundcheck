import { cx } from '@/design/primitives'
import { noteNames } from '@/features/music/chords'

const WHITE = [0, 2, 4, 5, 7, 9, 11]
/** Each black key, and how many white ones are to its left. */
const BLACK: Array<[number, number]> = [[1, 1], [3, 2], [6, 4], [8, 5], [10, 6]]

const pretty = (name: string) => name.replace('#', '♯').replace('b', '♭')

/** One octave, to pick a note on. The notes of the chord are lit. */
export function Piano({
  songKey,
  chosen,
  lit,
  onNote,
  label,
}: {
  songKey: string | null
  chosen: number | null
  lit?: Set<number> | undefined
  onNote: (name: string) => void
  label: string
}) {
  const names = noteNames(songKey)
  const look = (note: number, plain: string) => (chosen === note ? 'bg-accent text-on-accent' : lit?.has(note) ? 'bg-accent-soft text-accent' : plain)
  return (
    <div role="group" aria-label={label} className="relative h-[76px] touch-manipulation select-none">
      <div className="flex h-full gap-[3px]">
        {WHITE.map((note) => (
          <button
            key={note}
            type="button"
            aria-label={names[note]}
            aria-pressed={chosen === note}
            onClick={() => onNote(names[note]!)}
            className={cx('sc-num flex flex-1 items-end justify-center rounded-b-sm rounded-t-xs pb-1.5 text-[13px] font-semibold transition-colors', look(note, 'bg-ink-2/90 text-bg hover:bg-ink'))}
          >
            {pretty(names[note]!)}
          </button>
        ))}
      </div>
      {BLACK.map(([note, left]) => (
        <button
          key={note}
          type="button"
          aria-label={names[note]}
          aria-pressed={chosen === note}
          onClick={() => onNote(names[note]!)}
          style={{ left: `${(left / 7) * 100}%` }}
          className={cx(
            'sc-num absolute top-0 flex h-[58%] w-[10.5%] -translate-x-1/2 items-end justify-center rounded-b-sm pb-1 text-[11px] font-semibold ring-[3px] ring-card transition-colors',
            look(note, 'bg-bg text-ink-3 hover:text-ink'),
          )}
        >
          {pretty(names[note]!)}
        </button>
      ))}
    </div>
  )
}

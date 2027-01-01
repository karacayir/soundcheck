import { Gleam } from '@/design/dust/Gleam'
import { Chip, Num, cx } from '@/design/primitives'
import type { ScoreSection } from '@/features/music/score'
import type { Marked, Picked, ScoreActions } from './types'
import type { Now } from './useNow'

/** The name of a section, how long it is, and what to keep in mind for it. A tap plays it, or picks it to change. */
export function SectionHeading({
  section,
  now,
  picked,
  marked,
  actions,
  className = 'px-3 pt-3 pb-1',
}: {
  section: ScoreSection
  now: Now | null
  picked: Picked | null
  marked: Marked
  actions: ScoreActions
  className?: string
}) {
  const { edit } = actions
  const isPicked = picked?.kind === 'section' && picked.section === section.id
  const live = Boolean(now?.playing)
  return (
    <div className={cx('flex flex-wrap items-center gap-x-2 gap-y-1', className)}>
      <button
        type="button"
        aria-label={edit ? `Change ${section.label}${marked?.heading ? ', changed' : ''}` : `Go to ${section.label}`}
        aria-pressed={edit ? isPicked : undefined}
        onClick={() => (edit ? edit.pick({ kind: 'section', section: section.id }) : actions.onBar(section.id, 0))}
        className={cx(
          'sc-tight relative flex h-8 items-center gap-2 rounded-full px-2.5 text-[18px] font-medium transition-colors',
          isPicked ? 'bg-ink text-bg' : live ? 'text-accent' : 'text-ink hover:bg-sunk',
        )}
      >
        <Gleam on={!!marked?.heading && !isPicked} round={99} />
        {section.label || 'No name'}
        {section.repeat > 1 && (
          <span
            className={cx(
              'sc-num rounded-full px-2 text-[12px] leading-[20px] font-medium',
              isPicked ? 'bg-bg/12' : live ? 'bg-accent-soft' : 'bg-sunk text-ink-2',
            )}
          >
            {live && !now!.countIn ? `${now!.pass + 1} of ${section.repeat}` : `×${section.repeat}`}
          </span>
        )}
      </button>
      {section.bars.length > 0 && <Num className="text-[12px] text-ink-3">{section.bars.length === 1 ? '1 bar' : `${section.bars.length} bars`}</Num>}
      {section.cue && <span className="text-[13px] text-ink-2">{section.cue}</span>}
      {section.notes.map((note) => (
        <Chip key={note.cue} tone="signal" className="relative !h-auto !whitespace-normal py-1 !font-sans !text-[12.5px] leading-tight">
          <Gleam on={marked?.cues.has(note.cue) ?? false} round={99} />
          {note.text}
        </Chip>
      ))}
    </div>
  )
}

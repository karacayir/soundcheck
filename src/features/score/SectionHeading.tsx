import { Ember, Seam } from '@/design/dust/Embers'
import { Chip, Num, cx } from '@/design/primitives'
import type { ScoreSection } from '@/features/music/score'
import type { Marks } from '@/features/song/changes'
import type { Picked, ScoreActions } from './types'
import type { Now } from './useNow'

/** The name of a section, how long it is, and what to keep in mind for it. A tap plays it, or picks it to change. */
export function SectionHeading({
  section,
  now,
  picked,
  marks,
  actions,
  className = 'px-3 pt-3 pb-1',
}: {
  section: ScoreSection
  now: Now | null
  picked: Picked | null
  /** What was changed in the song and is not saved yet. */
  marks: Marks | null
  actions: ScoreActions
  className?: string
}) {
  const { edit } = actions
  const isPicked = picked?.kind === 'section' && picked.section === section.id
  const live = Boolean(now?.playing)
  const marked = marks?.sections.get(section.id)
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
        <Ember text={section.label || 'No name'} changed={!!marked?.heading && !isPicked} dark={isPicked} />
        {section.repeat > 1 && (
          <span
            className={cx(
              'sc-num rounded-full px-2 text-[12px] leading-[20px] font-medium',
              isPicked ? 'bg-bg/12' : live ? 'bg-accent-soft' : 'bg-sunk text-ink-2',
            )}
          >
            <Ember text={live && !now!.countIn ? `${now!.pass + 1} of ${section.repeat}` : `×${section.repeat}`} changed={!!marked?.times && !isPicked} dark={isPicked} />
          </span>
        )}
      </button>
      {section.bars.length > 0 && <Num className="text-[12px] text-ink-3">{section.bars.length === 1 ? '1 bar' : `${section.bars.length} bars`}</Num>}
      {section.cue && <Ember text={section.cue} changed={marked?.cue} words className="text-[13px] text-ink-2" />}
      {section.notes.map((note) => (
        <Chip key={note.cue} tone="signal" className="!h-auto !whitespace-normal py-1 !font-sans !text-[12.5px] leading-tight">
          <Ember text={note.text} changed={marked?.cues.has(note.cue)} words />
        </Chip>
      ))}
      {marked?.gaps.cues && <Seam className="w-9" />}
    </div>
  )
}

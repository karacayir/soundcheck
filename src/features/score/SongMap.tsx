import { Plus } from 'lucide-react'
import { memo, useEffect, useRef } from 'react'
import { Seam } from '@/design/dust/Embers'
import { cx } from '@/design/primitives'
import { isLoud } from '@/features/audio/arrange'
import type { Score, ScoreSection } from '@/features/music/score'
import type { Marks } from '@/features/song/changes'
import { startDrag } from '@/features/song/edit/drag'
import type { Picked, ScoreActions } from './types'
import type { Now } from './useNow'

/** `Verse 2` as a drummer writes it on the setlist: `V2`. */
export function shortLabel(label: string): string {
  const number = label.match(/\d+$/)?.[0] ?? ''
  const known: Array<[RegExp, string]> = [
    [/^pre/i, 'Pre'], [/^verse/i, 'V'], [/^chorus/i, 'Ch'], [/^bridge/i, 'Br'], [/^intro/i, 'In'], [/^outro/i, 'Out'],
    [/^inter/i, 'Int'], [/^instr/i, 'Ins'], [/^breakd/i, 'Brk'],
  ]
  return (known.find(([name]) => name.test(label))?.[1] ?? label.split(/[\s(—–-]/)[0]!.slice(0, 5)) + number
}

/**
 * The whole song at a glance, as wide as it is long and tall where the band
 * plays out. It shows where you are and what comes next, and a finger on it
 * goes there. While editing, sections are picked up here and put somewhere else.
 */
export const SongMap = memo(function SongMap({
  score,
  now,
  picked,
  actions,
  marks = null,
  onMove,
}: {
  score: Score
  now: Now
  picked: Picked | null
  actions: ScoreActions
  /** What was changed and is not saved yet. */
  marks?: Marks | null
  onMove?: ((section: string, to: number) => void) | undefined
}) {
  const { edit } = actions
  if (!score.bars && !edit) return null
  return edit ? <Pieces score={score} now={now} picked={picked} actions={actions} marks={marks} onMove={onMove} /> : <Skyline score={score} now={now} actions={actions} />
})

function Skyline({ score, now, actions }: { score: Score; now: Now; actions: ScoreActions }) {
  const ref = useRef<HTMLDivElement>(null)
  const here = score.sections.findIndex((s) => s.id === now.section)
  const next = here >= 0 ? score.sections.slice(here + 1).find((s) => s.beats > 0) : undefined
  const section = score.sections[here]

  const go = (x: number) => {
    const block = [...ref.current!.children].findLast((el) => el.getBoundingClientRect().left <= x) ?? ref.current!.firstElementChild!
    const box = block.getBoundingClientRect()
    const target = score.sections.find((s) => s.id === (block as HTMLElement).dataset['id'])
    if (!target) return
    // A tap on a short section means its beginning. Only long ones can be cut finer.
    const bars = target.beats / score.perBar
    const into = box.width > 60 ? Math.floor((Math.min(0.999, Math.max(0, (x - box.left) / box.width)) * bars) / 4) * 4 : 0
    actions.onBar(target.id, into % target.bars.length, target.from + into * score.perBar)
  }

  return (
    <div className="px-1 pb-2">
      {section && now.playing && (
        <div className="sc-label flex justify-between px-1 pb-1.5">
          <span className="text-ink">{section.label}</span>
          <span>{next ? `next: ${next.label}` : 'last part'}</span>
        </div>
      )}
      <div
        ref={ref}
        role="group"
        aria-label="Song map"
        className="flex h-8 touch-none items-end gap-[3px]"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          go(e.clientX)
        }}
        onPointerMove={(e) => {
          // Sliding along looks for a place; only a stopped song moves with it.
          if (e.buttons && !now.playing) go(e.clientX)
        }}
      >
        {score.sections.map((s, i) =>
          s.beats === 0 ? null : (
            <button
              key={s.id}
              type="button"
              data-id={s.id}
              aria-label={`Go to ${s.label}`}
              onKeyDown={(e) => {
                if (e.key === 'Enter') actions.onBar(s.id, 0)
              }}
              style={{ flexGrow: s.beats, flexBasis: 0 }}
              className={cx(
                '@container relative min-w-[5px] overflow-hidden rounded-[5px] transition-colors duration-200',
                isLoud(s.label) ? 'h-8' : 'h-5',
                i === here ? 'bg-ink' : now.playing && i < here ? 'bg-ink-3/35' : 'bg-sunk hover:bg-ink-3/45',
              )}
            >
              <span
                className={cx(
                  'sc-num absolute inset-x-0 bottom-0 hidden text-center text-[10px] leading-5 font-medium @min-[24px]:block',
                  i === here ? 'text-bg' : 'text-ink-3',
                )}
              >
                {shortLabel(s.label)}
              </span>
            </button>
          ),
        )}
      </div>
    </div>
  )
}

/** The sections as pieces to put in order. */
function Pieces({
  score,
  now,
  picked,
  actions,
  marks,
  onMove,
}: {
  score: Score
  now: Now
  picked: Picked | null
  actions: ScoreActions
  marks: Marks | null
  onMove?: ((section: string, to: number) => void) | undefined
}) {
  const edit = actions.edit!
  const at = picked && 'section' in picked ? picked.section : now.section
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.querySelector(`[data-id="${CSS.escape(at ?? '')}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
  }, [at])

  const drag = (event: React.PointerEvent, section: ScoreSection) =>
    startDrag(event, {
      label: section.label,
      onto: ['piece'],
      hold: true,
      snap: (x) => (x < 0.5 ? 0 : 1),
      onDrop: ({ data, at: side }) => {
        const to = Number(data['index']) + side
        onMove?.(section.id, to > section.index ? to - 1 : to)
      },
    })

  return (
    <div ref={ref} role="group" aria-label="Sections" className="sc-scroll-x flex items-end gap-1.5 overflow-x-auto px-1 pb-2">
      {score.sections.map((s) => (
        <button
          key={s.id}
          type="button"
          data-id={s.id}
          data-drop="piece"
          data-index={s.index}
          aria-pressed={at === s.id}
          onPointerDown={(e) => drag(e, s)}
          onClick={() => {
            edit.pick({ kind: 'section', section: s.id })
            document.querySelector(`[data-section="${CSS.escape(s.id)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
          }}
          className={cx(
            'sc-hold sc-piece sc-tight relative flex h-10 shrink-0 cursor-grab items-center gap-1.5 rounded-sm px-3 text-[13.5px] font-medium whitespace-nowrap transition-colors',
            at === s.id ? 'bg-ink text-bg' : 'bg-sunk text-ink-2 hover:text-ink',
          )}
        >
          {s.label}
          {s.repeat > 1 && <span className="sc-num text-[11px] opacity-60">×{s.repeat}</span>}
          {/* Also what nobody can see right now has its place. */}
          {marks?.sections.has(s.id) && <Seam className="absolute inset-x-2.5 bottom-[3px]" />}
        </button>
      ))}
      <button
        type="button"
        aria-label="Add a section"
        aria-pressed={picked?.kind === 'add'}
        onClick={() => edit.pick({ kind: 'add', after: at ?? score.sections.at(-1)?.id ?? null })}
        className={cx(
          'flex h-10 shrink-0 items-center gap-1.5 rounded-sm px-3 text-[13.5px] font-medium transition-colors',
          picked?.kind === 'add' ? 'bg-ink text-bg' : 'bg-accent-soft text-accent hover:bg-accent hover:text-on-accent',
        )}
      >
        <Plus size={15} strokeWidth={2.25} /> {score.sections.length ? '' : 'Section'}
      </button>
    </div>
  )
}

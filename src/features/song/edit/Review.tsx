import { LogOut, Trash2, Undo2 } from 'lucide-react'
import { Button, IconButton } from '@/design/primitives'
import type { Picked } from '@/features/score/types'
import type { Change, Where } from '../changes'
import type { SongDoc } from '../doc'
import { Tool } from './ChordPad'
import { PanelHead } from './panels'

const DETAILS: Array<keyof SongDoc> = ['transitionIn', 'transitionOut', 'notes', 'cues']

/** Brings the place of a change on screen. */
export function show(where: Where): void {
  const find = (selector: string) => document.querySelector<HTMLElement>(selector)
  const id = 'section' in where && where.section ? CSS.escape(where.section) : ''
  const el =
    where.kind === 'field' ? find(DETAILS.includes(where.field) ? '[data-details]' : 'header')
    : where.kind === 'bar' || (where.kind === 'note' && where.bar !== undefined) ? (find(`[data-bar="${id}:${where.bar}"]`) ?? find(`[data-section="${id}"]`))
    : where.kind === 'line' ? (find(`[data-section="${id}"] [data-line-index="${where.line}"]`) ?? find(`[data-section="${id}"]`))
    : find(id ? `[data-section="${id}"]` : '[data-details]')
  if (!el) return
  // Between the top and whatever covers the bottom: the controls, or on a phone the chat.
  const free = Math.min(...['[data-dock]', '[data-talk="sheet"]'].map((cover) => find(cover)?.getBoundingClientRect().top ?? window.innerHeight))
  const box = el.getBoundingClientRect()
  window.scrollBy({ top: box.top - Math.max(72, (free - Math.min(box.height, free)) / 2), behavior: 'smooth' })
}

/** Written like on the page: F♯m, B♭. */
const nice = (change: Change, text: string) =>
  change.where.kind === 'bar' || change.id === 'key' ? text.replaceAll('#', '♯').replace(/([A-G])b/g, '$1♭') : text

/** Everything that was changed, one row for each: where it is, what it was, and the way back. */
export function ReviewPanel({
  changes,
  clashes,
  change,
  pick,
  onDiscard,
  onLeave,
}: {
  changes: Change[]
  /** The places that somebody else changed too, in another way. */
  clashes: Change[]
  change: (how: (doc: SongDoc) => SongDoc) => void
  pick: (picked: Picked | null) => void
  onDiscard: () => void
  onLeave: () => void
}) {
  const others = clashes.length > 0
  return (
    <div className="flex flex-col gap-2">
      <PanelHead onClose={() => pick(null)}>{others ? 'Somebody else changed this too' : count(changes.length)}</PanelHead>
      {others && (
        <p role="alert" className="m-0 px-1.5 text-[13.5px] leading-snug text-accent">
          Nothing was saved yet. The page shows yours, and Save keeps it that way.
        </p>
      )}
      {!changes.length && !others && <p className="m-0 px-1.5 pb-1 text-[13.5px] text-ink-3">The band has everything that is on this page.</p>}
      <ul className="m-0 flex max-h-[34vh] list-none flex-col gap-0.5 overflow-y-auto overscroll-contain p-0">
        {(others ? clashes : changes).map((item) => (
          <li key={item.id} className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => show(item.where)}
              className="flex min-h-11 min-w-0 flex-1 flex-col justify-center rounded-sm px-2.5 py-1.5 text-left transition-colors hover:bg-sunk"
            >
              <span className="sc-label max-w-full truncate">{item.what}</span>
              <span className="sc-tight max-w-full truncate text-[14.5px] font-medium">
                {item.before && <span className="text-ink-3">{nice(item, item.before)}</span>}
                {item.before && ' → '}
                {nice(item, item.after) || 'nothing'}
              </span>
            </button>
            {others ? (
              <Tool label={`Use theirs: ${item.what}`} onClick={() => change(item.undo)}>
                Use theirs
              </Tool>
            ) : (
              <IconButton size="sm" aria-label={`Take back: ${item.what}`} title="Take back" onClick={() => change(item.undo)}>
                <Undo2 size={14} strokeWidth={2.25} />
              </IconButton>
            )}
          </li>
        ))}
      </ul>
      {!others && changes.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" onClick={onLeave}>
            <LogOut size={13} strokeWidth={2.25} /> Leave, save later
          </Button>
          <Button size="sm" onClick={onDiscard}>
            <Trash2 size={13} strokeWidth={2.25} /> Take all back
          </Button>
        </div>
      )}
    </div>
  )
}

export const count = (n: number) => (n === 0 ? 'No changes' : n === 1 ? '1 change' : `${n} changes`)

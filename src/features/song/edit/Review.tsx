import { LogOut, Trash2, Undo2 } from 'lucide-react'
import { Button, cx, IconButton } from '@/design/primitives'
import type { Picked } from '@/features/score/types'
import type { Where } from '../changes'
import type { SongDoc } from '../doc'
import { without, type Story } from '../stories'
import { Before, type Peek } from './Before'
import { Tool } from './ChordPad'
import { PanelHead } from './panels'

const DETAILS: Array<keyof SongDoc> = ['transitionIn', 'transitionOut', 'notes', 'cues']

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** Brings the place of a change on screen, and says how far that is. `away`: only if nothing of it can be seen. */
export function show(where: Where, away = false): number {
  const find = (selector: string) => document.querySelector<HTMLElement>(selector)
  const id = 'section' in where && where.section ? CSS.escape(where.section) : ''
  const el =
    where.kind === 'field' ? find(DETAILS.includes(where.field) ? '[data-details]' : 'header')
    : where.kind === 'bar' || (where.kind === 'note' && where.bar !== undefined) ? (find(`[data-bar="${id}:${where.bar}"]`) ?? find(`[data-section="${id}"]`))
    : where.kind === 'gone' ? (find(`[data-gone="${id}"]`) ?? find(`[data-section="${id}"]`))
    : where.kind === 'line' ? (find(`[data-section="${id}"] [data-line-index="${where.line}"]`) ?? find(`[data-section="${id}"]`))
    : find(id ? `[data-section="${id}"]` : '[data-details]')
  if (!el) return 0
  // Between the top and whatever covers the bottom: the controls, or on a phone the chat.
  const free = Math.min(...['[data-dock]', '[data-talk="sheet"]'].map((cover) => find(cover)?.getBoundingClientRect().top ?? window.innerHeight))
  const box = el.getBoundingClientRect()
  if (away && box.top > 60 && Math.min(box.bottom, box.top + 120) < free) return 0
  const from = window.scrollY
  const furthest = document.documentElement.scrollHeight - window.innerHeight
  const to = Math.min(furthest, Math.max(0, from + box.top - Math.max(72, (free - Math.min(box.height, free)) / 2)))
  window.scrollTo({ top: to, behavior: calm() ? 'instant' : 'smooth' })
  return to - from
}

/** Goes to where something is about to change, and waits until it can be seen there. */
export async function bring(where: Where): Promise<void> {
  const far = Math.abs(show(where, true))
  if (far > 24) await sleep(calm() ? 40 : Math.min(750, 320 + far * 0.25))
}

/** What it was, and what it is. */
export function FromTo({ story, className }: { story: Story; className?: string }) {
  if (!story.from && !story.to) return null
  return (
    <span className={cx('block truncate text-[13px] leading-snug', className)}>
      {story.from && <span className="text-ink-3">{story.from}</span>}
      {story.from && story.to && <span className="text-ink-3"> → </span>}
      {story.to && <span className="text-accent">{story.to}</span>}
    </span>
  )
}

/** What happened, in a sentence. */
export function Told({ story }: { story: Story }) {
  return (
    <>
      <span className="sc-tight block truncate text-[15px] leading-snug">
        <b className="font-medium">{story.title}</b> <span className="text-ink-2">{story.text}</span>
      </span>
      <FromTo story={story} />
    </>
  )
}

/** Everything that was changed, one row for each: where it is, what it was, and the way back. */
export function ReviewPanel({
  stories,
  clashes,
  change,
  pick,
  peek,
  onShow,
  onDiscard,
  onLeave,
}: {
  stories: Story[]
  /** The places that somebody else changed too, in another way. */
  clashes: Story[]
  change: (how: (doc: SongDoc) => SongDoc) => void
  pick: (picked: Picked | null) => void
  peek: Peek
  onShow: (where: Where) => void
  onDiscard: () => void
  onLeave: () => void
}) {
  const others = clashes.length > 0
  return (
    <div className="flex flex-col gap-2">
      <PanelHead onClose={() => pick(null)} beside={!others && stories.length > 0 && <Before peek={peek} className="!h-8" />}>{others ? 'Somebody else changed this too' : count(stories.length)}</PanelHead>
      {others && (
        <p role="alert" className="m-0 px-1.5 text-[13.5px] leading-snug text-accent">
          Nothing was saved yet. The page shows yours, and Save keeps it that way.
        </p>
      )}
      {!stories.length && !others && <p className="m-0 px-1.5 pb-1 text-[13.5px] text-ink-3">The band has everything that is on this page.</p>}
      <ul className="m-0 flex max-h-[34vh] list-none flex-col gap-0.5 overflow-y-auto overscroll-contain p-0">
        {(others ? clashes : stories).map((story) => (
          <li key={story.id} className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onShow(story.where)}
              className="flex min-h-11 min-w-0 flex-1 flex-col justify-center rounded-sm px-2.5 py-1.5 text-left transition-colors hover:bg-sunk"
            >
              <Told story={story} />
            </button>
            {others ? (
              <Tool label={`Use theirs: ${story.title}`} onClick={() => change((doc) => without(doc, story))}>
                Use theirs
              </Tool>
            ) : (
              <IconButton size="sm" aria-label={`Take back: ${story.title}`} title="Take back" onClick={() => change((doc) => without(doc, story))}>
                <Undo2 size={14} strokeWidth={2.25} />
              </IconButton>
            )}
          </li>
        ))}
      </ul>
      {!others && stories.length > 0 && (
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

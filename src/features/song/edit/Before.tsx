import { Eye } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { cx } from '@/design/primitives'

/** A look at how it was: all of it, as it is saved. */
export interface Peek {
  on: boolean
  set: (on: boolean) => void
}

/** From here on a press was held, and not a tap. */
const HELD_MS = 350

/** Held, the page is as it was for as long as that. Tapped, until the next tap. */
export function Before({ peek, className }: { peek: Peek; className?: string }) {
  const { on, set } = peek
  const since = useRef(0)
  // The finger can be lifted anywhere, and the button may be gone by then.
  const latest = useRef(set)
  latest.current = set
  useEffect(() => () => latest.current(false), [])
  return (
    <button
      type="button"
      aria-pressed={on}
      title="Hold it, or tap it, to see how it was"
      onPointerDown={(event) => {
        if (event.button !== 0) return
        event.currentTarget.setPointerCapture(event.pointerId)
        since.current = on ? 0 : performance.now()
        set(!on)
      }}
      onPointerUp={() => {
        if (since.current && performance.now() - since.current > HELD_MS) set(false)
        since.current = 0
      }}
      onPointerCancel={() => set(false)}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (event.key !== ' ' && event.key !== 'Enter') return
        // Not for the page, where the space bar plays.
        event.stopPropagation()
        if (event.repeat) event.preventDefault()
      }}
      // From a keyboard or a screen reader. A finger has been here already.
      onClick={(event) => event.detail === 0 && set(!on)}
      className={cx(
        'sc-hold sc-tight flex h-9 shrink-0 touch-none items-center gap-1.5 rounded-full px-3.5 text-[13.5px] font-medium transition-colors',
        on ? 'bg-ink text-bg' : 'bg-sunk text-ink-2 hover:bg-lift hover:text-ink',
        className,
      )}
    >
      <Eye size={15} strokeWidth={2.1} /> Before
    </button>
  )
}

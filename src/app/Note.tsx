import { Undo2 } from 'lucide-react'
import { useEffect, useLayoutEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { hush, useNotice } from './note'

const STAYS_MS = 7000

export function Note() {
  const note = useNotice()
  const { pathname } = useLocation()
  // It is about the page that somebody has left. What is said on leaving comes after this.
  useLayoutEffect(hush, [pathname])
  useEffect(() => {
    if (!note) return
    const timer = setTimeout(hush, STAYS_MS)
    return () => clearTimeout(timer)
  }, [note])

  if (!note) return null
  return (
    <div className="safe-b pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-4">
      <div role="status" className="sc-sh-lg pointer-events-auto flex min-h-12 max-w-[560px] items-center gap-3 rounded-[26px] bg-ink py-1.5 pr-1.5 pl-5 text-bg [animation:sc-fade_200ms]">
        <span className="sc-tight py-1 text-[14.5px] leading-snug font-medium">{note.text}</span>
        {note.undo ? (
          <button
            type="button"
            onClick={() => {
              hush()
              note.undo!()
            }}
            className="sc-tight flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-bg/10 px-3.5 text-[14px] font-medium transition-colors hover:bg-bg/20"
          >
            <Undo2 size={14} strokeWidth={2.5} /> Undo
          </button>
        ) : (
          <span className="w-3" />
        )}
      </div>
    </div>
  )
}

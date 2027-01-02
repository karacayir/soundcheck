import { ArrowUp, ExternalLink, Maximize2, MessageCircle, Minimize2, Square, Undo2, X } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { Song } from '@/content/types'
import { Button, cx, IconButton } from '@/design/primitives'
import { useFilling, Progress } from '@/features/adding/Filling'
import { Before, type Peek } from '@/features/song/edit/Before'
import { count } from '@/features/song/edit/Review'
import type { EditSession, EditState } from '@/features/song/edit/session'
import { sentence, type Story } from '@/features/song/stories'
import { say, sayAgain, stopTalking, useTalk, type Hands, type Message } from './conversation'
import { ideasFor, openingOf } from './opening'

/** From here on there is room for the song and the chat next to each other. */
const WIDE = '(min-width: 1080px)'
const wide = () => window.matchMedia(WIDE).matches
const useWide = () =>
  useSyncExternalStore((listener) => {
    const media = window.matchMedia(WIDE)
    media.addEventListener('change', listener)
    return () => media.removeEventListener('change', listener)
  }, wide)

/** Next to the controls, where a thumb or a mouse is anyway. */
export function TalkButton({ onOpen, busy }: { onOpen: () => void; busy: boolean }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label="Ask or change something"
      title="Ask or change something (/)"
      className="sc-sh-lg sc-arrive pointer-events-auto flex size-12 items-center justify-center rounded-full bg-card text-accent transition-[background-color,color,transform] duration-200 ease-[var(--ease-smooth)] hover:bg-accent hover:text-on-accent active:scale-95"
    >
      <MessageCircle size={20} strokeWidth={2.1} className={cx(busy && 'animate-pulse')} />
    </button>
  )
}

/**
 * A bandmate who knows the song and has their hands free. On a wide screen it
 * sits on the right and everything else makes room. On a phone it comes up from
 * below, and the song stays in sight over it, so that people see it change.
 */
export function TalkPanel({
  song,
  hands,
  state,
  stories,
  peek,
  onSave,
  onClose,
}: {
  song: Song
  hands: Hands
  state: EditState | null
  /** What was changed and is not saved yet. */
  stories: Story[]
  peek: Peek
  onSave: () => void
  onClose: () => void
}) {
  const isWide = useWide()
  const [large, setLarge] = useState(false)
  const talk = useTalk(song.id)
  const filling = useFilling(song.id)
  const list = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLElement>(null)

  useRoom(isWide ? (large ? 'min(52vw, 760px)' : '400px') : '0px', isWide ? '0px' : '50dvh')
  const drag = useSheetDrag(panel, large, setLarge, onClose)

  // What is new is at the bottom, unless somebody is reading further up.
  const stay = useRef(true)
  useLayoutEffect(() => {
    const el = list.current
    if (el && stay.current) el.scrollTop = el.scrollHeight
  }, [talk, filling, stories.length])

  const send = useCallback(
    (text: string) => {
      stay.current = true
      say(song.id, text, hands)
    },
    [song.id, hands],
  )
  const working = filling && !filling.finished
  const [newest] = talk.messages.slice(-1)
  const youtube = song.links.youtube

  return (
    <aside
      ref={panel}
      data-talk={isWide ? 'side' : 'sheet'}
      aria-label={`Chat about ${song.title}`}
      onKeyDown={(e) => {
        // The keys of the song page are not meant while somebody types here.
        e.stopPropagation()
        if (e.key === 'Escape') onClose()
      }}
      className={cx(
        'sc-sh-lg fixed z-50 flex flex-col overflow-hidden bg-card',
        isWide
          ? 'top-3 right-3 bottom-3 w-[calc(var(--sc-side)-0.75rem)] rounded-2xl [animation:sc-from-side_380ms_var(--ease-smooth)]'
          : 'inset-x-0 bottom-[var(--sc-keyboard,0px)] mx-auto max-w-[680px] rounded-t-2xl transition-[height,transform] duration-300 ease-[var(--ease-smooth)] [animation:sc-from-below_340ms_var(--ease-smooth)]',
      )}
      style={isWide ? undefined : { height: `min(${large ? '92dvh' : '54dvh'}, calc(100dvh - var(--sc-keyboard, 0px) - 3.5rem))` }}
    >
      <header {...(isWide ? {} : drag)} className={cx('relative flex shrink-0 items-center gap-1 pr-3 pl-5', isWide ? 'h-16' : 'h-15 touch-none pt-2')}>
        {!isWide && <span aria-hidden className="absolute top-2 left-1/2 h-1 w-9 -translate-x-1/2 rounded-full bg-sunk" />}
        <h2 className="sc-tight m-0 min-w-0 flex-1 truncate text-[16px] font-medium">{song.title}</h2>
        <IconButton size="sm" aria-label={large ? 'Smaller' : 'Larger'} title={large ? 'Smaller' : 'Larger'} onClick={() => setLarge(!large)}>
          {large ? <Minimize2 size={15} strokeWidth={2.25} /> : <Maximize2 size={15} strokeWidth={2.25} />}
        </IconButton>
        <IconButton size="sm" aria-label="Close the chat" title="Close" onClick={onClose}>
          <X size={16} strokeWidth={2.25} />
        </IconButton>
      </header>

      <div
        ref={list}
        role="log"
        aria-live="polite"
        onScroll={(e) => (stay.current = e.currentTarget.scrollHeight - e.currentTarget.scrollTop - e.currentTarget.clientHeight < 60)}
        className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-5 pt-1 pb-4 [mask-image:linear-gradient(to_bottom,transparent,#000_14px,#000_calc(100%-18px),transparent)]"
      >
        <div className="mt-auto" />
        {working ? (
          <Bubble>
            {filling.stuck ? filling.said : `${filling.said}. You can already tell me what should be different.`}
            {!filling.stuck && <Progress done={filling.done} className="mt-3" />}
          </Bubble>
        ) : (
          <Bubble>
            {openingOf(song)}
            {youtube && (
              <a href={youtube} target="_blank" rel="noreferrer" className="sc-tight mt-2.5 flex w-fit items-center gap-1.5 text-[13.5px] font-medium text-ink-3 transition-colors hover:text-ink">
                <ExternalLink size={13} strokeWidth={2.25} /> The recording on YouTube
              </a>
            )}
          </Bubble>
        )}
        {talk.messages.map((message) => (
          <Said key={message.id} message={message} last={message === newest} doc={state?.doc ?? null} hands={hands} onAgain={() => sayAgain(song.id, hands)} />
        ))}
        {talk.doing && !(newest?.from === 'app' && newest.text && talk.doing === 'Thinking') && <Doing what={talk.doing} />}
        {!talk.messages.length && !working && (
          <div className="flex flex-wrap gap-1.5">
            {ideasFor(song).map((idea) => (
              <button
                key={idea}
                type="button"
                onClick={() => send(idea)}
                className="sc-tight min-h-9 rounded-full bg-sunk px-3.5 py-1.5 text-left text-[13.5px] font-medium text-ink-2 transition-colors hover:bg-lift hover:text-ink"
              >
                {idea}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Next to the page, its own controls say the same. */}
      {stories.length > 0 && !(isWide && state) && (
        <div className="mx-3 mb-2 flex items-center gap-1.5 rounded-full bg-accent-soft py-1 pr-1 pl-4 [animation:sc-fade_240ms]">
          <span role="status" className="sc-tight min-w-0 flex-1 truncate text-[13.5px] font-medium text-accent">
            {state?.status === 'saving' ? 'Saving…' : state?.status === 'waiting' ? 'Saved as soon as there is a connection' : peek.on ? 'As it was' : stories.length === 1 ? sentence(stories[0]!) : `${count(stories.length)}, not saved yet`}
          </span>
          {/* Only while the page shows them: a look at how it was is a look at the page. */}
          {state && <Before peek={peek} className="!h-8 !px-3" />}
          <Button size="sm" variant="solid" disabled={state?.status === 'saving' || state?.status === 'waiting'} onClick={onSave}>
            Save
          </Button>
        </div>
      )}
      <Composer busy={talk.doing !== null} onSend={send} onStop={() => stopTalking(song.id)} focus={isWide} />
    </aside>
  )
}

export function Bubble({ children }: { children: ReactNode }) {
  return <div className="max-w-[60ch] text-[15.5px] leading-relaxed whitespace-pre-wrap text-ink [animation:sc-fade_240ms]">{children}</div>
}

/** What somebody says themselves. */
export function Mine({ children }: { children: ReactNode }) {
  return <div className="ml-auto w-fit max-w-[85%] rounded-[20px] rounded-br-[6px] bg-sunk px-4 py-2.5 text-[15.5px] leading-snug whitespace-pre-wrap [animation:sc-fade_200ms]">{children}</div>
}

function Said({ message, last, doc, hands, onAgain }: { message: Message; last: boolean; doc: EditState['doc'] | null; hands: Hands; onAgain: () => void }) {
  const { from, text, changed, after, failed } = message
  if (from === 'person') {
    return <Mine>{text}</Mine>
  }
  return (
    <div>
      <div className={cx('max-w-[60ch] text-[15.5px] leading-relaxed whitespace-pre-wrap', failed && 'text-accent')}>{text}</div>
      {failed && last && (
        <Small onClick={onAgain} className="mt-2">
          Try again
        </Small>
      )}
      {changed !== undefined && after === doc && doc !== null && last && (
        <Small className="mt-2" onClick={() => void hands.session().then((session: EditSession | null) => session?.undo())}>
          <Undo2 size={13} strokeWidth={2.5} /> Undo
        </Small>
      )}
    </div>
  )
}

export function Small({ onClick, className, children }: { onClick: () => void; className?: string; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx('sc-tight flex h-8 w-fit items-center gap-1.5 rounded-full bg-sunk px-3 text-[13px] font-medium text-ink-2 transition-colors [animation:sc-fade_240ms] hover:bg-lift hover:text-ink', className)}
    >
      {children}
    </button>
  )
}

export function Doing({ what }: { what: string }) {
  return (
    <p role="status" className="sc-tight m-0 flex items-center gap-2.5 text-[14px] font-medium text-ink-3 [animation:sc-fade_300ms]">
      <span aria-hidden className="flex gap-1">
        {[0, 1, 2].map((i) => (
          <span key={i} className="size-1.5 rounded-full bg-accent" style={{ animation: 'sc-breathe 1100ms ease-in-out infinite', animationDelay: `${i * 160}ms` }} />
        ))}
      </span>
      {what === 'Thinking' ? <span className="sr-only">Thinking</span> : `${what}…`}
    </p>
  )
}

function Composer({ busy, onSend, onStop, focus }: { busy: boolean; onSend: (text: string) => void; onStop: () => void; focus: boolean }) {
  const [typed, setTyped] = useState('')
  const field = useRef<HTMLTextAreaElement>(null)
  // On a phone the keyboard would cover the song before anybody has seen what this is.
  useEffect(() => {
    if (focus) field.current?.focus({ preventScroll: true })
  }, [focus])
  const send = () => {
    const text = typed.trim()
    if (!text) return
    setTyped('')
    onSend(text)
  }
  const stops = busy && !typed.trim()
  return (
    <div className="safe-b shrink-0">
      <div className="mx-3 mb-3 flex items-end gap-1.5 rounded-[26px] bg-sunk p-1.5 pl-4.5">
        <textarea
          ref={field}
          rows={1}
          aria-label="Ask or change something"
          placeholder="Ask, or say what to change"
          enterKeyHint="send"
          maxLength={2000}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
            e.preventDefault()
            send()
          }}
          className="max-h-36 min-h-10 min-w-0 flex-1 resize-none bg-transparent py-2 text-[16px] leading-6 text-ink outline-none [field-sizing:content] placeholder:text-ink-3 focus-visible:outline-none"
        />
        <button
          type="button"
          onClick={stops ? onStop : send}
          disabled={!stops && !typed.trim()}
          aria-label={stops ? 'Stop' : 'Send'}
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent transition-[background-color,color,transform] duration-150 hover:bg-accent-hover active:scale-90 disabled:bg-transparent disabled:text-ink-3"
        >
          {stops ? <Square size={13} strokeWidth={0} fill="currentColor" /> : <ArrowUp size={18} strokeWidth={2.5} />}
        </button>
      </div>
    </div>
  )
}

/** Takes this much from the right side of the page while it is there, or from its end. */
function useRoom(width: string, height: string): void {
  useEffect(() => {
    const root = document.documentElement.style
    root.setProperty('--sc-side', width)
    root.setProperty('--sc-sheet', height)
    return () => {
      root.removeProperty('--sc-side')
      root.removeProperty('--sc-sheet')
    }
  }, [width, height])
}

/** A sheet is pulled up to be read, and pushed down to be gone. */
function useSheetDrag(panel: React.RefObject<HTMLElement | null>, large: boolean, setLarge: (large: boolean) => void, onClose: () => void) {
  const from = useRef<{ y: number; at: number } | null>(null)
  const end = (event: React.PointerEvent) => {
    const start = from.current
    from.current = null
    const el = panel.current
    if (!start || !el) return
    el.style.removeProperty('transform')
    el.style.removeProperty('transition')
    const by = event.clientY - start.y
    // A short flick counts as much as a long way.
    const far = by + (by / Math.max(16, event.timeStamp - start.at)) * 120
    if (far < -50) setLarge(true)
    else if (far > 60) (large && far < 320 ? () => setLarge(false) : onClose)()
  }
  return {
    onPointerDown: (event: React.PointerEvent<HTMLElement>) => {
      if ((event.target as Element).closest('button')) return
      event.currentTarget.setPointerCapture(event.pointerId)
      from.current = { y: event.clientY, at: event.timeStamp }
    },
    onPointerMove: (event: React.PointerEvent) => {
      if (!from.current || !panel.current) return
      const by = event.clientY - from.current.y
      panel.current.style.transition = 'none'
      // Upwards it gives a little, to show that it understood.
      panel.current.style.transform = `translateY(${by > 0 ? by : by / 6}px)`
    },
    onPointerUp: end,
    onPointerCancel: end,
  }
}

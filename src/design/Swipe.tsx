import { X } from 'lucide-react'
import { useCallback, useEffect, useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { tick } from '@/lib/haptic'
import { swallowClick } from '@/lib/swallow'
import { moveless } from './glide'
import { cx } from './primitives'

/**
 * A row that can be taken out of its list, the way it is done everywhere else:
 * a finger pushes it to the left, a little for a button, and further to let go
 * of it at once. A mouse finds a cross at the end of the row, and a keyboard
 * has Delete. Nothing of it shows before somebody is at the row.
 */

/** As wide as the button is. */
const OPEN = 104
/** Further than this is a movement, and not a touch. The same as in `useReorder`. */
const SLIP = 7
/** From this part of the row on, it goes as soon as the finger leaves. */
const FAR = 0.5
/** In px per ms. */
const FLICK = 0.4
const MOVE = 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)'
const LEAVE_MS = 180

/** The row that is pushed aside. Never more than one. `over`: nobody has to put it back any more. */
let aside: { row: HTMLElement; over: () => void } | null = null

interface Props {
  /** For somebody who may. Anybody else has a row like any other. */
  on: boolean
  /** On the button. */
  word: string
  /** All of it, for somebody who does not see which row this is. */
  name: string
  onAway: () => void
  /** Somebody is asked first, so the row comes back for now. */
  asks?: boolean
  className?: string
  /** The cross goes to where the row ends. */
  children: (cross: ReactNode) => ReactNode
}

export function Swipe({ on, word, name, onAway, asks = false, className, children }: Props) {
  const row = useRef<HTMLDivElement>(null)
  const latest = useRef({ onAway, asks })
  latest.current = { onAway, asks }
  const stop = useRef<(() => void) | null>(null)

  useEffect(() => {
    const el = row.current
    return () => {
      stop.current?.()
      if (aside?.row === el) aside.over()
    }
  }, [])

  const away = useCallback((pushed: boolean) => {
    const el = row.current
    if (!el || el.dataset['leaving'] !== undefined) return
    const { asks, onAway } = latest.current
    if (asks) {
      if (pushed) settle(el, 0)
      return onAway()
    }
    el.dataset['leaving'] = ''
    if (aside?.row === el) aside.over()
    const go = () => {
      if (el.contains(document.activeElement)) neighbour(el)?.querySelector('a')?.focus({ preventScroll: true })
      latest.current.onAway()
      // It can have to stay after all.
      if (el.isConnected) reset(el)
    }
    if (moveless()) return go()
    if (pushed) push(el, -el.offsetWidth, `transform ${LEAVE_MS}ms ease-out`)
    else el.animate({ opacity: [1, 0] }, { duration: LEAVE_MS * 0.7, fill: 'forwards' })
    // Also when the page is left before that.
    setTimeout(go, pushed ? LEAVE_MS : LEAVE_MS * 0.7)
  }, [])

  const onPointerDown = (event: PointerEvent) => {
    const el = row.current
    if (!on || !el || event.pointerType === 'mouse' || !event.isPrimary || (event.target as Element).closest('.sc-away, .sc-cross') || el.dataset['leaving'] !== undefined) return
    const open = aside?.row === el
    // While it is pushed aside, it is not picked up.
    if (open) event.stopPropagation()
    stop.current?.()
    stop.current = follow(event, el, open, () => away(true))
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (!on || (event.key !== 'Delete' && event.key !== 'Backspace') || event.metaKey || event.ctrlKey || event.altKey) return
    if (!(event.target as Element).matches('a')) return
    event.preventDefault()
    away(false)
  }

  return (
    <div ref={row} className={cx(on && 'sc-swipe')} onPointerDown={onPointerDown} onKeyDown={onKeyDown}>
      <div className={className}>
        {children(
          on && (
            <button type="button" className="sc-cross" aria-label={name} title={`${name} (Delete)`} onClick={() => away(false)}>
              <X size={15} strokeWidth={2.25} />
            </button>
          ),
        )}
      </div>
      {on && (
        // The cross says the same to somebody who cannot see either of them.
        <button type="button" aria-hidden tabIndex={-1} className="sc-away" onClick={() => away(true)}>
          <span>{word}</span>
        </button>
      )}
    </div>
  )
}

/** Where the focus goes when its row does: to the next one, or from the last one to the one before. */
function neighbour(row: Element): Element | undefined {
  const rows = [...(row.closest('main') ?? document).querySelectorAll('.sc-swipe')]
  const at = rows.indexOf(row)
  return rows[at + 1] ?? rows[at - 1]
}

const resting = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>()

/** The row and its button, which waits just outside of it, go together. */
function push(el: HTMLElement, x: number, how = ''): void {
  clearTimeout(resting.get(el))
  el.dataset['aside'] = ''
  for (const part of el.children as Iterable<HTMLElement> & HTMLCollection) {
    part.style.transition = how
    part.style.transform = `translateX(${x}px)`
  }
}
function reset(el: HTMLElement): void {
  delete el.dataset['aside']
  delete el.dataset['far']
  delete el.dataset['leaving']
  for (const old of el.getAnimations()) old.cancel()
  for (const part of el.children as Iterable<HTMLElement> & HTMLCollection) {
    part.style.removeProperty('transition')
    part.style.removeProperty('transform')
  }
}

/** Lets go of it: all the way back, or as far as the button needs. */
function settle(el: HTMLElement, x: number): void {
  if (aside?.row === el) aside.over()
  delete el.dataset['far']
  push(el, x, MOVE)
  if (x === 0) return void resting.set(el, setTimeout(() => reset(el), 260))
  const outside = (event: globalThis.PointerEvent | globalThis.KeyboardEvent) => {
    if (event instanceof globalThis.KeyboardEvent ? event.key !== 'Escape' : el.contains(event.target as Node)) return
    settle(el, 0)
    // The touch that puts it back does nothing else in the list.
    if ((event.target as Element).closest('.sc-swipe')) swallowClick(true)
  }
  window.addEventListener('pointerdown', outside, { capture: true })
  window.addEventListener('keydown', outside)
  aside = {
    row: el,
    over: () => {
      aside = null
      window.removeEventListener('pointerdown', outside, { capture: true })
      window.removeEventListener('keydown', outside)
    },
  }
}

/** One finger, from when it touches the row until it leaves. */
function follow(event: PointerEvent, el: HTMLElement, open: boolean, onFar: () => void): () => void {
  const { pointerId, clientY: y0 } = event
  let x0 = event.clientX
  const from = open ? -OPEN : 0
  const width = el.offsetWidth
  let x = from
  let ours = false
  let far = false
  let last = { x: x0, at: event.timeStamp, speed: 0 }

  const move = (e: globalThis.PointerEvent) => {
    if (e.pointerId !== pointerId) return
    if (!ours) {
      const [dx, dy] = [e.clientX - x0, e.clientY - y0]
      if (Math.hypot(dx, dy) < SLIP) return
      // Up and down is the page's. To the right there is nothing, and a song that is being carried is not pushed.
      if (Math.abs(dy) > Math.abs(dx) || (dx > 0 && !open) || el.closest('[data-held]')) return end()
      ours = true
      // From here, so that nothing jumps.
      x0 = e.clientX
    }
    const to = from + e.clientX - x0
    x = to > 0 ? to / 6 : to
    push(el, x)
    if (e.timeStamp > last.at) last = { x: e.clientX, at: e.timeStamp, speed: (e.clientX - last.x) / (e.timeStamp - last.at) }
    if (-x > width * FAR === far) return
    far = !far
    el.toggleAttribute('data-far', far)
    tick(far ? 14 : 6)
  }
  const up = (e: globalThis.PointerEvent) => {
    if (e.pointerId !== pointerId) return
    end()
    if (!ours) {
      if (!open) return
      swallowClick()
      return settle(el, 0)
    }
    swallowClick()
    if (far) return onFar()
    const quick = Math.abs(last.speed) > FLICK && e.timeStamp - last.at < 60
    settle(el, (quick ? last.speed < 0 : -x > OPEN / 2) ? -OPEN : 0)
  }
  const back = (e: globalThis.PointerEvent) => {
    if (e.pointerId !== pointerId) return
    end()
    if (ours) settle(el, from)
  }
  function end() {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', back)
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', back)
  return end
}

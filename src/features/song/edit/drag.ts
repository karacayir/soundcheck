/**
 * Picking things up and putting them on the chart, with a finger or a mouse.
 * The browser's own drag and drop does not exist on phones, and a chart has to
 * scroll under the same finger, so this is done by hand.
 *
 * A place to drop is any element with `data-drop`. While something hangs over
 * it, it carries `data-over` and `--at`, from 0 to 1 across it, for the styles.
 */

export interface Drop {
  kind: string
  /** The element's data attributes. */
  data: DOMStringMap
  /** Where across it, from 0 to just under 1. */
  at: number
}

export interface DragOptions {
  /** What hangs under the finger. */
  label: string
  /** Which kinds of place take it. */
  onto: string[]
  onDrop: (drop: Drop, copy: boolean) => void
  /**
   * On something that also scrolls or can be tapped: a finger has to rest on it
   * first. Without, it comes along as soon as it moves.
   */
  hold?: boolean
  /** Rounds `at`, so that it shows where the thing will land. */
  snap?: (at: number, data: DOMStringMap) => number
}

const HOLD_MS = 260
/** Further than this is a scroll, or with a mouse the start of dragging. */
const SLIP = 7
const EDGE = 90

export function startDrag(event: React.PointerEvent, options: DragOptions): void {
  if (event.button !== 0) return
  const { pointerId, pointerType, clientX: x0, clientY: y0 } = event
  const wait = Boolean(options.hold) && pointerType !== 'mouse'
  let [x, y] = [x0, y0]
  let ghost: HTMLElement | null = null
  let over: HTMLElement | null = null
  let drop: Drop | null = null
  let raf = 0

  const leave = () => {
    over?.removeAttribute('data-over')
    over?.style.removeProperty('--at')
    over = null
    drop = null
  }

  const look = () => {
    const found = document.elementsFromPoint(x, y).map((el) => el.closest<HTMLElement>('[data-drop]'))
    const el = found.find((e) => e && options.onto.includes(e.dataset['drop']!)) ?? null
    if (el !== over) leave()
    if (!el) return
    const box = el.getBoundingClientRect()
    const raw = Math.min(0.999, Math.max(0, (x - box.left) / box.width))
    const at = options.snap?.(raw, el.dataset) ?? raw
    over = el
    drop = { kind: el.dataset['drop']!, data: { ...el.dataset }, at }
    el.setAttribute('data-over', '')
    el.style.setProperty('--at', String(at))
  }

  const follow = () => {
    if (!ghost) return
    ghost.style.transform = `translate(${x}px, ${y}px) translate(-50%, -130%)`
    // Near the top or the bottom the page comes along.
    const floor = window.innerHeight - (document.querySelector('[data-dock]')?.getBoundingClientRect().height ?? 0)
    const pull = y < EDGE ? y - EDGE : y > floor - EDGE / 2 && y < floor ? y - floor + EDGE / 2 : 0
    if (pull) window.scrollBy(0, pull / 5)
    look()
    raf = requestAnimationFrame(follow)
  }

  const pickUp = () => {
    ghost = document.createElement('div')
    ghost.className = 'sc-ghost'
    ghost.textContent = options.label
    document.body.append(ghost)
    document.documentElement.setAttribute('data-dragging', '')
    if (pointerType !== 'mouse') navigator.vibrate?.(12)
    follow()
  }

  const timer = wait ? setTimeout(pickUp, HOLD_MS) : undefined

  const move = (e: PointerEvent) => {
    if (e.pointerId !== pointerId) return
    ;[x, y] = [e.clientX, e.clientY]
    if (ghost || Math.hypot(x - x0, y - y0) < SLIP) return
    if (wait) end()
    else pickUp()
  }
  const up = (e: PointerEvent) => {
    if (e.pointerId !== pointerId) return
    const [landed, dropped] = [ghost !== null, drop]
    end()
    if (!landed) return
    // The click that follows belongs to the drag, not to what is under it.
    window.addEventListener('click', swallow, { capture: true, once: true })
    setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 50)
    if (dropped) options.onDrop(dropped, e.altKey)
  }
  const key = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !ghost) return
    e.stopPropagation()
    end()
  }
  const still = (e: TouchEvent) => {
    if (ghost) e.preventDefault()
  }

  function end() {
    clearTimeout(timer)
    cancelAnimationFrame(raf)
    leave()
    ghost?.remove()
    ghost = null
    document.documentElement.removeAttribute('data-dragging')
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', end)
    window.removeEventListener('keydown', key, true)
    window.removeEventListener('touchmove', still)
  }

  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', end)
  window.addEventListener('keydown', key, true)
  // The only way to keep a finger from scrolling once it holds something.
  window.addEventListener('touchmove', still, { passive: false })
}

function swallow(event: MouseEvent): void {
  event.preventDefault()
  event.stopPropagation()
}

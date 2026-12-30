import { useCallback, useEffect, useRef, type RefObject } from 'react'
import { tick } from '@/lib/haptic'

/**
 * Taking a row out of a list and putting it in somewhere else. A finger rests
 * on it first, since the same finger also scrolls and opens. A mouse just takes
 * it along. The others move out of the way while it is still in the air.
 */
const HOLD_MS = 280
/** Further than this is a scroll, or with a mouse the start of dragging. */
const SLIP = 7
const EDGE = 110
const SETTLE_MS = 240
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)'

export function useReorder(list: RefObject<HTMLElement | null>, allowed: boolean, onMove: (from: number, to: number) => void) {
  const latest = useRef(onMove)
  latest.current = onMove
  const stop = useRef<(() => void) | null>(null)
  useEffect(() => () => stop.current?.(), [])

  return useCallback(
    (event: React.PointerEvent) => {
      const row = (event.target as Element).closest<HTMLElement>('[data-row]')
      if (!allowed || event.button !== 0 || !row || !list.current || (event.target as Element).closest('button')) return
      stop.current?.()
      stop.current = pick(event, list.current, row, (from, to) => latest.current(from, to))
    },
    [allowed, list],
  )
}

function pick(event: React.PointerEvent, list: HTMLElement, row: HTMLElement, onMove: (from: number, to: number) => void): () => void {
  const { pointerId, pointerType, clientX: x0, clientY: y0 } = event
  const wait = pointerType !== 'mouse'
  const rows = [...list.querySelectorAll<HTMLElement>(':scope > [data-row]')]
  const from = rows.indexOf(row)
  let y = y0
  let held = false
  let settling = false
  let to = from
  let scrolled = 0
  let raf = 0
  let boxes: Array<{ top: number; height: number }> = []

  const lift = () => {
    held = true
    scrolled = window.scrollY
    boxes = rows.map((el) => ({ top: el.offsetTop, height: el.offsetHeight }))
    list.dataset['sorting'] = ''
    row.dataset['held'] = ''
    for (const el of rows) if (el !== row) el.style.transition = `transform 300ms ${EASE}`
    tick(14)
    follow()
  }

  const follow = () => {
    // Near the top or the bottom the page comes along, the faster the nearer.
    const pull = y < EDGE ? y - EDGE : y > window.innerHeight - EDGE ? y - window.innerHeight + EDGE : 0
    if (pull) window.scrollBy(0, pull / 7)
    const by = y - y0 + window.scrollY - scrolled
    row.style.transform = `translateY(${by}px) scale(1.02)`
    const own = boxes[from]!
    // Another row makes room as soon as the edge that comes towards it is past its middle.
    const edges = [own.top + by, own.top + own.height + by] as const
    const next = boxes.filter((box, i) => i !== from && box.top + box.height / 2 < edges[i < from ? 0 : 1]).length
    if (next !== to) {
      to = next
      tick(6)
      rows.forEach((el, i) => {
        if (i === from) return
        const shift = i > from && i <= to ? -own.height : i < from && i >= to ? own.height : 0
        el.style.transform = shift ? `translateY(${shift}px)` : ''
      })
    }
    raf = requestAnimationFrame(follow)
  }

  /** Lets go of everything at once: by now the list itself is in this order. */
  const clear = () => {
    for (const el of rows) {
      el.style.removeProperty('transform')
      el.style.removeProperty('transition')
    }
    delete row.dataset['held']
    delete list.dataset['sorting']
  }

  const drop = () => {
    cancelAnimationFrame(raf)
    settling = true
    const by = to > from ? boxes.slice(from + 1, to + 1).reduce((sum, box) => sum + box.height, 0) : -boxes.slice(to, from).reduce((sum, box) => sum + box.height, 0)
    row.style.transition = `transform ${SETTLE_MS}ms ${EASE}`
    row.style.transform = `translateY(${by}px)`
    setTimeout(() => {
      settling = false
      for (const el of rows) el.style.transition = 'none'
      if (to !== from) onMove(from, to)
      clear()
      // Without this the browser would still draw the way back.
      void list.offsetHeight
    }, SETTLE_MS)
  }

  const timer = wait ? setTimeout(lift, HOLD_MS) : undefined
  const move = (e: PointerEvent) => {
    if (e.pointerId !== pointerId) return
    y = e.clientY
    if (held || Math.hypot(e.clientX - x0, y - y0) < SLIP) return
    if (wait) end()
    else lift()
  }
  const up = (e: PointerEvent) => {
    if (e.pointerId !== pointerId) return
    end()
    if (!held) return
    // The click that follows belongs to this, and does not open the song.
    window.addEventListener('click', swallow, { capture: true, once: true })
    setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 50)
    drop()
  }
  const back = () => {
    end()
    if (!held) return
    to = from
    rows.forEach((el) => el !== row && (el.style.transform = ''))
    drop()
  }
  const key = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !held) return
    e.stopPropagation()
    back()
  }
  const still = (e: Event) => {
    if (held) e.preventDefault()
  }
  /** What a phone shows for a long press on a link, and the picture of it that a mouse drags. */
  const none = (e: Event) => {
    if (held || wait || e.type === 'dragstart') e.preventDefault()
  }

  function end() {
    clearTimeout(timer)
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', back)
    window.removeEventListener('keydown', key, true)
    window.removeEventListener('touchmove', still)
    window.removeEventListener('contextmenu', none)
    window.removeEventListener('dragstart', none)
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', back)
  window.addEventListener('keydown', key, true)
  // The only way to keep a finger from scrolling once it holds something.
  window.addEventListener('touchmove', still, { passive: false })
  window.addEventListener('contextmenu', none)
  window.addEventListener('dragstart', none)

  return () => {
    end()
    cancelAnimationFrame(raf)
    if (held && !settling) clear()
  }
}

function swallow(event: MouseEvent): void {
  event.preventDefault()
  event.stopPropagation()
}

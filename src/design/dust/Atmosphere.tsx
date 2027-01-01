import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { createStore, useStore } from '@/lib/store'
import { cx } from '../primitives'
import { dustClock, reducedMotion } from './clock'
import { CELL } from './gl'
import { useDust } from './useDust'

/** Centre and radii, as fractions of the canvas. */
export type Blob = readonly [x: number, y: number, rx: number, ry: number]

/**
 * What the light on a page is like. `heat` is the tempo of whatever the page is
 * about, slow and blue to fast and orange (see `heat.ts`).
 */
export interface Air {
  heat: number
  /** How far the colour wanders either side of `heat`. */
  spread: number
  density: number
  /** Used instead of `density` on screens wider than a phone. */
  wideDensity?: number
  blob: Blob
  /** Used instead of `blob` on screens wider than a phone. */
  wideBlob: Blob
  /** For a page that opens with nothing else: over the whole first screen. */
  tall: boolean
  /** Does not go away with the scroll. For a long page that has other light further down. */
  stays: boolean
}

const PAGE: Air = {
  heat: 0.5,
  spread: 0.7,
  density: 0.3,
  blob: [0.85, 0, 0.8, 0.62],
  wideBlob: [0.82, 0, 0.5, 0.85],
  tall: false,
  stays: false,
}
const CLEAR: Air = { ...PAGE, density: 0 }

/** What is read on a page where the cloud stays. It makes room for these, wherever they are scrolled to. */
const words = new Map<HTMLElement, Box[] | null>()
/** From the top left corner of what it is in, in pixels. */
type Box = readonly [left: number, top: number, right: number, bottom: number]
/** As a `ref`, for a heading or a text that stands on the page itself and not on a card. */
export function readable(el: HTMLElement | null) {
  if (!el) return
  words.set(el, null)
  // Its lines are broken somewhere else now.
  const observer = new ResizeObserver(() => words.set(el, null))
  observer.observe(el)
  return () => {
    observer.disconnect()
    words.delete(el)
  }
}

/** Everything in it that is read or pressed, line by line. */
function linesOf(el: HTMLElement): Box[] {
  const { left, top } = el.getBoundingClientRect()
  const boxes: Array<[number, number, number, number]> = []
  const add = (rect: DOMRect) => {
    if (rect.width < 3 || rect.height < 3) return
    const box: [number, number, number, number] = [rect.left - left, rect.top - top, rect.right - left, rect.bottom - top]
    // The words of a line are one thing, also when each of them is an element.
    const last = boxes.at(-1)
    if (last && Math.abs(last[1] - box[1]) < 6 && Math.abs(last[3] - box[3]) < 6) Object.assign(last, [Math.min(last[0], box[0]), Math.min(last[1], box[1]), Math.max(last[2], box[2]), Math.max(last[3], box[3])])
    else boxes.push(box)
  }
  const walk = (node: Node) => {
    if (node instanceof Text && node.data.trim()) {
      const range = document.createRange()
      range.selectNodeContents(node)
      for (const rect of range.getClientRects()) add(rect)
    } else if (node instanceof HTMLButtonElement || node instanceof HTMLAnchorElement) add(node.getBoundingClientRect())
    else for (const child of node.childNodes) walk(child)
  }
  walk(el)
  return boxes
}

/** As many as the shader takes (see `uQuiet`). There are hardly ever more on one screen. */
const MOST = 28
/** From here on there is room beside a text, and the cloud keeps away from all of it. On a phone a text is as wide as the screen, and it goes around the lines. */
const WIDE = 640
const NOWHERE = [-9999, -9999, -9999, -9999] as const

function quiet(canvas: HTMLCanvasElement): number[] {
  const places: number[] = []
  const screen = canvas.clientHeight
  for (const [el, known] of words) {
    const { left, top, right, bottom } = el.getBoundingClientRect()
    if (bottom < -90 || top > screen + 90) continue
    if (canvas.clientWidth > WIDE) {
      if (places.length < MOST * 4) places.push(left / CELL, top / CELL, right / CELL, bottom / CELL)
      continue
    }
    const lines = known ?? linesOf(el)
    if (!known) words.set(el, lines)
    for (const line of lines) {
      if (top + line[3] < -40 || top + line[1] > screen + 40 || places.length >= MOST * 4) continue
      places.push((left + line[0]) / CELL, (top + line[1]) / CELL, (left + line[2]) / CELL, (top + line[3]) / CELL)
    }
  }
  while (places.length < MOST * 4) places.push(...NOWHERE)
  return places
}

/** The same for a cloud of its own, in a card: it flows around the lines of these. */
export function clearOf(canvas: HTMLCanvasElement, texts: ReadonlyArray<HTMLElement | null>): { uHush: readonly number[]; uQuiet: number[] } {
  const box = canvas.getBoundingClientRect()
  const places = texts.flatMap((el) => {
    if (!el) return []
    const { left, top } = el.getBoundingClientRect()
    return linesOf(el).flatMap(([l, t, r, b]) => [(left + l - box.left) / CELL, (top + t - box.top) / CELL, (left + r - box.left) / CELL, (top + b - box.top) / CELL])
  })
  while (places.length < MOST * 4) places.push(...NOWHERE)
  return { uHush: [0, 24], uQuiet: places.slice(0, MOST * 4) }
}

/** Where a song is, for a cloud that breathes with it. */
export interface Pulse {
  /** In beats. Null is silence. */
  beat: number
  /** In seconds. */
  beatLasts: number
  /** From the screen only, or so loud that everybody hears it: 0 to 1. */
  strength: number
}
let pulse: (() => Pulse | null) | null = null
/** What the cloud beats with, on a page where it stays. */
export function usePulse(source: () => Pulse | null): void {
  useEffect(() => {
    pulse = source
    return () => {
      pulse = null
    }
  }, [source])
}
/** How long a beat can be seen, in seconds. */
const BEAT_LASTS = 0.3
function beating(): number {
  const now = reducedMotion() ? null : pulse?.()
  if (!now) return 0
  const first = Math.floor(now.beat) % 4 === 0
  return Math.exp((-(now.beat % 1) * now.beatLasts) / BEAT_LASTS) * now.strength * (first ? 1 : 0.5)
}

const air = createStore<Air>(CLEAR)

/** Slow enough to be a drift, and over before anybody has read the title. */
const SETTLES_MS = 480
/** Over a page that is scrolled through, nobody should see it happen. */
const STAYS_MS = 650
/** Further than this, as a share of the screen, it does not go there over what somebody reads. It thins out, and gathers again in the other place. */
const FAR = 0.2
/** A new page stirs it up: the time that goes by in the cloud meanwhile, in seconds. */
const GUST_S = 2.6
const GUST_MS = 420
/** How fast a cloud that stays goes on by itself, next to the clock that rests. */
const DRIFTS = 0.7

/**
 * One cloud for the whole app. It is never replaced: when somebody goes to
 * another page, the same grains drift to where that page has them and take its
 * colour. That is all the transition there is.
 */
export function Atmosphere() {
  const wanted = useStore(air)
  const { pathname } = useLocation()
  const now = useRef<{ at: number; air: Air; gust: number; ahead: number }>({ at: 0, air: CLEAR, gust: 0, ahead: 0 })
  const pointer = useRef({ x: 0, y: 0, strength: 0, at: 0 })
  const latest = useRef(wanted)
  latest.current = wanted

  // A page without any, such as a song next to a live band, costs nothing.
  const clear = wanted.density === 0
  const [gone, setGone] = useState(clear)
  if (!clear && gone) setGone(false)
  useEffect(() => {
    if (!clear) return
    const timer = setTimeout(() => setGone(true), 5 * SETTLES_MS)
    return () => clearTimeout(timer)
  }, [clear])

  useEffect(() => {
    now.current.gust = 1
  }, [pathname])

  useEffect(() => {
    if (reducedMotion()) dustClock().show()
    else dustClock().wake()
    if (!wanted.stays) return
    // The words move, and the cloud does not. It has to know, also when it is the scrollbar that moves them.
    let raf = 0
    const onScroll = () => {
      if (!reducedMotion()) return dustClock().wake()
      raf ||= requestAnimationFrame(() => {
        raf = 0
        dustClock().show()
      })
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      cancelAnimationFrame(raf)
    }
  }, [wanted])

  const moving = () => {
    const { air: is, gust } = now.current
    const to = latest.current
    // Where it stays it is never quite still, also when nobody touches anything.
    return gust > 0.01 || Math.abs(is.heat - to.heat) > 0.004 || (!to.stays && Math.abs(is.density - to.density) > 0.002) || (to.stays === true && 'slowly')
  }

  const ref = useDust(
    'aura',
    (at, canvas) => {
      const is = now.current
      const dt = Math.min(250, at - is.at)
      is.at = at
      const to = latest.current
      const wide = canvas.clientWidth > WIDE
      const place = wide ? to.wideBlob : to.blob
      const density = (wide ? to.wideDensity : undefined) ?? to.density
      const k = reducedMotion() ? 1 : 1 - Math.exp(-dt / (to.stays ? STAYS_MS : SETTLES_MS))
      const near = (from: number, goal: number) => from + (goal - from) * k
      // Out of nothing it appears in its place, and does not fly in from the last one.
      const from = is.air.density < 0.01 ? place : is.air.blob
      const far = k < 1 && to.stays && is.air.density >= 0.01 && Math.hypot(from[0] - place[0], from[1] - place[1]) > FAR
      is.air = {
        ...to,
        heat: far ? is.air.heat : near(is.air.density < 0.01 ? to.heat : is.air.heat, to.heat),
        spread: near(is.air.spread, to.spread),
        // Down to a little less than nothing, or it would never get there.
        density: far ? Math.max(0, near(is.air.density, -0.05)) : near(is.air.density, density),
        blob: far ? from : [near(from[0], place[0]), near(from[1], place[1]), near(from[2], place[2]), near(from[3], place[3])],
      }
      is.ahead += (is.gust * GUST_S * dt) / GUST_MS + (to.stays && !reducedMotion() ? (DRIFTS * dt) / 1000 : 0)
      is.gust *= Math.exp(-dt / GUST_MS)
      const p = pointer.current
      const beat = to.stays ? beating() : 0
      const [x, y, rx, ry] = is.air.blob
      return {
        uniforms: {
          uHeat: is.air.heat,
          uSpread: is.air.spread,
          uDensity: is.air.density * (1 + 0.34 * beat),
          uBlob: [x, y, rx * (1 + 0.07 * beat), ry * (1 + 0.07 * beat)],
          uAhead: is.ahead,
          ...(to.stays && { uHush: wide ? [6, 84] : [3, 46], uQuiet: quiet(canvas) }),
          uPointer: [p.x, p.y, p.strength * Math.exp(-(at - p.at) / 700)],
        },
      }
    },
    moving,
  )

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const box = ref.current?.getBoundingClientRect()
      if (!box || event.clientY > box.bottom) return
      pointer.current = { x: (event.clientX - box.left) / CELL, y: (event.clientY - box.top) / CELL, strength: 0.7, at: performance.now() }
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => window.removeEventListener('pointermove', onMove)
  }, [ref])

  return (
    <canvas
      ref={ref}
      aria-hidden
      className={cx(gone ? 'hidden' : 'sc-dust', wanted.stays ? 'fixed' : 'absolute', 'inset-x-0 top-0 -z-[1] w-full print:hidden', wanted.tall ? 'h-dvh' : 'h-[300px] sm:h-[440px]')}
    />
  )
}

/** The light on this page, for as long as it is there. A page that says nothing has none. */
export function useAir(own: Partial<Air> | null): void {
  const key = JSON.stringify(own)
  useLayoutEffect(() => {
    const mine = own ? { ...PAGE, ...own } : CLEAR
    air.set(mine)
    // The next page has said what it wants by then, unless it wants nothing.
    return () => {
      queueMicrotask(() => {
        if (air.get() === mine) air.set(CLEAR)
      })
    }
    // `key` is `own`, by value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
}

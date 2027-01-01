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
const words = new Set<HTMLElement>()
/** As a `ref`, for a heading or a text that stands on the page itself and not on a card. */
export function readable(el: HTMLElement | null) {
  if (!el) return
  words.add(el)
  return () => void words.delete(el)
}
/** As many as the shader takes (see `uQuiet`). There are never more on one screen. */
const MOST = 6
const NOWHERE = [-9999, -9999, -9999, -9999] as const

function quiet(canvas: HTMLCanvasElement): number[] {
  const places: number[] = []
  for (const el of words) {
    const { left, top, right, bottom } = el.getBoundingClientRect()
    if (bottom < -90 || top > canvas.clientHeight + 90 || places.length === MOST * 4) continue
    places.push(left / CELL, top / CELL, right / CELL, bottom / CELL)
  }
  while (places.length < MOST * 4) places.push(...NOWHERE)
  return places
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
    return gust > 0.01 || Math.abs(is.density - to.density) > 0.002 || Math.abs(is.heat - to.heat) > 0.004
  }

  const ref = useDust(
    'aura',
    (at, canvas) => {
      const is = now.current
      const dt = Math.min(64, at - is.at)
      is.at = at
      const to = latest.current
      const wide = canvas.clientWidth > 640
      const place = wide ? to.wideBlob : to.blob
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
        density: far ? Math.max(0, near(is.air.density, -0.05)) : near(is.air.density, to.density),
        blob: far ? from : [near(from[0], place[0]), near(from[1], place[1]), near(from[2], place[2]), near(from[3], place[3])],
      }
      is.ahead += (is.gust * GUST_S * dt) / GUST_MS
      is.gust *= Math.exp(-dt / GUST_MS)
      const p = pointer.current
      return {
        uniforms: {
          uHeat: is.air.heat,
          uSpread: is.air.spread,
          uDensity: is.air.density,
          uBlob: is.air.blob,
          uAhead: is.ahead,
          ...(to.stays && { uHush: 1, uQuiet: quiet(canvas) }),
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

import { useCallback, useEffect, useRef, useState } from 'react'
import { reducedMotion } from '@/design/dust/clock'
import { movePage, releasePage } from './page'
import type { Now } from './useNow'
import { glide } from './walk'

/** How far down the free part of the screen the music is kept. */
const LINE_AT = 0.3
/** Speeds up as gently as it slows down. */
const GLIDE_S = 0.34

/**
 * Keeps what is playing in view. It lets go as soon as somebody scrolls by
 * hand, and takes over again when they ask, or when they tap a place to go to.
 */
export function useFollow(now: Now, focus: string): { following: boolean; resume: () => void } {
  const [following, setFollowing] = useState(true)
  const way = useRef({ raf: 0, at: 0, to: 0, speed: 0, last: 0 })
  const { playing } = now

  useEffect(() => {
    if (playing) setFollowing(true)
  }, [playing])

  useEffect(() => {
    if (!playing) return
    const letGo = (event: Event) => {
      if (event instanceof KeyboardEvent && !['PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown'].includes(event.key)) return
      // Sliding a finger over the controls is not scrolling the page.
      if ((event.target as Element | null)?.closest?.('[data-dock]')) return
      halt(way.current)
      setFollowing(false)
    }
    const names = ['wheel', 'touchmove', 'keydown'] as const
    for (const name of names) window.addEventListener(name, letGo, { passive: true })
    return () => {
      for (const name of names) window.removeEventListener(name, letGo)
    }
  }, [playing])

  const place = focus === 'singer' ? (now.line ?? `rest ${now.section}`) : `${now.section} ${now.bar}`
  useEffect(() => {
    if (!playing || !following) return
    const el = document.querySelector<HTMLElement>(focus === 'singer' ? '[data-now="line"]' : '[data-now="bar"]')
    if (!el) return
    const box = el.getBoundingClientRect()
    const top = 64
    const bottom = window.innerHeight - (document.querySelector('[data-dock]')?.getBoundingClientRect().height ?? 0)
    // A chart is read by looking around in it, so it only moves when it has to.
    if (focus !== 'singer' && box.top > top + 40 && box.bottom < top + (bottom - top) * 0.72) return
    const by = box.top - (top + (bottom - top) * LINE_AT)
    if (Math.abs(by) < 2) return

    const going = way.current
    const to = Math.round(window.scrollY + by)
    if (reducedMotion()) return window.scrollTo(0, to)
    going.to = to
    // Already on its way: it only changes its mind about where to.
    if (going.raf) return
    Object.assign(going, { at: window.scrollY, speed: 0, last: performance.now() })
    const step = (time: number) => {
      const seconds = Math.min(0.1, Math.max(0, time - going.last) / 1000)
      Object.assign(going, glide(going.at, going.to, going.speed, seconds, GLIDE_S), { last: time })
      const there = Math.abs(going.to - going.at) < 0.2 && Math.abs(going.speed) < 3
      movePage(there ? going.to : going.at)
      going.raf = there ? 0 : requestAnimationFrame(step)
    }
    going.raf = requestAnimationFrame(step)
  }, [playing, following, focus, place])
  useEffect(() => () => halt(way.current), [])

  return { following, resume: useCallback(() => setFollowing(true), []) }
}

function halt(way: { raf: number }): void {
  cancelAnimationFrame(way.raf)
  way.raf = 0
  releasePage()
}

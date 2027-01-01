import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react'
import { reducedMotion } from '@/design/dust/clock'

/**
 * What moves with the scroll. The page itself always scrolls the way the phone
 * or the mouse does it; nothing holds it back or takes it over. Only what is
 * drawn follows, a breath behind, so that the steps of a mouse wheel are not
 * seen. Everything is measured first and drawn after, once in a frame.
 */

/** From the moment it comes in below to the moment it is gone above. */
export const passing = (top: number, height: number, screen: number): number => share(screen - top, screen + height)
/** While what is inside it stays in place. */
export const pinned = (top: number, height: number, screen: number): number => share(-top, height - screen)
/** From below the screen until its top is at a third of it. */
export const arriving = (top: number, _height: number, screen: number): number => share(screen - top, screen * 0.67)

function share(part: number, all: number): number {
  return all <= 0 ? (part >= 0 ? 1 : 0) : Math.min(1, Math.max(0, part / all))
}

/** From 0 to 1 while `at` goes from `from` to `to`, gently at both ends. */
export function ease(at: number, from: number, to: number): number {
  const t = share(at - from, to - from)
  return t * t * (3 - 2 * t)
}

/** How long it takes to be most of the way there. */
const BEHIND_S = 0.085
const THERE = 0.0004

interface Follower {
  el: HTMLElement
  way: typeof passing
  draw: (at: number) => void
  at: number
  to: number
  near: boolean
}

const followers = new Set<Follower>()
let raf = 0
let last = 0

function frame(time: number) {
  // The time of a frame can be a little before the moment that asked for it.
  const seconds = Math.min(0.1, Math.max(0, time - last) / 1000)
  last = time
  const screen = window.innerHeight
  for (const follower of followers) {
    if (!follower.near) continue
    const { top, height } = follower.el.getBoundingClientRect()
    follower.to = follower.way(top, height, screen)
  }
  const k = reducedMotion() ? 1 : 1 - Math.exp(-seconds / BEHIND_S)
  let moving = false
  for (const follower of followers) {
    const off = follower.to - follower.at
    if (off === 0) continue
    follower.at = Math.abs(off) < THERE ? follower.to : follower.at + off * k
    moving ||= follower.at !== follower.to
    follower.draw(follower.at)
  }
  raf = moving ? requestAnimationFrame(frame) : 0
}

function wake() {
  if (raf) return
  last = performance.now()
  raf = requestAnimationFrame(frame)
}

/** Calls `draw` with how far the scroll is, from 0 to 1, whenever that changes. */
export function useScroll<T extends HTMLElement>(way: typeof passing, draw: (at: number) => void): RefObject<T | null> {
  const ref = useRef<T>(null)
  const latest = useRef(draw)
  latest.current = draw

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const { top, height } = el.getBoundingClientRect()
    // There at once: a page that is opened half way down has nothing to catch up with.
    const at = way(top, height, window.innerHeight)
    const follower: Follower = { el, way, draw: (now) => latest.current(now), at, to: at, near: true }
    follower.draw(at)
    followers.add(follower)
    if (followers.size === 1) {
      window.addEventListener('scroll', wake, { passive: true })
      window.addEventListener('resize', wake)
    }
    // What is far away is not measured, only brought to its end once.
    const seen = new IntersectionObserver(
      ([entry]) => {
        follower.near = entry!.isIntersecting
        if (!follower.near) {
          const box = el.getBoundingClientRect()
          follower.to = way(box.top, box.height, window.innerHeight)
        }
        wake()
      },
      { rootMargin: '25% 0px' },
    )
    seen.observe(el)
    return () => {
      seen.disconnect()
      followers.delete(follower)
      if (followers.size) return
      window.removeEventListener('scroll', wake)
      window.removeEventListener('resize', wake)
      cancelAnimationFrame(raf)
      raf = 0
    }
  }, [way])

  return ref
}

/** Whether it is on the screen, or `once` it has been. */
export function useSeen<T extends HTMLElement>(margin = '0px', once = false): [RefObject<T | null>, boolean] {
  const ref = useRef<T>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || (once && seen)) return
    const observer = new IntersectionObserver(([entry]) => setSeen(entry!.isIntersecting), { rootMargin: margin })
    observer.observe(el)
    return () => observer.disconnect()
  }, [margin, once, seen])
  return [ref, seen]
}

export function useMedia(query: string): boolean {
  const listen = useCallback(
    (tell: () => void) => {
      const media = window.matchMedia(query)
      media.addEventListener('change', tell)
      return () => media.removeEventListener('change', tell)
    },
    [query],
  )
  return useSyncExternalStore(listen, () => window.matchMedia(query).matches)
}
/** Anything that is not a phone held upright. */
export const ROOMY = '(min-width: 640px)'
/**
 * Somebody asked their device for less movement, or the screen is too low for
 * a scene to stay on it, as on a phone that lies on its side. Nothing stays in
 * place for a long scroll then. It is just there.
 */
export const useCalm = () => useMedia('(prefers-reduced-motion: reduce), (max-height: 539px)')

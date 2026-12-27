import { useEffect, useRef, type RefObject } from 'react'
import { useEffectiveTheme } from '@/features/session/prefs'
import { dustClock } from './clock'
import { CELL, dust, type Mode, type Uniforms } from './gl'

export interface Frame {
  uniforms: Uniforms
  river?: Uint8Array
}

/**
 * Puts a canvas on the dust clock. `frame` is read fresh on every draw, so
 * callers can change what it returns without restarting anything. Canvases
 * that are off screen are taken off the clock altogether.
 */
export function useDust(
  mode: Mode,
  frame: (now: number, canvas: HTMLCanvasElement) => Frame,
  live?: () => boolean,
): RefObject<HTMLCanvasElement | null> {
  const ref = useRef<HTMLCanvasElement>(null)
  const theme = useEffectiveTheme()
  const latest = useRef({ frame, live })
  latest.current = { frame, live }

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx || !dust().ready) return

    const draw = (time: number, now: number) => {
      if (canvas.width === 0 || canvas.height === 0) return
      const { uniforms, river } = latest.current.frame(now, canvas)
      dust().draw(ctx, mode, theme, { uTime: time, ...uniforms }, river)
    }

    const fit = () => {
      const width = Math.round(canvas.clientWidth / CELL)
      const height = Math.round(canvas.clientHeight / CELL)
      if (width === canvas.width && height === canvas.height) return
      canvas.width = width
      canvas.height = height
      draw(dustClock().time, performance.now())
    }
    fit()
    const resize = new ResizeObserver(fit)
    resize.observe(canvas)

    let leave: (() => void) | null = null
    const seen = new IntersectionObserver(([entry]) => {
      leave?.()
      leave = entry?.isIntersecting
        ? dustClock().add({ draw, live: () => latest.current.live?.() ?? false })
        : null
    })
    seen.observe(canvas)

    return () => {
      resize.disconnect()
      seen.disconnect()
      leave?.()
    }
  }, [mode, theme])

  return ref
}

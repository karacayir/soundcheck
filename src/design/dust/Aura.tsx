import { useEffect, useRef } from 'react'
import { cx } from '../primitives'
import { CELL } from './gl'
import { useDust } from './useDust'

const WARMS_MS = 250

/** Centre and radii, as fractions of the canvas. */
export type Blob = readonly [x: number, y: number, rx: number, ry: number]

/**
 * A drifting cloud. It parts around a finger or cursor and closes again
 * behind it. Always fades to nothing before the canvas ends.
 */
export function Aura({
  heat = 0.5,
  spread = 0.8,
  density = 0.9,
  blob,
  wideBlob = blob,
  className,
}: {
  heat?: number
  /** How far the colour wanders either side of `heat`. */
  spread?: number
  density?: number
  blob: Blob
  /** Used instead of `blob` on canvases wider than a phone. */
  wideBlob?: Blob
  className?: string
}) {
  // Eased, so changing the tempo warms or cools the cloud instead of cutting.
  const shown = useRef({ heat, at: 0 })
  const pointer = useRef({ x: 0, y: 0, strength: 0, at: 0 })

  const ref = useDust('aura', (now, canvas) => {
    const since = Math.min(100, now - shown.current.at)
    shown.current = { heat: shown.current.heat + (heat - shown.current.heat) * (1 - Math.exp(-since / WARMS_MS)), at: now }
    const p = pointer.current
    const strength = p.strength * Math.exp(-(now - p.at) / 700)
    return {
      uniforms: {
        uHeat: shown.current.heat,
        uSpread: spread,
        uDensity: density,
        uBlob: canvas.clientWidth > 640 ? wideBlob : blob,
        uPointer: [p.x, p.y, strength],
      },
    }
  })

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const box = ref.current?.getBoundingClientRect()
      if (!box) return
      pointer.current = {
        x: (event.clientX - box.left) / CELL,
        y: (event.clientY - box.top) / CELL,
        strength: 1,
        at: performance.now(),
      }
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerdown', onMove, { passive: true })
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onMove)
    }
  }, [ref])

  return <canvas ref={ref} aria-hidden className={cx('sc-dust', className)} />
}

import { useEffect, useRef } from 'react'
import { useEffectiveTheme } from '@/features/session/prefs'
import { renderGrain, type Field, type GrainInk, type Stops } from './grain'
import { cx } from './primitives'

/** Size of one speck, in CSS pixels. */
const CELL = 1.5

/**
 * Both runs fade out to the page at either end, so a canvas dropped anywhere
 * has no visible edge. On paper the dark core is the shadow; at night the
 * order flips and cream becomes the light source.
 */
const LIGHT: Stops = [
  [0.12, 'clear'],
  [0.32, 'blue'],
  [0.44, 'night'],
  [0.57, 'red'],
  [0.72, 'orange'],
  [0.95, 'clear'],
]

const DARK: Stops = [
  [0.12, 'clear'],
  [0.32, 'blue'],
  [0.46, 'paper'],
  [0.6, 'orange'],
  [0.76, 'red'],
  [0.95, 'clear'],
]

/** The signature gradient. Decorative; size it with `className`. */
export function Grain({
  field = 'sweep',
  spread = 0.17,
  className,
}: {
  field?: Field
  spread?: number
  className?: string
}) {
  const stops = useEffectiveTheme() === 'dark' ? DARK : LIGHT
  return <GrainCanvas stops={stops} field={field} spread={spread} className={className} />
}

/** The dusty seam between two solid bands of colour. */
export function GrainSeam({ from, to, className }: { from: GrainInk; to: GrainInk; className?: string }) {
  return <GrainCanvas stops={seamStops(from, to)} field="down" spread={0.42} className={className} />
}

const BAND: Stops = [
  [0.2, 'orange'],
  [0.85, 'red'],
]

/** Orange burning into red, left to right. Night ink reads on all of it. */
export function GrainBand({ className }: { className?: string }) {
  return <GrainCanvas stops={BAND} field="across" spread={0.3} className={className} />
}

const seamCache = new Map<string, Stops>()

/** Cached so a parent re-render hands the canvas the same stops, not a redraw. */
function seamStops(from: GrainInk, to: GrainInk): Stops {
  const key = `${from}-${to}`
  let stops = seamCache.get(key)
  if (!stops) {
    stops = [
      [0.42, from],
      [0.58, to],
    ]
    seamCache.set(key, stops)
  }
  return stops
}

function GrainCanvas({
  stops,
  field,
  spread,
  className,
}: {
  stops: Stops
  field: Field
  spread: number
  className?: string
}) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return

    let drawnWidth = 0
    let drawnHeight = 0
    const draw = () => {
      const width = Math.round(canvas.clientWidth / CELL)
      const height = Math.round(canvas.clientHeight / CELL)
      if (width === 0 || height === 0) return
      if (width === drawnWidth && height === drawnHeight) return
      drawnWidth = width
      drawnHeight = height
      canvas.width = width
      canvas.height = height
      const pixels = renderGrain(width, height, { stops, field, spread })
      canvas.getContext('2d')?.putImageData(new ImageData(pixels, width, height), 0, 0)
    }

    draw()
    const observer = new ResizeObserver(draw)
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [stops, field, spread])

  return (
    <canvas
      ref={ref}
      aria-hidden
      className={cx('pointer-events-none block [image-rendering:pixelated]', className)}
    />
  )
}

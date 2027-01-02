import { useEffect, useRef, useState } from 'react'
import { dustClock, onTouch, reducedMotion } from '@/design/dust/clock'
import { rgb } from '@/design/palette'
import { engine } from '@/features/audio/engine'
import { usePlayhead } from '@/features/audio/playhead'

/** Coarser than the cloud on a page: this one is read from a music stand. */
const CELL = 1.5
/** Cells. The words below and the chord above are never touched. */
const HEIGHT = 5
/** How much dust lies in each row, from the ground up: where the beat stirs it, and where it has settled again. */
const STIRRED = [0.85, 0.55, 0.36, 0.2, 0.1]
const SETTLED = [1, 0.34, 0.07, 0, 0]
/** Cells behind the beat until it lies still, and how far ahead of it single grains fly. */
const SETTLES = 26
const AHEAD = 9
const LEAVES_MS = 520
/** The page hears about the next bar a moment after the music is there. */
const LATE_MS = 160
/** Part of a beat until the dust is up. */
const RISES = 0.14
/** Grains come and go gently. Between there and not there, this much dust. */
const SOFT = 0.24

/** The same for the same cell, always. */
const hash = (x: number, y: number) => {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return n - Math.floor(n)
}

/**
 * Where the music is in a bar: a thin line of dust that the beat draws along
 * the bottom. It is stirred up where the beat is, settles behind it, and blows
 * away when the bar is over.
 */
export function Trail({ on, beats, className = 'inset-x-2 bottom-[3px]' }: { on: boolean; beats: number; className?: string }) {
  const [shown, setShown] = useState(on)
  if (on && !shown) setShown(true)
  useEffect(() => {
    if (on || !shown) return
    const id = setTimeout(() => setShown(false), reducedMotion() ? 0 : LEAVES_MS)
    return () => clearTimeout(id)
  }, [on, shown])
  return shown ? <Dust on={on} beats={beats} className={className} /> : null
}

function Dust({ on, beats, className }: { on: boolean; beats: number; className: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const head = usePlayhead()
  const props = useRef({ on, beats, left: 0 })
  if (props.current.on && !on) props.current.left = performance.now()
  props.current = { ...props.current, on, beats }

  useEffect(() => {
    const canvas = ref.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    const [r, g, b] = rgb('orange')
    const ink = (b << 16) | (g << 8) | r
    let image: ImageData
    let pixels: Uint32Array
    let into = 0
    let back = 0

    const draw = (time: number, now: number) => {
      const { on, beats, left } = props.current
      const still = reducedMotion()
      const beat = head.beat
      if (on && beat !== null) {
        const next = (beat % beats) / beats
        // Already in the next bar: this one stays full until the page has caught up.
        if (next >= into - 0.25) [into, back] = [next, 0]
        else if (!back) back = now
        else if (now - back > LATE_MS) [into, back] = [next, 0]
      }
      const { width } = image
      const front = (still || back ? 1 : into) * width
      const kick = still || beat === null ? 0 : Math.min(1, (beat % 1) / RISES) * Math.exp(-(beat % 1) * 4)
      const gone = on ? 0 : Math.min(1, (now - left) / LEAVES_MS)
      pixels.fill(0)
      for (let x = 0; x < Math.min(width, front + AHEAD); x++) {
        const behind = front - x
        const lies = still ? 1 : Math.min(1, Math.max(0, behind) / SETTLES)
        // Both ends are loose, like everything here.
        const edge = Math.min(1, (x + 1) / 5, (width - x) / 5)
        for (let y = 0; y < HEIGHT; y++) {
          let much = STIRRED[y]! * (0.55 + 0.45 * kick) * (1 - lies) + SETTLED[y]! * lies
          if (behind < 0) much *= 0.7 * Math.exp(behind / 3)
          // Blown away, the lightest first.
          much *= edge * (1 - gone) ** 1.6
          // Up and down again, so that no grain ever jumps.
          const roll = Math.abs(((hash(x, y) + time * (0.1 + 0.25 * hash(y, x))) % 1) * 2 - 1)
          const there = Math.min(1, Math.max(0, (much * (1 + SOFT) - roll) / SOFT))
          if (there > 0) pixels[(HEIGHT - 1 - y) * width + x] = ink | (Math.round(there * there * (3 - 2 * there) * 255) << 24)
        }
      }
      context.putImageData(image, 0, 0)
    }

    const measure = () => {
      canvas.width = Math.max(1, Math.round(canvas.clientWidth / CELL))
      canvas.height = HEIGHT
      image = new ImageData(canvas.width, HEIGHT)
      pixels = new Uint32Array(image.data.buffer)
      draw(0, performance.now())
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(canvas)
    const leave = dustClock().add({
      draw,
      // In a demonstration that nobody hears, a finger that scrolls goes first.
      live: () => engine.playing || !onTouch() || 'slowly',
    })
    return () => {
      leave()
      observer.disconnect()
    }
  }, [head])

  return <canvas ref={ref} aria-hidden data-trail style={{ height: HEIGHT * CELL }} className={`sc-dust absolute w-[calc(100%-1rem)] ${className}`} />
}

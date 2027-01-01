import { useEffect, useRef } from 'react'
import { PALETTE } from '../palette'
import { cx } from '../primitives'
import { dustClock, reducedMotion } from './clock'

/** Lines on a 24 by 24 grid, such as an instrument. Without any, it stays a cloud. */
export interface Drawing {
  name: string
  paths: readonly string[]
}

const W = 320
const H = 240
const GRAINS = 5200

/** Flat colour codes for the scratch canvas; see `sample`. */
const INK = '#ff0000'
const ORANGE = '#00ff00'

interface Targets {
  x: Float32Array
  y: Float32Array
  ink: Uint8Array
}

function paintDrawing(c: CanvasRenderingContext2D, { paths }: Drawing) {
  if (!paths.length) {
    c.fillStyle = INK
    c.beginPath()
    c.ellipse(W / 2, H / 2, 130, 46, 0, 0, Math.PI * 2)
    c.fill()
    return
  }
  const size = H / 25
  c.setTransform(size, 0, 0, size, W / 2 - 12 * size, H / 2 - 12 * size)
  c.lineWidth = 1.15
  c.lineCap = 'round'
  c.lineJoin = 'round'
  paths.forEach((path, i) => {
    c.strokeStyle = i ? INK : ORANGE
    c.stroke(new Path2D(path))
  })
}

const cache = new Map<string, Targets>()

function sample(figure: Drawing): Targets {
  const known = cache.get(figure.name)
  if (known) return known
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const c = canvas.getContext('2d', { willReadFrequently: true })!
  paintDrawing(c, figure)
  const { data } = c.getImageData(0, 0, W, H)
  const filled: number[] = []
  for (let i = 0; i < W * H; i++) if (data[i * 4 + 3]! > 128) filled.push(i)

  const out = { x: new Float32Array(GRAINS), y: new Float32Array(GRAINS), ink: new Uint8Array(GRAINS) }
  for (let g = 0; g < GRAINS; g++) {
    const at = filled[Math.floor(Math.random() * filled.length)] ?? 0
    // Most grains hold the line; a few hang around it.
    const loose = Math.random() < 0.12 ? 16 : 1.5
    out.x[g] = (at % W) + (Math.random() - 0.5) * loose
    out.y[g] = Math.floor(at / W) + (Math.random() - 0.5) * loose
    out.ink[g] = data[at * 4]! > 128 ? 0 : 1
  }
  cache.set(figure.name, out)
  return out
}

/**
 * One cloud of dust that rearranges itself into whichever drawing it is given.
 * Each is painted once into a scratch canvas and sampled, so adding one means
 * drawing it, not listing points.
 */
export function Figures({ figure, className }: { figure: Drawing; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const current = useRef(figure)
  current.current = figure
  const changed = useRef(0)
  const { name } = figure

  useEffect(() => {
    changed.current = performance.now()
    dustClock().wake()
    if (reducedMotion()) ref.current?.dispatchEvent(new Event('settle'))
  }, [name])

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return

    const x = new Float32Array(GRAINS)
    const y = new Float32Array(GRAINS)
    const pace = new Float32Array(GRAINS)
    for (let g = 0; g < GRAINS; g++) {
      x[g] = Math.random() * W
      y[g] = Math.random() * H
      pace[g] = 0.05 + Math.random() * 0.1
    }
    const inks = [PALETTE.paper, PALETTE.orange]
    let scale = 1

    const draw = (time: number, now: number) => {
      const to = sample(current.current)
      const still = reducedMotion()
      const age = (now - changed.current) / 1000
      // Mid-change the cloud swirls; once it lands it only breathes.
      const stir = still ? 0 : 1.6 * Math.exp(-age * 2.2)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      const ox = (canvas.width / scale - W) / 2
      const oy = (canvas.height / scale - H) / 2
      const size = Math.max(1, Math.round(scale))
      for (let ink = 0; ink < inks.length; ink++) {
        ctx.fillStyle = inks[ink]!
        for (let g = 0; g < GRAINS; g++) {
          if (to.ink[g] !== ink) continue
          const dx = to.x[g]! - x[g]!
          const dy = to.y[g]! - y[g]!
          const k = still ? 1 : pace[g]!
          x[g]! += dx * k - dy * k * stir
          y[g]! += dy * k + dx * k * stir
          const px = x[g]! + Math.sin(time * 1.1 + g) * 0.7
          const py = y[g]! + Math.cos(time * 0.9 + g * 1.7) * 0.7
          ctx.fillRect(Math.round((px + ox) * scale), Math.round((py + oy) * scale), size, size)
        }
      }
    }

    const fit = () => {
      const ratio = Math.min(2, devicePixelRatio || 1) / 1.25
      canvas.width = Math.round(canvas.clientWidth * ratio)
      canvas.height = Math.round(canvas.clientHeight * ratio)
      scale = Math.min(canvas.width / W, canvas.height / H)
      draw(dustClock().time, performance.now())
    }

    // Reduced motion never ticks the clock, so a change is drawn by hand.
    const settle = () => draw(dustClock().time, performance.now())
    canvas.addEventListener('settle', settle)

    let leave: (() => void) | null = null
    const resize = new ResizeObserver(fit)
    const seen = new IntersectionObserver(([entry]) => {
      leave?.()
      leave = entry?.isIntersecting
        ? dustClock().add({ draw, live: () => performance.now() - changed.current < 2500 })
        : null
    })
    resize.observe(canvas)
    seen.observe(canvas)

    return () => {
      canvas.removeEventListener('settle', settle)
      resize.disconnect()
      seen.disconnect()
      leave?.()
    }
  }, [])

  return <canvas ref={ref} aria-hidden className={cx('sc-dust', className)} />
}

import { useEffect, useRef } from 'react'
import { PALETTE } from '../palette'
import { cx } from '../primitives'
import { dustClock, reducedMotion } from './clock'

/**
 * One cloud of dust that rearranges itself into a picture of whichever
 * feature you are reading about. Pictures are painted once into a scratch
 * canvas and sampled, so adding one means drawing it, not listing points.
 */
export type Figure = 'setlist' | 'lyrics' | 'chart' | 'dial' | 'pulse' | 'offline'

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
const BLUE = '#0000ff'
const ORANGE = '#00ff00'
const RED = '#ffff00'

type Painter = (c: CanvasRenderingContext2D) => void

function bar(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  c.beginPath()
  c.roundRect(x, y, w, h, h / 2)
  c.fill()
}

function text(c: CanvasRenderingContext2D, value: string, x: number, y: number, size: number) {
  c.font = `600 ${size}px "Geist Variable", sans-serif`
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillText(value, x, y)
}

function arc(c: CanvasRenderingContext2D, x: number, y: number, r: number, a: number, b: number) {
  c.beginPath()
  c.arc(x, y, r, a, b)
  c.stroke()
}

const PAINT: Record<Figure, Painter> = {
  setlist: (c) => {
    // Three of these are yours.
    const rows = [190, 150, 215, 130, 175, 200, 140]
    const mine: Record<number, string> = { 1: BLUE, 3: RED, 5: ORANGE }
    rows.forEach((w, i) => {
      c.fillStyle = mine[i] ?? INK
      const h = mine[i] ? 17 : 5
      bar(c, 45, 25 + i * 31.5 - h / 2, w, h)
    })
  },
  lyrics: (c) => {
    c.fillStyle = INK
    text(c, 'la la', W / 2, 74, 104)
    c.fillStyle = ORANGE
    text(c, 'laaa', W / 2, 170, 104)
  },
  chart: (c) => {
    c.fillStyle = BLUE
    c.beginPath()
    c.roundRect(162, 26, 74, 88, 16)
    c.fill()
    const chords = ['Am', 'C', 'F', 'G', 'Dm', 'G', 'C', 'E']
    chords.forEach((chord, i) => {
      const x = 48 + (i % 4) * 75
      const y = i < 4 ? 70 : 172
      if (i === 2) {
        // A moat, or the letter drowns in the block behind it.
        c.globalCompositeOperation = 'destination-out'
        c.lineWidth = 12
        c.font = '600 46px "Geist Variable", sans-serif'
        c.textAlign = 'center'
        c.textBaseline = 'middle'
        c.strokeText(chord, x, y)
        c.globalCompositeOperation = 'source-over'
      }
      c.fillStyle = INK
      text(c, chord, x, y, i === 2 ? 46 : 38)
      if (i % 4 < 3 && i !== 1 && i !== 2) bar(c, x + 36, y - 30, 3, 60)
    })
  },
  dial: (c) => {
    c.lineCap = 'round'
    c.lineWidth = 13
    c.strokeStyle = INK
    arc(c, W / 2, 132, 96, Math.PI * 0.8, Math.PI * 2.2)
    c.lineWidth = 24
    c.strokeStyle = RED
    arc(c, W / 2, 132, 96, Math.PI * 1.5, Math.PI * 1.82)
    c.fillStyle = INK
    text(c, '+2', W / 2, 136, 84)
  },
  pulse: (c) => {
    c.fillStyle = ORANGE
    c.beginPath()
    c.arc(W / 2, H / 2, 30, 0, Math.PI * 2)
    c.fill()
    c.lineWidth = 13
    c.strokeStyle = RED
    arc(c, W / 2, H / 2, 58, 0, Math.PI * 2)
    c.lineWidth = 7
    c.strokeStyle = INK
    arc(c, W / 2, H / 2, 84, 0, Math.PI * 2)
    c.lineWidth = 3
    arc(c, W / 2, H / 2, 108, 0, Math.PI * 2)
  },
  offline: (c) => {
    c.lineCap = 'round'
    c.lineWidth = 15
    c.strokeStyle = INK
    for (const r of [52, 92, 132]) arc(c, W / 2, 190, r, Math.PI * 1.25, Math.PI * 1.75)
    c.fillStyle = INK
    c.beginPath()
    c.arc(W / 2, 190, 13, 0, Math.PI * 2)
    c.fill()
    // The cut around the slash keeps it legible once it is all grains.
    c.globalCompositeOperation = 'destination-out'
    c.lineWidth = 40
    line(c)
    c.globalCompositeOperation = 'source-over'
    c.lineWidth = 15
    c.strokeStyle = BLUE
    line(c)
  },
}

function line(c: CanvasRenderingContext2D) {
  c.beginPath()
  c.moveTo(82, 46)
  c.lineTo(238, 206)
  c.stroke()
}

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

const nameOf = (figure: Figure | Drawing): string => (typeof figure === 'string' ? figure : `drawing ${figure.name}`)
const cache = new Map<string, Targets>()

function sample(figure: Figure | Drawing): Targets {
  const known = cache.get(nameOf(figure))
  if (known) return known
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const c = canvas.getContext('2d', { willReadFrequently: true })!
  if (typeof figure === 'string') PAINT[figure](c)
  else paintDrawing(c, figure)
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
    const r = data[at * 4]! > 128
    const gr = data[at * 4 + 1]! > 128
    out.ink[g] = r && gr ? 3 : r ? 0 : gr ? 2 : 1
  }
  cache.set(nameOf(figure), out)
  return out
}

export function Figures({ figure, className }: { figure: Figure | Drawing; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const current = useRef(figure)
  current.current = figure
  const changed = useRef(0)
  const name = nameOf(figure)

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
    const inks = [PALETTE.paper, PALETTE.blue, PALETTE.orange, PALETTE.red]
    let scale = 1

    const draw = (time: number, now: number) => {
      const to = sample(current.current)
      const still = reducedMotion()
      const age = (now - changed.current) / 1000
      // Mid-change the cloud swirls; once it lands it only breathes.
      const stir = still ? 0 : 1.6 * Math.exp(-age * 2.2)
      const beat = current.current === 'pulse' ? Math.exp(-((time * 1.7) % 1) * 4) * 0.09 : 0
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      const ox = (canvas.width / scale - W) / 2
      const oy = (canvas.height / scale - H) / 2
      const size = Math.max(1, Math.round(scale))
      for (let ink = 0; ink < inks.length; ink++) {
        ctx.fillStyle = inks[ink]!
        for (let g = 0; g < GRAINS; g++) {
          if (to.ink[g] !== ink) continue
          const tx = W / 2 + (to.x[g]! - W / 2) * (1 + beat)
          const ty = H / 2 + (to.y[g]! - H / 2) * (1 + beat)
          const dx = tx - x[g]!
          const dy = ty - y[g]!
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
    // The lettering is drawn in Geist, so wait for it before sampling.
    let gone = false
    void document.fonts.load('600 40px "Geist Variable"').finally(() => {
      if (gone) return
      cache.clear()
      changed.current = performance.now()
      resize.observe(canvas)
      seen.observe(canvas)
    })

    return () => {
      gone = true
      canvas.removeEventListener('settle', settle)
      resize.disconnect()
      seen.disconnect()
      leave?.()
    }
  }, [])

  return <canvas ref={ref} aria-hidden className={cx('sc-dust', className)} />
}

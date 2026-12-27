import { useEffect, useLayoutEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { useEffectiveTheme } from '@/features/session/prefs'
import { PALETTE, type Ink } from '../palette'
import { reducedMotion } from './clock'
import { CELL, dust, unit } from './gl'

const VEIL_MS = 460
const PUFF_MS = 520
const PUFF_GRAINS = 26
const PUFF_INKS: Ink[] = ['blue', 'red', 'orange']

interface Grain {
  x: number
  y: number
  vx: number
  vy: number
  born: number
  life: number
  ink: string
}

/**
 * Motion that belongs to the whole screen. A new page (or theme) comes through
 * a veil of dust that clears outwards from where you tapped, and every control
 * you press gives off a small puff. Nothing here takes pointer events, so you
 * can hit "next" again long before the dust is out of the way.
 */
export function Veil() {
  const ref = useRef<HTMLCanvasElement>(null)
  const scene = useRef<Scene | null>(null)
  const theme = useEffectiveTheme()
  const { pathname } = useLocation()
  const shown = useRef({ theme, pathname })

  useEffect(() => {
    const created = new Scene(ref.current!)
    scene.current = created
    return () => created.dispose()
  }, [])

  // Layout effect: the veil has to be up before the new page first paints.
  useLayoutEffect(() => {
    const before = shown.current
    shown.current = { theme, pathname }
    if (before.theme === theme && before.pathname === pathname) return
    scene.current?.clearFrom(before.theme, theme)
  }, [theme, pathname])

  return (
    <canvas
      ref={ref}
      aria-hidden
      className="sc-dust fixed inset-0 z-[60] hidden size-full print:!hidden"
    />
  )
}

class Scene {
  private raf = 0
  private veil: { started: number; page: Ink; theme: 'light' | 'dark'; reach: number } | null = null
  private grains: Grain[] = []
  private touch = { x: 0, y: 0, at: -Infinity }
  private ctx: CanvasRenderingContext2D | null

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')
    window.addEventListener('pointerdown', this.onPress, { passive: true })
  }

  dispose(): void {
    cancelAnimationFrame(this.raf)
    window.removeEventListener('pointerdown', this.onPress)
  }

  private onPress = (event: PointerEvent): void => {
    this.touch = { x: event.clientX, y: event.clientY, at: performance.now() }
    const control = (event.target as Element | null)?.closest('button, a, [role="tab"]')
    if (!control || control.matches('[aria-label="Close"].absolute') || reducedMotion()) return
    const now = performance.now()
    for (let i = 0; i < PUFF_GRAINS; i++) {
      const angle = Math.random() * Math.PI * 2
      const speed = 30 + Math.random() * 130
      this.grains.push({
        x: event.clientX + Math.cos(angle) * 10,
        y: event.clientY + Math.sin(angle) * 10,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 20,
        born: now,
        life: PUFF_MS * (0.5 + Math.random() * 0.5),
        ink: PALETTE[PUFF_INKS[i % PUFF_INKS.length]!],
      })
    }
    this.start()
  }

  clearFrom(page: 'light' | 'dark', theme: 'light' | 'dark'): void {
    if (reducedMotion() || !dust().ready) return
    const now = performance.now()
    // No recent tap means a pedal or the keyboard: open from the middle.
    if (now - this.touch.at > 1500) {
      this.touch = { x: innerWidth / 2, y: innerHeight / 2, at: now }
    }
    const { x, y } = this.touch
    const reach = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))
    this.veil = { started: now, page: page === 'dark' ? 'night' : 'paper', theme, reach }
    this.start()
    this.draw(now)
  }

  private start(): void {
    this.canvas.style.display = 'block'
    this.canvas.width = Math.round(innerWidth / CELL)
    this.canvas.height = Math.round(innerHeight / CELL)
    if (!this.raf) this.raf = requestAnimationFrame(this.frame)
  }

  private frame = (now: number): void => {
    this.draw(now)
    const busy = this.veil !== null || this.grains.length > 0
    this.raf = busy ? requestAnimationFrame(this.frame) : 0
    if (!busy) this.canvas.style.display = 'none'
  }

  private draw(now: number): void {
    const { ctx, canvas } = this
    if (!ctx) return
    ctx.clearRect(0, 0, canvas.width, canvas.height)

    if (this.veil) {
      const { started, page, theme, reach } = this.veil
      const k = Math.max(0, now - started) / VEIL_MS
      if (k >= 1) this.veil = null
      else {
        // Starts already open under the finger, so there is no blank frame.
        const radius = (70 + (reach + 160) * k ** 1.4) / CELL
        dust().draw(ctx, 'veil', theme, {
          uTime: 0,
          uHeat: 0.5,
          uPage: unit(page),
          uVeil: [this.touch.x / CELL, this.touch.y / CELL, radius],
        })
      }
    }

    this.grains = this.grains.filter((g) => now - g.born < g.life)
    for (const g of this.grains) {
      const age = Math.max(0, now - g.born) / 1000
      // Thrown hard, stopped by the air.
      const travelled = (1 - Math.exp(-age * 7)) / 7
      ctx.globalAlpha = 1 - (age * 1000) / g.life
      ctx.fillStyle = g.ink
      ctx.fillRect((g.x + g.vx * travelled) / CELL, (g.y + g.vy * travelled) / CELL, 1, 1)
    }
    ctx.globalAlpha = 1
  }
}

/**
 * The clock all dust runs on. It moves while someone is touching the app and
 * then settles, like real dust would: a phone left on a music stand for two
 * hours should be showing a setlist, not running a GPU.
 */
const SETTLE_AFTER_MS = 5000
const SETTLE_TAU_MS = 900
/** Ambient drift does not need more than this; beats get every frame. */
const AMBIENT_FRAME_MS = 32

export interface Drifter {
  draw: (time: number, now: number) => void
  /** True while this one must keep moving whatever the user is doing. */
  live?: () => boolean
}

export function reducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}

class DustClock {
  private drifters = new Set<Drifter>()
  private raf = 0
  private last = 0
  private lastAmbient = 0
  private touched = 0
  private speed = 0
  /** Dust time, in seconds. Slows to a stop rather than cutting out. */
  time = 40

  constructor() {
    for (const type of ['pointermove', 'pointerdown', 'scroll', 'keydown'] as const) {
      window.addEventListener(type, () => this.wake(), { passive: true })
    }
  }

  add(drifter: Drifter): () => void {
    this.drifters.add(drifter)
    drifter.draw(this.time, performance.now())
    this.wake()
    return () => this.drifters.delete(drifter)
  }

  wake(): void {
    this.touched = performance.now()
    if (this.raf || this.drifters.size === 0) return
    this.last = this.touched
    this.raf = requestAnimationFrame(this.frame)
  }

  private frame = (now: number): void => {
    const dt = Math.min(64, now - this.last)
    this.last = now
    const still = reducedMotion()
    const target = !still && now - this.touched < SETTLE_AFTER_MS ? 1 : 0
    this.speed += (target - this.speed) * (1 - Math.exp(-dt / SETTLE_TAU_MS))
    this.time += (dt / 1000) * this.speed

    const ambient = this.speed > 0.01 && now - this.lastAmbient >= AMBIENT_FRAME_MS
    if (ambient) this.lastAmbient = now
    let live = false
    for (const drifter of this.drifters) {
      const isLive = !still && (drifter.live?.() ?? false)
      live ||= isLive
      if (isLive || ambient) drifter.draw(this.time, now)
    }

    const settled = target === 0 && this.speed <= 0.01
    this.raf = this.drifters.size > 0 && (live || !settled) ? requestAnimationFrame(this.frame) : 0
  }
}

let clock: DustClock | null = null

export function dustClock(): DustClock {
  clock ??= new DustClock()
  return clock
}

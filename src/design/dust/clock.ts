/**
 * The clock all dust runs on. It moves while someone is touching the app and
 * then settles, like real dust would: a phone left on a music stand for two
 * hours should be showing a setlist, not running a GPU.
 */
const SETTLE_AFTER_MS = 5000
const SETTLE_TAU_MS = 900
/** What only drifts while nobody touches anything is drawn so often: every other frame, on most screens. */
const SLOWLY_MS = 30
/**
 * With a graphics card all the dust on a screen takes a millisecond. Without
 * one it can take fifty, and everything else would wait for it. So from here on
 * it is drawn less often, and never takes more than a third of the time.
 */
const CHEAP_MS = 8
const SHARE = 3

export interface Drifter {
  draw: (time: number, now: number) => void
  /** True while this one must keep moving whatever the user is doing. `slowly` if half as often is enough. */
  live?: () => boolean | 'slowly'
}

/** When it was last drawn, and how long that takes. */
interface Drawn {
  at: number
  takes: number
}

export function reducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}

class DustClock {
  private drifters = new Map<Drifter, Drawn>()
  private raf = 0
  private last = 0
  private touched = 0
  private speed = 0
  /** Dust time, in seconds. Slows to a stop rather than cutting out. */
  time = 40

  constructor() {
    // Not `scroll`: next to a live band the page scrolls by itself, for hours.
    for (const type of ['pointermove', 'pointerdown', 'wheel', 'touchmove', 'keydown'] as const) {
      window.addEventListener(type, () => this.wake(), { passive: true })
    }
  }

  add(drifter: Drifter): () => void {
    const own: Drawn = { at: 0, takes: 0 }
    this.drifters.set(drifter, own)
    this.draw(drifter, own, performance.now())
    this.wake()
    return () => this.drifters.delete(drifter)
  }

  wake(): void {
    this.touched = performance.now()
    if (this.raf || this.drifters.size === 0) return
    this.last = this.touched
    this.raf = requestAnimationFrame(this.frame)
  }

  /** Once, for somebody who wants nothing to move: what there is to see has changed. */
  show(): void {
    for (const drifter of this.drifters.keys()) drifter.draw(this.time, performance.now())
  }

  private draw(drifter: Drifter, own: Drawn, now: number): void {
    const from = performance.now()
    drifter.draw(this.time, now)
    const took = performance.now() - from
    // One that had to wait for something else once is not a slow one.
    own.takes = own.at ? own.takes + (took - own.takes) * 0.2 : Math.min(took, CHEAP_MS)
    own.at = now
  }

  private frame = (now: number): void => {
    const dt = Math.min(64, now - this.last)
    this.last = now
    const still = reducedMotion()
    const target = !still && now - this.touched < SETTLE_AFTER_MS ? 1 : 0
    this.speed += (target - this.speed) * (1 - Math.exp(-dt / SETTLE_TAU_MS))
    this.time += (dt / 1000) * this.speed

    // Every frame that the screen can show. It is the grain that is coarse, never the movement.
    const ambient = this.speed > 0.01
    let live = false
    let all = 0
    for (const { takes } of this.drifters.values()) all += takes
    const often = all > CHEAP_MS ? all * SHARE : 0
    for (const [drifter, own] of this.drifters) {
      const isLive = !still && (drifter.live?.() ?? false)
      live ||= isLive !== false
      if (!isLive && !ambient) continue
      const every = isLive === 'slowly' && !ambient ? Math.max(often, SLOWLY_MS) : often
      if (now - own.at >= every) this.draw(drifter, own, now)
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

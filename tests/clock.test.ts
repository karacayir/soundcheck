import { describe, expect, it } from 'vitest'
import { EvenClock } from '../src/features/audio/clock'

describe('the time of the sound, for the eyes', () => {
  const FRAME = 1 / 120
  /** A phone that hands out its sound in pieces of 20 ms. */
  const stepping = (now: number) => Math.floor(now / 0.02) * 0.02

  it('moves on by the same amount in every frame', () => {
    const clock = new EvenClock()
    let before = clock.read(stepping(0), 0)
    for (let i = 1; i < 1200; i++) {
      const time = clock.read(stepping(i * FRAME), i * FRAME)
      expect(time - before).toBeGreaterThan(FRAME * 0.9)
      expect(time - before).toBeLessThan(FRAME * 1.1)
      expect(Math.abs(time - i * FRAME)).toBeLessThan(0.021)
      before = time
    }
  })

  it('stays with a sound that runs a little faster, and follows a break at once', () => {
    const clock = new EvenClock()
    for (let i = 0; i < 1200; i++) expect(Math.abs(clock.read(i * FRAME * 1.001, i * FRAME) - i * FRAME * 1.001)).toBeLessThan(0.002)
    // The phone was locked for a minute, and the sound waited.
    expect(clock.read(10, 70)).toBe(10)
  })
})

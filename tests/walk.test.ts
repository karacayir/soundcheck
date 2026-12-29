import { describe, expect, it } from 'vitest'
import {
  beatAt, beatAtHeight, exactly, glide, heightAt, heightOf, moved, paced, pause, railOf, repeated, row, scrollFor, start, walkAt, type Stretch,
} from '../src/features/score/walk'

const S = 1000

describe('going along with a band', () => {
  it('walks at the tempo of the song, and rests when it is paused', () => {
    let walk = start(walkAt(120), 0)
    expect(beatAt(walk, 10 * S)).toBeCloseTo(20)
    walk = pause(walk, 10 * S)
    expect(beatAt(walk, 60 * S)).toBeCloseTo(20)
    expect(beatAt(start(walk, 60 * S), 61 * S)).toBeCloseTo(22)
  })

  it('goes on from wherever somebody scrolled to, at the same pace', () => {
    const walk = moved(start(walkAt(120), 0), 50, 10 * S)
    expect(beatAt(walk, 11 * S)).toBeCloseTo(52)
    // A scroll is a rough place: the next tap must not take it for a measurement.
    expect(exactly(walk, 100, 30 * S, 4).bpm).toBe(120)
  })

  it('learns from two exact places how fast they really play', () => {
    // 32 bars that should take 64 seconds, played in 60.
    const sure = exactly(start(walkAt(120), 0), 128, 60 * S, 4)
    expect(sure.bpm).toBeCloseTo(128)
    // 8 bars say something, but not everything.
    const some = exactly(start(walkAt(120), 0), 32, 15 * S, 4)
    expect(some.bpm).toBeGreaterThan(121)
    expect(some.bpm).toBeLessThan(124)
    // Then on from there.
    expect(beatAt(sure, 61 * S)).toBeCloseTo(128 + 128 / 60)
  })

  it('does not believe everything', () => {
    // Two bars later, a chorus that was left out, and back to the beginning.
    for (const [beat, at] of [[8, 3], [128, 20], [0, 30]] as const) expect(exactly(start(walkAt(120), 0), beat, at * S, 4).bpm).toBe(120)
    // Never far away from the tempo that was set, however often it is tapped.
    let walk = start(walkAt(120), 0)
    for (let i = 1; i <= 40; i++) walk = exactly(walk, i * 32, i * (32 / 145) * 60 * S, 4)
    expect(walk.bpm).toBe(120)
  })

  it('changes the pace without a jump', () => {
    const walk = paced(start(walkAt(120), 0), 60, 10 * S)
    expect(beatAt(walk, 10 * S)).toBeCloseTo(20)
    expect(beatAt(walk, 11 * S)).toBeCloseTo(21)
  })
})

describe('where that is on the page', () => {
  // Two lines, a gap, and a part of 8 beats that is played twice.
  const page: Stretch[] = [
    { from: 0, to: 4, top: 100, bottom: 140 },
    { from: 4, to: 8, top: 150, bottom: 190 },
    { from: 16, to: 24, top: 300, bottom: 400 },
    { from: 24, to: 32, top: 300, bottom: 400 },
  ]

  it('is where the beat is written, and on the way there in between', () => {
    expect([0, 2, 6, 8, 12, 16, 20, 28, 99].map((beat) => heightOf(page, beat))).toEqual([100, 120, 170, 190, 245, 300, 350, 350, 400])
    expect(heightOf([], 5)).toBe(0)
  })

  it('waits at a part that is played again and again, and moves no more than it has to', () => {
    const [line, free] = [250, 700]
    for (const tall of [100, 460, 660, 900]) {
      // Two rows of two bars, played four times.
      const part = { from: 0, to: 64, top: 1000, bottom: 1000 + tall }
      const steps = repeated(part, 4, [row(0, 8, 1000, 1000 + tall / 2, line), row(8, 16, 1000 + tall / 2, 1000 + tall, line)], line, free)
      let farthest = 0
      for (let beat = 0; beat < 64; beat++) {
        // The chords at the top of the row that is played are on the screen.
        const top = 1000 + (Math.floor((beat % 16) / 8) * tall) / 2 - (heightOf(steps, beat) - line)
        expect(top, `${tall} at ${beat}`).toBeGreaterThanOrEqual(0)
        expect(top + 40, `${tall} at ${beat}`).toBeLessThanOrEqual(free)
        if (beat) farthest = Math.max(farthest, heightOf(steps, beat - 1) - heightOf(steps, beat))
      }
      // Back up again: not at all, or by the part that did not fit.
      expect(farthest, `${tall}`).toBeLessThanOrEqual(Math.max(0, tall - free + 24))
      for (const [i, step] of steps.entries()) expect(step.from).toBe(i ? steps[i - 1]!.to : 0)
      expect(steps.at(-1)!.to).toBe(64)
    }
  })

  it('and back, to the time through that is closest', () => {
    expect(beatAtHeight(page, 120, 0)).toBe(2)
    expect(beatAtHeight(page, 350, 18)).toBe(20)
    expect(beatAtHeight(page, 350, 30)).toBe(28)
    expect(beatAtHeight(page, 0, 30)).toBe(0)
    expect(beatAtHeight(page, 999, 0)).toBe(24)
  })
})

describe('scrolling along', () => {
  const rails = [
    railOf({ first: 160, last: 4000, line: 300, end: 3400 }),
    railOf({ first: 160, last: 1000, line: 300, end: 400 }),
    railOf({ first: 400, last: 4000, line: 300, end: 3400 }),
    railOf({ first: 160, last: 3000, line: 300, end: 2900 }),
  ]

  it('begins to move with the first bar and ends with the last', () => {
    const [long] = rails
    expect(scrollFor(long!, 160)).toBe(0)
    expect(scrollFor(long!, 200)).toBe(20)
    // On the line for most of the song.
    expect(scrollFor(long!, 2000)).toBeCloseTo(1700)
    expect(scrollFor(long!, 4000)).toBe(3400)
    expect(scrollFor(railOf({ first: 160, last: 500, line: 300, end: 0 }), 400)).toBe(0)
  })

  it('knows the way back, and never turns round', () => {
    for (const rail of rails) {
      let before = -1
      for (let height = rail[0]![0]; height <= rail.at(-1)![0]; height += 7) {
        const scroll = scrollFor(rail, height)
        expect(scroll).toBeGreaterThanOrEqual(before)
        if (scroll > before) expect(heightAt(rail, scroll)).toBeCloseTo(height)
        before = scroll
      }
    }
  })

  it('arrives without overshooting, and keeps up', () => {
    let page = { at: 0, speed: 0 }
    for (let i = 0; i < 180; i++) {
      page = glide(page.at, 500, page.speed, 1 / 60)
      expect(page.at).toBeLessThanOrEqual(500.01)
    }
    expect(page.at).toBeCloseTo(500, 0)
    // Behind a target that moves 30 pixels in a second: only a few pixels.
    for (let i = 0; i < 300; i++) page = glide(page.at, 500 + (30 * i) / 60, page.speed, 1 / 60)
    expect(500 + (30 * 299) / 60 - page.at).toBeLessThan(16)
  })
})

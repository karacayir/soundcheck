import { describe, expect, it } from 'vitest'
import { SCORE } from '../src/features/landing/story'
import { runsOf, wholeOf } from '../src/features/score/marks'
import type { Marked } from '../src/features/score/types'

const section = SCORE.sections.find(({ id }) => id === 'verse-1')!
const marked = (bars: number[], lines: number[] = []) => ({ bars: new Set(bars), lines: new Set(lines) }) as unknown as NonNullable<Marked>
const all = section.bars.map((bar) => bar.index)

describe('what is marked as one', () => {
  it('is a section where every bar was changed, and not one where some were', () => {
    expect(wholeOf(section, marked(all))).toEqual({ bars: true, lines: false })
    expect(wholeOf(section, marked(all.slice(1)))).toEqual({ bars: false, lines: false })
    expect(wholeOf(section, marked([], section.lines.map((line) => line.index)))).toEqual({ bars: false, lines: true })
    expect(wholeOf(section, null)).toEqual({ bars: false, lines: false })
  })

  it('is not a section of a single bar: that bar says it already', () => {
    expect(wholeOf({ ...section, bars: section.bars.slice(0, 1) }, marked([0])).bars).toBe(false)
  })
})

describe('bars next to each other', () => {
  it('have one line around them, as far as the row goes', () => {
    expect(runsOf(new Set([0, 1, 3, 4]), 0, 4, null)).toEqual([[0, 1], [3, 3]])
    expect(runsOf(new Set([0, 1, 3, 4]), 4, 4, null)).toEqual([[0, 0]])
    expect(runsOf(new Set(), 0, 4, null)).toEqual([])
  })

  it('leave out what is picked', () => {
    expect(runsOf(new Set([0, 1, 2, 3]), 0, 4, { from: 1, to: 1 })).toEqual([[0, 0], [2, 3]])
    expect(runsOf(new Set([0, 1, 2, 3]), 0, 4, { from: 0, to: 3 })).toEqual([])
  })
})

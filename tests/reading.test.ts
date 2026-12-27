import { describe, expect, it } from 'vitest'
import { itemAtLine } from '../src/lib/reading'

describe('itemAtLine', () => {
  // Items 300px apart; the reading line is at 400.
  const from = (first: number) => [0, 1, 2, 3].map((i) => first + i * 300)

  it('waits until the next item is almost at the line', () => {
    expect(itemAtLine(from(250), 400, 0)).toBe(0) // next one 150px away
    expect(itemAtLine(from(165), 400, 0)).toBe(1) // 65px away
  })

  it('works the same way scrolling back up', () => {
    expect(itemAtLine(from(250), 400, 1)).toBe(1)
    expect(itemAtLine(from(335), 400, 1)).toBe(0)
  })

  it('catches up when the page jumps past several items at once', () => {
    expect(itemAtLine(from(-650), 400, 0)).toBe(3)
    expect(itemAtLine(from(900), 400, 3)).toBe(0)
  })
})

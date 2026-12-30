import { describe, expect, it } from 'vitest'
import type { SetlistEntry } from '../src/content/types'
import { keysOf, moved, stepsTo, type Placed } from '../src/features/setlist/order'

const song = (name: string, segue = false): SetlistEntry => ({ kind: 'song', song: name, lineup: {}, segue })
const names = (setlist: SetlistEntry[]) => setlist.map((entry) => (entry.kind === 'song' ? `${entry.song}${entry.segue ? '>' : ''}` : '-')).join(' ')

describe('moving a song on the setlist', () => {
  it('moves it, and lets go of the next one where two ran into each other', () => {
    const list = [song('a'), song('b', true), song('c'), song('d', true), song('e')]
    expect(names(moved(list, 0, 4).setlist)).toBe('b> c d> e a')
    expect(names(moved(list, 1, 3).setlist)).toBe('a c d b e')
    expect(names(moved(list, 0, 1).setlist)).toBe('b a c d> e')
    expect(moved(list, 0, 1).apart).toEqual([list[1]])
    // Past a pair, not in between.
    expect(names(moved(list, 0, 2).setlist)).toBe('b> c a d> e')
    expect(moved(list, 0, 2).apart).toEqual([])
  })
  it('tells breaks apart by what they are', () => {
    const pause = (title: string, minutes: number): SetlistEntry => ({ kind: 'break', title, minutes })
    expect(keysOf([pause('Break', 15), song('a'), pause('Dinner', 60), pause('Break', 15)])).toEqual(['break Break 15', 'song a', 'break Dinner 60', 'break Break 15 2'])
  })
})

/** Carries the steps out one by one, as the database would, and looks at the list after each. */
function carriedOut(rows: Placed[], id: string, after: string | null): { orders: string[]; steps: number } {
  const steps = stepsTo(rows, id, after)
  let now = rows
  const orders = steps.map((step) => {
    now = now.map((row) => (row.id === step.id ? { ...row, position: step.position } : row))
    expect(new Set(now.map((row) => row.position)).size, 'no two in one place').toBe(now.length)
    return now.toSorted((a, b) => a.position - b.position).map((row) => row.id).join('')
  })
  return { orders, steps: steps.length }
}

describe('storing it', () => {
  const rows = [...'abcdef'].map((id, position) => ({ id, position }))
  it('shows the old order or the new one, whenever somebody looks', () => {
    for (const { id } of rows) {
      for (const after of [null, ...rows.map((row) => row.id).filter((other) => other !== id)]) {
        const { orders } = carriedOut(rows, id, after)
        const others = [...'abcdef'].filter((other) => other !== id)
        others.splice(after === null ? 0 : others.indexOf(after) + 1, 0, id)
        expect(orders.at(-1)).toBe(others.join(''))
        expect(orders.slice(0, -1).every((order) => order === 'abcdef')).toBe(true)
      }
    }
  })
  it('makes room once, and after that writes a single number', () => {
    let now: Placed[] = rows
    const move = (id: string, after: string | null) => {
      const steps = stepsTo(now, id, after)
      now = now.map((row) => ({ ...row, position: steps.findLast((step) => step.id === row.id)?.position ?? row.position })).toSorted((a, b) => a.position - b.position)
      return steps.length
    }
    expect(move('f', 'b')).toBeGreaterThan(1)
    expect(move('a', 'b')).toBe(1)
    expect(move('d', 'b')).toBe(1)
    expect(move('b', 'e')).toBe(1)
    expect(now.map((row) => row.id).join('')).toBe('dafceb')
    expect(now.every((row) => Number.isInteger(row.position) && row.position >= 0)).toBe(true)
  })
})

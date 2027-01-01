import { describe, expect, it } from 'vitest'
import type { SetlistEntry } from '../src/content/types'
import { withTail } from '../src/features/adding/slug'
import { keysOf, moved, stepsTo, withAgain, without, withoutSong, type Placed } from '../src/features/setlist/order'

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

describe('taking a song off, and putting it back', () => {
  const list = [song('a', true), song('b', true), song('c'), song('d', true), song('e')]
  const off = (setlist: SetlistEntry[], ...songs: string[]) => songs.reduce((all, name) => without(all, `song ${name}`).setlist, setlist)
  const back = (setlist: SetlistEntry[], name: string, before = list) => withAgain(setlist, `song ${name}`, before)

  it('lets go of the song before it, and of nothing else', () => {
    expect(names(off(list, 'a'))).toBe('b> c d> e')
    expect(names(off(list, 'b'))).toBe('a c d> e')
    expect(names(off(list, 'c'))).toBe('a> b d> e')
    expect(names(off(list, 'e'))).toBe('a> b> c d')
    expect(without(list, 'song b').apart).toBe(list[0])
    expect(without(list, 'song d').apart).toBeNull()
    expect(names(off(list, 'x'))).toBe(names(list))
    expect(names(off(list, 'a', 'b', 'c', 'd', 'e'))).toBe('')
  })
  it('puts every one of them back exactly as it was', () => {
    for (const { song: name } of list as Array<{ song: string }>) expect(back(off(list, name), name)).toEqual(list)
  })
  it('puts back several, the last one first', () => {
    for (const gone of [['a', 'b', 'c'], ['c', 'b', 'a'], ['b', 'd'], ['e', 'a'], ['a', 'b', 'c', 'd', 'e']]) {
      const steps = [list]
      for (const name of gone) steps.push(off(steps.at(-1)!, name))
      let now = steps.at(-1)!
      for (let i = gone.length - 1; i >= 0; i--) now = back(now, gone[i]!, steps[i])
      expect(now).toEqual(list)
    }
  })
  it('finds its place when others have changed the list meanwhile', () => {
    // What it was behind has moved to the end: it follows, and runs into nothing there.
    expect(names(back([song('a'), song('c'), song('d', true), song('e'), song('b')], 'x', [song('b', true), song('x', true), song('c')]))).toBe('a c d> e b> x')
    // What it was behind is gone as well.
    expect(names(back([song('d', true), song('e')], 'c'))).toBe('c d> e')
    // Something new came in between. Nothing runs into that.
    expect(names(back([song('a'), song('new'), song('c'), song('d', true), song('e')], 'b'))).toBe('a> b new c d> e')
    // Somebody has put it back already.
    expect(names(back(list, 'b'))).toBe(names(list))
  })
  it('takes a deleted song off everywhere on the list', () => {
    expect(names(withoutSong([song('a', true), song('b', true), song('a', true), song('c'), song('b')], 'a'))).toBe('b c b')
    expect(names(withoutSong([song('a')], 'a'))).toBe('')
  })
  it('keeps the breaks where they are', () => {
    const pause: SetlistEntry = { kind: 'break', title: 'Break', minutes: 15 }
    const all = [song('a', true), pause, song('b')]
    expect(names(off(all, 'b'))).toBe('a> -')
    expect(back(off(all, 'a'), 'a', all)).toEqual(all)
    expect(back(off(all, 'b'), 'b', all)).toEqual(all)
  })
  it('leaves an address free that is still an address', () => {
    const address = /^[a-z0-9]+(-[a-z0-9]+)*$/
    for (let length = 45; length < 60; length++) expect(withTail(`${'x'.repeat(length)}-and-more`, '12ab34cd')).toMatch(address)
    expect(withTail('tas', '12ab34cd')).toBe('tas-12ab34cd')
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

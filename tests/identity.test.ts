import { describe, expect, it } from 'vitest'
import { carried } from '@/features/score/identity'

const names = (old: string, now: string) => {
  let next = 0
  return carried([...old].map((_, i) => 'abcdefgh'[i]!), [...old], [...now], () => `new ${next++}`).join(' ')
}

describe('which bar is which', () => {
  it('is still known after one was taken out, or put in', () => {
    expect(names('1234', '134')).toBe('a c d')
    expect(names('1234', '12x34')).toBe('a b new 0 c d')
    expect(names('1234', '')).toBe('')
    expect(names('', '12')).toBe('new 0 new 1')
  })

  it('does not get lost where one became another', () => {
    expect(names('1234', '1x34')).toBe('a b c d')
    expect(names('1234', '9876')).toBe('a b c d')
    // Two became one, in the same place.
    expect(names('1234', '1x4')).toBe('a b d')
    // Everything went up, and one came.
    expect(names('1234', '56789')).toBe('a b c d new 0')
  })
})

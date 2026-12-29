import { describe, expect, it } from 'vitest'
import { partsOfBeat } from '@/features/audio/band'
import { GROOVES } from '@/features/audio/styles'

describe('the parts of a beat', () => {
  it('are two eighths in 4/4', () => {
    expect(partsOfBeat(1, false)).toEqual([
      { at: 0, step: 2, between: false },
      { at: 0.5, step: 3, between: false },
    ])
  })

  it('are three in 6/8, and only the hat plays the middle one', () => {
    const bar = [0, 1].flatMap((beat) => partsOfBeat(beat, true).map((part) => ({ ...part, at: beat + part.at })))
    expect(bar.map((part) => Math.round(part.at * 3))).toEqual([0, 1, 2, 3, 4, 5])
    expect(bar.map((part) => part.between)).toEqual([false, true, false, false, true, false])
    // The backbeat of a slow 6/8: kick on the first beat, snare on the second.
    const hits = (voice: number[]) => bar.filter((part) => !part.between && voice[part.step]).map((part) => part.at)
    expect(hits(GROOVES.rock.kick)).toEqual([0])
    expect(hits(GROOVES.rock.snare)).toEqual([1])
  })
})

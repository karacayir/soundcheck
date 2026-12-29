import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { Song } from '@/content/types'
import { arrange, instrumentsOf, playBar, type PlayedNote } from '@/features/audio/arrange'
import { GROOVES, STYLE_IDS, type Part } from '@/features/audio/grooves'
import { bassKey, harmonyOf, voicingOf } from '@/features/audio/harmony'
import samples from '@/features/audio/samples.json'

const song = (patch: Partial<Song> & { chords?: string; label?: string; repeat?: number } = {}): Song => {
  const { chords = '| Am | F | C | G |', label = 'Verse', repeat = 1, ...rest } = patch
  return {
    id: 'a', title: 'A', key: 'Am', meter: '4/4', tempo: 100, feel: 'straight', style: 'pop', countIn: 1,
    structure: [{ id: 'a', label, chords, repeat }], cues: [], transitions: {}, links: {}, tags: [], ...rest,
  }
}
const bar = (s: Song, index: number, style = s.style as string) => playBar(arrange(s, style, 0, s.tempo ?? 120), index)
const drum = (notes: PlayedNote[], piece: string) =>
  notes.filter((n) => n.part === 'drums' && n.piece === piece).map((n) => Math.round(n.at * 12) / 12)
const of = (notes: PlayedNote[], part: 'bass' | 'guitar' | 'keys') => notes.filter((n) => n.part === part) as Array<Extract<PlayedNote, { key: number }>>

describe('the grooves', () => {
  const parts = STYLE_IDS.flatMap((id) => {
    const g = GROOVES[id]
    return [['quiet', g.quiet, 16], ['loud', g.loud, 16], ['quiet6', g.quiet6, 6], ['loud6', g.loud6, 6]].map(
      ([name, part, bar]) => [`${id} ${name as string}`, part as Part, bar as number] as const,
    )
  })

  it.each(parts)('%s has whole bars, of signs that mean something', (_, part, steps) => {
    const check = (pattern: string, signs: RegExp) => {
      const clean = pattern.replaceAll(' ', '')
      expect(clean).toMatch(signs)
      expect([steps, steps * 2]).toContain(clean.length)
    }
    for (const pattern of Object.values(part.drums)) check(pattern, /^[Xxo-]+$/)
    check(part.bass, /^[13578an.-]+$/)
    check(part.guitar, /^[DUduxm1-6.-]+$/)
    check(part.keys, /^[Dd1-6.-]+$/)
  })

  it.each(STYLE_IDS)('%s has all its recordings', (id) => {
    const groove = GROOVES[id]
    const drums = samples.drums as Record<string, Record<string, unknown>>
    for (const name of instrumentsOf(groove)) {
      expect(existsSync(`public/samples/${name}.mp3`), name).toBe(true)
      expect(name in samples.drums || name in samples.pitched, name).toBe(true)
    }
    const pieces = [groove.quiet, groove.loud, groove.quiet6, groove.loud6].flatMap((part) => Object.keys(part.drums))
    const known = { ...drums['percussion'], ...drums[groove.kit], ride: 1 }
    for (const piece of [...pieces, ...Object.keys(groove.fill), ...Object.keys(groove.fill6)]) expect(Object.keys(known)).toContain(piece)
  })

  it('play every genre on something else', () => {
    const bands = STYLE_IDS.map((id) => {
      const { kit, bass, guitar, keys, quiet, loud } = GROOVES[id]
      return JSON.stringify([kit, bass, guitar, keys, quiet, loud])
    })
    expect(new Set(bands).size).toBe(STYLE_IDS.length)
  })
})

describe('a bar', () => {
  it('has the backbeat on two and four', () => {
    expect(drum(bar(song(), 0, 'rock'), 'snare')).toEqual([1, 3])
    expect(drum(bar(song(), 0, 'rock'), 'kick')[0]).toBe(0)
  })

  it('has it on the second beat in 6/8', () => {
    const notes = bar(song({ meter: '6/8' }), 0, 'rock')
    expect(drum(notes, 'snare')).toEqual([1])
    expect(drum(notes, 'hat')).toHaveLength(6)
  })

  it('leaves out the soft eighths in between when a 6/8 is fast', () => {
    expect(drum(bar(song({ meter: '6/8', tempo: 136 }), 0, 'rock'), 'hat')).toEqual([0, 0.667, 1, 1.667].map((n) => Math.round(n * 12) / 12))
  })

  it('stays inside the bar, in any meter and any genre', () => {
    for (const meter of ['4/4', '3/4', '2/4', '5/4', '7/8', '6/8', '9/8', '12/8']) {
      for (const style of STYLE_IDS) {
        const s = song({ meter, repeat: 2 })
        const { beats } = arrange(s, style, 0, 100)
        for (let i = 0; i < 8; i++) {
          const notes = bar(s, i, style)
          expect(notes.length, `${meter} ${style}`).toBeGreaterThan(0)
          for (const note of notes) {
            expect(note.at).toBeGreaterThanOrEqual(0)
            expect(note.at).toBeLessThan(beats)
            expect(Number.isFinite(note.force)).toBe(true)
          }
        }
      }
    }
  })

  it('is the same every time', () => {
    expect(bar(song(), 2)).toEqual(bar(song(), 2))
  })

  it('has the bass on the root, and on the note after the slash', () => {
    expect(of(bar(song(), 0), 'bass')[0]!.key % 12).toBe(9)
    expect(of(bar(song({ chords: '| D/F# | G |' }), 0), 'bass')[0]!.key % 12).toBe(6)
  })

  it('changes chord inside a bar, also under a chord that is held', () => {
    const keys = of(bar(song({ chords: '| Am F | C | G |' }), 0, 'rock'), 'keys')
    expect([...new Set(keys.map((n) => Math.round(n.at)))]).toEqual([0, 2])
    // The first is let go when the second comes.
    expect(keys[0]!.length).toBeLessThanOrEqual(2)
  })

  it('goes on with the drums alone where there is no chord', () => {
    const notes = bar(song({ chords: '| N.C. | Am |' }), 0)
    expect(notes.every((n) => n.part === 'drums')).toBe(true)
    expect(notes.length).toBeGreaterThan(0)
  })

  it('is silent in a stop', () => {
    expect(bar(song({ label: 'Stop' }), 0)).toEqual([])
  })

  it('fills before the chorus and opens it with a cymbal', () => {
    const s = song({
      structure: [
        { id: 'v', label: 'Verse', chords: '| Am | F | C | G |', repeat: 1 },
        { id: 'c', label: 'Chorus', chords: '| F | G | Am | Am |', repeat: 1 },
      ],
    })
    expect(drum(bar(s, 2, 'rock'), 'high')).toEqual([])
    expect(drum(bar(s, 3, 'rock'), 'high').length).toBeGreaterThan(0)
    expect(drum(bar(s, 4, 'rock'), 'crash')).toEqual([0])
    expect(drum(bar(s, 5, 'rock'), 'crash')).toEqual([])
  })

  it('ends the song together on the one', () => {
    const notes = bar(song(), 3)
    expect(new Set(notes.map((n) => n.part))).toEqual(new Set(['drums', 'bass', 'guitar', 'keys']))
    expect(Math.max(...notes.map((n) => n.at))).toBeLessThan(0.2)
  })

  it('moves with the key', () => {
    const roots = [0, 2].map((offset) => of(playBar(arrange(song(), 'pop', offset, 100), 0), 'bass')[0]!.key)
    expect(roots[1]! - roots[0]!).toBe(2)
  })

  it('swings when the song does', () => {
    const late = drum(bar(song({ feel: 'shuffle' }), 0, 'rock'), 'hat')
    expect(late[1]).toBeCloseTo(0.667, 1)
  })

  it('plays something for a groove this version does not know', () => {
    expect(bar(song(), 0, 'polka')).toEqual(bar(song(), 0, 'pop'))
  })
})

describe('the chords', () => {
  const names = (keys: number[]) => [...new Set(keys.map((key) => key % 12))].sort((a, b) => a - b)

  it('are read with their sevenths and slashes', () => {
    expect(harmonyOf('Am7')).toMatchObject({ root: 9, bass: 9, third: 3, fifth: 7, seventh: 10 })
    expect(harmonyOf('Cmaj7/G')).toMatchObject({ root: 0, bass: 7, third: 4, seventh: 11 })
    expect(harmonyOf('Dsus4')).toMatchObject({ third: 5, seventh: null })
    expect(harmonyOf('N.C.')).toBeNull()
  })

  it('have only their own notes, in every voicing', () => {
    for (const voicing of ['barre', 'power', 'top', 'close', 'wide'] as const) {
      const keys = voicingOf('Am', voicing)
      expect(keys).toEqual([...keys].sort((a, b) => a - b))
      for (const note of names(keys)) expect([9, 0, 4]).toContain(note)
    }
    expect(names(voicingOf('F#m', 'barre'))).toEqual([1, 6, 9])
  })

  it('stay close together from one to the next', () => {
    const middles = ['Am', 'F', 'C', 'G', 'E7', 'Bb', 'F#m'].map((c) => {
      const keys = voicingOf(c, 'close')
      return keys.reduce((a, b) => a + b, 0) / keys.length
    })
    expect(Math.max(...middles) - Math.min(...middles)).toBeLessThan(5)
  })

  it('are led into by the bass', () => {
    expect(bassKey('a', 'A', 'D')! % 12).toBe(1)
    expect(bassKey('n', 'A', 'D')! % 12).toBe(2)
    for (const root of ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']) {
      for (const step of '13578an') {
        const key = bassKey(step, root, 'E')!
        expect(key).toBeGreaterThanOrEqual(28)
        expect(key).toBeLessThanOrEqual(52)
      }
    }
  })
})

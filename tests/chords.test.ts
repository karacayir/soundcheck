import { describe, expect, it } from 'vitest'
import { loadContent } from '../build/load-content.ts'
import { songToChart } from '@/features/music/chart'
import { chordOf, chordParts, chordsInKey, degreeOf, guessKey, noteNames, notesOf, QUALITIES, readChord } from '@/features/music/chords'

describe('what somebody types', () => {
  it.each([
    ['am7', 'Am7'], ['bb', 'Bb'], ['B', 'B'], ['bm', 'Bm'], ['f#m', 'F#m'], ['c-7/g', 'Cm7/G'], ['CM7', 'Cmaj7'], ['c^7', 'Cmaj7'],
    ['Gsus', 'Gsus'], ['dmin7', 'Dm7'], ['bø', 'Bm7b5'], ['c°7', 'Cdim7'], ['E♭', 'Eb'], ['nc', 'N.C.'], ['n.c.', 'N.C.'], ['E7#9', 'E7#9'],
    ['Amaj', 'A'], ['a5', 'A5'], ['Am#5', 'Am#5'], ['C/A', 'C/A'],
  ])('%s is %s', (typed, meant) => expect(readChord(typed)).toBe(meant))

  it.each(['', 'h', 'hello', 'Am7 F', '/', 'break', 'Chorus'])('"%s" is no chord', (typed) => expect(readChord(typed)).toBeNull())

  it('leaves every chord the band has written as it is', () => {
    for (const song of Object.values(loadContent().songs)) {
      for (const section of songToChart(song)) for (const bar of section.bars) for (const chord of bar.chords) expect(readChord(chord), song.id).toBe(chord)
    }
  })

  it('makes a sound with every ending on offer', () => {
    for (const quality of QUALITIES) {
      expect(readChord(`C${quality}`), quality).toBe(`C${quality}`)
      expect(notesOf(`C${quality}`)!.all.size, quality).toBeGreaterThan(1)
    }
  })
})

describe('chords and keys', () => {
  it('takes a chord apart and puts it together', () => {
    expect(chordParts('F#m7/E')).toEqual({ root: 'F#', quality: 'm7', bass: 'E' })
    expect(chordOf('F#', 'm7', 'E')).toBe('F#m7/E')
    expect(chordOf('C', '', 'C')).toBe('C')
    expect(chordParts('N.C.')).toBeNull()
  })

  it('knows what belongs to a key, by the names that key uses', () => {
    expect(chordsInKey('C')).toEqual(['C', 'Dm', 'Em', 'F', 'G', 'Am', 'Bdim'])
    expect(chordsInKey('Dm')).toEqual(['Dm', 'Edim', 'F', 'Gm', 'Am', 'A', 'Bb', 'C'])
    expect(noteNames('F')[10]).toBe('Bb')
    expect(chordsInKey(null)).toEqual([])
  })

  it('says what a chord is in the key', () => {
    expect(['C', 'Am', 'F', 'G7', 'Bdim', 'Bb', 'N.C.'].map((c) => degreeOf(c, 'C'))).toEqual(['I', 'vi', 'IV', 'V', 'vii°', '♭VII', null])
    expect(['Am', 'F', 'G', 'E', 'Dm'].map((c) => degreeOf(c, 'Am'))).toEqual(['i', 'VI', 'VII', 'V', 'iv'])
  })

  it('guesses the key of a song, or keeps quiet', () => {
    expect(guessKey(['C', 'Am', 'F', 'G', 'C'])).toBe('C')
    expect(guessKey(['Am', 'F', 'C', 'G', 'Am'])).toBe('Am')
    expect(guessKey(['Dm', 'Bb', 'C', 'Dm'])).toBe('Dm')
    expect(guessKey(['C'])).toBeNull()
    expect(guessKey(['C', 'F#', 'Bbm', 'E'])).toBeNull()
  })
})

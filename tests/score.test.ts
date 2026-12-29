import { describe, expect, it } from 'vitest'
import type { Song } from '@/content/types'
import { beatOf, isWordy, placeAt, scoreOf, wordsUnder } from '@/features/music/score'
import { joinStanzas, placeStanzas, splitStanzas, timeLines } from '@/features/music/words'

const song = (patch: Partial<Song>): Song => ({
  id: 'a', title: 'A', key: 'Am', meter: '4/4', tempo: 100, feel: 'straight', style: 'pop', countIn: 1,
  structure: [], cues: [], transitions: {}, links: {}, tags: [], ...patch,
})
const at = (sections: string[], headings: Array<string | null>) => placeStanzas(sections, headings).map((p) => p.at)

describe('finding the section a stanza belongs to', () => {
  it('goes by name, in the order they are played', () => {
    expect(at(['Intro', 'Verse 1', 'Pre-chorus', 'Chorus', 'Verse 2', 'Chorus', 'End'], ['Verse 1', 'Pre-Chorus', 'Chorus', 'Verse 2', 'Chorus'])).toEqual([1, 2, 3, 4, 5])
    expect(at(['Chorus (slow)', 'Chorus (fast)'], ['Chorus'])).toEqual([0])
    // A verse without a number is the first one that is left.
    expect(at(['Verse 1', 'Chorus', 'Verse 2'], ['Verse', 'Chorus', 'Verse'])).toEqual([0, 1, 2])
  })
  it('puts a heading that is not on the chart where there is room', () => {
    expect(at(['Verse 1', 'Chorus', 'Hits', 'Verse 2'], ['Verse 1', 'Chorus', 'Hook', 'Verse 2'])).toEqual([0, 1, 2, 3])
    expect(at(['Verse 1', 'Chorus'], ['Verse 1', 'Rap', 'Chorus'])).toEqual([0, 0, 1])
    expect(at(['A', 'B'], [null])).toEqual([0])
    expect(at([], ['Verse'])).toEqual([])
  })
})

describe('when a line is sung', () => {
  const lines = (n: number) => Array.from({ length: n }, () => 'la la la')
  it('gives every line the same whole bars when that fits', () => {
    expect(timeLines(lines(4), [], 32, 4)).toEqual([0, 8, 16, 24])
    expect(timeLines(lines(3), [], 16, 4)).toEqual([0, 4, 8])
    expect(timeLines(lines(6), [], 16, 4)).toEqual([0, 2, 4, 6, 8, 10])
  })
  it('keeps what somebody placed, and spreads out the rest', () => {
    expect(timeLines(lines(4), [null, 6, null, null], 32, 4)).toEqual([0, 6, 14, 22])
    expect(timeLines(lines(2), [-1, null], 16, 4)).toEqual([-1, 7])
  })
  it('never goes back, and survives having no bars at all', () => {
    expect(timeLines(lines(3), [null, 40, null], 16, 4)).toEqual([0, 40, 40])
    expect(timeLines(lines(2), [], 0, 4)).toEqual([0, 0])
  })
})

it('takes words apart and puts them together', () => {
  const body = '[Verse 1]\none\ntwo\n\nthree\n\n[Chorus]\nfour'
  expect(splitStanzas(body)).toHaveLength(2)
  expect(joinStanzas(splitStanzas(body))).toBe(body)
  expect(splitStanzas('no heading')).toEqual([{ heading: null, text: 'no heading' }])
  expect(splitStanzas('')).toEqual([])
})

describe('the score', () => {
  const score = scoreOf(song({
    structure: [
      { id: 'i', label: 'Intro', chords: '| Am | F |', repeat: 1 },
      { id: 'v', label: 'Verse', chords: '| Am | F | C G | % |', repeat: 2 },
    ],
    lyrics: '[Verse]\nfirst line of it\nsecond line of it\nthird line of it\nfourth line of it',
    cues: [{ at: 'v', bar: 2, text: 'Hold' }, { at: 'v', text: 'Quiet' }, { text: 'All' }],
  }), 2)
  const [intro, verse] = score.sections

  it('knows the beat of every bar, line and chord', () => {
    expect([score.bars, verse!.from, verse!.beats]).toEqual([10, 8, 32])
    expect(score.lines.map((l) => [l.from, l.to])).toEqual([[8, 16], [16, 24], [24, 32], [32, 40]])
    expect(verse!.bars[2]!.chords).toEqual([{ symbol: 'D', beat: 0, beats: 2 }, { symbol: 'A', beat: 2, beats: 2 }])
    expect([verse!.bars[3]!.same, verse!.bars[2]!.notes[0]?.text, verse!.notes[0]?.text]).toEqual([true, 'Hold', 'Quiet'])
  })

  it('puts chords over the word they are played on', () => {
    const [line] = score.lines
    expect(line!.words.filter((w) => w.chord).map((w) => [w.text, w.chord!.symbol])).toEqual([['first', 'Bm'], ['of', 'G']])
  })

  it('finds the way between beats and bars', () => {
    expect(placeAt(score, 30)).toMatchObject({ section: { id: 'v' }, pass: 1, bar: 1, beat: 2 })
    expect(placeAt(score, 40)).toBeNull()
    expect(beatOf(score, 'v', 1)).toBe(12)
    // In a section that is being repeated, the same time through.
    expect(beatOf(score, 'v', 1, placeAt(score, 30))).toBe(28)
  })

  it('leaves room where nobody sings', () => {
    expect(intro!.flow).toEqual([{ kind: 'rest', from: 0, to: 8 }])
    expect(verse!.flow.every((item) => item.kind === 'line')).toBe(true)
  })

  it('writes the words of every time through below the same bars', () => {
    const rows = wordsUnder(verse!, score.perBar)
    expect(rows).toHaveLength(1)
    expect(rows[0]!.map((pass) => pass.map((u) => [u.text.split(' ')[0], u.from, u.until]))).toEqual([
      [['first', 0, 2], ['second', 2, 4]],
      [['third', 0, 2], ['fourth', 2, 4]],
    ])
  })

  it('reads a pickup with the bar it leads into, and goes by the clock when words are sung elsewhere', () => {
    const timed = scoreOf(song({
      structure: [{ id: 'a', label: 'Verse', chords: '| Am | F |', repeat: 1 }, { id: 'b', label: 'Hits', chords: '| C | G |', repeat: 1 }],
      lyrics: '[Verse]\none one\ntwo two', timing: { a: [3, 7] },
    }))
    expect(timed.sections.map((s) => s.lines.map((l) => l.text))).toEqual([['one one', 'two two'], []])
    expect(wordsUnder(timed.sections[0]!, 4)[0]![0]!.map((u) => u.from)).toEqual([1, 1])
    const later = scoreOf(song({
      structure: [{ id: 'a', label: 'Verse', chords: '| Am | F |', repeat: 1 }, { id: 'b', label: 'Hits', chords: '| C | G |', repeat: 1 }],
      lyrics: '[Verse]\none one\ntwo two', timing: { a: [0, 8] },
    }))
    expect(later.sections.map((s) => s.lines.map((l) => l.text))).toEqual([['one one'], ['two two']])
  })

  it('shows words without a chart, and a chart without words', () => {
    expect(scoreOf(song({ lyrics: '[Verse]\none\n\n[Chorus]\ntwo' })).sections.map((s) => [s.label, s.lines[0]?.text])).toEqual([['Verse', 'one'], ['Chorus', 'two']])
    expect(scoreOf(song({ structure: [{ id: 'a', label: 'A', bars: 2, repeat: 1 }] })).lines).toEqual([])
    expect(scoreOf(song({})).sections).toEqual([])
  })

  it('believes chords that somebody typed between the words', () => {
    const typed = scoreOf(song({ structure: [{ id: 'a', label: 'A', chords: '| Am |', repeat: 1 }], lyrics: '[A]\nI want your [Am]ugly [F]' }), 2)
    expect(typed.lines[0]!.words.map((w) => w.chord?.symbol)).toEqual([undefined, undefined, undefined, 'Bm'])
    expect(typed.lines[0]!.after.map((c) => c.symbol)).toEqual(['G'])
  })
})

it('gives words more room on a phone when most of the bars are full of them', () => {
  const words = (...texts: string[]) => {
    const score = scoreOf(song({
      structure: [{ id: 'v', label: 'Verse', chords: '| Am | F | C | G |', repeat: 1 }],
      lyrics: `[Verse]\n${texts.join('\n')}`, timing: { v: texts.map((_, i) => i * 4) },
    }))
    return wordsUnder(score.sections[0]!, 4)
  }
  const [full, short] = ['quite a lot of words for one single bar', 'just a few']
  expect(isWordy(words(full, full, full, short))).toBe(true)
  expect(isWordy(words(full, short, short, short))).toBe(false)
  expect(isWordy([])).toBe(false)
})

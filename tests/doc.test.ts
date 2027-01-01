import { describe, expect, it } from 'vitest'
import { loadContent } from '../build/load-content.ts'
import { songFromRow, type SongRow } from '@/content/from-database'
import { chartFromSong } from '@/features/music/chart-doc'
import { ChartDocSchema } from '@/features/music/chart-schema'
import { songToChart } from '@/features/music/chart'
import { scoreOf } from '@/features/music/score'
import {
  addSection, clearBars, copyBars, deleteBars, docFromRow, duplicateSection, insertBars, moveChord, moveSection,
  placeLine, readBars, removeChord, removeSection, renameSection, rowFromDoc, sectionsFromWords, setChord, setKey, setMeter, setNote,
  setRepeat, setWords, songFromDoc, toggleSame, transposeDoc, unfoldSection, wordsOfSection, writeBars, type SongDoc,
} from '@/features/song/doc'
import { mergeDocs } from '@/features/song/merge'

const blank: SongDoc = {
  title: 'A', artist: '', key: 'Am', meter: '4/4', tempo: 100, feel: 'straight', style: 'pop', countIn: 1, seconds: null,
  notes: '', transitionIn: '', transitionOut: '', sections: [], cues: [], timing: {}, lyrics: '',
}
const make = (sections: Array<[string, string, number?]>, patch: Partial<SongDoc> = {}): SongDoc => {
  const doc = { ...blank, ...patch }
  return {
    ...doc,
    sections: sections.map(([label, typed, repeat = 1], i) => {
      const read = readBars(typed, doc.meter)
      if ('problem' in read) throw new Error(read.problem)
      return { id: `s${i}`, label, repeat, bars: read.bars }
    }),
  }
}
const song = (doc: SongDoc) => songFromDoc(doc, { id: 'a', links: {}, tags: [] } as never)
/** `Am C@3` for a chord on the third beat. */
const read = (doc: SongDoc, at = 0) =>
  songToChart(song(doc))[at]!.bars.map((bar) => bar.chords.map((c, i) => c + (bar.at[i] ? `@${bar.at[i]! * scoreOf(song(doc)).perBar + 1}` : '')).join(' '))

describe('a song and its document', () => {
  const songs = Object.values(loadContent().songs)
  it('changes nothing when nothing was changed', () => {
    for (const s of songs) {
      const row = {
        title: s.title, artist: s.artist ?? null, key: s.key ?? null, meter: s.meter, tempo: s.tempo ?? null, feel: s.feel, style: s.style,
        count_in: s.countIn, duration_seconds: 200, notes: s.notes?.trim() ?? null, transition_in: s.transitions.in ?? null,
        transition_out: s.transitions.out ?? null, chart: chartFromSong(s),
      }
      const kept = { ...row, id: 'x', slug: s.id, links: s.links, tags: s.tags } as unknown as SongRow
      const doc = docFromRow(kept, '[Verse]\nWords\n')
      expect(rowFromDoc(doc), s.id).toEqual(row)
      // What is shown while editing is what everybody will read from the database.
      expect(JSON.parse(JSON.stringify(songFromDoc(doc, s)))).toEqual(JSON.parse(JSON.stringify(songFromRow(kept, '[Verse]\nWords\n'))))
    }
  })

  it('lets two people change different things at once', () => {
    const before = make([['Verse', '| Am |']])
    const mine = setChord(before, 's0', 0, 0, 'C')
    expect(mergeDocs(before, mine, { ...before, tempo: 90 })).toMatchObject({ doc: { ...mine, tempo: 90 }, clash: false })
    const both = mergeDocs(before, mine, setChord(before, 's0', 0, 0, 'F'))
    expect(both.clash).toBe(true)
    expect(read(both.doc)).toEqual(['C'])
  })
})

describe('chords', () => {
  const doc = make([['Verse', '| Am | % | C G | F |']])

  it('go on any beat of a bar', () => {
    const three = setChord(doc, 's0', 0, 3, 'E7')
    expect(read(three)).toEqual(['Am E7@4', 'Am E7@4', 'C G@3', 'F'])
    expect(read(setChord(three, 's0', 0, 3, 'E'))[0]).toBe('Am E@4')
    // It still fits the database, and shows as it is.
    expect(ChartDocSchema.safeParse(rowFromDoc(three).chart).success).toBe(true)
    expect(song(three).structure[0]!.exact).toHaveLength(4)
  })

  it('can be written into a bar that repeats the one before, which then stands for itself', () => {
    expect(read(setChord(doc, 's0', 1, 2, 'Dm'))).toEqual(['Am', 'Am Dm@3', 'C G@3', 'F'])
  })

  it('move and copy between bars', () => {
    const from = { section: 's0', bar: 2, beat: 2 }
    expect(read(moveChord(doc, from, { section: 's0', bar: 3, beat: 3 }))).toEqual(['Am', 'Am', 'C', 'F G@4'])
    expect(read(moveChord(doc, from, { section: 's0', bar: 3, beat: 0 }, true))).toEqual(['Am', 'Am', 'C G@3', 'G'])
    expect(read(removeChord(doc, 's0', 2, 0))[2]).toBe('G@3')
  })

  it('can say the same again, and take it back', () => {
    const same = toggleSame(doc, { section: 's0', from: 2, to: 3 })
    expect(read(same)).toEqual(['Am', 'Am', 'Am', 'Am'])
    expect(toggleSame(same, { section: 's0', from: 1, to: 3 }).sections[0]!.bars.every((bar) => !bar.simile)).toBe(true)
    // There is nothing before the first bar to repeat.
    expect(toggleSame(doc, { section: 's0', from: 0, to: 0 }).sections[0]!.bars[0]!.simile).toBeUndefined()
  })

  it('can be typed or pasted, and a section grows to hold them', () => {
    const typed = readBars('| am7 bb/d | nc | % | c-7 |', '4/4')
    expect('bars' in typed && read(writeBars(doc, 's0', 2, typed.bars))).toEqual(['Am', 'Am', 'Am7 Bb/D@3', 'N.C.', 'N.C.', 'Cm7'])
    expect(readBars('| Am | hello |', '4/4')).toEqual({ problem: 'hello' })
  })
})

describe('bars', () => {
  const sung = make([['Verse', '| Am | F | % | G |', 2]], {
    lyrics: '[Verse]\none\ntwo\nthree', timing: { s0: [-1, 12, 17] }, cues: [{ at: 's0', bar: 3, text: 'Stop' }, { text: 'All' }],
  })

  it('take the words and the notes along', () => {
    const more = insertBars(sung, 's0', 2, [{ chords: [] }])
    expect(read(more)).toEqual(['Am', 'F', '', 'F', 'G'])
    expect(more.timing['s0']).toEqual([-1, 16, 21])
    expect(more.cues).toEqual([{ at: 's0', bar: 4, text: 'Stop' }, { text: 'All' }])
  })

  it('leave with their notes, and the words on them are worked out again', () => {
    const less = deleteBars(sung, { section: 's0', from: 1, to: 3 })
    expect(read(less)).toEqual(['Am'])
    expect(less.timing['s0']).toEqual([-1, null, 5])
    expect(less.cues).toEqual([{ text: 'All' }])
    expect(read(deleteBars(sung, { section: 's0', from: 1, to: 1 }))).toEqual(['Am', 'F', 'G'])
  })

  it('make sense wherever they are pasted', () => {
    expect(copyBars(sung, { section: 's0', from: 2, to: 3 }).map((bar) => bar.chords[0]?.symbol)).toEqual(['F', 'G'])
    expect(read(clearBars(sung, { section: 's0', from: 0, to: 1 }))).toEqual(['', '', '', 'G'])
  })

  it('can be written out, so that the last time can be different', () => {
    const out = unfoldSection(sung, 's0')
    expect(read(out)).toHaveLength(8)
    expect(scoreOf(song(out)).lines.map((l) => l.from)).toEqual(scoreOf(song(sung)).lines.map((l) => l.from))
  })

  it('lose the timing of lines that are no longer played', () => {
    expect(setRepeat(sung, 's0', 1).timing['s0']).toEqual([-1, 12, null])
  })
})

describe('sections', () => {
  const doc = make([['Intro', '| Am |'], ['Verse 1', '| Am | F |', 2], ['Chorus', '| C | G |'], ['Verse 2', '| Am | F |', 2]], {
    lyrics: '[Verse 1]\nv one\n\n[Chorus]\nc one\n\n[Verse 2]\nv two',
  })
  const labels = (d: SongDoc) => d.sections.map((s) => s.label)

  it('move with their words', () => {
    const moved = moveSection(doc, 's2', 1)
    expect(labels(moved)).toEqual(['Intro', 'Chorus', 'Verse 1', 'Verse 2'])
    expect(moved.lyrics).toBe('[Chorus]\nc one\n\n[Verse 1]\nv one\n\n[Verse 2]\nv two')
    expect(moveSection(moved, 's2', 2)).toEqual(doc)
  })

  it('start with the chords of the last one like it', () => {
    const { doc: more, id } = addSection(doc, 'Chorus', 's3')
    expect(labels(more).at(-1)).toBe('Chorus')
    expect(read(more, 4)).toEqual(['C', 'G'])
    expect(id).toBe('chorus')
    const verse = addSection(more, 'Verse', null).doc
    expect(labels(verse).at(-1)).toBe('Verse 3')
    expect(read(addSection(doc, 'Bridge', 's0').doc, 1)).toEqual(['', '', '', ''])
    expect(more.lyrics).toBe(doc.lyrics)
  })

  it('are copied and removed with everything on them', () => {
    const noted = setNote({ ...doc, timing: { s2: [2] } }, { at: 's2', bar: 1 }, 'Hold')
    const { doc: two, id } = duplicateSection(noted, 's2')
    expect(labels(two)).toEqual(['Intro', 'Verse 1', 'Chorus', 'Chorus', 'Verse 2'])
    expect([wordsOfSection(two, 's2'), wordsOfSection(two, id)]).toEqual(['c one', 'c one'])
    expect(two.timing[id]).toEqual([2])
    expect(two.cues).toHaveLength(2)
    expect(removeSection(two, id)).toEqual(noted)
  })

  it('keep their words when they get another name', () => {
    const renamed = renameSection(doc, 's2', 'Refrain')
    expect(renamed.lyrics).toContain('[Refrain]\nc one')
    expect(wordsOfSection(renamed, 's2')).toBe('c one')
    // Now there are two of one name, and only the second is sung.
    const two = renameSection(removeSection(renameSection(doc, 's0', 'x'), 's1'), 's0', 'Chorus')
    expect([wordsOfSection(two, 's0'), wordsOfSection(two, 's2')]).toEqual(['', 'c one'])
  })

  it('can be made from the headings of the words, and get theirs as they are added', () => {
    const bare = { ...blank, lyrics: doc.lyrics }
    expect(labels(sectionsFromWords(bare))).toEqual(['Verse 1', 'Chorus', 'Verse 2'])
    // Nothing in it makes a chart, and nobody's text vanishes.
    for (const lyrics of ['', '  \n ', 'e|--0--2--|']) expect(sectionsFromWords({ ...bare, lyrics })).toEqual({ ...bare, lyrics })
    let growing = addSection(bare, 'Verse', null).doc
    growing = addSection(growing, 'Chorus', null).doc
    growing = addSection(growing, 'Verse', null).doc
    expect(growing.lyrics).toBe(doc.lyrics)
    expect(growing.sections.map((s) => wordsOfSection(growing, s.id))).toEqual(['v one', 'c one', 'v two'])
  })
})

describe('words', () => {
  const doc = make([['Verse', '| Am | F | C | G |', 2], ['Chorus', '| C | G |'], ['Chorus', '| C | G |']], {
    lyrics: '[Verse]\none\ntwo\nthree', timing: { s0: [0, 8, 16] },
  })

  it('keep their place when lines come and go around them', () => {
    expect(setWords(doc, 's0', 'one\nand a half\ntwo\nthree').timing['s0']).toEqual([0, null, 8, 16])
    expect(setWords(doc, 's0', 'one\ntoo\nthree').timing['s0']).toEqual([0, 8, 16])
  })

  it('go to the section they were typed in, also when another has the same name', () => {
    const second = setWords(doc, 's2', 'sung later')
    expect([wordsOfSection(second, 's1'), wordsOfSection(second, 's2')]).toEqual(['', 'sung later'])
    expect(wordsOfSection(setWords(second, 's1', 'sung first'), 's1')).toBe('sung first')
    expect(setWords(second, 's2', '')).toMatchObject({ timing: { s0: [0, 8, 16] } })
  })

  it('are placed in order', () => {
    expect(placeLine(doc, 's0', 0, 9).timing['s0']).toEqual([9, null, 16])
    expect(placeLine(doc, 's0', 1, null).timing['s0']).toEqual([0, null, 16])
    expect(placeLine({ ...doc, timing: {} }, 's0', 2, 20).timing['s0']).toEqual([null, null, 20])
  })
})

describe('the whole song', () => {
  const doc = make([['Verse', '| Am E/G# | F |']], { lyrics: '[Verse]\nI [Am]sing' })

  it('goes up with its chords, spelled for the new key', () => {
    const up = transposeDoc(doc, 1)
    expect([up.key, ...read(up)]).toEqual(['Bbm', 'Bbm F/A@3', 'Gb'])
    expect(up.lyrics).toBe('[Verse]\nI [Bbm]sing')
    expect(transposeDoc(up, -1)).toEqual(doc)
  })

  it('gets another key with or without its chords', () => {
    expect(read(setKey(doc, 'Dm', true))).toEqual(['Dm A/C#@3', 'Bb'])
    expect([setKey(doc, 'C', false).key, ...read(setKey(doc, 'C', false))]).toEqual(['C', 'Am E/G#@3', 'F'])
  })

  it('keeps its bars in another time signature', () => {
    expect(read(setMeter(doc, '6/8'))).toEqual(['Am E/G#@2', 'F'])
    expect(setMeter(doc, '6/8').sections[0]!.bars[0]!.chords[1]!.at).toEqual([3, 8])
    const late = setChord(doc, 's0', 1, 3, 'G')
    expect(read(setMeter(late, '3/4'))[1]).toBe('F')
    expect(setMeter(setMeter(doc, '3/4'), '4/4')).toEqual(doc)
  })
})

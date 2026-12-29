import { describe, expect, it } from 'vitest'
import type { Song } from '../src/content/types.ts'
import {
  agreedTempo, chordReport, chordVerdict, coverage, divisionVerdict, fitVerdict, formFromTiming, formProblems, keyInNotes, keyVerdict, leftOutInNotes, lineUp, meterVerdict, parseTimed,
  readByChart, singAlong, tempoVerdict,
  type Measured,
} from '../scripts/song/report.ts'
import { clock } from '../scripts/song/research.ts'
import { labelStanzas } from '../scripts/song/sections.ts'

const heard = (patch: Partial<Measured>): Measured => ({
  name: 'preview.mp3', seconds: 30, bpm: 120, starts: null, heard: [], read: [], ...patch,
})

describe('tempo', () => {
  it('needs two that agree: two previews, or one and the catalogue', () => {
    expect(agreedTempo([{ bpm: 93 }, { bpm: 93.2 }])).toBeCloseTo(93.1)
    expect(agreedTempo([{ bpm: 93 }], 93.1)).toBe(93)
    expect(agreedTempo([{ bpm: 93 }])).toBeNull()
    expect(agreedTempo([{ bpm: 93 }, { bpm: 140 }], 93)).toBeNull()
  })

  it('accepts a catalogue that counts twice as fast', () => {
    expect(agreedTempo([{ bpm: 93 }], 186.2)).toBe(93)
  })

  it('allows for rounding to a whole number, and no more', () => {
    expect(tempoVerdict(87, 87.5)).toBe('right')
    expect(tempoVerdict(84, 93)).toBe('wrong')
    expect(tempoVerdict(undefined, 93)).toBe('wrong')
    expect(tempoVerdict(84, null)).toBe('unsure')
  })
})

describe('meter', () => {
  it('tells three from four, and says when it cannot', () => {
    expect(meterVerdict('4/4', [{ counts: { 3: 7.5, 4: -1 } }])).toEqual({ verdict: 'wrong', heard: 3 })
    expect(meterVerdict('9/8', [{ counts: { 3: 7.5, 4: -1 } }]).verdict).toBe('right')
    expect(meterVerdict('6/8', [{ counts: { 3: -1, 4: 5.3 } }]).verdict).toBe('right')
    expect(meterVerdict('4/4', [{ counts: { 3: 0.2, 4: 1.3 } }]).verdict).toBe('unsure')
    expect(meterVerdict('7/8', [{ counts: { 3: 5, 4: 1 } }]).verdict).toBe('unsure')
    expect(meterVerdict('4/4', []).verdict).toBe('unsure')
  })

  it('hears whether beats divide in two or in three', () => {
    const inThree = [{ divides: { 2: -0.13, 3: 0.05 } }, { divides: { 2: -0.11, 3: 0.07 } }]
    const inTwo = [{ divides: { 2: 0.42, 3: -0.13 } }]
    const verdict = (meter: string, feel: Song['feel'], measured: typeof inTwo) => divisionVerdict({ meter, feel }, measured).verdict
    expect([verdict('6/8', 'straight', inThree), verdict('4/4', 'shuffle', inThree), verdict('4/4', 'straight', inTwo)]).toEqual(['right', 'right', 'right'])
    expect([verdict('4/4', 'straight', inThree), verdict('6/8', 'straight', inTwo)]).toEqual(['wrong', 'wrong'])
    expect(verdict('4/4', 'swing', inTwo)).toBe('unsure')
    expect(verdict('4/4', 'straight', [{ divides: { 2: 0.02, 3: -0.04 } }])).toBe('unsure')
    expect(verdict('4/4', 'straight', [])).toBe('unsure')
  })
})

describe('key', () => {
  const keys = (best: number, lead: number) => Array.from({ length: 12 }, (_, i) => (i === best ? 0.4 + lead : 0.4))
  it('is right when the chart fits best where it is written', () => {
    expect(keyVerdict([heard({ keys: keys(0, 0.3) })])).toEqual({ verdict: 'right', shift: 0 })
  })
  it('says how far off, the short way round', () => {
    expect(keyVerdict([heard({ keys: keys(11, 0.3) })])).toEqual({ verdict: 'wrong', shift: -1 })
  })
  it('does not mistake a key change inside the song for a wrong key', () => {
    const changes = keys(10, 0.1)
    changes[0] = 0.47
    expect(keyVerdict([heard({ keys: changes })]).verdict).toBe('unsure')
  })
  it('does not decide on a narrow lead, or on nothing', () => {
    expect(keyVerdict([heard({ keys: keys(7, 0.01) })]).verdict).toBe('unsure')
    expect(keyVerdict([heard({})]).verdict).toBe('unchecked')
  })
  it('finds the key of the record in the notes, however it is spelled', () => {
    expect(keyInNotes('In Dm on purpose. The record is in C#m.')).toBe('C#m')
    expect(keyInNotes('The record is in Dbm, we are not.')).toBe('C#m')
    expect(keyInNotes('The record is in a box. Marked medium swing.')).toBeNull()
    expect(keyInNotes(undefined)).toBeNull()
  })
  it('finds in the notes how much of the record the band leaves out', () => {
    expect(leftOutInNotes("Starts at Verse 1. The band leaves out the record's first 26 bars, its intro.")).toBe(26)
    expect(leftOutInNotes('The band leaves out the second chorus.')).toBe(0)
    expect(leftOutInNotes(undefined)).toBe(0)
  })
})

describe('chords', () => {
  const song = {
    meter: '4/4',
    structure: [
      { id: 'verse', label: 'Verse', chords: '| Am | F |', repeat: 2 },
      { id: 'chorus', label: 'Chorus', chords: '| C | G |', repeat: 1 },
    ],
  } as unknown as Song
  const chord = (written: string, found: string, ahead: number, sameRoot = false) => ({ written, heard: found, ahead, sameRoot })

  it('forgives a lost third but not another root', () => {
    expect(chordVerdict(chord('C#m', 'C#', 0.4, true), 3)).toBe('right')
    expect(chordVerdict(chord('Em7', 'G', 0.4), 3)).toBe('wrong')
    expect(chordVerdict(chord('Em7', 'G', 0.2), 3)).toBe('unsure')
  })

  it('never calls a chord wrong that it heard only once', () => {
    expect(chordVerdict(chord('Ab', 'Bb', 1.7), 1)).toBe('unsure')
  })

  it('tells right, wrong and never heard apart', () => {
    const bars = [
      { section: 0, bar: 0, times: 3, chords: [chord('Am', 'Am', 0, true)] },
      { section: 0, bar: 1, times: 3, chords: [chord('F', 'Dm', 0.5)] },
    ]
    const [verse, chorus] = chordReport(song, [heard({ bars })])
    expect(verse).toMatchObject({ verdict: 'wrong', heard: 2, bars: 2, problems: [{ bar: 2, written: 'F', heard: 'Dm' }] })
    expect(chorus!.verdict).toBe('unchecked')
  })

  it('says when a section nobody heard is written like one that was', () => {
    const twice = { meter: '4/4', structure: [song.structure[1], song.structure[0], { ...song.structure[1], id: 'chorus-2' }] } as unknown as Song
    const bars = [
      { section: 0, bar: 0, times: 1, chords: [chord('C', 'C', 0, true)] },
      { section: 0, bar: 1, times: 1, chords: [chord('G', 'G', 0, true)] },
    ]
    const [first, verse, second] = chordReport(twice, [heard({ bars })])
    expect(first!.verdict).toBe('right')
    expect(verse).not.toHaveProperty('like')
    expect(second).toMatchObject({ verdict: 'unchecked', like: 'Chorus in bar 1' })
  })

  it('does not call a section right on half of its bars', () => {
    const bars = [{ section: 1, bar: 0, times: 1, chords: [chord('C', 'C', 0, true)] }]
    expect(chordReport(song, [heard({ bars })])[1]!.verdict).toBe('unsure')
  })

  it('does not judge a chart by a preview that is mostly drums and voice', () => {
    expect(fitVerdict([heard({ fit: 0.9, clear: [12, 13] }), heard({ fit: 0.3, clear: [5, 13] })])).toEqual({ verdict: 'right', fit: 0.9 })
    expect(fitVerdict([heard({ fit: 0.3, clear: [5, 13] })]).verdict).toBe('unsure')
    expect(fitVerdict([heard({ fit: 0.3, clear: [13, 13] })]).verdict).toBe('wrong')
    expect(fitVerdict([heard({})]).verdict).toBe('unchecked')
  })

  it('compares the whole chart with the whole recording', () => {
    expect(coverage(song, 60, 120, 4)).toEqual({ chart: 6, recording: 30 })
  })
})

describe('form', () => {
  // 120 bpm: a bar lasts two seconds. Every line comes in a little early, as singers do.
  const at = (bar: number) => {
    const s = (bar - 1) * 2 + 0.6
    return `[${String(Math.floor(s / 60)).padStart(2, '0')}:${(s % 60).toFixed(2).padStart(5, '0')}]`
  }
  const lines: Array<[number, string]> = [
    [5, 'grey boats wait'], [7, 'under the bridge'], [9, 'red kites turn'], [11, 'over the harbour'],
    [13, 'carry me over'], [15, 'carry me home'], [17, ''],
    [21, 'seven small lamps'], [23, 'go out one by one'],
    [25, 'carry me over'], [27, 'carry me home'], [29, ''],
  ]
  const text = 'grey boats wait\nunder the bridge\nred kites turn\nover the harbour\n\ncarry me over\ncarry me home\n\nseven small lamps\ngo out one by one\n\ncarry me over\ncarry me home'

  it('gets whole bars from when each line is sung, instrumental parts included', () => {
    const timed = parseTimed(lines.map(([bar, line]) => `${at(bar)} ${line}`).join('\n'))
    const form = formFromTiming(timed, labelStanzas(text), 64, 120, 4)
    expect(form.map((p) => [p.label, p.bar, p.bars])).toEqual([
      [null, 1, 4], ['Verse 1', 5, 8], ['Chorus', 13, 4], [null, 17, 4],
      ['Verse 2', 21, 4], ['Chorus', 25, 4], [null, 29, 4],
    ])
  })

  it('adds up to the length of the recording', () => {
    const timed = parseTimed(lines.map(([bar, line]) => `${at(bar)} ${line}`).join('\n'))
    const form = formFromTiming(timed, labelStanzas(text), 64, 120, 4)
    expect(form.reduce((sum, p) => sum + p.bars, 0)).toBe(32)
  })

  const timed = parseTimed(lines.map(([bar, line]) => `${at(bar)} ${line}`).join('\n'))
  const chart = (...parts: Array<[string, number]>) =>
    ({
      meter: '4/4',
      structure: parts.map(([label, bars]) => ({ id: label.toLowerCase().replace(' ', '-'), label, chords: '| Am '.repeat(bars) + '|', repeat: 1 })),
    }) as unknown as Song
  const right = chart(['Intro', 4], ['Verse 1', 8], ['Chorus', 4], ['Riff', 4], ['Verse 2', 4], ['Chorus', 4], ['Outro', 4])

  it('puts every line under the section of the chart it is sung in', () => {
    const sung = singAlong(right, timed, labelStanzas(text), 120, 4)
    expect(sung.map((s) => [s.label, s.bar, s.lines.length])).toEqual([
      ['Intro', 1, 0], ['Verse 1', 5, 4], ['Chorus', 13, 2], ['Riff', 17, 0], ['Verse 2', 21, 2], ['Chorus', 25, 2], ['Outro', 29, 0],
    ])
    expect(formProblems(sung)).toEqual([])
  })

  it('notices when a section has the wrong number of bars', () => {
    const wrong = chart(['Intro', 4], ['Verse 1', 8], ['Chorus', 8], ['Verse 2', 4], ['Riff', 4], ['Chorus', 4])
    expect(formProblems(singAlong(wrong, timed, labelStanzas(text), 120, 4))).toEqual(['Chorus in bar 29: nobody sings'])
    const shifted = chart(['Intro', 4], ['Verse 1', 4], ['Chorus', 4], ['Riff', 8], ['Verse 2', 4], ['Chorus', 4], ['Outro', 4])
    expect(formProblems(singAlong(shifted, timed, labelStanzas(text), 120, 4))).toContain('Chorus in bar 25: other words than the chorus in bar 9')
  })

  it('allows for a silence before bar one', () => {
    const later = timed.map((line) => ({ ...line, at: line.at + 1.4 }))
    expect(formProblems(singAlong(right, later, labelStanzas(text), 120, 4))).toEqual([])
  })

  it('follows the words when the timed version breaks its lines elsewhere, or a word was corrected', () => {
    const joined = 'grey boats wait under the bridge\nred kites turn over the harbour\n\ncarry me over carry us home'
    const found = lineUp(timed.slice(0, 6), labelStanzas(joined))
    expect(found.map((l) => [l.stanza, l.line])).toEqual([[0, 0], [0, 0], [0, 1], [0, 1], [1, 2], [1, 2]])
  })

  it('names what it heard by the bars of the chart, and says where it lost the thread', () => {
    const read = [3, 4, 5, null, null, 27, 28].map((row, i) => ({ at: i * 2, chords: `x${i}`, row }))
    expect(readByChart(right, heard({ read }))).toEqual([
      { label: 'Intro', bar: 4, chords: ['x0'] },
      { label: 'Verse 1', bar: 5, chords: ['x1', 'x2'] },
      { label: null, bar: 0, chords: ['x3', 'x4'] },
      { label: 'Chorus', bar: 28, chords: ['x5'] },
      { label: 'Outro', bar: 29, chords: ['x6'] },
    ])
  })

  it('rounds to a whole second before it counts minutes', () => {
    expect([clock(119.6), clock(60.2), clock(185)]).toEqual(['2:00', '1:00', '3:05'])
  })
})

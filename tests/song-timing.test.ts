import { describe, expect, it } from 'vitest'
import type { ChartDoc } from '../src/features/music/chart-schema.ts'
import { songFromText } from '../scripts/song/draft.ts'
import { addTiming, keepTiming, timingFor } from '../scripts/song/timing.ts'

/** 120 a minute, so a bar is two seconds. The record begins a second late. */
const song = {
  ...songFromText('grey-boats', `
title: Grey Boats
tempo: 120
structure:
  - { id: intro, label: Intro, chords: "| Am | G |" }
  - { id: verse, label: Verse, chords: "| Am | F | C | G |" }
  - { id: chorus, label: Chorus, chords: "| F | G | Am | Am |" }
  - { id: verse-2, label: Verse 2, chords: "| Am | F | C | G |" }
`),
  lyrics: '[Verse]\ngrey boats wait at the pier\nnobody rows them home\n\n[Chorus]\nrow row away\ninto the evening light\n\n[Verse 2]\nthe harbour lamps go out',
}
const text = (timed: string) => ({ id: 1, copies: 1, text: '', timed })
const record = text('[00:05.02] Grey boats wait at the pier\n[00:09.00] Nobody rows them home\n[00:12.51] Row, row away\n[00:17.00] Into the evening light\n[00:21.01] The harbour lamps go out')

describe('when the lines of a song are sung', () => {
  it('puts every line on its beat, also one that begins before its section', () => {
    expect(timingFor(song, [record])).toMatchObject({ lines: 5, placed: 5, timing: { verse: [0, 8], chorus: [-1, 8], 'verse-2': [0] } })
  })

  it('takes the text that fits, and says nothing about words that do not', () => {
    const other = text('[00:01.00] Something else altogether\n[00:03.00] That has nothing to do with it')
    expect(timingFor(song, [other, record])?.placed).toBe(5)
    expect(timingFor(song, [other])).toBeNull()
    expect(timingFor({ ...song, tempo: undefined }, [record])).toBeNull()
  })
})

describe('saving timing', () => {
  const chart: ChartDoc = { schema: 1, sections: [{ id: 'verse', label: 'Verse', repeat: 1, bars: [] }], cues: [] }

  it('leaves alone what somebody placed in the app', () => {
    const placed = { ...chart, timing: { verse: [2, null] } }
    expect(addTiming(placed, { verse: [0, 8], chorus: [-1, 8] }).timing).toEqual({ verse: [2, null], chorus: [-1, 8] })
    expect(addTiming(placed, { verse: [0, 8] })).toBe(placed)
  })

  it('is not lost to a draft that does not mention it', () => {
    const saved = { ...chart, timing: { verse: [2, 6], gone: [1] } }
    expect(keepTiming(chart, saved).timing).toEqual({ verse: [2, 6] })
    expect(keepTiming({ ...chart, timing: { verse: [0, 8] } }, saved).timing).toEqual({ verse: [0, 8] })
    expect(keepTiming(chart, undefined)).toBe(chart)
  })
})

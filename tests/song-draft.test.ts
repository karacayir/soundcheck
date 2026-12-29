import { describe, expect, it } from 'vitest'
import { songFromRow, type SongRow } from '../src/content/from-database.ts'
import { columnsFromSong } from '../scripts/song/columns.ts'
import { songFromText, songText, startSong } from '../scripts/song/draft.ts'

const part = (label: string | null, bar: number, bars: number) => ({ label, from: 0, to: 0, bar, bars })
const song = { id: 'grey-boats', title: 'Grey "Boats"', artist: 'Kağıt: Gemi', meter: '4/4' }

describe('the draft of a new song', () => {
  it('has every section, counted and named apart', () => {
    const form = [part(null, 1, 4), part('Verse 1', 5, 8), part('Chorus', 13, 8), part(null, 21, 4), part('Chorus', 25, 8), part(null, 33, 6)]
    const made = startSong(song, 185, 119.7, form)
    expect(made).toMatchObject({ title: 'Grey "Boats"', artist: 'Kağıt: Gemi', tempo: 120, duration: '3:05' })
    expect(made.structure.map((s) => [s.id, s.label, s.bars])).toEqual([
      ['intro', 'Intro', 4], ['verse-1', 'Verse 1', 8], ['chorus', 'Chorus', 8], ['interlude', 'Interlude', 4], ['chorus-2', 'Chorus', 8], ['outro', 'Outro', 6],
    ])
  })

  it('never fills in chords or a key, because nobody has heard them yet', () => {
    const made = startSong(song, 185, undefined, [part('Verse 1', 1, 8)])
    expect(made.key).toBeUndefined()
    expect(made.tempo).toBeUndefined()
    expect(made.structure[0]!.chords).toBeUndefined()
  })
})

describe('a draft', () => {
  const full = songFromText('grey-boats', `
title: Grey Boats
key: F#m
meter: 6/8
feel: swing
duration: 3:05
notes: |
  Two lines,

  and one of them is "quoted": yes.
structure:
  - { id: intro, label: "Intro — on G#", bars: 5, cue: "Free time" }
  - { id: verse, label: Verse, chords: "| F#m | % | N.C. | Bm7 C#7/G# |", repeat: 2 }
cues:
  - { at: intro, text: "- START" }
transitions: { in: "No gap" }
`)

  it('says the same after it was written, read, saved and fetched again', () => {
    expect(songFromText('grey-boats', songText(full))).toEqual(full)
    const row = { slug: 'grey-boats', ...columnsFromSong(full) } as unknown as SongRow
    expect(songFromText('grey-boats', songText(songFromRow(row)))).toEqual(full)
  })

  it('does not hold the words, which are kept apart', () => {
    expect(songText({ ...full, lyrics: 'grey boats wait' })).not.toContain('grey boats wait')
  })

  it('is refused with the place of the mistake', () => {
    expect(() => songFromText('grey-boats', 'title: Grey Boats\nstructure: [{ id: a, label: A, repeat: 0 }]')).toThrow(/grey-boats[^]*structure\[0\]\.repeat/)
  })
})

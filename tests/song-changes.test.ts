import { describe, expect, it } from 'vitest'
import type { SongRow } from '../src/content/from-database.ts'
import type { Song } from '../src/content/types.ts'
import { fateOf, songChanges, wordChanges } from '../scripts/song/changes.ts'
import { columnsFromSong } from '../scripts/song/columns.ts'
import { songFromText } from '../scripts/song/draft.ts'

const song = songFromText('grey-boats', `
title: Grey Boats
artist: Nobody
key: Am
tempo: 84
structure:
  - { id: intro, label: Intro, chords: "| Am | G |" }
  - { id: verse, label: Verse, chords: "| Am | F | C | G |", repeat: 2 }
  - { id: outro, label: Outro, bars: 4 }
`)
const saved = { ...columnsFromSong(song), version: 1 } as unknown as SongRow
const withSong = (patch: Partial<Song>) => songChanges(saved, columnsFromSong({ ...song, ...patch }))

describe('what saving would change about a song', () => {
  it('says nothing when it is all the same', () => {
    expect(withSong({})).toEqual([])
  })

  it('names what changed, from what to what', () => {
    expect(withSong({ tempo: 93 })).toEqual(['tempo: 84 → 93'])
  })

  it('shows a section before and after, and one that is new or gone', () => {
    const [intro, verse] = song.structure
    expect(withSong({ structure: [{ ...intro!, chords: '| Am | E |' }, verse!, { id: 'tag', label: 'Tag', chords: '| E |', repeat: 2 }] })).toEqual([
      'chart  Intro: | Am | G |  →  Intro: | Am | E |',
      'chart  + Tag: | E | ×2',
      'chart  − Outro: 4 bars',
    ])
  })

  it('notices sections that only changed places', () => {
    expect(withSong({ structure: [...song.structure].reverse() })).toEqual(['chart  sections in another order'])
  })

  it('notices a note on one bar, and lines that were given their beat', () => {
    expect(withSong({ cues: [{ at: 'verse', bar: 2, text: 'Hold' }], timing: { verse: [-1, 4] } })).toEqual([
      'cues  1 added, 0 taken out',
      'timing  2 lines have their beat, 0 had',
    ])
  })

  it('lists everything for a new song', () => {
    expect(songChanges(undefined, columnsFromSong(song))).toContain('title: Grey Boats')
  })
})

describe('what saving would change about the words', () => {
  it('counts lines, never prints them', () => {
    expect(wordChanges('grey boats wait', '[Verse 1]\ngrey boats wait\nunder the bridge')).toEqual(['words  1 lines → 2: 1 new, 0 gone'])
    expect(wordChanges('[Chorus]\ngrey boats wait', '[Verse]\ngrey boats wait')).toEqual([
      'words  1 lines → 1: the same lines, with other headings, gaps or order',
    ])
    expect(wordChanges(undefined, 'grey boats wait')).toEqual(['words  1 lines'])
    expect(wordChanges('grey boats wait\n', 'grey boats wait')).toEqual([])
  })
})

describe('whose version stays', () => {
  it('saves over what this computer knows, never over what somebody typed since', () => {
    expect(fateOf(['tempo: 84 → 93'], 1, 1, false)).toBe('save')
    expect(fateOf(['tempo: 84 → 93'], 2, 1, false)).toBe('theirs')
    expect(fateOf(['tempo: 84 → 93'], 2, 1, true)).toBe('save')
  })

  it('has nothing to decide when there is no difference, or nothing there yet', () => {
    expect(fateOf([], 5, 1, false)).toBe('same')
    expect(fateOf(['title: Grey Boats'], undefined, 0, false)).toBe('save')
  })
})

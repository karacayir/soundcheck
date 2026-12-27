import { describe, expect, it } from 'vitest'
import { loadContent } from '../build/load-content.ts'
import { datasetFromRows, type Row, type Rows } from '@/content/from-database'
import { chartFromSong } from '@/features/music/chart-doc'
import { draftFromRow, newSection, problemWith, rowFromDraft } from '@/features/song/edit'
import { backendFor } from '@/lib/backend'

const song = loadContent().songs['bad-romance']!
const row: Row = {
  id: 'song-1',
  title: song.title,
  artist: song.artist,
  key: song.key,
  meter: song.meter,
  tempo: song.tempo,
  feel: song.feel,
  style: song.style,
  duration_seconds: 294,
  notes: song.notes,
  transition_in: song.transitions.in,
  transition_out: null,
  chart: chartFromSong(song),
}

describe('editing a song', () => {
  it('changes nothing when nothing was changed', () => {
    const { id: _id, ...fields } = row
    // Trailing newlines in notes are the one thing a form tidies away.
    expect(rowFromDraft(draftFromRow(row, ''), row)).toEqual({ ...fields, notes: row.notes.trim() })
  })

  it('writes new chords as bars', () => {
    const draft = draftFromRow(row, '')
    draft.meter = '7/8'
    draft.sections = [{ ...draft.sections[0]!, chords: '| Dm | G C |' }]
    const { chart } = rowFromDraft(draft, row)
    expect(chart.sections[0].bars[1].chords).toEqual([
      { at: [0, 1], symbol: 'G' },
      { at: [7, 16], symbol: 'C' },
    ])
    // The cue that pointed at a removed section is kept for the whole song.
    expect(chart.cues).toHaveLength(song.cues.length)
    expect(chart.cues.every((c: { at?: string }) => !c.at || c.at === 'intro')).toBe(true)
  })

  it('leaves bars it cannot show exactly as they were', () => {
    const bars = [{ meter: '7/8', chords: [{ at: [1, 8], symbol: 'C' }] }]
    const odd = { ...row, chart: { schema: 1, cues: [], sections: [{ id: 'a', label: 'A', repeat: 1, bars }] } }
    const draft = draftFromRow(odd, '')
    expect(draft.sections[0]!.chords).toBeNull()
    draft.title = 'Renamed'
    expect(rowFromDraft(draft, odd).chart.sections[0].bars).toEqual(bars)
  })

  it('explains what is wrong before saving', () => {
    const good = draftFromRow(row, '')
    expect(problemWith(good)).toBeNull()
    expect(problemWith({ ...good, title: ' ' })).toMatch(/title/)
    expect(problemWith({ ...good, meter: '4' })).toMatch(/4\/4/)
    expect(problemWith({ ...good, tempo: '12.5' })).toMatch(/Tempo/)
    expect(problemWith({ ...good, duration: '3:75' })).toMatch(/3:45/)
    expect(problemWith({ ...good, sections: [newSection([])] })).toMatch(/name/)
  })
})

describe('reading the database', () => {
  it('skips setlist entries whose song was archived', () => {
    const of = { band_id: 'b' }
    const base = { ...row, ...of, links: {}, tags: [] }
    const rows: Rows = {
      bands: [{ id: 'b', slug: 'x', name: 'X' }],
      band_roles: [],
      band_members: [],
      member_roles: [],
      song_lyrics: [],
      member_profiles: [],
      setlist_lineup: [],
      events: [{ ...of, id: 'e', slug: 'gig', title: 'Gig', setlist_id: 'l' }],
      songs: [
        { ...base, id: 's1', slug: 'one' },
        { ...base, id: 's2', slug: 'two', archived_at: '2026-01-01' },
      ],
      setlist_items: ['s1', 's2'].map((song_id, position) => ({
        ...of, id: song_id, setlist_id: 'l', position, kind: 'song', song_id, segue: false,
      })),
    }
    const dataset = datasetFromRows(rows, 'x')!
    expect(dataset.concerts[0]!.setlist.map((e) => e.kind === 'song' && e.song)).toEqual(['one'])
    expect(datasetFromRows(rows, 'other')).toBeNull()
  })
})

describe('which database', () => {
  it('uses production only on the live site', () => {
    const live = backendFor('soundcheck-live.pages.dev').url
    for (const host of ['localhost', 'dev.soundcheck-live.pages.dev', 'a1b2c3.soundcheck-live.pages.dev']) {
      expect(backendFor(host).url, host).not.toBe(live)
    }
  })
})

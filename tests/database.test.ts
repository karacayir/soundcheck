import { describe, expect, it } from 'vitest'
import { loadContent } from '../build/load-content.ts'
import { datasetFromRows, type SongRow, type Rows } from '@/content/from-database'
import { chartFromSong } from '@/features/music/chart-doc'
import { backendFor } from '@/lib/backend'

const song = loadContent().songs['bad-romance']!
const edited = {
  title: song.title,
  artist: song.artist,
  key: song.key,
  meter: song.meter,
  tempo: song.tempo,
  feel: song.feel,
  style: song.style,
  count_in: song.countIn,
  duration_seconds: 294,
  notes: song.notes,
  transition_in: song.transitions.in,
  transition_out: null,
  chart: chartFromSong(song),
}
const row = {
  ...edited,
  id: 'song-1',
  band_id: 'b',
  slug: 'bad-romance',
  links: {},
  tags: [],
  version: 1,
  archived_at: null,
  created_at: '2026-01-01',
  updated_at: '2026-01-01',
} as unknown as SongRow

describe('reading the database', () => {
  it('skips setlist entries whose song was archived', () => {
    const of = { band_id: 'b' }
    const rows = {
      bands: [{ id: 'b', slug: 'x', name: 'X' }],
      band_roles: [],
      band_members: [],
      member_roles: [],
      song_lyrics: [],
      setlist_lineup: [],
      events: [{ ...of, id: 'e', slug: 'gig', title: 'Gig', setlist_id: 'l', number: 1234567 }],
      setlists: [{ ...of, id: 'l', number: 2345678 }, { ...of, id: 'other', number: 3456789 }],
      songs: [
        { ...row, id: 's1', slug: 'one', number: 4567890 },
        { ...row, id: 's2', slug: 'two', archived_at: '2026-01-01' },
      ],
      setlist_items: ['s1', 's2'].map((song_id, position) => ({
        ...of, id: song_id, setlist_id: 'l', position, kind: 'song', song_id, segue: false,
      })),
    } as Partial<Record<keyof Rows, object[]>> as Rows
    const dataset = datasetFromRows(rows, 'x')!
    expect(dataset.concerts[0]!.setlist.map((e) => e.kind === 'song' && e.song)).toEqual(['one'])
    // What they are shared by.
    expect(dataset.concerts[0]).toMatchObject({ number: 1234567, setlistNumber: 2345678 })
    expect(dataset.songs['one']!.number).toBe(4567890)
    expect(datasetFromRows(rows, 'other')).toBeNull()
  })
})

describe('which database', () => {
  it('uses production only on the live site', () => {
    const live = backendFor('soundcheck-live.pages.dev').url
    for (const host of ['localhost', 'my-codespace-5173.app.github.dev', 'dev.soundcheck-live.pages.dev', 'a1b2c3.soundcheck-live.pages.dev']) {
      expect(backendFor(host).url, host).not.toBe(live)
    }
  })
})

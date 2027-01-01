import { describe, expect, it } from 'vitest'
import { loadContent } from '../build/load-content.ts'
import { forGuests } from '@/content'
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

  it('lets go of a song that ran straight into one that was archived, and tells whose setlist it is', () => {
    const of = { band_id: 'b' }
    const rows = (visible: object[]) =>
      ({
        bands: [{ id: 'b', slug: 'x', name: 'X' }], band_roles: [], band_members: [], member_roles: [], song_lyrics: [], setlist_lineup: [],
        events: [{ ...of, id: 'e', slug: 'gig', title: 'Gig', setlist_id: 'l', number: 1 }, { ...of, id: 'f', slug: 'later', title: 'Later', setlist_id: null, number: 2 }],
        setlists: visible,
        songs: [{ ...row, id: 's1', slug: 'one' }, { ...row, id: 's2', slug: 'two', archived_at: '2026-01-01' }, { ...row, id: 's3', slug: 'three' }, { ...row, id: 's4', slug: 'four' }],
        setlist_items: ['s1', 's2', 's3', 's4'].map((song_id, position) => ({ ...of, id: song_id, setlist_id: 'l', position, kind: 'song', song_id, segue: position < 3 })),
      }) as Partial<Record<keyof Rows, object[]>> as Rows
    const [gig, later] = datasetFromRows(rows([{ ...of, id: 'l', number: 3, visibility: 'public' }]), 'x')!.concerts
    expect(gig!.setlist.map((e) => e.kind === 'song' && `${e.song} ${e.segue}`)).toEqual(['one false', 'three true', 'four false'])
    for (const concert of [gig!, later!]) expect([concert.setlistPrivate, concert.setlistHidden]).toEqual([undefined, undefined])

    const mine = datasetFromRows(rows([{ ...of, id: 'l', number: 3, visibility: 'private' }]), 'x')!
    expect(mine.concerts[0]).toMatchObject({ setlistPrivate: true, setlistNumber: 3 })
    // What the database gives to a guest: the event, and nothing of its setlist.
    const theirs = datasetFromRows({ ...rows([]), setlist_items: [] }, 'x')!
    expect(theirs.concerts[0]).toMatchObject({ setlistHidden: true, setlist: [] })
    expect(theirs.concerts[0]).not.toHaveProperty('setlistNumber')
    expect(theirs.concerts[1]!.setlistHidden).toBeUndefined()
    // And what stays on a device after somebody has signed out is the same.
    expect(forGuests(mine).concerts[0]).toEqual(theirs.concerts[0])
    expect(forGuests(theirs)).toBe(theirs)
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

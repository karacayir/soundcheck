import { songPartsFromChart } from '../features/music/chart-doc.ts'
import type { ChartDoc } from '../features/music/chart-schema.ts'
import type { Tables } from '../lib/database.types.ts'
import type { Concert, Dataset, SetlistEntry, Song } from './types.ts'

/** Every table the app reads, one `select *` each. Row level security decides what comes back. */
export const TABLES = [
  'bands',
  'band_roles',
  'band_members',
  'member_roles',
  'songs',
  'song_lyrics',
  'member_profiles',
  'events',
  'setlist_items',
  'setlist_lineup',
] as const

type Table = (typeof TABLES)[number]

/** For the band only. A signed-out visitor is refused, so do not ask. */
export const PRIVATE: readonly Table[] = ['song_lyrics', 'member_profiles']

export type Rows = { [T in Table]: Tables<T>[] }
export type SongRow = Tables<'songs'>

/** Database nulls become the missing fields the rest of the app expects. */
function compact<T>(row: object): T {
  return Object.fromEntries(
    Object.entries(row).filter(([, value]) => value !== null && value !== undefined && value !== ''),
  ) as T
}

export function clock(seconds: number | null): string | null {
  if (seconds === null) return null
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

export function songFromRow(row: SongRow, lyrics?: string): Song {
  return compact<Song>({
    id: row.slug,
    title: row.title,
    artist: row.artist,
    key: row.key,
    meter: row.meter,
    tempo: row.tempo,
    feel: row.feel,
    style: row.style,
    duration: clock(row.duration_seconds),
    notes: row.notes,
    transitions: compact({ in: row.transition_in, out: row.transition_out }),
    links: row.links,
    tags: row.tags,
    lyrics,
    ...songPartsFromChart(row.chart as unknown as ChartDoc, row.meter),
  })
}

/** Rebuilds the app's dataset from database rows. Null when the band is not there. */
export function datasetFromRows(rows: Rows, bandSlug: string): Dataset | null {
  const band = rows.bands.find((b) => b.slug === bandSlug)
  if (!band) return null

  const mine = <T extends { band_id: string }>(list: T[]) => list.filter((row) => row.band_id === band.id)
  const ordered = <T extends { band_id: string; position: number }>(list: T[]) =>
    mine(list).sort((a, b) => a.position - b.position)
  type Named = { id: string; slug: string }
  const slugs = (list: Named[]) => new Map(list.map((r) => [r.id, r.slug]))
  const ids = (list: Named[]) => Object.fromEntries(list.map((r) => [r.slug, r.id]))

  const roles = ordered(rows.band_roles)
  const members = ordered(rows.band_members)
  const memberRoles = ordered(rows.member_roles)
  const items = ordered(rows.setlist_items)
  const lineup = ordered(rows.setlist_lineup)
  const events = mine(rows.events)
    .filter((e) => !e.archived_at)
    // Dated shows first, soonest at the top; undated ones after.
    .sort((a, b) => (a.held_on ?? '9999').localeCompare(b.held_on ?? '9999') || a.slug.localeCompare(b.slug))
  const songs = mine(rows.songs).filter((s) => !s.archived_at)
  const lyrics = new Map(mine(rows.song_lyrics).map((l) => [l.song_id, l.body]))

  const roleSlug = slugs(roles)
  const memberSlug = slugs(members)
  const songSlug = slugs(songs)

  const entry = (item: Tables<'setlist_items'>): SetlistEntry | null => {
    if (item.kind === 'break') {
      return compact({ kind: 'break', title: item.break_title, minutes: item.break_minutes })
    }
    const song = item.song_id && songSlug.get(item.song_id)
    // Archived since it was put on the list.
    if (!song) return null
    const people: Record<string, string[]> = {}
    for (const place of lineup) {
      if (place.item_id !== item.id) continue
      const role = roleSlug.get(place.role_id)
      const member = memberSlug.get(place.member_id)
      if (role && member) (people[role] ??= []).push(member)
    }
    return compact({ kind: 'song', song, lineup: people, notes: item.notes, segue: item.segue })
  }

  return {
    band: compact({
      slug: band.slug,
      name: band.name,
      tagline: band.tagline,
      roles: roles.map((r) => ({ id: r.slug, label: r.label, slots: r.slots, view: r.view })),
      members: members.map((m) => ({
        id: m.slug,
        name: m.name,
        roles: memberRoles
          .filter((r) => r.member_id === m.id)
          .map((r) => roleSlug.get(r.role_id))
          .filter((slug) => slug !== undefined),
      })),
    }),
    songs: Object.fromEntries(songs.map((s) => [s.slug, songFromRow(s, lyrics.get(s.id))])),
    concerts: events.map((e) =>
      compact<Concert>({
        slug: e.slug,
        title: e.title,
        date: e.held_on,
        startsAt: e.starts_at?.slice(0, 5),
        venue: e.venue,
        doors: e.doors,
        notes: e.notes,
        rsvpOpen: e.rsvp_open || null,
        setlist: items
          .filter((i) => i.setlist_id === e.setlist_id)
          .map(entry)
          .filter((i) => i !== null),
      }),
    ),
    todos: [],
    names: Object.fromEntries(
      mine(rows.member_profiles).flatMap((p) => {
        const slug = memberSlug.get(p.member_id)
        return slug ? [[slug, { first: p.first_name, last: p.last_name ?? '' }]] : []
      }),
    ),
    remote: { bandId: band.id, members: ids(members), events: ids(events), songs: ids(songs) },
  }
}

import bundled from 'virtual:soundcheck-content'
import { createStore, safeStorage, useStore } from '@/lib/store'
import type { Concert, Dataset, Member, Role, SetlistItem, Song } from './types'

/**
 * What the band plays, from three places in order of preference:
 *
 *   1. the database, fetched in the background (see `sync.ts`)
 *   2. the copy this device kept from last time
 *   3. the copy bundled into the app, for the very first visit
 *
 * Screens never wait for the network: 2 or 3 is on screen immediately and 1
 * replaces it when it arrives. That is what makes a venue without wifi work.
 */

const KEY = 'soundcheck:content:v1'

export interface Content extends Dataset {
  roleById: Map<string, Role>
  memberById: Map<string, Member>
  getConcert: (slug: string | undefined) => Concert | undefined
  fullName: (id: string) => string
  /** For where several people share a line. With the last name if two share the first. */
  firstName: (id: string) => string
  /**
   * The setlist with song numbers attached. Breaks do not consume a number —
   * "song 16" should mean the 16th thing you play, not the 17th row.
   */
  setlistItems: (concert: Concert) => SetlistItem[]
}

function build(dataset: Dataset): Content {
  const memberById = new Map(dataset.band.members.map((m) => [m.id, m]))
  const fullName = (id: string) => {
    const member = memberById.get(id)
    return member ? [member.first, member.last].filter(Boolean).join(' ') : id
  }
  return {
    ...dataset,
    memberById,
    roleById: new Map(dataset.band.roles.map((r) => [r.id, r])),
    getConcert: (slug) => dataset.concerts.find((c) => c.slug === slug),
    fullName,
    firstName: (id) => {
      const first = memberById.get(id)?.first
      const shared = dataset.band.members.some((m) => m.id !== id && m.first === first)
      return first && !shared ? first : fullName(id)
    },
    setlistItems: (concert) => {
      let number = 0
      return concert.setlist.map((entry, position) => {
        if (entry.kind === 'break') return { ...entry, position }
        number += 1
        return { ...entry, position, number, song_: dataset.songs[entry.song]! }
      })
    },
  }
}

/**
 * A copy kept by an earlier version has people under one name. Its lyrics are
 * too good to throw away over that, so the names are put where they are now.
 */
export function withNames({ names, ...dataset }: Dataset & { names?: Record<string, Name> }): Dataset {
  const members = dataset.band.members.map((member: Member & { name?: string }) => {
    if (member.first) return member
    const { name, ...rest } = member
    const known = names?.[member.id]
    return { ...rest, first: known?.first ?? name ?? member.id, last: known?.last || undefined }
  })
  return { ...dataset, band: { ...dataset.band, members } }
}
type Name = { first: string; last: string }

function kept(): Dataset | null {
  try {
    const dataset = JSON.parse(safeStorage.read(KEY) ?? 'null') as Dataset | null
    // A copy for another band, or a damaged one, is worse than the bundled one.
    return dataset?.band?.slug === bundled.band.slug && dataset.concerts && dataset.songs
      ? withNames(dataset)
      : null
  } catch {
    return null
  }
}

let current = kept() ?? bundled
const store = createStore<Content>(build(current))

export const BAND_SLUG = bundled.band.slug

export function useContent(): Content {
  return useStore(store)
}

export function getContent(): Content {
  return store.get()
}

/** Shows a new dataset and keeps it for next time. A no-op when nothing changed. */
export function setDataset(dataset: Dataset): void {
  const next = JSON.stringify(dataset)
  if (next === JSON.stringify(current)) return
  current = dataset
  safeStorage.write(KEY, next)
  store.set(build(dataset))
}

/** Something that is on its way to the database, and must not disappear until it is there. */
const onTop: Array<(dataset: Dataset) => Dataset> = []
export function keepOnTop(add: (dataset: Dataset) => Dataset): void {
  onTop.push(add)
}

/** What came from the database, with what has not got there yet. */
export const withUnsaved = (dataset: Dataset): Dataset => onTop.reduce((all, add) => add(all), dataset)

/** Changes what is on this device, now. */
export function patchContent(how: (dataset: Dataset) => Dataset): void {
  setDataset(how(current))
}

/** Something about a song that was just saved from here: no need to fetch it, and it may change while playing. */
export function patchSong(id: string, patch: Partial<Song>): void {
  const song = current.songs[id]
  if (song) setDataset({ ...current, songs: { ...current.songs, [id]: { ...song, ...patch } } })
}

/** The same, only on screen: for something that changes several times a second and is not finished. */
export function sketchSong(id: string, patch: Partial<Song>): void {
  const song = current.songs[id]
  if (!song) return
  current = { ...current, songs: { ...current.songs, [id]: { ...song, ...patch } } }
  store.set(build(current))
}

/** Which roles a member covers in a given song, if any. */
export function rolesInSong(item: SetlistItem, memberId: string | null): string[] {
  if (!memberId || item.kind !== 'song') return []
  return Object.entries(item.lineup)
    .filter(([, people]) => people.includes(memberId))
    .map(([roleId]) => roleId)
}

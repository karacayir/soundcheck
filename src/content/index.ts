import bundled from 'virtual:soundcheck-content'
import { createStore, safeStorage, useStore } from '@/lib/store'
import type { Concert, Dataset, Member, PersonName, Role, SetlistItem, Song } from './types'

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
  memberName: (id: string) => string
  /** The full name where the band has one and this person may see it. */
  fullName: (id: string) => string
  /**
   * The setlist with song numbers attached. Breaks do not consume a number —
   * "song 16" should mean the 16th thing you play, not the 17th row.
   */
  setlistItems: (concert: Concert) => SetlistItem[]
}

const written = (name?: PersonName) => name && `${name.first} ${name.last}`.trim()

function build(dataset: Dataset): Content {
  const memberById = new Map(dataset.band.members.map((m) => [m.id, m]))
  return {
    ...dataset,
    memberById,
    roleById: new Map(dataset.band.roles.map((r) => [r.id, r])),
    getConcert: (slug) => dataset.concerts.find((c) => c.slug === slug),
    memberName: (id) => memberById.get(id)?.name ?? id,
    fullName: (id) => written(dataset.names?.[id]) ?? memberById.get(id)?.name ?? id,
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

function kept(): Dataset | null {
  try {
    const dataset = JSON.parse(safeStorage.read(KEY) ?? 'null') as
      | (Dataset & { fullNames?: unknown })
      | null
    // Where the previous version kept them; signing out would miss them there.
    delete dataset?.fullNames
    // A copy for another band, or a damaged one, is worse than the bundled one.
    return dataset?.band?.slug === bundled.band.slug && dataset.concerts && dataset.songs
      ? dataset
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

/** On sign-out: what only the band may see leaves the device too. */
export function forgetPrivate(): void {
  const songs: Record<string, Song> = {}
  for (const [id, { lyrics: _lyrics, ...song }] of Object.entries(current.songs)) songs[id] = song
  setDataset({ ...current, songs, names: {} })
}

/** Which roles a member covers in a given song, if any. */
export function rolesInSong(item: SetlistItem, memberId: string | null): string[] {
  if (!memberId || item.kind !== 'song') return []
  return Object.entries(item.lineup)
    .filter(([, people]) => people.includes(memberId))
    .map(([roleId]) => roleId)
}

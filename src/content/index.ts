import bundled from 'virtual:soundcheck-content'
import { ALL_SONGS } from '@/lib/paths'
import { createStore, safeStorage, useStore } from '@/lib/store'
import type { Concert, Dataset, Member, Role, SetlistItem, Song } from './types'

/**
 * What a band plays, from three places in order of preference:
 *
 *   1. the database, fetched in the background (see `sync.ts`)
 *   2. the copy this device kept from last time
 *   3. the copy bundled into the app, for the very first visit to that band
 *
 * Screens never wait for the network: 2 or 3 is on screen immediately and 1
 * replaces it when it arrives. That is what makes a venue without wifi work.
 *
 * One band is open at a time, and everything below a band's address reads that
 * one (see `useOpenBand`). Whatever goes on after somebody left, like a song
 * that is still filling in, says which band it means.
 */

const KEY = 'soundcheck:content:v1'
const BUNDLED = bundled.band.slug

/**
 * A band can move to another address. Songs, unsaved changes and settings on
 * this device stay under the name they were first kept by, and whoever still
 * has the old address is told the new one.
 */
const MOVES = 'soundcheck:moves:v1'
interface Moves {
  /** From an old address to the one that came after it. */
  to: Record<string, string>
  /** What a band that moved is called in things on this device. */
  kept: Record<string, string>
}
const moves = createStore<Moves>(readMoves())
function readMoves(): Moves {
  try {
    return { to: {}, kept: {}, ...(JSON.parse(safeStorage.read(MOVES) ?? '{}') as Partial<Moves>) }
  } catch {
    return { to: {}, kept: {} }
  }
}

function move(how: (now: Moves) => Moves): void {
  moves.set(how)
  safeStorage.write(MOVES, JSON.stringify(moves.get()))
}

/** Where whoever was at this address is now, as far as this device knows. */
export function nowAt(address: string, { to } = moves.get()): string {
  let at = address
  for (let i = 0; i < 20 && to[at]; i++) at = to[at]!
  return at
}
export const useNowAt = (address: string): string => useStore(moves, (all) => nowAt(address, all))
export const keptAs = (band: string): string => moves.get().kept[nowAt(band)] ?? nowAt(band)
const keyFor = (band: string) => (keptAs(band) === BUNDLED ? KEY : `${KEY}:${keptAs(band)}`)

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

/** The whole book as if it were one long setlist, so that every song has a page and a next one. */
function everySong(dataset: Dataset): Concert {
  const songs = Object.values(dataset.songs).sort((a, b) => a.title.localeCompare(b.title, 'tr'))
  return {
    slug: ALL_SONGS,
    title: 'Songs',
    setlist: songs.map((song) => ({ kind: 'song', song: song.id, lineup: {}, segue: false })),
  }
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
    getConcert: (slug) => dataset.concerts.find((c) => c.slug === slug) ?? (slug === ALL_SONGS ? everySong(dataset) : undefined),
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

function kept(band: string): Dataset | null {
  try {
    const dataset = JSON.parse(safeStorage.read(keyFor(band)) ?? 'null') as Dataset | null
    // A copy for another band, or a damaged one, is worse than none.
    return dataset?.band?.slug === band && dataset.concerts && dataset.songs ? withNames(dataset) : null
  } catch {
    return null
  }
}

/** The bundled band, at the address it has now. */
const first = (): Dataset => ({ ...bundled, band: { ...bundled.band, slug: nowAt(BUNDLED) } })

/**
 * The bundled copy is as old as the app. The band may have put a setlist away
 * since, or itself, and only the database knows. So it is not shown before that
 * had its say, or cannot be reached.
 */
const unasked = createStore(!kept(nowAt(BUNDLED)))
export const useUnasked = (band: string | undefined): boolean => useStore(unasked, (is) => is && band === nowAt(BUNDLED))
export const isUnasked = (band: string): boolean => unasked.get() && nowAt(band) === nowAt(BUNDLED)
/** There is an answer. Or there is none, and an old copy is better than nothing. */
export const doneAsking = (): void => unasked.set(false)

const datasets = new Map<string, Dataset>([[nowAt(BUNDLED), kept(nowAt(BUNDLED)) ?? first()]])
let open = nowAt(BUNDLED)
const store = createStore<Content>(build(datasets.get(open)!))

/** The band that every device has a copy of. */
export const BAND_SLUG = BUNDLED

export function useContent(): Content {
  return useStore(store)
}

/** Of the band that is open, or of another one. Empty, and never another band's, when this device has nothing of it. */
export function getContent(of = open): Content {
  const band = nowAt(of)
  const here = store.get()
  if (here.band.slug === band) return here
  return build(known(band) ?? { band: { slug: band, name: '', roles: [], members: [] }, concerts: [], songs: {}, todos: [] })
}

export const isKnown = (band: string): boolean => known(band) !== null

/** What this device has of a band. Null when that is nothing yet. */
function known(of: string): Dataset | null {
  const band = nowAt(of)
  const dataset = datasets.get(band) ?? kept(band)
  if (dataset) datasets.set(band, dataset)
  return dataset
}

/** False when there is nothing to show of it yet. */
export function openBand(of: string): boolean {
  const band = nowAt(of)
  if (band === open) return true
  const dataset = known(band)
  if (!dataset) return false
  open = band
  store.set(build(dataset))
  return true
}

/** What a song is called in things kept on this device: two bands can both play "get-lucky". */
export const keyOf = (song: string, band = open): string => (keptAs(band) === BUNDLED ? song : `${keptAs(band)}/${song}`)

/** It has another address from now on. Everything about it on this device goes along. */
export function moveBand(from: string, to: string): void {
  const old = nowAt(from)
  if (old === to) return
  const dataset = known(old)
  const name = keptAs(old)
  move((now) => {
    const { [to]: _, ...rest } = now.to
    return { to: { ...rest, [old]: to }, kept: { ...now.kept, [to]: name } }
  })
  datasets.delete(old)
  if (!dataset) return
  const moved = { ...dataset, band: { ...dataset.band, slug: to } }
  datasets.set(to, moved)
  safeStorage.write(keyFor(to), JSON.stringify(moved))
  if (open !== old) return
  open = to
  store.set(build(moved))
}

/** Somebody else is at an address that a band has left. It does not lead there any more. */
export function isAnothers(address: string): void {
  if (!moves.get().to[address]) return
  move(({ to: { [address]: _, ...to }, kept }) => ({
    to,
    // What is kept under this name belongs to the band that has moved.
    kept: { ...kept, [address]: `${address}+` },
  }))
}

/** Shows a new dataset and keeps it for next time. A no-op when nothing changed. */
export function setDataset(dataset: Dataset): void {
  const band = dataset.band.slug
  // On its way since before the band moved.
  if (nowAt(band) !== band) return
  const next = JSON.stringify(dataset)
  if (next === JSON.stringify(known(band))) return
  datasets.set(band, dataset)
  safeStorage.write(keyFor(band), next)
  if (band === open) store.set(build(dataset))
}

/** It is gone, or not for this account any more. */
export function forgetBand(of: string): void {
  const band = nowAt(of)
  const home = nowAt(BUNDLED)
  datasets.delete(band)
  safeStorage.remove(keyFor(band))
  if (band === home) {
    datasets.set(home, first())
    unasked.set(true)
  }
  if (band !== open) return
  open = home
  store.set(build(datasets.get(home) ?? first()))
}

/** After signing out: what only a member could see does not stay on the device. */
export function forgetOtherBands(): void {
  for (const band of [...datasets.keys(), open]) if (band !== nowAt(BUNDLED)) forgetBand(band)
  for (const key of safeStorage.keys()) if (key.startsWith(`${KEY}:`)) safeStorage.remove(key)
  const home = nowAt(BUNDLED)
  const dataset = known(home)
  if (dataset?.band.isPrivate) forgetBand(home)
  else if (dataset) setDataset(forGuests(dataset))
}

/** Without the setlists that only the band sees. */
export const forGuests = (dataset: Dataset): Dataset =>
  dataset.concerts.some((concert) => concert.setlistPrivate)
    ? {
        ...dataset,
        concerts: dataset.concerts.map(({ setlistPrivate, setlistNumber, ...concert }) =>
          setlistPrivate ? { ...concert, setlist: [], setlistHidden: true } : { ...concert, ...(setlistNumber && { setlistNumber }) },
        ),
      }
    : dataset

/** Something that is on its way to the database, and must not disappear until it is there. */
const onTop: Array<(dataset: Dataset) => Dataset> = []
export function keepOnTop(add: (dataset: Dataset) => Dataset): void {
  onTop.push(add)
}

/** What came from the database, with what has not got there yet. */
export const withUnsaved = (dataset: Dataset): Dataset => onTop.reduce((all, add) => add(all), dataset)

/** Changes what is on this device, now. */
export function patchContent(how: (dataset: Dataset) => Dataset, band = open): void {
  const dataset = known(band)
  if (dataset) setDataset(how(dataset))
}

/** Something about a song that was just saved from here: no need to fetch it, and it may change while playing. */
export function patchSong(id: string, patch: Partial<Song>, band = open): void {
  patchContent((dataset) => {
    const song = dataset.songs[id]
    return song ? { ...dataset, songs: { ...dataset.songs, [id]: { ...song, ...patch } } } : dataset
  }, band)
}

/** The same, only on screen: for something that changes several times a second and is not finished. */
export function sketchSong(id: string, patch: Partial<Song>, of = open): void {
  const band = nowAt(of)
  const dataset = known(band)
  const song = dataset?.songs[id]
  if (!dataset || !song) return
  const next = { ...dataset, songs: { ...dataset.songs, [id]: { ...song, ...patch } } }
  datasets.set(band, next)
  if (band === open) store.set(build(next))
}

/** Which roles a member covers in a given song, if any. */
export function rolesInSong(item: SetlistItem, memberId: string | null): string[] {
  if (!memberId || item.kind !== 'song') return []
  return Object.entries(item.lineup)
    .filter(([, people]) => people.includes(memberId))
    .map(([roleId]) => roleId)
}

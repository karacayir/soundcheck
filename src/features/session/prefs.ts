import { BAND_SLUG, getContent, keptAs, keyOf } from '@/content'
import { createStore, safeStorage, useStore } from '@/lib/store'

const KEY = 'soundcheck:prefs:v1'

export type ViewMode = 'singer' | 'musician'

export interface SongPrefs {
  /** Semitones away from the written key. */
  keyOffset: number
  /** Absolute BPM override, or null to use the written tempo. */
  tempo: number | null
}

export interface Prefs {
  /** Who is holding this device, in the band that is open. Drives highlighting and the default view. */
  memberId: string | null
  /** The same for every band, by its slug. */
  members: Record<string, string | null>
  /** Explicit view choice; null means "decide from my instrument". */
  view: ViewMode | null
  /** Lyric font size in px. */
  lyricSize: number
  /** Chords above the words, for somebody who sings and plays. */
  chordsInLyrics: boolean
  /** Words below the bars. */
  lyricsInChords: boolean
  /** Keep the screen awake while a song is open. */
  keepAwake: boolean
  songs: Record<string, SongPrefs>
}

const DEFAULTS: Prefs = {
  memberId: null,
  members: {},
  view: null,
  lyricSize: 30,
  chordsInLyrics: true,
  lyricsInChords: true,
  keepAwake: true,
  songs: {},
}

/** A member who left the band shouldn't leave the app in a broken state. */
function whoIn(band: string, members: Prefs['members']): Pick<Prefs, 'memberId' | 'members'> {
  const who = members[keptAs(band)]
  return { members, memberId: who && getContent(band).memberById.has(who) ? who : null }
}

function load(): Prefs {
  const raw = safeStorage.read(KEY)
  if (!raw) return DEFAULTS
  try {
    const parsed = JSON.parse(raw) as Partial<Prefs>
    return {
      ...DEFAULTS,
      ...parsed,
      songs: parsed.songs ?? {},
      ...whoIn(BAND_SLUG, parsed.members ?? { [BAND_SLUG]: parsed.memberId ?? null }),
    }
  } catch {
    return DEFAULTS
  }
}

export const prefsStore = createStore<Prefs>(load(), (value) => {
  safeStorage.write(KEY, JSON.stringify(value))
})

export function usePrefs(): Prefs {
  return useStore(prefsStore)
}

export function setPrefs(patch: Partial<Prefs>): void {
  prefsStore.set((prev) => ({
    ...prev,
    ...patch,
    ...(patch.memberId === undefined ? {} : { members: { ...prev.members, [keptAs(getContent().band.slug)]: patch.memberId } }),
  }))
}

/** Another band was opened, where the same person has another name on the roster. */
export function whoAmIHere(): void {
  prefsStore.set((prev) => {
    const now = whoIn(getContent().band.slug, prev.members)
    return now.memberId === prev.memberId ? prev : { ...prev, ...now }
  })
}

export const NO_SONG_PREFS: SongPrefs = { keyOffset: 0, tempo: null }

export function useSongPrefs(songId: string): SongPrefs {
  return useStore(prefsStore, (p) => p.songs[keyOf(songId)] ?? NO_SONG_PREFS)
}

export function setSongPrefs(songId: string, patch: Partial<SongPrefs>): void {
  const key = keyOf(songId)
  prefsStore.set((prev) => ({
    ...prev,
    songs: {
      ...prev.songs,
      [key]: { ...NO_SONG_PREFS, ...prev.songs[key], ...patch },
    },
  }))
}

export function resetSongPrefs(songId: string): void {
  prefsStore.set((prev) => {
    const { [keyOf(songId)]: _removed, ...rest } = prev.songs
    return { ...prev, songs: rest }
  })
}

/**
 * The view this device should open songs in: an explicit choice if one was
 * made, otherwise whatever suits the instrument the user plays.
 */
export function resolveView(prefs: Prefs, rolesHere: string[] = []): ViewMode {
  if (prefs.view) return prefs.view

  const { band, memberById } = getContent()
  const member = prefs.memberId ? memberById.get(prefs.memberId) : undefined
  if (!member) return 'musician'

  // What they are doing *in this song* beats what they usually do.
  const roles = rolesHere.length > 0 ? rolesHere : member.roles
  const singer = roles.some((r) => band.roles.find((role) => role.id === r)?.view === 'singer')
  return singer ? 'singer' : 'musician'
}

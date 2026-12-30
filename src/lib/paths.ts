/**
 * Everything of a person is below /<their address>, and everything of a band
 * below /<its address>. These are the app's own, and nobody can have them (see
 * `is_reserved` in the migrations).
 */
export const OWN = ['account', 'api', 'bands', 'discover', 'join', 'people', 'welcome'] as const

export type Kind = 'person' | 'band'

/** Whoever links to a page knows whose it is. Then it does not have to be asked when somebody follows it. */
const linked = new Map<string, Kind>()
export const linkedAs = (address: string): Kind | undefined => linked.get(address)

export function personPath(address: string): string {
  linked.set(address, 'person')
  return `/${address}`
}

export function bandPath(address: string): string {
  linked.set(address, 'band')
  return `/${address}`
}

/**
 * Events, setlists and songs are shared by a number that is theirs for good:
 * /<band>/<number>. Until it is known, as in the copy that comes with the app or
 * for a song that was added this second, the name they have in the app does.
 */
export interface Numbered {
  slug: string
  number?: number | null | undefined
}
/** Seven digits, so that an event called "2027" is not taken for one. */
export const isNumber = (text: string | undefined): text is string => /^[1-9]\d{6}$/.test(text ?? '')

/** `/<band>/songs/<song>`: a song by itself, by its name. */
export const ALL_SONGS = 'songs'

export const eventPath = (band: string, event: Numbered): string => `/${band}/${event.number ?? event.slug}`
/** Not for a band only: people have songs of their own. */
export const songPath = (address: string, song: Numbered): string => `/${address}/${song.number ?? `${ALL_SONGS}/${song.slug}`}`
/** The same song as a part of a show. `show`: the path of an event or a setlist. */
export const songInShow = (show: string, song: Numbered): string => `${show}/${song.number ?? song.slug}`

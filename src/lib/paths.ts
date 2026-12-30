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

/** `below`: an event or `songs`, and then a song. Those can also be a person's. */
export function bandPath(address: string, ...below: string[]): string {
  if (!below.length) linked.set(address, 'band')
  return `/${[address, ...below].join('/')}`
}

import { bandPath, personPath } from '@/lib/paths'
import { BookOpen, FileMusic, Handshake, Metronome, Music, Ticket, type LucideIcon } from 'lucide-react'

/** What somebody came for. The database keeps the short names. */
export interface Reason {
  id: string
  title: string
  about: string
  icon: LucideIcon
}
const ALL: readonly Reason[] = [
  { id: 'band', title: 'My band wants me here', about: 'Setlists, and what I play in them', icon: Handshake },
  { id: 'chords', title: 'Chords and lyrics', about: 'For the songs I want to play', icon: BookOpen },
  { id: 'practise', title: 'Practising', about: 'With a click and a tireless band', icon: Metronome },
  { id: 'gig', title: 'Getting a show ready', about: 'Running order, cues, who plays what', icon: Ticket },
  { id: 'people', title: 'Finding people to play with', about: 'Musicians, and bands with a gap', icon: Music },
  { id: 'scores', title: 'Sharing scores', about: 'My parts, for others to play', icon: FileMusic },
]

/** A cellist is more likely to come with a score than for the chords. */
export function reasonsFor(classical: boolean): readonly Reason[] {
  if (!classical) return ALL
  const first = ['scores', 'practise', 'people']
  return [...first.map((id) => ALL.find((r) => r.id === id)!), ...ALL.filter((r) => !first.includes(r.id))]
}

/** The welcome ends where somebody wanted to go in the first place. */
export function landingFor({ reasons, band, handle, next }: { reasons: readonly string[]; band: string | undefined; handle: string; next: string | null }): string {
  if (next) return next
  if (band && (reasons.includes('band') || reasons.includes('gig') || !reasons.length)) return bandPath(band)
  if (['chords', 'practise', 'scores'].some((r) => reasons.includes(r)) && !reasons.includes('people')) return `${personPath(handle)}?add`
  return '/discover'
}

/**
 * Only ever a page of our own: this comes out of an address that anybody can
 * write. A browser leaves out tabs and line ends, so with one of those in it
 * `/ /somewhere` would be another website.
 */
export function safeNext(next: string | null): string | null {
  return next && /^\/(?![/\\])[^\s\\]*$/.test(next) ? next : null
}

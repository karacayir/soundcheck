import { isClassical } from './instruments'
import { fold } from './places'

/** What people like to play. The database keeps the short names. */
export const GENRES: ReadonlyArray<{ id: string; label: string; classical?: boolean }> = [
  { id: 'rock', label: 'Rock' },
  { id: 'pop', label: 'Pop' },
  { id: 'funk', label: 'Funk' },
  { id: 'soul', label: 'Soul' },
  { id: 'rnb', label: 'R&B' },
  { id: 'blues', label: 'Blues' },
  { id: 'jazz', label: 'Jazz' },
  { id: 'indie', label: 'Indie' },
  { id: 'metal', label: 'Metal' },
  { id: 'punk', label: 'Punk' },
  { id: 'disco', label: 'Disco' },
  { id: 'hip-hop', label: 'Hip-hop' },
  { id: 'electronic', label: 'Electronic' },
  { id: 'reggae', label: 'Reggae' },
  { id: 'latin', label: 'Latin' },
  { id: 'folk', label: 'Folk' },
  { id: 'country', label: 'Country' },
  { id: 'anatolian-rock', label: 'Anatolian rock' },
  { id: 'turkish-pop', label: 'Turkish pop' },
  { id: 'musicals', label: 'Musicals' },
  { id: 'baroque', label: 'Baroque', classical: true },
  { id: 'classical', label: 'Classical', classical: true },
  { id: 'romantic', label: 'Romantic', classical: true },
  { id: 'chamber', label: 'Chamber music', classical: true },
  { id: 'orchestral', label: 'Orchestral', classical: true },
  { id: 'opera', label: 'Opera', classical: true },
  { id: 'choral', label: 'Choral', classical: true },
  { id: 'contemporary', label: 'Contemporary', classical: true },
  { id: 'film', label: 'Film scores', classical: true },
]

const labels = new Map(GENRES.map((g) => [g.id, g.label]))
export const genreLabel = (id: string): string => labels.get(id) ?? id

/** "Rock" is also Anatolian rock, and "rnb" and "hiphop" are how people type those. */
export function genresNamed(typed: string): string[] {
  const looked = fold(typed)
  const fits = (name: string) => name === looked || (looked.length > 2 && name.startsWith(looked))
  return GENRES.filter(({ id, label }) => [id, fold(label), fold(label).replaceAll(' ', ''), ...fold(label).split(' ')].some(fits)).map((g) => g.id)
}

/** The likely ones first. Everything is there for everybody. */
export function genresFor(instruments: readonly string[]): typeof GENRES {
  if (!isClassical(instruments)) return GENRES
  return [...GENRES.filter((g) => g.classical), ...GENRES.filter((g) => !g.classical)]
}

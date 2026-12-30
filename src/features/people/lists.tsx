import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { cx } from '@/design/primitives'
import { bandPath, personPath } from '@/lib/paths'
import { genreLabel } from './genres'
import { InstrumentIcon } from './InstrumentIcon'
import { instrumentOf } from './instruments'
import { placeOf } from './places'
import { BandPhoto, PersonPhoto } from './Portrait'
import type { BandCard, Person } from './types'

/** What somebody plays, small and next to their name. */
export function Plays({ ids, most = 4, className }: { ids: readonly string[]; most?: number; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1.5', className)}>
      {ids.slice(0, most).map((id) => (
        <span key={id} title={instrumentOf(id).label} className="flex">
          <InstrumentIcon id={id} size={16} weight={1.8} />
          <span className="sr-only">{instrumentOf(id).label}</span>
        </span>
      ))}
      {ids.length > most && <span className="font-mono text-[11.5px]">+{ids.length - most}</span>}
    </span>
  )
}

export const playsLine = (ids: readonly string[], most = 2): string => ids.slice(0, most).map((id) => instrumentOf(id).label).join(', ')

const row = 'group -mx-2 flex min-h-[60px] items-center gap-3.5 rounded-md px-2 py-2 transition-[background-color,transform] duration-150 hover:bg-sunk/70 active:scale-[0.99]'

export function PersonRow({ person, aside, onClick }: { person: Person; aside?: ReactNode; onClick?: () => void }) {
  return (
    <Link to={personPath(person.slug)} onClick={onClick} className={row}>
      <PersonPhoto photo={person.photo} instruments={person.instruments} size={44} />
      <span className="min-w-0 flex-1">
        <span className="sc-tight block truncate text-[16px] leading-snug font-medium">{person.name}</span>
        <span className="block truncate text-[13.5px] text-ink-3">{[playsLine(person.instruments, 3), placeOf(person)].filter(Boolean).join(' · ')}</span>
      </span>
      {aside}
    </Link>
  )
}

export function BandRow({ band, about, onClick }: { band: Pick<BandCard, 'slug' | 'name' | 'photo' | 'tagline' | 'genres'> & Partial<Pick<BandCard, 'city' | 'country'>>; about?: ReactNode; onClick?: () => void }) {
  return (
    <Link to={bandPath(band.slug)} onClick={onClick} className={row}>
      <BandPhoto photo={band.photo} name={band.name} size={44} />
      <span className="min-w-0 flex-1">
        <span className="sc-tight block truncate text-[16px] leading-snug font-medium">{band.name}</span>
        <span className="block truncate text-[13.5px] text-ink-3">{about ?? ([band.tagline || band.genres.map(genreLabel).slice(0, 3).join(', '), placeOf(band)].filter(Boolean).join(' · ') || 'Band')}</span>
      </span>
    </Link>
  )
}

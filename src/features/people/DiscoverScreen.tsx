import { Search, X } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { openPanel } from '@/app/panels'
import { Page, PageAir, TopBar } from '@/app/Shell'
import { Problem } from '@/design/form'
import { Ghost } from '@/design/Ghost'
import { Button, cx, IconButton } from '@/design/primitives'
import { useAccount } from '@/features/account/account'
import { EventPoster } from '@/features/band/EventPoster'
import { tick } from '@/lib/haptic'
import { bandPath, eventPath, personPath } from '@/lib/paths'
import { discover, type Discovered, type DiscoverBand } from './api'
import { genreLabel } from './genres'
import { InstrumentIcon } from './InstrumentIcon'
import { aPlayerOf, INSTRUMENTS, instrumentOf } from './instruments'
import { BandRow, Plays, playsLine } from './lists'
import { placeOf } from './places'
import { BandPhoto, PersonPhoto } from './Portrait'
import { useSeen } from './seen'
import type { Person } from './types'

/** Long enough for a letter, and not long enough to notice. */
const TYPED_MS = 180

function useSettled(value: string): string {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), value ? TYPED_MS : 0)
    return () => clearTimeout(timer)
  }, [value])
  return settled
}

export function DiscoverScreen() {
  const { memberships, profile } = useAccount()
  // In the address, so that back from a person finds the same list.
  const [params, setParams] = useSearchParams()
  const [typed, setTyped] = useState(params.get('q') ?? '')
  const plays = params.get('plays')
  const looked = useSettled(typed.trim())

  useEffect(() => {
    setParams(
      (now) => {
        if (looked) now.set('q', looked)
        else now.delete('q')
        return now
      },
      { replace: true, preventScrollReset: true },
    )
  }, [looked, setParams])

  const filtered = Boolean(looked || plays)
  const seen = useSeen<Discovered>(`discover${filtered ? `?${plays ?? ''}:${looked}` : ''}`, () => discover(looked, plays))
  // While it looks, what was found before stays: the page must not blink with every letter.
  const last = useRef<Discovered | undefined>(undefined)
  if (seen.value) last.current = seen.value
  const found = seen.value ?? last.current

  const mine = memberships.filter((m) => !m.band.personal)
  const people = (found?.people ?? []).filter((p) => filtered || p.user_id !== profile?.user_id)
  const bands = (found?.bands ?? []).filter((band) => (!plays || band.plays.includes(plays)) && (filtered || !mine.some((m) => m.band.id === band.id)))
  const events = plays ? [] : (found?.events ?? [])
  const nothing = found && !people.length && !bands.length && !events.length

  const pick = (id: string | null) => {
    tick()
    setParams(
      (now) => {
        if (id && id !== plays) now.set('plays', id)
        else now.delete('plays')
        return now
      },
      { replace: true, preventScrollReset: true },
    )
  }

  return (
    <>
      <TopBar wide title="Discover" />
      <PageAir />
      <Page wide>
        <h1 className="sc-display m-0 pt-8 text-[clamp(40px,8vw,68px)] sm:pt-14">{plays ? `Find ${aPlayerOf(plays)}` : 'Discover'}</h1>

        <label className="mt-6 flex h-[52px] items-center gap-3 rounded-full bg-card pr-1.5 pl-5 text-ink-3 transition-colors duration-150 focus-within:bg-sunk">
          <Search aria-hidden size={18} strokeWidth={2.1} className="shrink-0" />
          <input
            type="text"
            role="searchbox"
            aria-label="Look for musicians, bands and events, by name, instrument, genre or city"
            placeholder="Try “funk bands in London”"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
              if (e.key === 'Escape') setTyped('')
            }}
            className="sc-tight min-w-0 flex-1 bg-transparent text-[17px] text-ink outline-none placeholder:text-ink-3 focus-visible:outline-none"
          />
          {typed && (
            <IconButton size="sm" className="mr-1" aria-label="Clear" onClick={() => setTyped('')}>
              <X size={15} strokeWidth={2.25} />
            </IconButton>
          )}
        </label>

        <InstrumentFilter value={plays} onPick={pick} />

        {mine.length > 0 && !filtered && (
          <Shelf title={mine.length === 1 ? 'Your band' : 'Your bands'}>
            <div className="grid gap-x-6 sm:grid-cols-2">
              {mine.map(({ band, access }) => (
                <BandRow key={band.id} band={{ ...band, tagline: null, genres: [] }} about={access === 'owner' ? 'You look after it' : 'You play in it'} />
              ))}
            </div>
          </Shelf>
        )}

        {!found && !seen.problem && <Loading />}
        {!found && <Problem>{seen.problem}</Problem>}

        {events.length > 0 && (
          <Shelf title="Coming up">
            <ul className="sc-scroll-x sc-cascade -mx-5 m-0 flex snap-x snap-mandatory list-none scroll-px-5 gap-3 overflow-x-auto px-5 sm:mx-0 sm:grid sm:snap-none sm:grid-cols-3 sm:px-0 lg:grid-cols-4">
              {events.map((event, i) => (
                <li key={event.id} style={at(i)} className="@container w-[58vw] max-w-[250px] shrink-0 snap-start sm:w-auto sm:max-w-none">
                  <EventPoster
                    to={eventPath(event.bands.slug, event)}
                    title={event.title}
                    band={event.bands.name}
                    date={event.held_on}
                    time={event.starts_at}
                    venue={event.venue}
                    photo={event.photo}
                  />
                </li>
              ))}
            </ul>
          </Shelf>
        )}

        {people.length > 0 && (
          <Shelf title={plays ? `${people.length === 1 ? 'One' : people.length} here` : 'Musicians'}>
            <ul className="sc-cascade m-0 grid list-none grid-cols-3 gap-x-2 gap-y-6 p-0 sm:grid-cols-4 sm:gap-x-4 sm:gap-y-8 lg:grid-cols-6">
              {people.map((person, i) => (
                <li key={person.user_id} style={at(i)}>
                  <PersonCard person={person} />
                </li>
              ))}
            </ul>
          </Shelf>
        )}

        {bands.length > 0 && (
          <Shelf title="Bands">
            <ul className="sc-cascade m-0 grid list-none grid-cols-2 gap-x-3 gap-y-6 p-0 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-4">
              {bands.map((band, i) => (
                <li key={band.id} style={at(i)}>
                  <BandCard band={band} />
                </li>
              ))}
            </ul>
          </Shelf>
        )}

        {nothing && (
          <div className="sc-appear flex flex-col items-center gap-5 py-20 text-center">
            <p className="m-0 max-w-[30ch] text-[17px] leading-snug text-ink-2">
              {plays ? `No ${instrumentOf(plays).player} here yet. Know one?` : filtered ? 'Nobody here for that yet. Know somebody?' : 'It is still quiet here. Bring somebody along.'}
            </p>
            <Button variant="solid" size="lg" onClick={() => openPanel('invite')}>
              Invite somebody
            </Button>
          </div>
        )}
      </Page>
    </>
  )
}

const at = (i: number) => ({ '--i': i }) as CSSProperties

function Shelf({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="pt-10">
      <h2 className="m-0 mb-4 text-[22px]">{title}</h2>
      {children}
    </section>
  )
}

/** The ones that most bands look for come first. */
function InstrumentFilter({ value, onPick }: { value: string | null; onPick: (id: string | null) => void }) {
  const row = useRef<HTMLDivElement>(null)
  useEffect(() => {
    row.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' })
    // Only for whoever comes back to it.
  }, [])
  return (
    <div ref={row} role="group" aria-label="Who plays" className="sc-scroll-x -mx-5 mt-3 flex gap-1.5 overflow-x-auto px-5 py-1 [mask-image:linear-gradient(to_right,transparent,#000_20px,#000_calc(100%-20px),transparent)]">
      {INSTRUMENTS.map((instrument) => {
        const on = value === instrument.id
        return (
          <button
            key={instrument.id}
            type="button"
            aria-pressed={on}
            onClick={() => onPick(instrument.id)}
            className={cx(
              'sc-tight flex h-10 shrink-0 items-center gap-1.5 rounded-full pr-3.5 pl-2.5 text-[14px] font-medium transition-[background-color,color,transform] duration-150 active:scale-[0.96]',
              on ? 'bg-accent text-on-accent' : 'bg-card/80 text-ink-2 hover:bg-sunk hover:text-ink',
            )}
          >
            <InstrumentIcon id={instrument.id} size={18} weight={1.7} />
            {instrument.label}
          </button>
        )
      })}
    </div>
  )
}

function PersonCard({ person }: { person: Person }) {
  return (
    <Link to={personPath(person.slug)} className="group flex flex-col items-center text-center">
      <PersonPhoto
        photo={person.photo}
        instruments={person.instruments}
        className="aspect-square w-full max-w-[124px] !bg-card transition-[background-color,transform] duration-200 ease-[var(--ease-smooth)] group-hover:!bg-sunk group-active:scale-95"
      />
      <span className="sc-tight mt-2.5 line-clamp-2 max-w-full text-[15px] leading-tight font-medium">{person.name}</span>
      {/* The picture says it already when there is none. */}
      {person.photo ? <Plays ids={person.instruments} className="mt-1.5 text-ink-3" /> : <span className="mt-1 max-w-full truncate text-[13px] text-ink-3">{playsLine(person.instruments)}</span>}
      {person.city && <span className="mt-0.5 max-w-full truncate text-[13px] text-ink-3">{placeOf(person)}</span>}
    </Link>
  )
}

function BandCard({ band }: { band: DiscoverBand }) {
  return (
    <Link to={bandPath(band.slug)} className="group block min-w-0">
      <BandPhoto
        photo={band.photo}
        name={band.name}
        className="aspect-square w-full rounded-lg !bg-card text-[clamp(34px,9vw,52px)] transition-[background-color,transform] duration-200 ease-[var(--ease-smooth)] group-hover:!bg-sunk group-active:scale-[0.98]"
      />
      <span className="sc-tight mt-2.5 block truncate text-[16px] font-medium">{band.name}</span>
      <span className="block truncate text-[13.5px] text-ink-3">{band.tagline || band.genres.slice(0, 2).map(genreLabel).join(', ') || `${band.members} member${band.members === 1 ? '' : 's'}`}</span>
      {band.city && <span className="block truncate text-[13.5px] text-ink-3">{placeOf(band)}</span>}
      <Plays ids={band.plays} most={6} className="mt-1.5 text-ink-3" />
    </Link>
  )
}

function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading" className="pt-12">
      <div className="grid grid-cols-3 gap-4 sm:grid-cols-4 lg:grid-cols-6">
        {Array.from({ length: 6 }, (_, i) => (
          <Ghost key={i} className="aspect-square w-full max-w-[124px] justify-self-center rounded-full" />
        ))}
      </div>
    </div>
  )
}

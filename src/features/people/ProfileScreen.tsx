import { Lock, MapPin, Pencil, Plus } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { openPanel } from '@/app/panels'
import { Page, PageAir, PageHead, TopBar } from '@/app/Shell'
import { getContent, useContent } from '@/content'
import { numbered } from '@/content/at'
import { useOpenBand } from '@/content/useOpenBand'
import { tempoHeat } from '@/design/dust/heat'
import { GhostPage } from '@/design/Ghost'
import { Button, Chip, Empty } from '@/design/primitives'
import { useAccount } from '@/features/account/account'
import { AddSong } from '@/features/adding/AddSong'
import { EventPoster } from '@/features/band/EventPoster'
import { SongList, type ListedSong } from '@/features/band/SongList'
import { ALL_SONGS, bandPath, eventPath, songPath } from '@/lib/paths'
import { personPage, type PersonPage, type PlaysIn } from './api'
import { CircleSheet, Count } from './CircleSheet'
import { CopyAddress } from './CopyAddress'
import { FollowButton } from './FollowButton'
import { genreLabel } from './genres'
import { InstrumentIcon } from './InstrumentIcon'
import { instrumentOf } from './instruments'
import { playsLine } from './lists'
import { placeOf } from './places'
import { BandPhoto, PersonPhoto } from './Portrait'
import { useSeen } from './seen'
import type { PublicProfile } from './types'

export function ProfileScreen({ address }: { address: string }) {
  const { userId, profile } = useAccount()
  const isMe = profile?.slug === address
  const page = useSeen<PersonPage>(`person:${address}`, () => personPage(address, userId!))
  // What was changed a moment ago is in the account before it is anywhere else.
  const person = isMe ? profile : page.value?.person

  if (!person) {
    const nobody = page.value?.person === null
    return (
      <>
        <TopBar wide back="/discover" backLabel="Discover" />
        <PageAir />
        <Page wide>
          {nobody ? (
            <PageHead title="Private, or not here." lead="There is nobody with this address, or they only show themselves to people they play with.">
              <Link to="/discover">
                <Button variant="solid">Discover others</Button>
              </Link>
            </PageHead>
          ) : page.problem ? (
            <PageHead title="Not right now." lead={page.problem} />
          ) : (
            <GhostPage />
          )}
        </Page>
      </>
    )
  }
  return <Profile key={person.user_id} person={person} page={page.value} patch={page.patch} isMe={isMe} />
}

function Profile({ person, page, patch, isMe }: { person: PublicProfile; page: PersonPage | undefined; patch: (how: (page: PersonPage) => PersonPage) => void; isMe: boolean }) {
  const [circle, setCircle] = useState<'followers' | 'following' | null>(null)
  const songs = page?.songs
  const heat = useMemo(() => {
    const tempos = (songs ?? []).flatMap((song) => (song.tempo ? [tempoHeat(song.tempo)] : []))
    return tempos.length ? tempos.reduce((a, b) => a + b, 0) / tempos.length : 0.5
  }, [songs])

  return (
    <>
      <TopBar wide back="/discover" backLabel="Discover" title={person.name} />
      <PageAir heat={heat} />
      <Page wide>
        <header className="flex flex-col gap-5 pt-8 pb-10 sm:flex-row sm:items-center sm:gap-9 sm:pt-14">
          <PersonPhoto photo={person.photo} instruments={person.instruments} className="size-[128px] !bg-card sm:size-[196px]" />
          <div className="min-w-0 flex-1">
            <h1 className="sc-display m-0 text-[clamp(38px,8vw,68px)] text-balance">{person.name}</h1>
            <ul aria-label="Plays" className="m-0 mt-4 flex list-none flex-wrap gap-x-4 gap-y-2 p-0">
              {person.instruments.map((id, i) => (
                <li key={id} className={`sc-tight flex items-center gap-1.5 text-[15.5px] font-medium ${i ? 'text-ink-2' : 'text-accent'}`}>
                  <InstrumentIcon id={id} size={20} weight={1.7} />
                  {instrumentOf(id).label}
                </li>
              ))}
            </ul>
            {person.city && (
              <Link to={`/discover?q=${encodeURIComponent(placeOf(person))}`} className="sc-tight group mt-3 inline-flex items-center gap-1.5 text-[15px] text-ink-2 transition-colors duration-150 hover:text-ink">
                <MapPin aria-hidden size={16} strokeWidth={2} className="text-ink-3" />
                {placeOf(person)}
              </Link>
            )}
            {person.about && <p className="m-0 mt-4 max-w-[54ch] text-[16.5px] leading-relaxed text-ink-2">{person.about}</p>}
            {person.genres.length > 0 && <p className="m-0 mt-3 text-[14.5px] text-ink-3">{person.genres.map(genreLabel).join(', ')}</p>}
            <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
              <Count n={person.followers} one="follower" many="followers" onClick={() => setCircle('followers')} />
              <Count n={person.following} one="following" many="following" onClick={() => setCircle('following')} />
              {person.visibility === 'private' && (
                <Chip>
                  <Lock size={11} strokeWidth={2.5} /> private
                </Chip>
              )}
              <CopyAddress address={person.slug} />
            </div>
          </div>
          <div className="shrink-0">
            {isMe ? (
              <Link to="/account">
                <Button>
                  <Pencil size={14} strokeWidth={2.25} /> Edit profile
                </Button>
              </Link>
            ) : (
              page && (
                <FollowButton
                  what="person"
                  id={person.user_id}
                  name={person.name}
                  follows={page.follows}
                  onChange={(follows) => patch((p) => (p.person ? { ...p, follows, person: { ...p.person, followers: Math.max(0, p.person.followers + (follows ? 1 : -1)) } } : p))}
                />
              )
            )}
          </div>
        </header>

        {((page?.bands.length ?? 0) > 0 || isMe) && (
          <Part title="Bands">
            <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2 lg:grid-cols-3">
              {page?.bands.map((band) => (
                <li key={band.id}>
                  <BandTile band={band} />
                </li>
              ))}
              {isMe && page && (
                <li>
                  <button
                    type="button"
                    onClick={() => openPanel('band')}
                    className="group flex h-full min-h-[92px] w-full items-center gap-4 rounded-lg p-4 text-left text-ink-3 transition-colors duration-150 hover:bg-card hover:text-ink"
                  >
                    <span className="flex size-[60px] shrink-0 items-center justify-center rounded-[14px] border-[1.5px] border-dashed border-ink/20 transition-colors duration-150 group-hover:border-accent group-hover:text-accent">
                      <Plus size={20} strokeWidth={2} />
                    </span>
                    <span className="sc-tight text-[16px] font-medium">New band</span>
                  </button>
                </li>
              )}
            </ul>
          </Part>
        )}

        {(page?.events.length ?? 0) > 0 && (
          <Part title="On stage">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {page!.events.map((event) => (
                <div key={event.id} className="@container">
                  <EventPoster
                    to={eventPath(event.bands.slug, event)}
                    title={event.title}
                    band={event.bands.name}
                    date={event.held_on}
                    time={event.starts_at}
                    venue={event.venue}
                    photo={event.photo}
                  />
                </div>
              ))}
            </div>
          </Part>
        )}

        {isMe ? <MySongs /> : page?.book && page.songs.length > 0 && <Part title="Songs"><SongList of={page.book} canTake songs={page.songs} empty={null} /></Part>}
      </Page>
      <CircleSheet of={circle && { who: circle, of: person.user_id }} count={circle === 'following' ? person.following : person.followers} onClose={() => setCircle(null)} />
    </>
  )
}

function Part({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="pb-12">
      <div className="mb-4 flex min-h-10 items-center justify-between gap-4">
        <h2 className="m-0 text-[24px]">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}

function BandTile({ band }: { band: PlaysIn }) {
  return (
    <Link to={bandPath(band.slug)} className="flex min-h-[92px] items-center gap-4 rounded-lg bg-card p-4 transition-[background-color,transform] duration-150 hover:bg-sunk active:scale-[0.985]">
      <BandPhoto photo={band.photo} name={band.name} size={60} />
      <span className="min-w-0">
        <span className="sc-tight block truncate text-[17px] font-medium">{band.name}</span>
        <span className="block truncate text-[14px] text-ink-3">{band.plays.length ? playsLine(band.plays, 3) : band.tagline}</span>
      </span>
    </Link>
  )
}

/** One's own come from the device, so that they are there without a connection and a new one is there at once. */
function MySongs() {
  const { memberships } = useAccount()
  const book = memberships.find((m) => m.band.personal)?.band.slug
  const state = useOpenBand(book)
  const { songs, remote, getConcert } = useContent()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [adding, setAdding] = useState(false)
  const here = state === 'here'

  // Straight from the welcome, for somebody who came for the chords.
  useEffect(() => {
    if (!here || !params.has('add')) return
    setParams({}, { replace: true })
    setAdding(true)
  }, [here, params, setParams])

  if (!book || !here) return null
  const mine: ListedSong[] = Object.values(songs)
    .map((song) => ({ id: remote?.songs[song.id], slug: song.id, number: song.number, title: song.title, artist: song.artist, key: song.key, tempo: song.tempo }))
    .sort((a, b) => a.title.localeCompare(b.title, 'tr'))
  const go = (slug: string, write = false) => void navigate(songPath(book, numbered(getContent(book).songs[slug]!)) + (write ? '?edit' : ''))

  return (
    <Part
      title="Your songs"
      action={
        // In the same moment as the tap: a phone only opens the keyboard for something that is there by then.
        <Button variant="solid" onClick={() => flushSync(() => setAdding(true))}>
          <Plus size={16} strokeWidth={2.5} /> Add song
        </Button>
      }
    >
      <SongList of={book} canDelete songs={mine} empty={<Empty>Any song, with its chords and words. Yours to change, whether or not a band plays it.</Empty>} />
      {adding && <AddSong concert={getConcert(ALL_SONGS)!} onClose={() => setAdding(false)} onAdded={go} onOpen={go} />}
    </Part>
  )
}

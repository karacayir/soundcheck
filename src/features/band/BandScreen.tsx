import { ArrowRight, CalendarPlus, Lock, MapPin, Pencil, Plus, UserPlus } from 'lucide-react'
import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Page, PageAir, TopBar } from '@/app/Shell'
import { getContent, rolesInSong, useContent } from '@/content'
import { numbered, setlistPath } from '@/content/at'
import type { Concert } from '@/content/types'
import { Button, Chip, Empty, SectionHead } from '@/design/primitives'
import { TabPanel, Tabs } from '@/design/Tabs'
import { useAccount } from '@/features/account/account'
import { PeopleSheet } from '@/features/account/PeopleSheet'
import { AddSong } from '@/features/adding/AddSong'
import { EventSheet } from '@/features/event/EventSheet'
import { bandPage, today, type BandPage } from '@/features/people/api'
import { CircleSheet, Count } from '@/features/people/CircleSheet'
import { CopyAddress } from '@/features/people/CopyAddress'
import { FollowButton } from '@/features/people/FollowButton'
import { genreLabel } from '@/features/people/genres'
import { placeLabel } from '@/features/people/places'
import { BandPhoto, PosterPhoto } from '@/features/people/Portrait'
import { useSeen } from '@/features/people/seen'
import { usePrefs } from '@/features/session/prefs'
import { setHeat, ShowRiver } from '@/features/setlist/ShowRiver'
import { ALL_SONGS, eventPath, songPath } from '@/lib/paths'
import { AddMember } from './AddMember'
import { EditBand } from './EditBand'
import { EventPoster, when } from './EventPoster'
import { formatDuration, runtimeOf, songsIn, songsWord } from './runtime'
import { SongList } from './SongList'
import { Stage } from './Stage'

const TABS = ['songs', 'members', 'setlists', 'events'] as const
type Tab = (typeof TABS)[number]

export function BandScreen() {
  const { band, concerts, songs, remote, getConcert, setlistItems } = useContent()
  const { membership, userId, profile, status } = useAccount()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [open, setOpen] = useState<'edit' | 'people' | 'event' | 'song' | 'followers' | null>(null)
  const [place, setPlace] = useState<{ part: string | null } | null>(null)
  const close = useCallback(() => setOpen(null), [])

  const page = useSeen<BandPage>(remote ? `band:${band.slug}` : null, () => bandPage(remote!.bandId, userId))
  const people = page.value?.people ?? {}
  const isOwner = membership?.access === 'owner'
  const toSong = (slug: string, write = false) => void navigate(songPath(band.slug, numbered(getContent().songs[slug]!)) + (write ? '?edit' : ''))

  const asked = params.get('tab') as Tab | null
  const tab: Tab = asked && TABS.includes(asked) ? asked : 'songs'
  // Replaced, so that back leaves the band instead of going through its tabs.
  const show = (next: Tab) => setParams(next === 'songs' ? {} : { tab: next }, { replace: true, preventScrollReset: true })

  const all = getConcert(ALL_SONGS)!
  const book = useMemo(() => all.setlist.flatMap((e) => (e.kind === 'song' ? [songs[e.song]!] : [])), [all, songs])
  const day = today()
  const coming = concerts.filter((c) => !c.date || c.date >= day)
  const past = concerts.filter((c) => c.date && c.date < day).toReversed()
  const next = coming[0]
  // What the band keeps to itself is nowhere to be seen for anybody else.
  const setlists = [...coming, ...past].filter((c) => !c.setlistHidden)

  return (
    <>
      <TopBar wide back={profile ? '/discover' : undefined} backLabel="Discover" title={band.name} />
      <PageAir heat={setHeat(setlistItems(all))} />

      <Page wide>
        <header className="flex flex-col gap-5 pt-8 pb-8 sm:flex-row sm:items-end sm:gap-8 sm:pt-14">
          <BandPhoto photo={band.photo} name={band.name} className="size-[104px] rounded-[24px] text-[36px] sm:size-[168px] sm:rounded-[34px] sm:text-[56px]" />
          <div className="min-w-0 flex-1">
            <h1 className="sc-display m-0 text-[clamp(38px,8vw,72px)] text-balance">{band.name}</h1>
            {band.tagline && <p className="m-0 mt-2.5 max-w-[52ch] text-[16.5px] leading-snug text-ink-2">{band.tagline}</p>}
            {band.city && band.country && <From place={placeLabel({ city: band.city, country: band.country })} find={Boolean(profile)} />}
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
              {band.isPrivate ? (
                <Chip>
                  <Lock size={11} strokeWidth={2.5} /> private
                </Chip>
              ) : (
                page.value && <Count n={page.value.followers} one="follower" many="followers" onClick={profile ? () => setOpen('followers') : undefined} />
              )}
              {band.genres?.length ? <span className="text-[14.5px] text-ink-3">{band.genres.map(genreLabel).join(', ')}</span> : null}
              <CopyAddress address={band.slug} />
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {remote && page.value && !membership && (
              <FollowButton
                what="band"
                id={remote.bandId}
                name={band.name}
                follows={page.value.follows}
                onChange={(follows) => page.patch((p) => ({ ...p, follows, followers: Math.max(0, p.followers + (follows ? 1 : -1)) }))}
              />
            )}
            {isOwner && (
              <Button onClick={() => setOpen('edit')}>
                <Pencil size={14} strokeWidth={2.25} /> Edit band
              </Button>
            )}
          </div>
        </header>

        {status === 'in' && profile === null && membership && <Unfinished />}
        {next && <NextUp concert={next} />}

        <Tabs
          value={tab}
          onChange={show}
          tabs={[
            { value: 'songs', label: 'Songs', count: book.length },
            { value: 'members', label: 'Members', count: band.members.length },
            { value: 'setlists', label: 'Setlists', count: setlists.length },
            { value: 'events', label: 'Events', count: coming.length },
          ]}
        />

        <TabPanel value={tab}>
          {tab === 'songs' && (
            <>
              {membership && (
                <div className="mb-4 flex justify-end">
                  {/* In the same moment as the tap: a phone only opens the keyboard for something that is there by then. */}
                  <Button variant="solid" onClick={() => flushSync(() => setOpen('song'))}>
                    <Plus size={16} strokeWidth={2.5} /> Add song
                  </Button>
                </div>
              )}
              <SongList
                of={band.slug}
                canTake={Boolean(profile)}
                canDelete={Boolean(membership)}
                songs={book.map((song) => ({ id: remote?.songs[song.id], slug: song.id, number: song.number, title: song.title, artist: song.artist, key: song.key, tempo: song.tempo }))}
                empty={<Empty>{membership ? 'No songs yet. Add one, and its chords and words come along.' : 'No songs yet.'}</Empty>}
              />
            </>
          )}

          {tab === 'members' && (
            <>
              {isOwner && (
                <div className="mb-2 flex justify-end gap-2">
                  <Button onClick={() => setOpen('people')}>Invites</Button>
                  <Button variant="solid" onClick={() => setPlace({ part: null })}>
                    <UserPlus size={15} strokeWidth={2.25} /> Add member
                  </Button>
                </div>
              )}
              <Stage people={people} onEmptySeat={isOwner ? () => setOpen('people') : undefined} onVacant={isOwner ? (part) => setPlace({ part }) : undefined} />
            </>
          )}

          {tab === 'setlists' &&
            (setlists.length ? (
              <ul className="m-0 flex list-none flex-col gap-3 p-0">
                {setlists.map((concert) => (
                  <li key={concert.slug}>
                    <SetlistCard concert={concert} />
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>{membership ? 'Every event has a setlist of its own. Make an event, and put songs on it.' : concerts.length ? 'The band keeps its setlists to itself.' : 'No setlists yet.'}</Empty>
            ))}

          {tab === 'events' && (
            <>
              {membership && (
                <div className="mb-4 flex justify-end">
                  <Button variant="solid" onClick={() => setOpen('event')}>
                    <CalendarPlus size={15} strokeWidth={2.25} /> New event
                  </Button>
                </div>
              )}
              {coming.length ? <Posters events={coming} /> : <Empty>Nothing planned.</Empty>}
              {past.length > 0 && (
                <>
                  <SectionHead title="Played" className="mt-12" />
                  <Posters events={past} />
                </>
              )}
            </>
          )}
        </TabPanel>
      </Page>

      {membership && <EventSheet open={open === 'event'} onClose={close} onMade={(slug) => void navigate(eventPath(band.slug, getContent().getConcert(slug) ?? { slug }))} />}
      {open === 'song' && (
        <AddSong concert={all} onClose={close} onAdded={toSong} onOpen={toSong} />
      )}
      {isOwner && (
        <>
          <EditBand open={open === 'edit'} onClose={close} />
          <PeopleSheet open={open === 'people'} onClose={close} />
          <AddMember open={place !== null} part={place?.part ?? null} onClose={() => setPlace(null)} onAdded={page.again} />
        </>
      )}
      <CircleSheet of={open === 'followers' && remote ? { who: 'band', of: remote.bandId } : null} count={page.value?.followers ?? 0} onClose={close} />
    </>
  )
}

/** Leads to everybody else who is there. Guests cannot look for people. */
function From({ place, find }: { place: string; find: boolean }) {
  const look = 'sc-tight mt-3 flex w-fit items-center gap-1.5 text-[15px] text-ink-2'
  const inside = (
    <>
      <MapPin aria-hidden size={16} strokeWidth={2} className="text-ink-3" />
      {place}
    </>
  )
  return find ? (
    <Link to={`/discover?q=${encodeURIComponent(place)}`} className={`${look} transition-colors duration-150 hover:text-ink`}>
      {inside}
    </Link>
  ) : (
    <p className={`${look} m-0`}>{inside}</p>
  )
}

/** Somebody who was here before there were profiles. Said once, on their band's page, and in the way of nothing. */
function Unfinished() {
  return (
    <Link to="/welcome" className="group mb-3 flex items-center gap-4 rounded-lg bg-accent-soft px-5 py-4 text-accent transition-transform duration-150 active:scale-[0.99]">
      <span className="min-w-0 flex-1 text-[15.5px] leading-snug font-medium">Musicians have profiles now. Make yours in a minute.</span>
      <ArrowRight size={18} strokeWidth={2} className="shrink-0 transition-transform duration-200 ease-[var(--ease-smooth)] group-hover:translate-x-0.5" />
    </Link>
  )
}

/** What the band is getting ready for. The reason most people open this page. */
function NextUp({ concert }: { concert: Concert }) {
  const { band, setlistItems } = useContent()
  const { memberId } = usePrefs()
  const items = setlistItems(concert)
  const count = songsIn(items)
  const mine = memberId ? items.filter((item) => rolesInSong(item, memberId).length > 0).length : 0
  const facts = [when(concert.date, concert.startsAt), concert.venue].filter(Boolean).join(' · ')
  return (
    <Link
      to={eventPath(band.slug, concert)}
      className="group relative mb-8 flex items-center gap-5 overflow-hidden rounded-xl bg-card p-5 transition-[background-color,transform] duration-200 ease-out hover:bg-sunk active:scale-[0.993] sm:p-6"
    >
      {concert.photo && (
        <span className="relative block aspect-[4/5] w-16 shrink-0 overflow-hidden rounded-md bg-sunk sm:w-20">
          <PosterPhoto photo={concert.photo} />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="sc-label block">Next up</span>
        <span className="sc-tight mt-1 block text-[clamp(22px,4vw,30px)] leading-tight font-medium text-balance">{concert.title}</span>
        <span className="mt-1.5 block text-[14.5px] text-ink-2">{facts || 'Date to be confirmed'}</span>
        {count > 0 && (
          <span className="mt-0.5 block text-[14.5px] text-ink-3">
            {songsWord(count)}
            {mine > 0 && <span className="text-accent">, you&rsquo;re on {mine}</span>}
          </span>
        )}
      </span>
      <ArrowRight size={19} strokeWidth={2} className="shrink-0 text-ink-3 transition-transform duration-200 ease-[var(--ease-smooth)] group-hover:translate-x-0.5" />
      {count > 2 && <ShowRiver concert={concert} className="absolute inset-x-0 bottom-0 h-5 w-full" />}
    </Link>
  )
}

function SetlistCard({ concert }: { concert: Concert }) {
  const { band, setlistItems } = useContent()
  const items = setlistItems(concert)
  const count = songsIn(items)
  const runtime = runtimeOf(items)
  const first = items.flatMap((item) => (item.kind === 'song' ? [item.song_.title] : [])).slice(0, 3)
  const facts: ReactNode[] = [songsWord(count), runtime !== null && `≈${formatDuration(runtime)}`, when(concert.date)].filter(Boolean)
  return (
    <div className="group relative overflow-hidden rounded-lg bg-card transition-colors duration-200 hover:bg-sunk">
      <Link to={setlistPath(band.slug, concert)} className="flex items-center gap-4 p-5 pb-7">
        <span className="min-w-0 flex-1">
          <span className="sc-tight block text-[21px] leading-tight font-medium">{concert.title}</span>
          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] text-ink-2">
            {facts.join(' · ')}
            {concert.setlistPrivate && !band.isPrivate && (
              <Chip>
                <Lock size={11} strokeWidth={2.5} /> private
              </Chip>
            )}
          </span>
          {first.length > 0 && <span className="mt-1 block truncate text-[13.5px] text-ink-3">{first.join(', ')}{count > first.length && '…'}</span>}
        </span>
        <ArrowRight size={18} strokeWidth={2} className="shrink-0 text-ink-3 transition-transform duration-200 ease-[var(--ease-smooth)] group-hover:translate-x-0.5" />
      </Link>
      {count > 2 && <ShowRiver concert={concert} className="absolute inset-x-0 bottom-0 h-4 w-full" />}
    </div>
  )
}

function Posters({ events }: { events: readonly Concert[] }) {
  const { band } = useContent()
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {events.map((concert) => (
        <div key={concert.slug} className="@container">
          <EventPoster to={eventPath(band.slug, concert)} title={concert.title} date={concert.date} time={concert.startsAt} venue={concert.venue} photo={concert.photo} />
        </div>
      ))}
    </div>
  )
}

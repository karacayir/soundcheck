import { CornerDownRight, Pencil, Printer } from 'lucide-react'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { rolesInSong, useContent } from '@/content'
import type { SetlistItem } from '@/content/types'
import { Dot, Page, PageAura, PageHead, TopBar } from '@/app/Shell'
import { River } from '@/design/dust/River'
import { tempoHeat, type Stretch } from '@/design/dust/heat'
import { Chip, Empty, IconButton, Num, SectionHead, Stats, cx } from '@/design/primitives'
import { useAccount } from '@/features/account/account'
import { EventSheet } from '@/features/event/EventSheet'
import { Rsvp } from '@/features/event/Rsvp'
import { estimateSeconds } from '@/features/music/chart'
import { IdentityButton, IdentitySheet } from '@/features/session/IdentityPicker'
import { usePrefs } from '@/features/session/prefs'
import { setHeat } from './ShowRiver'
import { NotFound } from '@/routes/NotFound'

export function SetlistScreen() {
  const { bandSlug, concertSlug } = useParams()
  const { band, getConcert, setlistItems } = useContent()
  const { membership } = useAccount()
  const concert = getConcert(concertSlug)
  const prefs = usePrefs()
  const [identityOpen, setIdentityOpen] = useState(false)
  const [editing, setEditing] = useState(false)

  const items = useMemo(() => (concert ? setlistItems(concert) : []), [concert, setlistItems])

  const runtime = useMemo(() => {
    let seconds = 0
    let known = 0
    let unknown = 0
    for (const item of items) {
      if (item.kind === 'break') {
        seconds += (item.minutes ?? 0) * 60
        continue
      }
      const estimate = estimateSeconds(item.song_)
      if (estimate === null) unknown += 1
      else {
        seconds += estimate
        known += 1
      }
    }
    return { seconds, known, unknown }
  }, [items])

  const river = useRowStretches(items, prefs.memberId)

  if (!concert || bandSlug !== band.slug) return <NotFound />

  const songCount = items.filter((i) => i.kind === 'song').length
  const myCount = prefs.memberId
    ? items.filter((i) => rolesInSong(i, prefs.memberId).length > 0).length
    : 0
  const base = `/bands/${band.slug}/${concert.slug}`

  return (
    <>
      <TopBar back={`/bands/${band.slug}`} backLabel={band.name} title={concert.title} />
      <PageAura heat={setHeat(items)} />

      <Page>
        <PageHead
          title={concert.title}
          kicker={
            concert.date || concert.venue ? (
              <>
                {concert.date && (
                  <span>
                    {concert.date}
                    {concert.startsAt && `, ${concert.startsAt}`}
                  </span>
                )}
                {concert.date && concert.venue && <Dot />}
                {concert.venue && <span>{concert.venue}</span>}
              </>
            ) : undefined
          }
        >
          <div className="flex flex-wrap items-center gap-3">
            <IdentityButton onClick={() => setIdentityOpen(true)} />
            {prefs.memberId && (
              <span className="text-[14.5px] text-ink-2">
                You&rsquo;re on <Num className="font-semibold text-accent">{myCount}</Num> of{' '}
                <Num className="font-semibold text-ink">{songCount}</Num>
              </span>
            )}
            <div className="ml-auto flex gap-2">
              {membership && (
                <IconButton aria-label="Edit event" title="Edit event" onClick={() => setEditing(true)}>
                  <Pencil size={16} strokeWidth={2} />
                </IconButton>
              )}
              <Link to={`${base}/print`}>
                <IconButton aria-label="Printable setlist" title="Printable setlist">
                  <Printer size={16} strokeWidth={2} />
                </IconButton>
              </Link>
            </div>
          </div>

          <div className="mt-4">
            <Stats
              items={[
                { label: 'Songs', value: songCount },
                { label: 'Sets', value: items.filter((i) => i.kind === 'break').length + 1 },
                {
                  label: 'Runtime',
                  value: runtime.known > runtime.unknown ? `≈${formatDuration(runtime.seconds)}` : '—',
                },
              ]}
            />
          </div>
        </PageHead>

        {concert.rsvpOpen && <Rsvp concert={concert} />}

        <SectionHead title="Running order">
          Tap a song for words, chords, key and tempo. The dust alongside runs blue where the set is
          slow and orange where it is fast.
        </SectionHead>

        {items.length === 0 ? (
          <Empty>Nothing on this setlist yet.</Empty>
        ) : (
          <div ref={river.ref} className="relative -mx-5 sm:mx-0">
            <River
              vertical
              middle={{ phone: 0, wide: 0.45 }}
              stretches={river.stretches}
              length={river.length}
              className="absolute top-0 left-0 h-full w-[92px] sm:-left-[190px] sm:w-[200px]"
            />
            {items.map((item, index) => (
              <div key={item.kind === 'break' ? `break-${item.position}` : item.song} data-row>
                {item.kind === 'break' ? (
                <BreakRow title={item.title} minutes={item.minutes} />
              ) : (
                <SongRow
                  item={item}
                  base={base}
                  memberId={prefs.memberId}
                  segueFromPrevious={isSegue(items[index - 1])}
                />
              )}
              </div>
            ))}
          </div>
        )}
      </Page>

      {membership && (
        <EventSheet concert={concert} open={editing} onClose={() => setEditing(false)} />
      )}
      <IdentitySheet open={identityOpen} onClose={() => setIdentityOpen(false)} />
    </>
  )
}

function isSegue(item: SetlistItem | undefined): boolean {
  return item?.kind === 'song' && item.segue
}

function SongRow({
  item,
  base,
  memberId,
  segueFromPrevious,
}: {
  item: Extract<SetlistItem, { kind: 'song' }>
  base: string
  memberId: string | null
  segueFromPrevious: boolean
}) {
  const { band, memberName, roleById } = useContent()
  const song = item.song_
  const myRoles = rolesInSong(item, memberId)
  const iPlay = myRoles.length > 0
  const sittingOut = Boolean(memberId) && !iPlay

  const allOthers = band.roles
    .flatMap((role) => item.lineup[role.id] ?? [])
    .filter((id) => id !== memberId)
  // Three names plus a count reads faster than a line that trails off mid-word.
  const others = allOthers.slice(0, 3).map(memberName)
  if (allOthers.length > others.length) others.push(`+${allOthers.length - others.length}`)

  return (
    <Link
      to={`${base}/${song.id}`}
      className={cx(
        'group sc-rule relative flex items-center gap-3 py-4 pr-5 pl-[68px] transition-opacity duration-300',
        'bg-bottom sm:pl-5',
        sittingOut && 'opacity-45 hover:opacity-100',
      )}
    >
      {segueFromPrevious && (
        <span
          aria-hidden
          title="Runs straight on from the previous song"
          className="absolute -top-1.5 left-[78px] text-ink-3 sm:left-[30px]"
        >
          <CornerDownRight size={11} strokeWidth={2.25} />
        </span>
      )}

      <Num
        className={cx(
          'w-6 shrink-0 text-right text-[13px] font-medium',
          iPlay ? 'text-accent' : 'text-ink-3',
        )}
      >
        {String(item.number).padStart(2, '0')}
      </Num>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h3 className="m-0 text-[19px] leading-snug transition-transform duration-300 ease-[var(--ease-smooth)] group-hover:translate-x-1">{song.title}</h3>
          {item.segue && <Chip tone="signal">segue</Chip>}
          {myRoles.length > 0 && (
            <Chip tone="accent">
              {myRoles.map((r) => roleById.get(r)?.label ?? r).join(' + ')}
            </Chip>
          )}
        </div>
        <p className="m-0 mt-0.5 truncate text-[13.5px] text-ink-3">
          {song.artist}
          {song.artist && others.length > 0 && ' · '}
          {others.join(', ')}
        </p>
      </div>

      <div className="flex shrink-0 items-baseline gap-2">
        <Num className="text-[14.5px] font-semibold">{song.key ?? '—'}</Num>
        <Num className="w-7 text-right text-[12.5px] text-ink-3">{song.tempo ?? ''}</Num>
      </div>

    </Link>
  )
}

/** The dust clears for the length of the break; the row just names the gap. */
function BreakRow({ title, minutes }: { title: string; minutes?: number }) {
  return (
    <div className="flex items-baseline gap-3 py-9 pl-[76px] font-mono text-[13px] font-medium text-ink-2 sm:pl-5">
      <span>{title}</span>
      {minutes && <span className="text-ink-3">{minutes} min</span>}
    </div>
  )
}

/** Where each row actually landed, since long titles wrap and rows differ. */
function useRowStretches(items: SetlistItem[], memberId: string | null) {
  const ref = useRef<HTMLDivElement>(null)
  const [river, setRiver] = useState<{ stretches: Stretch[]; length: number }>({
    stretches: [],
    length: 1,
  })

  useLayoutEffect(() => {
    const list = ref.current
    if (!list) return
    const measure = () => {
      const rows = [...list.querySelectorAll<HTMLElement>(':scope > [data-row]')]
      setRiver({
        length: list.offsetHeight,
        stretches: rows.map((row, i) => {
          const item = items[i]!
          const song = item.kind === 'song' ? item.song_ : null
          const sittingOut = memberId !== null && rolesInSong(item, memberId).length === 0
          return {
            from: row.offsetTop,
            to: row.offsetTop + row.offsetHeight,
            heat: song ? tempoHeat(song.tempo) : null,
            presence: sittingOut ? 0.3 : 1,
          }
        }),
      })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(list)
    return () => observer.disconnect()
  }, [items, memberId])

  return { ref, ...river }
}

function formatDuration(seconds: number): string {
  const total = Math.round(seconds / 60)
  const h = Math.floor(total / 60)
  const m = total % 60
  return h > 0 ? `${h}h ${m}m` : `${m}m`
}

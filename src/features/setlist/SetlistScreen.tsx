import { CornerDownRight, GripVertical, Lock, Pencil, Plus, Printer } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Link, useNavigate } from 'react-router-dom'
import { getContent, rolesInSong, useContent } from '@/content'
import { numbered, setlistPath, type Here } from '@/content/at'
import type { SetlistEntry, SetlistItem } from '@/content/types'
import { hush, say } from '@/app/note'
import { ShareButton } from '@/app/ShareButton'
import { Dot, Page, PageAir, PageHead, TopBar } from '@/app/Shell'
import { River } from '@/design/dust/River'
import { tempoHeat, type Stretch } from '@/design/dust/heat'
import { Button, Chip, Empty, IconButton, Num, SectionHead, Stats, cx } from '@/design/primitives'
import { Swipe } from '@/design/Swipe'
import { useAccount } from '@/features/account/account'
import { AddSong } from '@/features/adding/AddSong'
import { Filling, useFilling } from '@/features/adding/Filling'
import { isUnchecked } from '@/features/adding/unchecked'
import { when } from '@/features/band/EventPoster'
import { formatDuration, runtimeOf } from '@/features/band/runtime'
import { EventSheet } from '@/features/event/EventSheet'
import { Rsvp } from '@/features/event/Rsvp'
import { IdentityButton, IdentitySheet } from '@/features/session/IdentityPicker'
import { usePrefs } from '@/features/session/prefs'
import { explain } from '@/lib/backend'
import { bandPath, eventPath, songInShow } from '@/lib/paths'
import { rememberSetlist } from './last'
import { keysOf, moved, without } from './order'
import { takeOff } from './remove'
import { removing, type Words } from './removing'
import { reorder } from './reorder'
import { setHeat } from './ShowRiver'
import { useReorder } from './useReorder'

const TAKEN_OFF: Words = { gone: (what) => `Took ${what} off the setlist.`, stays: (what) => `Could not take ${what} off the setlist.` }

/** An event with its running order, or the running order alone. */
export function SetlistScreen({ here: { concert, setlistOnly, path: base } }: { here: Here }) {
  const { band, songs, setlistItems } = useContent()
  const { membership } = useAccount()
  const prefs = usePrefs()
  const [identityOpen, setIdentityOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [adding, setAdding] = useState(false)
  /** The one that was picked just now. */
  const [fresh, setFresh] = useState<string | null>(null)
  const navigate = useNavigate()
  const mayAdd = Boolean(membership)
  /** There is one, and it is not for whoever is looking. */
  const hidden = Boolean(concert.setlistHidden) && !membership

  // In the same moment as the tap: a phone only opens the keyboard for something that is there by then.
  const openAdding = useCallback(() => flushSync(() => setAdding(true)), [])
  const added = useCallback((slug: string) => {
    setAdding(false)
    setFresh(slug)
  }, [])
  useEffect(() => {
    if (fresh) document.querySelector(`[data-song="${CSS.escape(fresh)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [fresh])
  useEffect(() => {
    if (!mayAdd || adding) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'a' || event.metaKey || event.ctrlKey || event.altKey || document.querySelector('[role=dialog], dialog[open]')) return
      if (/^(INPUT|TEXTAREA|SELECT)$/.test((event.target as HTMLElement).tagName)) return
      event.preventDefault()
      openAdding()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mayAdd, adding, openAdding])

  useEffect(() => rememberSetlist(base), [base])

  const items = useMemo(() => setlistItems(concert), [concert, setlistItems])

  const runtime = useMemo(() => runtimeOf(items), [items])

  const river = useRowStretches(items, prefs.memberId)

  const put = (setlist: SetlistEntry[], after: () => void) => {
    // In one go with letting go of the row, so that nothing jumps.
    flushSync(() => {
      void reorder(concert.slug, setlist).catch((error: unknown) => say({ text: `The order was put back. ${explain(error)}` }))
      after()
    })
  }
  const titleOf = (entry: SetlistEntry) => (entry.kind === 'break' ? entry.title : (songs[entry.song]?.title ?? ''))
  const move = (from: number, to: number) => {
    const before = concert.setlist
    if (to < 0 || to >= before.length || to === from) return
    const { setlist, apart } = moved(before, from, to)
    // A song that ran straight into the next one does not any more, once that is another one.
    const broken = apart.map((entry) => ` ${keysOf([entry])[0] === keysOf([before[from]!])[0] ? 'It' : titleOf(entry)} no longer runs straight on.`).join('')
    put(setlist, () => say({ text: `Moved ${titleOf(before[from]!)}.${broken}`, undo: () => put(before, hush) }))
  }
  /** Only off this setlist. It stays one of the band's songs. */
  const take = (key: string, title: string) => {
    // Somebody else took it off while it was on its way out.
    if (!keysOf(concert.setlist).includes(key)) return
    const { apart } = without(concert.setlist, key)
    removing(TAKEN_OFF, title, () => takeOff(concert.slug, key), { list: () => river.ref.current, also: apart ? ` ${titleOf(apart)} no longer runs straight on.` : '' })
  }
  const onPointerDown = useReorder(river.ref, mayAdd, move)
  /** The same without a finger or a mouse. */
  const onKeyDown = (event: React.KeyboardEvent) => {
    const by = event.altKey ? { ArrowUp: -1, ArrowDown: 1 }[event.key] : undefined
    const row = (event.target as Element).closest('[data-row]')
    if (!by || !row || !mayAdd) return
    event.preventDefault()
    const at = [...river.ref.current!.querySelectorAll(':scope > [data-row]')].indexOf(row)
    move(at, at + by)
    // It loses the focus when it is put in somewhere else.
    ;(event.target as HTMLElement).focus()
  }

  const keys = keysOf(concert.setlist)
  const songCount = items.filter((i) => i.kind === 'song').length
  const myCount = prefs.memberId
    ? items.filter((i) => rolesInSong(i, prefs.memberId).length > 0).length
    : 0
  const facts = (concert.date || concert.venue) && (
    <>
      {concert.date && <span>{when(concert.date, concert.startsAt)}</span>}
      {concert.date && concert.venue && <Dot />}
      {concert.venue && <span>{concert.venue}</span>}
    </>
  )

  return (
    <>
      <TopBar back={bandPath(band.slug)} backLabel={band.name} title={concert.title} />
      <PageAir heat={setHeat(items)} />

      <Page>
        <PageHead
          title={concert.title}
          kicker={
            <>
              {setlistOnly ? (
                <Link to={eventPath(band.slug, concert)} className="flex min-w-0 flex-1 flex-wrap items-center gap-2 transition-colors duration-150 hover:text-ink">
                  <span>Setlist</span>
                  <Dot />
                  {facts || <span>To the event</span>}
                </Link>
              ) : (
                <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2">{facts}</span>
              )}
              <ShareButton what={setlistOnly ? 'setlist' : 'event'} path={base} title={concert.title} forBand={setlistOnly && concert.setlistPrivate} className="-my-2.5" />
            </>
          }
        >
          {!hidden && (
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
          )}

          {!hidden && (
            <div className="mt-4">
              <Stats
                items={[
                  { label: 'Songs', value: songCount },
                  { label: 'Sets', value: items.filter((i) => i.kind === 'break').length + 1 },
                  {
                    label: 'Runtime',
                    value: runtime === null ? '—' : `≈${formatDuration(runtime)}`,
                  },
                ]}
              />
            </div>
          )}
        </PageHead>

        {/* Guests come for this. The band comes for the songs. */}
        {concert.rsvpOpen && !membership && !setlistOnly && <Rsvp concert={concert} />}

        <SectionHead
          title={
            <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
              <span className="whitespace-nowrap">Running order</span>
              {/* Without the rest of the event. */}
              {!setlistOnly && items.length > 0 && <ShareButton what="setlist" size="sm" path={setlistPath(band.slug, concert)} title={concert.title} forBand={concert.setlistPrivate} />}
              {concert.setlistPrivate && !band.isPrivate && (
                <button type="button" onClick={() => setEditing(true)} aria-label="Private. Change who can see the setlist" title="Only the band can see it" className="flex transition-opacity duration-150 hover:opacity-80">
                  <Chip>
                    <Lock size={11} strokeWidth={2.5} /> private
                  </Chip>
                </button>
              )}
            </span>
          }
          action={
            mayAdd && (
              <Button variant="solid" onClick={openAdding} title="Add a song (A)">
                <Plus size={16} strokeWidth={2.5} /> Add song
              </Button>
            )
          }
        >
          {items.length > 0 && (
            <>
              The grain along the edge is the tempo: blue is slow, orange is fast.
              {mayAdd && songCount > 0 && (
                <>
                  {/* A mouse finds the cross by itself, as soon as it is on a song. */}
                  <span className="[@media(hover:hover)]:hidden">{items.length > 1 ? ' Hold a song to move it, swipe it left to take it off.' : ' Swipe a song left to take it off.'}</span>
                  {items.length > 1 && <span className="[@media(hover:none)]:hidden"> Drag a song to move it.</span>}
                </>
              )}
            </>
          )}
        </SectionHead>

        {hidden ? (
          <Empty>The band keeps this setlist to itself.</Empty>
        ) : items.length === 0 ? (
          <Empty>Nothing on this setlist yet.</Empty>
        ) : (
          <div ref={river.ref} onPointerDown={onPointerDown} onKeyDown={onKeyDown} className={cx('relative -mx-5 sm:mx-0', mayAdd && 'sc-sortable')}>
            <River
              vertical
              middle={{ phone: 0, wide: 0.5 }}
              density={0.28}
              stretches={river.stretches}
              length={river.length}
              className="absolute top-0 left-0 h-full w-[22px] sm:-left-[34px] sm:w-[34px]"
            />
            {items.map((item, index) => (
              <div
                key={keys[index]}
                data-row
                data-song={item.kind === 'song' ? item.song : undefined}
                className={cx(item.kind === 'song' && item.song === fresh && 'sc-arrive')}
              >
                {item.kind === 'break' ? (
                  <BreakRow title={item.title} minutes={item.minutes} />
                ) : (
                  <SongRow
                    item={item}
                    base={base}
                    memberId={prefs.memberId}
                    segueFromPrevious={isSegue(items[index - 1])}
                    member={mayAdd}
                    onRemove={() => take(keys[index]!, item.song_.title)}
                  />
                )}
              </div>
            ))}
          </div>
        )}

        {mayAdd && items.length > 0 && (
          <button
            type="button"
            onClick={openAdding}
            className="group -mx-5 flex w-[calc(100%+2.5rem)] items-center gap-3 py-5 pr-5 pl-5 text-left text-ink-3 transition-colors hover:text-ink sm:mx-0 sm:w-full"
          >
            <span className="flex w-6 shrink-0 justify-end">
              <Plus size={17} strokeWidth={2.25} className="text-accent transition-transform duration-300 ease-[var(--ease-smooth)] group-hover:rotate-90" />
            </span>
            <span className="sc-tight text-[17px] font-medium">Add a song</span>
          </button>
        )}

        {concert.rsvpOpen && membership && !setlistOnly && (
          <div className="pt-14">
            <Rsvp concert={concert} />
          </div>
        )}
      </Page>

      {adding && (
        <AddSong concert={concert} onClose={() => setAdding(false)} onAdded={added} onOpen={(slug, write) => void navigate(songInShow(base, numbered(getContent().songs[slug]!)) + (write ? '?edit' : ''))} />
      )}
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
  member,
  onRemove,
}: {
  item: Extract<SetlistItem, { kind: 'song' }>
  base: string
  memberId: string | null
  segueFromPrevious: boolean
  /** Of the band, and not a guest. */
  member: boolean
  onRemove: () => void
}) {
  const { band, firstName, roleById } = useContent()
  const song = item.song_
  const myRoles = rolesInSong(item, memberId)
  const iPlay = myRoles.length > 0
  const allOthers = band.roles
    .flatMap((role) => item.lineup[role.id] ?? [])
    .filter((id) => id !== memberId)
  // Until somebody says who plays it, it is everybody's.
  const sittingOut = Boolean(memberId) && !iPlay && Object.keys(item.lineup).length > 0
  const filling = useFilling(item.song)
  // Three names plus a count reads faster than a line that trails off mid-word.
  const others = allOthers.slice(0, 3).map(firstName)
  if (allOthers.length > others.length) others.push(`+${allOthers.length - others.length}`)

  return (
    <Swipe on={member} word="Remove" name={`Take ${song.title} off the setlist`} onAway={onRemove} className="sc-rule bg-bottom">
      {(cross) => (
        <>
          <div className="group relative sm:[&>.sc-cross]:-right-2 sm:[&>.sc-cross]:w-7">
            <Link
              to={songInShow(base, numbered(song))}
              className={cx(
                'relative flex items-center gap-3 py-4 px-5 transition-opacity duration-300',
                sittingOut && 'opacity-45 group-hover:opacity-100',
              )}
            >
              {segueFromPrevious && (
                <span
                  aria-hidden
                  title="Runs straight on from the previous song"
                  className="absolute -top-1.5 left-[30px] text-ink-3"
                >
                  <CornerDownRight size={11} strokeWidth={2.25} />
                </span>
              )}

              <Num
                className={cx(
                  'relative w-6 shrink-0 text-right text-[13px] font-medium',
                  iPlay ? 'text-accent' : 'text-ink-3',
                )}
              >
                <span className={cx(member && 'transition-opacity duration-200 [@media(hover:hover)]:group-hover:opacity-0')}>{String(item.number).padStart(2, '0')}</span>
                {member && (
                  <GripVertical
                    aria-hidden
                    size={16}
                    strokeWidth={2.25}
                    className="absolute top-1/2 right-0 -translate-y-1/2 cursor-grab text-ink-3 opacity-0 transition-opacity duration-200 [@media(hover:hover)]:group-hover:opacity-100"
                  />
                )}
              </Num>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <h3 className="m-0 text-[19px] leading-snug transition-transform duration-300 ease-[var(--ease-smooth)] group-hover:translate-x-1">{song.title}</h3>
                  {item.segue && <Chip tone="signal">segue</Chip>}
                  {member && !filling && isUnchecked(song) && <Chip>not checked</Chip>}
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
                <Num key={song.key} className={cx('text-[14.5px] font-semibold', filling && '[animation:sc-fade_300ms]')}>{song.key ?? '—'}</Num>
                <Num key={`${song.tempo}`} className={cx('w-7 text-right text-[12.5px] text-ink-3', filling && '[animation:sc-fade_300ms]')}>{song.tempo ?? ''}</Num>
              </div>
            </Link>
            {cross}
          </div>
          {filling && <Filling {...filling} className="pr-5 pb-4 pl-14" />}
        </>
      )}
    </Swipe>
  )
}

/** The dust clears for the length of the break; the row just names the gap. */
function BreakRow({ title, minutes }: { title: string; minutes?: number }) {
  return (
    <div className="flex items-baseline gap-3 py-9 pl-5 font-mono text-[13px] font-medium text-ink-2">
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
          const sittingOut = memberId !== null && item.kind === 'song' && Object.keys(item.lineup).length > 0 && rolesInSong(item, memberId).length === 0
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

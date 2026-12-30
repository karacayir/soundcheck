import { ArrowLeft, Check, Link2, ListVideo, Plus, Search, X } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useContent } from '@/content'
import { clock } from '@/content/from-database'
import type { Concert, Song } from '@/content/types'
import { arrived, cx, IconButton, Num } from '@/design/primitives'
import { plain } from '../music/stanzas'
import { api, ApiError } from './api'
import { addKnown, addNew } from './job'
import type { Wish } from './gather'
import { fits, songKey, useSuggestions, useWanted, videoIn, withoutAsking } from './search'
import type { Found, Meant, Video } from './types'

/** One thing that can be picked: with the arrow keys, Enter, or a finger. */
interface Choice {
  key: string
  pick: () => void
  row: (on: boolean) => ReactNode
}

/**
 * One field for everything: a title, "Get Lucky from the Grammys", or a link.
 * What is known already is there with the first letter, and picking a song puts
 * it on the setlist at once. All the waiting happens later, out of the way.
 */
export function AddSong({ concert, onClose, onAdded, onOpen }: { concert: Concert; onClose: () => void; onAdded: (slug: string) => void; onOpen: (slug: string) => void }) {
  const [typed, setTyped] = useState('')
  /** Looking through the videos of a song, or of whatever was typed when it has no artist. */
  const [versionsOf, setVersionsOf] = useState<Found | null>(null)
  const [at, setAt] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  useSeenHeight()

  const add = useCallback(
    (song: Found, video: Video | null = null, meant: Meant | null = null) => {
      const wish: Wish = { song, video, ...(meant?.by ? { by: meant.by } : {}), ...(meant?.version ? { version: meant.version } : {}) }
      onAdded(addNew(wish, concert.slug))
    },
    [concert.slug, onAdded],
  )
  const look = useCallback((song: Found | null) => {
    setVersionsOf(song)
    setTyped('')
    setAt(0)
    input.current?.focus()
  }, [])

  const own = useOwnSongs(versionsOf ? '' : typed, concert)
  const wanted = useWanted(versionsOf ? '' : typed)
  const link = videoIn(typed) !== null
  // Once it is clear which song was asked for, the shops are asked for that one.
  const { songs, waiting, problem } = useSuggestions(versionsOf ? '' : wanted.meant && !link ? `${wanted.meant.title} ${wanted.meant.artist}` : typed)
  const versions = useVersions(versionsOf, typed)

  const asking = wanted.waiting || waiting
  const choices = useMemo<Choice[]>(() => {
    /** The app finds out by itself what is played in it, and who plays. */
    const unnamed = (video: Video): Found => ({ title: video.title, artist: video.channel, seconds: 0 })
    if (versionsOf) {
      const isSong = versionsOf.artist !== ''
      return [
        ...(typed || !isSong ? [] : [{ key: 'record', pick: () => add(versionsOf), row: (on: boolean) => <SongRow song={versionsOf} on={on} label="The record" /> }]),
        ...versions.videos.map((video) => ({ key: video.id, pick: () => add(isSong ? versionsOf : unnamed(video), video), row: (on: boolean) => <VideoRow video={video} on={on} /> })),
      ]
    }
    const { meant, video } = wanted
    const asked = meant && { title: meant.title, artist: meant.artist, seconds: 0 }
    const mine = own.map(({ slug, song, listed }) => ({
      key: `own ${slug}`,
      pick: () => (listed ? onOpen(slug) : (addKnown(slug, concert.slug), onAdded(slug))),
      row: (on: boolean) => <OwnRow song={song} listed={listed} on={on} />,
    }))
    if (link) {
      return video ? [{ key: video.id, pick: () => add(asked ?? unnamed(video), video, meant), row: (on) => <VideoRow video={video} meant={meant} on={on} /> }] : []
    }
    // The same song from the shops says no more than the band's own.
    const others = songs.filter((song) => !own.some((o) => songKey({ title: o.song.title, artist: o.song.artist ?? '' }) === songKey(song)))
    return [
      ...mine,
      ...wanted.versions.slice(0, 5).map((video) => ({ key: video.id, pick: () => add(asked ?? unnamed(video), video, meant), row: (on: boolean) => <VideoRow video={video} on={on} /> })),
      ...(wanted.versions.length ? others.slice(0, 2) : others).map((song) => ({ key: songKey(song), pick: () => add(song), row: (on: boolean) => <SongRow song={song} on={on} onVersions={() => look(song)} /> })),
      ...(plain(typed).length > 3 && !asking ? [{ key: 'videos', pick: () => look({ title: withoutAsking(typed), artist: '', seconds: 0 }), row: (on: boolean) => <MoreRow typed={withoutAsking(typed)} on={on} /> }] : []),
    ]
  }, [versionsOf, typed, versions.videos, wanted, asking, own, link, songs, add, look, concert.slug, onAdded, onOpen])

  const chosen = Math.min(at, Math.max(0, choices.length - 1))
  useEffect(() => {
    list.current?.querySelector(`[data-choice="${chosen}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [chosen])

  const onKey = (event: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (step) {
      event.preventDefault()
      setAt(Math.min(choices.length - 1, Math.max(0, chosen + step)))
    } else if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault()
      choices[chosen]?.pick()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      if (versionsOf) look(null)
      else onClose()
    } else if (event.key === 'Backspace' && !typed && versionsOf) look(null)
  }

  const busy = versionsOf ? versions.waiting : asking
  const trouble = versionsOf ? versions.problem : wanted.problem || problem
  const nothing = !choices.some((choice) => choice.key !== 'videos')
  const empty = nothing && !busy && !link && (versionsOf ? !trouble : typed.trim().length > 1)

  return (
    <div role="dialog" aria-modal="true" aria-label="Add a song" className="fixed inset-0 z-50" onKeyDown={onKey}>
      <button type="button" aria-label="Close" tabIndex={-1} onClick={onClose} className="absolute inset-0 bg-night/60 backdrop-blur-[3px]" style={{ animation: 'sc-fade 160ms var(--ease-smooth)' }} />
      <div
        onAnimationEnd={arrived}
        className="sc-sh-lg sc-condense safe-t absolute inset-x-0 top-0 mx-auto flex max-h-[var(--sc-seen,100dvh)] max-w-[620px] flex-col overflow-hidden rounded-b-2xl bg-card [animation-duration:240ms] sm:top-[11vh] sm:max-h-[72vh] sm:rounded-2xl"
      >
        <div className="flex items-center gap-1 px-3 pt-3 pb-2">
          <span className="flex size-10 shrink-0 items-center justify-center text-ink-3">
            {versionsOf ? (
              <IconButton size="sm" aria-label="Back to the songs" onClick={() => look(null)}>
                <ArrowLeft size={16} strokeWidth={2.25} />
              </IconButton>
            ) : link ? (
              <Link2 size={19} strokeWidth={2} />
            ) : (
              <Search size={19} strokeWidth={2} />
            )}
          </span>
          <input
            ref={input}
            autoFocus
            type="text"
            role="combobox"
            aria-expanded={choices.length > 0}
            aria-controls="add-song-choices"
            aria-label={versionsOf ? `Which performance of ${versionsOf.title}` : 'Song, artist or YouTube link'}
            placeholder={versionsOf ? 'Live, acoustic, a year, a place…' : 'Song, artist or YouTube link'}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="done"
            maxLength={300}
            value={typed}
            onChange={(e) => {
              setTyped(e.target.value)
              setAt(0)
            }}
            className="sc-tight h-12 min-w-0 flex-1 bg-transparent text-[20px] font-medium text-ink outline-none placeholder:text-ink-3 focus-visible:outline-none"
          />
          <IconButton size="sm" className="mr-1" aria-label={typed ? 'Clear' : 'Close'} onClick={() => (typed ? (setTyped(''), setAt(0), input.current?.focus()) : onClose())}>
            <X size={15} strokeWidth={2.25} />
          </IconButton>
        </div>
        <Waiting on={busy} />

        <div ref={list} id="add-song-choices" role="listbox" aria-label="Songs" className="min-h-0 overflow-y-auto overscroll-contain px-2 pb-3">
          {versionsOf && (
            <p className="m-0 px-3 pt-2 pb-1.5 text-[13.5px] leading-snug text-ink-3">
              {versionsOf.artist ? (
                <>
                  Which <span className="text-ink-2">{versionsOf.title}</span> do you play? The running order comes from the one you pick.
                </>
              ) : (
                <>
                  Videos of <span className="text-ink-2">{versionsOf.title}</span>
                </>
              )}
            </p>
          )}
          {!versionsOf && wanted.meant && !link && (
            <p className="m-0 px-3 pt-2 pb-1.5 text-[13.5px] leading-snug text-ink-3">
              <span className="text-ink-2">{wanted.meant.title}</span> by {wanted.meant.by || wanted.meant.artist}
              {wanted.meant.version && `, ${wanted.meant.version}`}
            </p>
          )}
          {choices.map((choice, i) => (
            <div
              key={choice.key}
              role="option"
              aria-selected={i === chosen}
              data-choice={i}
              onPointerMove={(e) => e.pointerType === 'mouse' && i !== chosen && setAt(i)}
              onClick={choice.pick}
              className={cx(
                'flex min-h-[60px] cursor-pointer items-center gap-3 rounded-md px-3 py-2 transition-[background-color,transform] duration-150 active:scale-[0.985]',
                i === chosen && 'sm:bg-sunk',
              )}
              style={{ animation: 'sc-fade 180ms ease-out' }}
            >
              {choice.row(i === chosen)}
            </div>
          ))}
          {trouble && (
            <p role="status" className="m-0 px-3 py-3 text-[14px] font-medium text-accent">
              {trouble}
            </p>
          )}
          {empty && (
            <Nothing
              typed={withoutAsking(typed)}
              quiet={Boolean(trouble)}
              onAnyway={versionsOf ? undefined : () => add({ title: withoutAsking(typed), artist: '', seconds: 0 })}
            />
          )}
          {!versionsOf && typed.trim().length < 2 && <Hints onTry={(text) => (setTyped(text), input.current?.focus())} />}
        </div>
      </div>
    </div>
  )
}

/** The part of the screen that the keyboard leaves. */
function useSeenHeight(): void {
  useLayoutEffect(() => {
    const seen = window.visualViewport
    if (!seen) return
    const set = () => document.documentElement.style.setProperty('--sc-seen', `${Math.round(seen.height)}px`)
    set()
    seen.addEventListener('resize', set)
    return () => {
      seen.removeEventListener('resize', set)
      document.documentElement.style.removeProperty('--sc-seen')
    }
  }, [])
}

/** What the band has itself, which needs no network at all. */
function useOwnSongs(typed: string, concert: Concert): Array<{ slug: string; song: Song; listed: boolean }> {
  const { songs } = useContent()
  return useMemo(() => {
    const query = withoutAsking(typed)
    const listed = new Set(concert.setlist.flatMap((entry) => (entry.kind === 'song' ? [entry.song] : [])))
    const all = Object.entries(songs).map(([slug, song]) => ({ slug, song, listed: listed.has(slug) }))
    if (plain(query).length < 2) return all.filter((own) => !own.listed).slice(0, 6)
    return all
      .filter(({ song }) => fits(query, { title: song.title, artist: song.artist ?? '' }))
      .sort((a, b) => Number(plain(b.song.title).startsWith(plain(query))) - Number(plain(a.song.title).startsWith(plain(query))))
      .slice(0, 3)
  }, [songs, typed, concert])
}

const found = new Map<string, Video[]>()
/** Other performances of a song. Google counts these questions, so they wait until somebody stops typing. */
function useVersions(song: Found | null, typed: string): { videos: Video[]; waiting: boolean; problem: string } {
  const more = typed.trim()
  const query = song ? `${song.artist} ${song.title} ${more || (song.artist ? 'live' : '')}`.trim() : ''
  const [problem, setProblem] = useState({ query: '', text: '' })
  const [, setRound] = useState(0)
  useEffect(() => {
    if (!query || found.has(query)) return
    const stop = new AbortController()
    const timer = setTimeout(
      () =>
        api.videos(query, stop.signal).then(
          (videos) => (found.set(query, videos), setRound((n) => n + 1)),
          (error: unknown) => !stop.signal.aborted && setProblem({ query, text: error instanceof ApiError ? error.message : 'No connection. Try again when you are online.' }),
        ),
      more ? 600 : 0,
    )
    return () => (clearTimeout(timer), stop.abort())
  }, [query, more])
  const text = problem.query === query ? problem.text : ''
  return { videos: found.get(query) ?? [], waiting: query !== '' && !found.has(query) && !text, problem: text }
}

/* ------------------------------------------------------------------ rows -- */

function Art({ src, wide }: { src?: string | undefined; wide?: boolean }) {
  return (
    <span className={cx('relative block shrink-0 overflow-hidden rounded-xs bg-sunk', wide ? 'h-11 w-[78px]' : 'size-11')}>
      {src && <img src={src} alt="" loading="lazy" decoding="async" className="size-full object-cover" onError={(e) => (e.currentTarget.style.display = 'none')} />}
    </span>
  )
}

function Lines({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="sc-tight block truncate text-[16.5px] leading-snug font-medium">{title}</span>
      <span className="block truncate text-[13.5px] text-ink-3">{children}</span>
    </span>
  )
}

const AddMark = ({ on }: { on: boolean }) => (
  <span aria-hidden className={cx('flex size-8 shrink-0 items-center justify-center rounded-full transition-colors duration-150', on ? 'text-accent sm:bg-accent sm:text-on-accent' : 'text-ink-3')}>
    <Plus size={17} strokeWidth={2.25} />
  </span>
)

function SongRow({ song, on, label, onVersions }: { song: Found; on: boolean; label?: string; onVersions?: () => void }) {
  return (
    <>
      <Art src={song.art} />
      <Lines title={label ?? song.title}>
        {song.artist} {song.seconds > 0 && <Num className="text-[12.5px]">· {clock(song.seconds)}</Num>}
      </Lines>
      {onVersions && (
        <IconButton
          size="sm"
          tabIndex={-1}
          aria-label={`Other versions of ${song.title}`}
          title="Other versions: live, acoustic…"
          onClick={(e) => {
            e.stopPropagation()
            onVersions()
          }}
        >
          <ListVideo size={15} strokeWidth={2} />
        </IconButton>
      )}
      <AddMark on={on} />
    </>
  )
}

function VideoRow({ video, meant, on }: { video: Video; meant?: Meant | null; on: boolean }) {
  return (
    <>
      <Art src={video.art} wide />
      <Lines title={meant ? meant.title : video.title}>
        {meant ? [meant.by || meant.artist, meant.version].filter(Boolean).join(', ') : video.channel} <Num className="text-[12.5px]">· {clock(video.seconds)}</Num>
      </Lines>
      <AddMark on={on} />
    </>
  )
}

/** There is always a way on: what no shop sells, somebody has filmed. */
function MoreRow({ typed, on }: { typed: string; on: boolean }) {
  return (
    <>
      <span className={cx('flex size-11 shrink-0 items-center justify-center rounded-xs bg-sunk transition-colors duration-150', on ? 'text-accent' : 'text-ink-3')}>
        <ListVideo size={18} strokeWidth={2} />
      </span>
      <Lines title="Look for a video">Live, acoustic or by somebody else: {typed}</Lines>
    </>
  )
}

function OwnRow({ song, listed, on }: { song: Song; listed: boolean; on: boolean }) {
  return (
    <>
      <span className="flex size-11 shrink-0 items-center justify-center rounded-xs bg-accent-soft">
        <Num className="text-[13px] font-semibold text-accent">{song.key ?? '·'}</Num>
      </span>
      <Lines title={song.title}>
        {song.artist && `${song.artist} · `}
        {listed ? 'on this setlist' : 'in the band’s book'}
      </Lines>
      {listed ? <Check aria-hidden size={17} strokeWidth={2.25} className="mr-2 shrink-0 text-ink-3" /> : <AddMark on={on} />}
    </>
  )
}

/* ------------------------------------------------------------ the rest -- */

/** A line of light that runs along while something is on its way. It never moves what is below it. */
function Waiting({ on }: { on: boolean }) {
  return (
    <div aria-hidden className={cx('mx-4 h-[2px] overflow-hidden transition-opacity duration-300', on ? 'opacity-100' : 'opacity-0')}>
      <div className="h-full w-1/3 bg-linear-to-r from-transparent via-accent to-transparent" style={{ animation: on ? 'sc-run 1100ms ease-in-out infinite' : 'none' }} />
    </div>
  )
}

const TRY = ['Uptown Funk', 'Get Lucky from the Grammys']
function Hints({ onTry }: { onTry: (text: string) => void }) {
  return (
    <div className="px-3 pt-3 pb-2">
      <p className="m-0 max-w-[46ch] text-[14px] leading-relaxed text-ink-3">
        Type a title and pick it. The words, the running order and the chords come by themselves. If you play another version, say which one, or paste its link.
      </p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {TRY.map((text) => (
          <button
            key={text}
            type="button"
            onClick={() => onTry(text)}
            className="sc-tight h-8 rounded-full bg-sunk px-3 text-[13.5px] font-medium text-ink-2 transition-colors hover:bg-ink hover:text-bg"
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  )
}

function Nothing({ typed, quiet, onAnyway }: { typed: string; quiet: boolean; onAnyway: (() => void) | undefined }) {
  return (
    <div className="px-3 py-3">
      {!quiet && <p className="m-0 mb-2.5 text-[14px] text-ink-3">{onAnyway ? 'No shop knows this one.' : 'No other performance was found.'}</p>}
      {onAnyway && (
        <button type="button" onClick={onAnyway} className="sc-tight h-9 rounded-full bg-sunk px-3.5 text-[14px] font-medium transition-colors hover:bg-ink hover:text-bg">
          Add “{typed}” empty
        </button>
      )}
    </div>
  )
}

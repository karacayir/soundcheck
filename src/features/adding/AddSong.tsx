import { ArrowLeft, FileAudio, Link2, PenLine, Search, X, type LucideIcon } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from 'react'
import { useContent } from '@/content'
import { clock } from '@/content/from-database'
import type { Concert, Song } from '@/content/types'
import { cx, IconButton, Num } from '@/design/primitives'
import { useSeenHeight } from '@/lib/useSeenHeight'
import { plain } from '../music/stanzas'
import { api, ApiError } from './api'
import type { Wish } from './gather'
import { addBlank, addKnown, addNew, addRecorded } from './job'
import { hearRecording } from './recording'
import { MoreRow, NewRow, OwnRow, SongRow, VideoRow } from './rows'
import { fits, songKey, useSuggestions, useWanted, videoIn, withoutAsking } from './search'
import { NoSound, readyToHear, SOUND_FILES, titleFromFile, type Sound } from './sound-file'
import type { Found, Meant, Video } from './types'

/** One thing that can be picked: with the arrow keys, Enter, or a finger. */
interface Choice {
  key: string
  pick: () => void
  row: (on: boolean) => ReactNode
}

/** What the field is for when it does not look for a song. `before`: what was in it until then. */
type Step =
  /** The videos of a song, or of whatever was typed when it has no artist. */
  | { kind: 'versions'; song: Found }
  | { kind: 'blank'; before: string }
  | { kind: 'recording'; before: string; file: File }

interface Props {
  concert: Concert
  onClose: () => void
  onAdded: (slug: string) => void
  /** `write`: with the tools out, because there is nothing to read in it yet. */
  onOpen: (slug: string, write?: boolean) => void
}

/**
 * One field for everything: a title, "Get Lucky from the Grammys", or a link.
 * What is known already is there with the first letter, and picking a song puts
 * it on the setlist at once. All the waiting happens later, out of the way.
 * Two ways need no search, and are always there: a blank chart and a recording.
 */
export function AddSong({ concert, onClose, onAdded, onOpen }: Props) {
  const [typed, setTyped] = useState('')
  const [step, setStep] = useState<Step | null>(null)
  const [at, setAt] = useState(0)
  /** Picked, while the recording is still being read. */
  const [held, setHeld] = useState<((sound: Sound) => void) | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const files = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  useSeenHeight()

  const versionsOf = step?.kind === 'versions' ? step.song : null
  const file = step?.kind === 'recording' ? step.file : null
  /** They say themselves what it is called. */
  const naming = step !== null && !versionsOf
  const title = typed.trim().replace(/\s+/g, ' ')
  const link = !naming && videoIn(typed) !== null

  /** A key that is held down, or a second tap while the next page is on its way, does not add it twice. */
  const isDone = useRef(false)
  const finish = useCallback((how: () => void) => {
    if (isDone.current) return
    isDone.current = true
    how()
  }, [])
  const add = useCallback(
    (song: Found, video: Video | null = null, meant: Meant | null = null) => {
      const wish: Wish = { song, video, ...(meant?.by ? { by: meant.by } : {}), ...(meant?.version ? { version: meant.version } : {}) }
      finish(() => onAdded(addNew(wish, concert.slug)))
    },
    [concert.slug, onAdded, finish],
  )
  const blank = useCallback((title: string) => finish(() => onOpen(addBlank(title, concert.slug), true)), [concert.slug, onOpen, finish])

  const type = useCallback((text: string) => {
    setTyped(text)
    setAt(0)
    setHeld(null)
  }, [])
  const turnTo = useCallback(
    (next: Step | null, text: string) => {
      setStep(next)
      type(text)
      input.current?.focus()
    },
    [type],
  )
  const look = useCallback((song: Found) => turnTo({ kind: 'versions', song }, ''), [turnTo])
  const leave = () => turnTo(null, step && 'before' in step ? step.before : '')
  /** A link is no name for a song, and neither is what was typed to find another performance. */
  const said = link || versionsOf ? '' : naming ? title : withoutAsking(typed)
  const before = step && 'before' in step ? step.before : versionsOf ? '' : typed
  const take = (chosen: File) => {
    const isFromFile = file !== null && title === titleFromFile(file.name)
    const called = titleFromFile(chosen.name)
    // What somebody typed says more than what a file is called, unless that is the same with capitals.
    turnTo({ kind: 'recording', before, file: chosen }, isFromFile || !said || plain(said) === plain(called) ? called : said)
  }
  useEffect(() => {
    if (file) input.current?.select()
  }, [file])

  const { sound, problem: noSound } = useSound(file)
  useEffect(() => {
    if (!sound || !held) return
    setHeld(null)
    held(sound)
  }, [sound, held])

  const own = useOwnSongs(versionsOf ? '' : naming ? title : typed, concert)
  const wanted = useWanted(step ? '' : typed)
  // Once it is clear which song was asked for, the shops are asked for that one.
  const { songs, waiting, problem } = useSuggestions(file ? title : step ? '' : wanted.meant && !link ? `${wanted.meant.title} ${wanted.meant.artist}` : typed)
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
    const mine = own.map(({ slug, song, listed }) => ({
      key: `own ${slug}`,
      pick: () => finish(() => (listed ? onOpen(slug) : (addKnown(slug, concert.slug), onAdded(slug)))),
      row: (on: boolean) => <OwnRow song={song} listed={listed} on={on} />,
    }))
    // The same song from the shops says no more than the band's own.
    const others = songs.filter((song) => !own.some((o) => songKey({ title: o.song.title, artist: o.song.artist ?? '' }) === songKey(song)))
    if (naming) {
      // One letter is enough for a name, but not to look for others like it.
      const similar = plain(title).length > 1 ? own : []
      if (!title || noSound) return []
      if (!file) {
        return [
          { key: 'new', pick: () => blank(title), row: (on) => <NewRow title={title} icon={PenLine} on={on}>A blank chart</NewRow> },
          ...mine.slice(0, similar.length),
        ]
      }
      const record = (song: Found) => setHeld(() => (sound: Sound) => finish(() => onAdded(addRecorded(sound, song, concert.slug))))
      const theirs = similar.map(({ slug, song, listed }) => ({
        key: `own ${slug}`,
        pick: () =>
          setHeld(() => (sound: Sound) =>
            finish(() => {
              if (!listed) addKnown(slug, concert.slug)
              void hearRecording(slug, sound)
              onOpen(slug)
            }),
          ),
        row: (on: boolean) => <OwnRow song={song} listed={listed} on={on} said="In the band’s book. You see what would change first." />,
      }))
      const isThere = similar.some(({ song }) => isCalled(song, title))
      return [
        ...(isThere ? theirs.slice(0, 1) : []),
        { key: 'new', pick: () => record({ title, artist: '', seconds: 0 }), row: (on) => <NewRow title={title} icon={FileAudio} on={on}>A new song, from this recording</NewRow> },
        ...theirs.slice(isThere ? 1 : 0),
        ...others.slice(0, 5).map((song) => ({ key: songKey(song), pick: () => record(song), row: (on: boolean) => <SongRow song={song} on={on} /> })),
      ]
    }
    const { meant, video } = wanted
    const asked = meant && { title: meant.title, artist: meant.artist, seconds: 0 }
    if (link) {
      return video ? [{ key: video.id, pick: () => add(asked ?? unnamed(video), video, meant), row: (on) => <VideoRow video={video} meant={meant} on={on} /> }] : []
    }
    return [
      ...mine,
      ...wanted.versions.slice(0, 5).map((video) => ({ key: video.id, pick: () => add(asked ?? unnamed(video), video, meant), row: (on: boolean) => <VideoRow video={video} on={on} /> })),
      ...(wanted.versions.length ? others.slice(0, 2) : others).map((song) => ({ key: songKey(song), pick: () => add(song), row: (on: boolean) => <SongRow song={song} on={on} onVersions={() => look(song)} /> })),
      ...(plain(typed).length > 3 && !asking ? [{ key: 'videos', pick: () => look({ title: withoutAsking(typed), artist: '', seconds: 0 }), row: (on: boolean) => <MoreRow typed={withoutAsking(typed)} on={on} /> }] : []),
    ]
  }, [versionsOf, naming, file, noSound, title, typed, versions.videos, wanted, asking, own, link, songs, add, blank, finish, look, concert.slug, onAdded, onOpen])

  const chosen = Math.min(at, Math.max(0, choices.length - 1))
  useEffect(() => {
    list.current?.querySelector(`[data-choice="${chosen}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [chosen])

  const onKey = (event: KeyboardEvent) => {
    // A button is pressed with Enter, whatever is chosen in the list.
    const isOnButton = event.target instanceof HTMLButtonElement
    const move = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (move) {
      event.preventDefault()
      setAt(Math.min(choices.length - 1, Math.max(0, chosen + move)))
    } else if (event.key === 'Enter' && !event.nativeEvent.isComposing && !isOnButton) {
      event.preventDefault()
      if (!event.repeat) choices[chosen]?.pick()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      if (step) leave()
      else onClose()
    } else if (event.key === 'Backspace' && !typed && step && !event.repeat && !isOnButton) {
      // Not also the last letter of what comes back.
      event.preventDefault()
      leave()
    }
  }
  const hasFile = (event: DragEvent) => event.dataTransfer.types.includes('Files')

  const busy = versionsOf ? versions.waiting : file ? waiting || (!sound && !noSound) : asking
  const trouble = versionsOf ? versions.problem : naming ? noSound : wanted.problem || problem
  const nothing = !choices.some((choice) => choice.key !== 'videos')
  const empty = nothing && !busy && !link && !naming && (versionsOf ? !trouble : typed.trim().length > 1)
  const name = versionsOf ? `Which performance of ${versionsOf.title}` : naming ? 'Title of the song' : 'Song, artist or YouTube link'

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Add a song"
      className="fixed inset-0 z-50"
      onKeyDown={onKey}
      onDragOver={(e) => hasFile(e) && e.preventDefault()}
      onDrop={(e) => {
        if (!hasFile(e)) return
        // The browser would open it in place of the app.
        e.preventDefault()
        const [dropped] = e.dataTransfer.files
        if (dropped) take(dropped)
      }}
    >
      <button type="button" aria-label="Close" tabIndex={-1} onClick={onClose} className="absolute inset-0 bg-night/60 backdrop-blur-[3px]" style={{ animation: 'sc-fade 160ms var(--ease-smooth)' }} />
      <div
        className="sc-sh-lg sc-arrive safe-t absolute inset-x-0 top-0 mx-auto flex max-h-[var(--sc-seen,100dvh)] max-w-[620px] flex-col overflow-hidden rounded-b-2xl bg-card sm:top-[11vh] sm:max-h-[72vh] sm:rounded-2xl"
      >
        <div className="flex items-center gap-1 px-3 pt-3 pb-2">
          <span className="flex size-10 shrink-0 items-center justify-center text-ink-3">
            {step ? (
              <IconButton size="sm" aria-label="Back to the songs" onClick={leave}>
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
            aria-label={name}
            placeholder={versionsOf ? 'Live, acoustic, a year, a place…' : file ? 'Which song is it?' : naming ? 'What is it called?' : name}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="done"
            maxLength={300}
            value={typed}
            onChange={(e) => type(e.target.value)}
            className="sc-tight h-12 min-w-0 flex-1 bg-transparent text-[20px] font-medium text-ink outline-none placeholder:text-ink-3 focus-visible:outline-none"
          />
          <IconButton size="sm" className="mr-1" aria-label={typed ? 'Clear' : 'Close'} onClick={() => (typed ? (type(''), input.current?.focus()) : onClose())}>
            <X size={15} strokeWidth={2.25} />
          </IconButton>
        </div>
        <Waiting on={busy} />
        {file && <Taken file={file} seconds={sound?.seconds ?? null} onAnother={() => files.current?.click()} />}

        <div ref={list} id="add-song-choices" role="listbox" aria-label="Songs" className="min-h-0 overflow-y-auto overscroll-contain px-2 pb-3">
          {versionsOf && (
            <Said>
              {versionsOf.artist ? (
                <>
                  Which <span className="text-ink-2">{versionsOf.title}</span> do you play? The running order comes from the one you pick.
                </>
              ) : (
                <>
                  Videos of <span className="text-ink-2">{versionsOf.title}</span>
                </>
              )}
            </Said>
          )}
          {naming && !file && <Said>Nothing is looked up. You write the words and the chords yourself, or paste them.</Said>}
          {file && !noSound && <Said>{held ? 'Reading the file. It is added in a moment.' : 'Its parts and chords come from the recording. If there is a record of it, pick that below, and its words come along.'}</Said>}
          {!step && wanted.meant && !link && (
            <Said>
              <span className="text-ink-2">{wanted.meant.title}</span> by {wanted.meant.by || wanted.meant.artist}
              {wanted.meant.version && `, ${wanted.meant.version}`}
            </Said>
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
          {empty && <Nothing typed={withoutAsking(typed)} quiet={Boolean(trouble)} onAnyway={versionsOf ? undefined : () => blank(withoutAsking(typed).slice(0, 300))} />}
          {!step && typed.trim().length < 2 && <Hint />}
        </div>

        {!step && (
          <div role="group" aria-label="Without looking it up" className="flex shrink-0 flex-wrap gap-2 px-5 pt-1 pb-5">
            <Way icon={PenLine} onClick={() => turnTo({ kind: 'blank', before }, said)}>
              Blank chart
            </Way>
            <Way icon={FileAudio} onClick={() => files.current?.click()}>
              Upload a recording
            </Way>
          </div>
        )}
        <input
          ref={files}
          type="file"
          accept={SOUND_FILES}
          aria-label="A recording of the song"
          hidden
          onChange={(e) => {
            const [chosen] = e.target.files ?? []
            // The same file once more is a choice as well.
            e.target.value = ''
            if (chosen) take(chosen)
          }}
        />
      </div>
    </div>
  )
}

const isCalled = (song: Song, title: string) => plain(title) !== '' && plain(song.title) === plain(title)
const nearness = (song: Song, query: string) => (isCalled(song, query) ? 2 : plain(song.title).startsWith(plain(query)) ? 1 : 0)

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
      .sort((a, b) => nearness(b.song, query) - nearness(a.song, query))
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

/** What can be heard in a file. It is looked at before anything is added: a song without a sound would be of no use. */
function useSound(file: File | null): { sound: Sound | null; problem: string } {
  const [read, setRead] = useState<{ file: File; sound: Sound | null; problem: string } | null>(null)
  useEffect(() => {
    if (!file) return
    let isGone = false
    const done = (sound: Sound | null, problem: string) => isGone || setRead({ file, sound, problem })
    readyToHear(file).then(
      (sound) => done(sound, ''),
      (error: unknown) => done(null, error instanceof NoSound ? error.message : 'This file cannot be opened.'),
    )
    return () => void (isGone = true)
  }, [file])
  return file && read?.file === file ? read : { sound: null, problem: '' }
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

function Hint() {
  return (
    <p className="m-0 px-3 pt-3 pb-2 text-[14px] leading-relaxed text-pretty text-ink-3">
      Type a title and pick it. The words, the running order and the chords come by themselves. If you play another version, say which one, or paste its link.
    </p>
  )
}

const Said = ({ children }: { children: ReactNode }) => <p className="m-0 px-3 pt-2 pb-1.5 text-[13.5px] leading-snug text-ink-3">{children}</p>

const PILL = 'sc-tight shrink-0 rounded-full bg-sunk font-medium transition-[background-color,color,transform] duration-150 hover:bg-lift hover:text-ink active:scale-[0.97]'

function Way({ icon: Icon, onClick, children }: { icon: LucideIcon; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={cx(PILL, 'flex h-10 items-center gap-2 px-4 text-[14px] text-ink-2')}>
      <Icon size={15} strokeWidth={2.25} />
      {children}
    </button>
  )
}

/** The recording that the song is made from. */
function Taken({ file, seconds, onAnother }: { file: File; seconds: number | null; onAnother: () => void }) {
  return (
    <div className="mx-5 mt-1 mb-1 flex shrink-0 items-center gap-2.5 text-[13.5px]" style={{ animation: 'sc-fade 180ms ease-out' }}>
      <FileAudio size={15} strokeWidth={2.25} className="shrink-0 text-accent" />
      <span className="min-w-0 truncate text-ink-2">{file.name}</span>
      {seconds !== null && <Num className="shrink-0 text-[12.5px] text-ink-3">{clock(Math.round(seconds))}</Num>}
      <button type="button" onClick={onAnother} className={cx(PILL, 'ml-auto h-8 px-3 text-[12.5px] text-ink-2')}>
        Another file
      </button>
    </div>
  )
}

function Nothing({ typed, quiet, onAnyway }: { typed: string; quiet: boolean; onAnyway: (() => void) | undefined }) {
  return (
    <div className="px-3 py-3">
      {!quiet && <p className="m-0 mb-2.5 text-[14px] text-ink-3">{onAnyway ? 'No shop knows this one.' : 'No other performance was found.'}</p>}
      {onAnyway && (
        <button type="button" onClick={onAnyway} className={cx(PILL, 'max-w-full truncate h-9 px-3.5 text-[14px]')}>
          Blank chart for “{typed}”
        </button>
      )}
    </div>
  )
}

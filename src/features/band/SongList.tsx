import { Check, Plus, Search } from 'lucide-react'
import { useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Problem } from '@/design/form'
import { cx, IconButton, Num } from '@/design/primitives'
import { Swipe } from '@/design/Swipe'
import { plain } from '@/features/music/stanzas'
import { explain } from '@/lib/backend'
import { tick } from '@/lib/haptic'
import { songPath } from '@/lib/paths'
import { copyToMine, isMine } from './songs'
import { useDeleteSong } from './useDeleteSong'

export interface ListedSong {
  /** In the database, when it is from there. */
  id?: string | undefined
  slug: string
  number?: number | null | undefined
  title: string
  artist?: string | null | undefined
  key?: string | null | undefined
  tempo?: number | null | undefined
}

/** From this many on, looking for one is quicker than scrolling to it. */
const MANY = 9

/** A book of songs. Of a band, or of one person. */
export function SongList({
  songs,
  of,
  canTake = false,
  canDelete = false,
  empty,
}: {
  songs: readonly ListedSong[]
  /** The address of the band or the person. */
  of: string
  /** Whoever looks can have a copy among their own. */
  canTake?: boolean
  /** It is the book that is open, and theirs. */
  canDelete?: boolean
  empty: ReactNode
}) {
  const [typed, setTyped] = useState('')
  const [problem, setProblem] = useState('')
  const shown = useMemo(() => {
    const looked = plain(typed)
    return looked ? songs.filter((song) => plain(`${song.title} ${song.artist ?? ''}`).includes(looked)) : songs
  }, [songs, typed])

  const list = useRef<HTMLUListElement>(null)
  const { remove, isListed, question } = useDeleteSong({ list: () => list.current })

  if (!songs.length) return <>{empty}</>
  return (
    <div>
      {songs.length >= MANY && (
        <label className="mb-2 flex h-11 items-center gap-2.5 rounded-full bg-card px-4 text-ink-3 transition-colors duration-150 focus-within:bg-sunk">
          <Search aria-hidden size={16} strokeWidth={2.25} />
          <input
            type="text"
            aria-label="Look for a song"
            placeholder={`Look through ${songs.length} songs`}
            autoComplete="off"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            className="min-w-0 flex-1 bg-transparent text-[16px] text-ink outline-none placeholder:text-ink-3 focus-visible:outline-none"
          />
        </label>
      )}
      <Problem>{problem}</Problem>
      {/* On a phone a row goes all the way to the edge, so that it can be pushed out there. */}
      <ul ref={list} className="-mx-5 my-0 list-none p-0 sm:mx-0">
        {shown.map((song) => (
          <li key={song.slug}>
            <Swipe
              on={canDelete && song.id !== undefined}
              word="Delete"
              name={`Delete ${song.title}`}
              asks={isListed(song.slug)}
              onAway={() => remove(song.slug)}
              className="sc-rule flex items-center bg-bottom px-5 sm:relative sm:px-0 sm:[&>.sc-cross]:-right-5"
            >
              {(cross) => (
                <>
                  <Link to={songPath(of, song)} className="group flex min-w-0 flex-1 items-center gap-3 py-3.5">
                    <span className="min-w-0 flex-1">
                      <span className="sc-tight block truncate text-[17.5px] leading-snug font-medium transition-transform duration-200 ease-[var(--ease-smooth)] group-hover:translate-x-1">{song.title}</span>
                      {song.artist && <span className="mt-0.5 block truncate text-[13.5px] text-ink-3">{song.artist}</span>}
                    </span>
                    <span className="flex shrink-0 items-baseline gap-2">
                      <Num className="text-[14.5px] font-semibold">{song.key ?? ''}</Num>
                      <Num className="w-7 text-right text-[12.5px] text-ink-3">{song.tempo ?? ''}</Num>
                    </span>
                  </Link>
                  {canTake && song.id && <Take song={song} onProblem={setProblem} />}
                  {cross}
                </>
              )}
            </Swipe>
          </li>
        ))}
      </ul>
      {!shown.length && <p className="m-0 py-10 text-center text-[15px] text-ink-3">No song like that.</p>}
      {question}
    </div>
  )
}

function Take({ song, onProblem }: { song: ListedSong; onProblem: (problem: string) => void }) {
  const [mine, setMine] = useState(() => isMine(song.title, song.artist ?? undefined))
  const take = async () => {
    tick()
    setMine(true)
    onProblem('')
    try {
      await copyToMine(song.id!)
    } catch (error) {
      setMine(false)
      onProblem(explain(error))
    }
  }
  const label = mine ? `${song.title} is one of your songs` : `Add ${song.title} to your songs`
  return (
    <IconButton size="sm" className={cx('ml-3', mine && '!bg-transparent !text-accent')} aria-label={label} title={label} onClick={() => !mine && void take()}>
      {mine ? <Check size={16} strokeWidth={2.5} /> : <Plus size={16} strokeWidth={2.25} />}
    </IconButton>
  )
}

import { Check, ListVideo, Plus, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { clock } from '@/content/from-database'
import type { Song } from '@/content/types'
import { cx, IconButton, Num } from '@/design/primitives'
import type { Found, Meant, Video } from './types'

/** Everything that can be picked in the window that adds songs looks like one of these. */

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

export function SongRow({ song, on, label, onVersions }: { song: Found; on: boolean; label?: string; onVersions?: () => void }) {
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

export function VideoRow({ video, meant, on }: { video: Video; meant?: Meant | null; on: boolean }) {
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

function Mark({ icon: Icon, on }: { icon: LucideIcon; on: boolean }) {
  return (
    <span className={cx('flex size-11 shrink-0 items-center justify-center rounded-xs bg-sunk transition-colors duration-150', on ? 'text-accent' : 'text-ink-3')}>
      <Icon size={18} strokeWidth={2} />
    </span>
  )
}

/** There is always a way on: what no shop sells, somebody has filmed. */
export function MoreRow({ typed, on }: { typed: string; on: boolean }) {
  return (
    <>
      <Mark icon={ListVideo} on={on} />
      <Lines title="Look for a video">Live, acoustic or by somebody else: {typed}</Lines>
    </>
  )
}

/** One that there is nowhere else, by the name that they give it. */
export function NewRow({ title, icon, on, children }: { title: string; icon: LucideIcon; on: boolean; children: ReactNode }) {
  return (
    <>
      <Mark icon={icon} on={on} />
      <Lines title={title}>{children}</Lines>
      <AddMark on={on} />
    </>
  )
}

/** `said`: what happens when it is picked, if that is not that it is added. */
export function OwnRow({ song, listed, on, said }: { song: Song; listed: boolean; on: boolean; said?: string }) {
  return (
    <>
      <span className="flex size-11 shrink-0 items-center justify-center rounded-xs bg-accent-soft">
        <Num className="text-[13px] font-semibold text-accent">{song.key ?? '·'}</Num>
      </span>
      <Lines title={song.title}>
        {said ?? `${song.artist ? `${song.artist} · ` : ''}${listed ? 'on this setlist' : 'in the band’s book'}`}
      </Lines>
      {listed && !said ? <Check aria-hidden size={17} strokeWidth={2.25} className="mr-2 shrink-0 text-ink-3" /> : <AddMark on={on} />}
    </>
  )
}

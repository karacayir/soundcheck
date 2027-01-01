import { useCallback, useState, type ReactNode } from 'react'
import { getContent, useContent } from '@/content'
import type { Concert } from '@/content/types'
import { Button, Sheet } from '@/design/primitives'
import { removing, type Words } from '@/features/setlist/removing'
import { deleteSong } from './delete'

const DELETED: Words = { gone: (what) => `Deleted ${what}.`, stays: (what) => `Could not delete ${what}.` }

const plays = (concert: Concert, slug: string) => concert.setlist.some((entry) => entry.kind === 'song' && entry.song === slug)
/** "Friday, Saturday and 3 more". */
function listed(titles: string[]): string {
  const shown = titles.length > 4 ? [...titles.slice(0, 3), `${titles.length - 3} more`] : titles
  return shown.length > 1 ? `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}` : shown[0]!
}

/**
 * Deletes a song from the book. It can be undone, so nobody is asked, unless it
 * is still on a setlist: then somebody may be counting on it.
 */
export function useDeleteSong({ list, leave }: { /** What it is in, on this page. */ list?: () => Element | null; /** For the page of the song itself: goes somewhere else first. */ leave?: (then: () => void) => void } = {}) {
  const { concerts } = useContent()
  const [asked, setAsked] = useState<{ slug: string; title: string; on: string[] } | null>(null)
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])

  const isListed = (slug: string) => concerts.some((concert) => plays(concert, slug))
  const gone = (slug: string) => {
    // Somebody else can have deleted it while the question was open.
    const title = getContent().songs[slug]?.title
    if (title === undefined) return
    const now = () => removing(DELETED, title, () => deleteSong(slug), list ? { list } : {})
    if (leave) leave(now)
    else now()
  }
  const remove = (slug: string) => {
    const on = concerts.filter((concert) => plays(concert, slug)).map((concert) => concert.title)
    if (!on.length) return gone(slug)
    setAsked({ slug, title: getContent().songs[slug]!.title, on })
    setOpen(true)
  }

  const question: ReactNode = asked && (
    <Sheet open={open} onClose={close} title={`Delete ${asked.title}?`}>
      <p className="m-0 max-w-[46ch] text-[16px] leading-relaxed text-ink-2">
        It is on {asked.on.length > 1 ? `${asked.on.length} setlists: ${listed(asked.on)}. It goes from all of them.` : `the setlist of ${asked.on[0]!}, and goes from there too.`}
      </p>
      <div className="mt-6 flex gap-2.5">
        <Button
          size="lg"
          className="flex-1 !bg-red !text-night hover:brightness-110"
          onClick={() => {
            close()
            gone(asked.slug)
          }}
        >
          Delete song
        </Button>
        <Button size="lg" className="flex-1" onClick={close}>
          Keep it
        </Button>
      </div>
    </Sheet>
  )
  return { remove, isListed, question }
}

import { flushSync } from 'react-dom'
import { isSaid, say, type Notice } from '@/app/note'
import { refreshContent } from '@/content/sync'
import { glide } from '@/design/glide'
import { explain } from '@/lib/backend'
import type { Removed } from './remove'

/** What is said about something that goes. `what` is its title, or how many there are. */
export interface Words {
  gone: (what: string) => string
  /** It could not be stored, and is here again. */
  stays: (what: string) => string
}
interface Batch {
  words: Words
  titles: string[]
  removed: Removed[]
  failed: string[]
  undone: boolean
  notice: Notice | null
}

const named = (titles: string[]) => (titles.length === 1 ? titles[0]! : `${titles.length} songs`)
let batch: Batch | null = null

/**
 * Takes something away without asking, and says so. Who takes away several, one
 * after the other, gets all of them back with one Undo. `list`: what it is in,
 * as long as that is on the page.
 */
export function removing(words: Words, title: string, remove: () => Removed, { list, also = '' }: { list?: () => Element | null; /** Something else that is different now. */ also?: string } = {}): void {
  if (!batch || batch.words !== words || !isSaid(batch.notice)) batch = { words, titles: [], removed: [], failed: [], undone: false, notice: null }
  const now = batch
  /** In one go, so that the rest of the page can glide to where it goes. */
  const inOneGo = (how: () => void) => (list ? glide(list(), () => flushSync(how)) : how())
  let one!: Removed
  inOneGo(() => void (one = remove()))
  now.titles.push(title)
  now.removed.push(one)

  const trouble = (text: string) => {
    say({ text })
    // Whatever did get there is shown as it is.
    refreshContent().catch(() => {})
  }
  one.stored.catch((error: unknown) => {
    if (now.undone) return
    now.failed.push(title)
    trouble(`${words.stays(named(now.failed))} ${explain(error)}`)
  })
  const undo = () => {
    now.undone = true
    inOneGo(() => {
      for (const last of now.removed.toReversed()) last.putBack().catch((error: unknown) => trouble(`${named(now.titles)} could not be put back. ${explain(error)}`))
    })
  }
  now.notice = { text: `${words.gone(named(now.titles))}${now.titles.length === 1 ? also : ''}`, undo }
  say(now.notice)
}

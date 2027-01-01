import type { Dataset } from './types'
import { getContent, keepOnTop, nowAt, patchContent } from '.'
import { caughtUp } from './sync'

/**
 * Something that a member changes with one touch: on this device at once, and
 * in the database a moment later, one after the other in the order it was done.
 */

type How = (dataset: Dataset) => Dataset

/** What the database does not have yet, oldest first. It must not disappear when the band is read again. */
const pending: Array<{ band: string; how: How }> = []
keepOnTop((dataset) => pending.reduce((all, { band, how }) => (nowAt(band) === dataset.band.slug ? how(all) : all), dataset))

let queue: Promise<unknown> = Promise.resolve()

export interface Change {
  /** When the database has it. When that fails it was taken back here, and this says why. */
  stored: Promise<void>
  /** It is being undone: from now on what comes from the database counts again. */
  over: () => void
}

export function changeContent({ how, store, back }: { how: How; store: () => Promise<void>; back: How }, band = getContent().band.slug): Change {
  const change = { band, how }
  const over = () => {
    const at = pending.indexOf(change)
    if (at >= 0) pending.splice(at, 1)
  }
  pending.push(change)
  patchContent(how, band)
  const done = queue.then(store)
  queue = done.catch(() => {})
  const stored = done.then(
    () => void caughtUp(band).then(over),
    (error: unknown) => {
      // Somebody can have undone it while it was still trying.
      if (pending.includes(change)) {
        over()
        patchContent(back, band)
      }
      throw error
    },
  )
  return { stored, over }
}

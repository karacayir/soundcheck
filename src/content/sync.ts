import { engine } from '@/features/audio/engine'
import { supabase } from '@/lib/backend'
import type { Kind } from '@/lib/paths'
import { doneAsking, getContent, isKnown, isUnasked, moveBand, nowAt, setDataset, withUnsaved } from '.'
import { datasetFromRows, TABLES, type Rows } from './from-database'

const EVERY_MS = 60_000

const last = new Map<string, number>()
const running = new Map<string, Promise<boolean>>()

export interface Found {
  kind: Kind
  /** Where they are now. Not always where somebody looked. */
  slug: string
}
/** Null: nobody is there, or nobody that this account may see. The two are not told apart. */
export async function findAddress(address: string): Promise<Found | null> {
  const { data, error } = await (await supabase()).rpc('find_address', { address })
  if (error) throw error
  return (data[0] as Found | undefined) ?? null
}

/** Whose event, setlist or song this is. Null: there is none, or none that this account may see. */
export async function findNumber(number: string): Promise<string | null> {
  const { data, error } = await (await supabase()).rpc('find_number', { number: Number(number) })
  if (error) throw error
  return data[0]?.band ?? null
}

/** False when there is no such band, or none that this account may see. */
async function load(slug: string): Promise<boolean> {
  const db = await supabase()
  // Where there is something to show, one try is enough before it is shown.
  const { data: bands, error } = await db.from('bands').select('*').eq('slug', slug).retry(!isUnasked(slug))
  if (error) throw error
  const band = bands[0]
  if (!band) {
    const found = await findAddress(slug)
    if (!found || found.slug === slug) return false
    moveBand(slug, found.slug)
    return load(found.slug)
  }

  const rows = { bands } as Partial<Rows>
  await Promise.all(
    TABLES.filter((table) => table !== 'bands').map(async (table) => {
      const result = await db.from(table).select('*').eq('band_id', band.id)
      if (result.error) throw result.error
      Object.assign(rows, { [table]: result.data })
    }),
  )
  const dataset = datasetFromRows(rows as Rows, slug)
  // Nothing may change under someone who is playing; the next refresh gets it.
  if (dataset && (!isKnown(slug) || !engine.playing)) setDataset(withUnsaved(dataset))
  if (isUnasked(slug)) doneAsking()
  return true
}

/** Fetches a band from the database. Rejects when it cannot; the old copy stays. */
export function refreshContent(of = getContent().band.slug): Promise<boolean> {
  const slug = nowAt(of)
  const already = running.get(slug)
  if (already) return already
  const now = load(slug)
    .then((found) => {
      // It can have been found at another address.
      last.set(nowAt(slug), Date.now())
      return found
    })
    .finally(() => running.delete(slug))
  running.set(slug, now)
  return now
}

/** Once whatever is being fetched is here: that can be from before something was changed. */
export const caughtUp = (of: string): Promise<unknown> => running.get(nowAt(of))?.catch(() => {}) ?? Promise.resolve()

export const isStale = (slug: string) => Date.now() - (last.get(slug) ?? 0) >= EVERY_MS

/** Which bands to have on this device before there is no wifi: see `account.ts`. */
let mine: () => string[] = () => []
export function alsoKeepFresh(bands: () => string[]): void {
  mine = bands
}

function quietly(): void {
  if (document.visibilityState !== 'visible' || engine.playing) return
  for (const slug of new Set([getContent().band.slug, ...mine()])) {
    if (!isStale(slug)) continue
    refreshContent(slug).catch(() => {
      /* offline: what is on the device is what there is */
    })
  }
}

/** Fresh on opening the app, on coming back to it, and when the wifi returns. */
export function keepContentFresh(): void {
  quietly()
  window.addEventListener('online', quietly)
  document.addEventListener('visibilitychange', quietly)
}

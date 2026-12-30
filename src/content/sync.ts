import { engine } from '@/features/audio/engine'
import { supabase } from '@/lib/backend'
import { getContent, isKnown, setDataset, withUnsaved } from '.'
import { datasetFromRows, TABLES, type Rows } from './from-database'

const EVERY_MS = 60_000

const last = new Map<string, number>()
const running = new Map<string, Promise<boolean>>()

/** False when there is no such band, or none that this account may see. */
async function load(slug: string): Promise<boolean> {
  const db = await supabase()
  const { data: bands, error } = await db.from('bands').select('*').eq('slug', slug)
  if (error) throw error
  const band = bands[0]
  if (!band) return false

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
  return true
}

/** Fetches a band from the database. Rejects when it cannot; the old copy stays. */
export function refreshContent(slug = getContent().band.slug): Promise<boolean> {
  const already = running.get(slug)
  if (already) return already
  const now = load(slug)
    .then((found) => {
      last.set(slug, Date.now())
      return found
    })
    .finally(() => running.delete(slug))
  running.set(slug, now)
  return now
}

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

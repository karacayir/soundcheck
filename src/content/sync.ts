import { engine } from '@/features/audio/engine'
import { supabase } from '@/lib/backend'
import { BAND_SLUG, setDataset, withUnsaved } from '.'
import { datasetFromRows, TABLES, type Rows } from './from-database'

const EVERY_MS = 60_000

let last = 0
let running: Promise<void> | null = null

async function load(): Promise<void> {
  const db = await supabase()
  const { data: bands, error } = await db.from('bands').select('*').eq('slug', BAND_SLUG)
  if (error) throw error
  const band = bands[0]
  if (!band) return

  const rows = { bands } as Partial<Rows>
  await Promise.all(
    TABLES.filter((table) => table !== 'bands').map(async (table) => {
      const result = await db.from(table).select('*').eq('band_id', band.id)
      if (result.error) throw result.error
      Object.assign(rows, { [table]: result.data })
    }),
  )
  const dataset = datasetFromRows(rows as Rows, BAND_SLUG)
  // Nothing may change under someone who is playing; the next refresh gets it.
  if (dataset && !engine.playing) setDataset(withUnsaved(dataset))
}

/** Fetches the band from the database. Rejects when it cannot; the old copy stays. */
export function refreshContent(): Promise<void> {
  running ??= load()
    .then(() => {
      last = Date.now()
    })
    .finally(() => {
      running = null
    })
  return running
}

/** Fresh on opening the app, on coming back to it, and when the wifi returns. */
export function keepContentFresh(): void {
  const quietly = () => {
    if (document.visibilityState !== 'visible' || engine.playing) return
    if (Date.now() - last < EVERY_MS) return
    refreshContent().catch(() => {
      /* offline: what is on the device is what there is */
    })
  }
  quietly()
  window.addEventListener('online', quietly)
  document.addEventListener('visibilitychange', quietly)
}

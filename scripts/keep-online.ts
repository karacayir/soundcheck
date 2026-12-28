/**
 * Supabase pauses a free project after a week with too little going on in its
 * database. Reads a few tables from both, the way a phone would, so that a
 * quiet spell between shows does not take sign-in and editing away. Fails when
 * a database does not answer, which is worth an email by itself.
 *
 *   node scripts/keep-online.ts
 */
import { backendFor } from '../src/lib/backend.ts'

const TABLES = ['bands', 'band_members', 'songs', 'setlist_items', 'events']
const databases = { live: 'soundcheck-live.pages.dev', dev: 'localhost' }

async function read(host: string, table: string): Promise<void> {
  const { url, key } = backendFor(host)
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetch(`${url}/rest/v1/${table}?select=*&limit=50`, {
        headers: { apikey: key },
        signal: AbortSignal.timeout(20_000),
      })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const rows = (await response.json()) as unknown[]
      if (rows.length === 0) throw new Error('nothing in it')
      return
    } catch (error) {
      if (attempt === 3) throw new Error(`${table}: ${error instanceof Error ? error.message : String(error)}`)
      await new Promise((resolve) => setTimeout(resolve, attempt * 5_000))
    }
  }
}

for (const [name, host] of Object.entries(databases)) {
  try {
    for (const table of TABLES) await read(host, table)
    console.log(`The ${name} database is online.`)
  } catch (error) {
    console.error(`The ${name} database did not answer. ${(error as Error).message}`)
    process.exitCode = 1
  }
}

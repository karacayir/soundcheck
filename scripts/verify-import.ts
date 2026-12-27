#!/usr/bin/env tsx
/**
 * Reads the band back through the public API, the way a signed-out phone
 * would, rebuilds the YAML dataset from it and compares the two field by field.
 *
 *   SUPABASE_URL=... SUPABASE_PUBLISHABLE_KEY=... npm run db:verify
 */
import { isDeepStrictEqual } from 'node:util'
import { loadContent } from '../build/load-content.ts'
import { datasetFromRows, TABLES, type Row, type Rows } from '../src/content/from-database.ts'
import { ChartDocSchema } from '../src/features/music/chart-schema.ts'

const url = process.env.SUPABASE_URL
const key = process.env.SUPABASE_PUBLISHABLE_KEY
if (!url || !key) throw new Error('set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY')

const expected = loadContent()

async function get(table: string, query: string): Promise<Row[]> {
  const response = await fetch(`${url}/rest/v1/${table}?${query}`, {
    headers: { apikey: key! },
    signal: AbortSignal.timeout(15_000),
  })
  if (!response.ok) throw new Error(`${table}: ${response.status} ${await response.text()}`)
  return (await response.json()) as Row[]
}

const [band] = await get('bands', `slug=eq.${expected.band.slug}`)
if (!band) throw new Error('band not found through the public API')
const rows = Object.fromEntries(
  await Promise.all(
    TABLES.map(async (table) => {
      if (table === 'bands') return [table, [band]]
      // Private: a signed-out visitor is refused, which the access tests cover.
      if (table === 'song_lyrics') return [table, []]
      return [table, await get(table, `band_id=eq.${band.id}`)]
    }),
  ),
) as Rows
for (const song of rows.songs) ChartDocSchema.parse(song.chart)
const actual = datasetFromRows(rows, expected.band.slug)!

const problems: string[] = []
function compare(path: string, want: unknown, got: unknown): void {
  // undefined and missing mean the same thing in the YAML types
  const plain = (v: unknown) => (v === undefined ? v : (JSON.parse(JSON.stringify(v)) as unknown))
  const [a, b] = [plain(want), plain(got)]
  if (isDeepStrictEqual(a, b)) return
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      compare(`${path}.${k}`, (a as Row)[k], (b as Row)[k])
    }
  } else problems.push(`${path}: yaml ${JSON.stringify(a)} / database ${JSON.stringify(b)}`)
}

// Lyrics are private, so a signed-out reader must not get them.
const publicSongs = Object.fromEntries(
  Object.entries(expected.songs).map(([id, { lyrics: _private, ...song }]) => [id, song]),
)
compare('band', expected.band, actual.band)
compare('songs', publicSongs, actual.songs)
compare('concerts', expected.concerts, actual.concerts)

if (problems.length) {
  console.error(`✗ ${problems.length} difference(s)\n${problems.slice(0, 40).join('\n')}`)
  process.exit(1)
}
console.log(
  `✓ database matches content/: ${rows.band_members.length} members, ${rows.songs.length} songs, ` +
    `${rows.events.length} event(s), ${rows.setlist_items.length} setlist items, ` +
    `${rows.setlist_lineup.length} lineup places`,
)

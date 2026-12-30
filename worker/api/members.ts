import { backendFor } from '../../src/lib/backend.ts'
import type { MayEdit } from './index.ts'

const KNOWN_FOR_MS = 5 * 60_000

/** Asks the database with their own token: it shows everybody only the bands that they are in. */
export function membersOf(hostname: string): MayEdit {
  const { url, key } = backendFor(hostname)
  return async (token) => {
    const mark = `${hostname} ${token}`
    if ((known.get(mark) ?? 0) > Date.now()) return true
    const response = await fetch(`${url}/rest/v1/band_users?select=access&limit=1`, {
      headers: { apikey: key, Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5000),
    })
    const rows = response.ok ? ((await response.json()) as unknown[]) : []
    if (!rows.length) return false
    if (known.size > 500) known.clear()
    known.set(mark, Date.now() + KNOWN_FOR_MS)
    return true
  }
}
const known = new Map<string, number>()

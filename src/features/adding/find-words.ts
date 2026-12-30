import { plain } from '../music/stanzas.ts'
import type { Words } from './types.ts'

const q = encodeURIComponent

/** Asked from the phone itself: they turn away whoever asks for many people at once. */
interface Entry {
  duration: number
  plainLyrics?: string
  syncedLyrics?: string
}

/** The words of the record that is this long. Another length may have other words, but they are still better than none. */
export async function wordsOf(title: string, artist: string, seconds = 0): Promise<Words | null> {
  const lead = artist.replace(/\s*(,|&|\b(ft|feat)\b\.?).*$/i, '')
  const search = async (query: string) => {
    const response = await fetch(`https://lrclib.net/api/search?${query}`, { signal: AbortSignal.timeout(10_000) })
    if (!response.ok) throw new Error(`The lyrics database answered ${response.status}.`)
    return (await response.json()) as Entry[]
  }
  let entries = lead ? await search(`track_name=${q(title)}&artist_name=${q(lead)}`) : []
  if (!entries.some((e) => e.plainLyrics?.trim())) entries = await search(`q=${q(`${lead} ${title}`.trim())}`)
  const usable = entries.filter((e) => e.plainLyrics?.trim())
  const off = (e: Entry) => Math.abs(e.duration - seconds)
  const near = usable.filter((e) => off(e) <= 4)
  const from = near.length ? near : usable.sort((a, b) => off(a) - off(b)).slice(0, 1)
  if (!from.length) return null
  // They copy from each other. What most of them say, with the most stanzas in it, and timed if anybody did that.
  const count = (e: Entry) => from.filter((other) => plain(other.plainLyrics!) === plain(e.plainLyrics!)).length
  const stanzas = (e: Entry) => e.plainLyrics!.split(/\n\s*\n/).length
  const timed = from.filter((e) => e.syncedLyrics)
  const best = [...(timed.length ? timed : from)].sort((a, b) => count(b) - count(a) || stanzas(b) - stanzas(a))[0]!
  const spaced = from.filter((e) => plain(e.plainLyrics!) === plain(best.plainLyrics!)).sort((a, b) => stanzas(b) - stanzas(a))[0]!
  return { text: spaced.plainLyrics!.trim(), timed: best.syncedLyrics ?? null }
}

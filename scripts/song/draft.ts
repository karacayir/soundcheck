/**
 * A song as a file to write in: `songs.local/<song>/song.yaml`. Songs live in the
 * database. A draft is only there while a change waits for `song:save`.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse, stringify } from 'yaml'
import { z } from 'zod'
import { SongSchema } from '../../src/content/schema.ts'
import type { Song } from '../../src/content/types.ts'
import type { FormPart } from './report.ts'
import { slugOf } from '../../src/features/adding/slug.ts'
import { clock, WORK_DIR } from './research.ts'

/** Without the words: they have a file of their own, because the database keeps them apart. */
export function songText({ id, lyrics: _lyrics, ...song }: Song): string {
  return `# A draft. The song itself is in the database, and this goes there with: npm run song:save -- ${id}\n\n${stringify(song, { lineWidth: 0 })}`
}

export function songFromText(id: string, text: string): Song {
  const result = SongSchema.safeParse({ ...(parse(text) as object), id })
  if (!result.success) throw new Error(`the draft of ${id} cannot be read:\n${z.prettifyError(result.error)}`)
  return result.data
}

const inFolder = (slug: string, name: string) => join(WORK_DIR, slug, name)
export const draftOf = (slug: string) => inFolder(slug, 'song.yaml')
const read = (file: string) => (existsSync(file) ? readFileSync(file, 'utf8') : undefined)

export function readDraft(slug: string): Song | null {
  const text = read(draftOf(slug))
  return text === undefined ? null : songFromText(slug, text)
}

/** What the live site was given last. A database that is behind it can be given the same. */
export function lastDraft(slug: string): Song | null {
  const text = read(inFolder(slug, '.cache/song.yaml'))
  return text === undefined ? null : songFromText(slug, text)
}

/** Refuses to write over one that is there. */
export function writeDraft(song: Song): void {
  mkdirSync(inFolder(song.id, '.cache'), { recursive: true })
  writeFileSync(draftOf(song.id), songText(song), { flag: 'wx' })
}

/** Once the live site has it, a draft would only grow old. The last one is kept out of the way. */
export function retireDraft(slug: string): void {
  mkdirSync(inFolder(slug, '.cache'), { recursive: true })
  renameSync(draftOf(slug), inFolder(slug, '.cache/song.yaml'))
}

/** The versions this computer knows, for each database. Anything newer was typed in the app. */
export interface Seen {
  song: number
  words: number
}

const allSeen = (slug: string) => JSON.parse(read(inFolder(slug, 'seen.json')) ?? '{}') as Partial<Record<string, Seen>>

/** The songs that both databases began with are at version 1, and came without words. */
export const seenIn = (slug: string, place: string): Seen => allSeen(slug)[place] ?? { song: 1, words: 0 }

export function markSeen(slug: string, place: string, seen: Seen): void {
  mkdirSync(join(WORK_DIR, slug), { recursive: true })
  writeFileSync(inFolder(slug, 'seen.json'), JSON.stringify({ ...allSeen(slug), [place]: seen }))
}

/* -------------------------------------------------------------- new song -- */

/** A section that nobody sings in is named by where it is. */
function named(form: FormPart[]): Song['structure'] {
  const seen = new Map<string, number>()
  return form.map((part, i) => {
    const label = part.label ?? (i === 0 ? 'Intro' : i === form.length - 1 ? 'Outro' : 'Interlude')
    const id = slugOf(label)
    const times = (seen.get(id) ?? 0) + 1
    seen.set(id, times)
    return { id: times > 1 ? `${id}-${times}` : id, label, bars: part.bars, repeat: 1 }
  })
}

/**
 * What the recording gives away without anybody writing it. The chords are left
 * out on purpose. Filled in from the same measurement that checks them, they
 * would always look right.
 */
export function startSong(song: Pick<Song, 'id' | 'title' | 'artist' | 'meter'>, seconds: number, bpm: number | undefined, form: FormPart[]): Song {
  return SongSchema.parse({
    ...song,
    tempo: bpm && Math.round(bpm),
    duration: clock(seconds),
    notes: [
      'Bar counts worked out from when each line is sung. Nobody has checked them yet.',
      ...(song.meter === '3/4' ? ['It counts in three, which can also be a 6/8.'] : []),
    ].join('\n'),
    structure: named(form),
  })
}

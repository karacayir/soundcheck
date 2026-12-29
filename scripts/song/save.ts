#!/usr/bin/env tsx
/**
 * Puts songs into the database the app reads: the drafts and the words that are
 * in songs.local. A new one can go on a setlist right away.
 *
 *   npm run song:save -- hysteria deli                 the development site
 *   npm run song:save -- --live --setlist february     the live one
 *
 *   npm run song:save -- --setlist february --no-segue hysteria,deli
 *
 * The last one also ends the segue from those songs into the next one there.
 *
 *   npm run song:save -- --timing --setlist february
 *
 * Adds when each line is sung, from the texts that song:check found, so that
 * the page follows the words to the beat. It starts from what is on the site,
 * not from a draft, and leaves alone every section that somebody timed.
 *
 * It signs in with a code by email, like the app, and can do no more than that
 * person can. It shows every change and asks before saving. What somebody has
 * changed in the app meanwhile is left alone, unless the song is named together
 * with --over-edits. The version before stays in song_revisions either way.
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { songFromRow, type SongRow } from '../../src/content/from-database.ts'
import type { Song } from '../../src/content/types.ts'
import type { ChartDoc } from '../../src/features/music/chart-schema.ts'
import type { Json } from '../../src/lib/database.types.ts'
import { fateOf, songChanges, wordChanges } from './changes.ts'
import { columnsFromSong, type SongColumns } from './columns.ts'
import { must, openDatabase, readBook, setlistCalled, songsOn, type Setlist } from './database.ts'
import { lastDraft, markSeen, readDraft, retireDraft, seenIn } from './draft.ts'
import { WORK_DIR, type Research } from './research.ts'
import { addTiming, keepTiming, timingFor } from './timing.ts'

const args = process.argv.slice(2)
const flag = (name: string) => args.includes(name) && args.splice(args.indexOf(name), 1).length > 0
const live = flag('--live')
const overEdits = flag('--over-edits')
const timing = flag('--timing')
const setlist = flag('--setlist') ? (args.shift() ?? '') : undefined
const noSegue = flag('--no-segue') ? (args.shift() ?? '').split(',').filter(Boolean) : []

const { db, place, site } = openDatabase(live)
const terminal = createInterface({ input: process.stdin, output: process.stdout })
const ask = async (question: string) => (await terminal.question(question)).trim()

/** Asks until the answer is one of these, or nothing. */
async function choose<T>(question: string, options: Map<string, T>): Promise<T | undefined> {
  for (;;) {
    const answer = await ask(question)
    if (!answer || options.has(answer)) return options.get(answer)
    console.log(`There is no "${answer}". It can be ${[...options.keys()].join(', ')}.`)
  }
}

/** The song as it is on the site, and when its lines are sung. */
function timedFields(row: SongRow, words: string | undefined): SongColumns {
  const file = join(WORK_DIR, row.slug, 'research.json')
  const found = existsSync(file) ? timingFor(songFromRow(row, words), (JSON.parse(readFileSync(file, 'utf8')) as Research).texts) : null
  if (!found) console.log(`\n${row.title}: no timed words that fit. Has song:check seen it?`)
  const chart = row.chart as unknown as ChartDoc
  return { ...(row as unknown as SongColumns), chart: (found ? addTiming(chart, found.timing) : chart) as unknown as SongColumns['chart'] }
}

function draftFields(draft: Song, row: SongRow | undefined): SongColumns {
  const fields = columnsFromSong(draft)
  return { ...fields, chart: keepTiming(fields.chart as unknown as ChartDoc, row?.chart as unknown as ChartDoc | undefined) as unknown as SongColumns['chart'] }
}

function wordsOf(slug: string): string | undefined {
  const file = join(WORK_DIR, slug, 'lyrics.txt')
  return (existsSync(file) && readFileSync(file, 'utf8').trim()) || undefined
}

try {
  if (live && place !== 'live') throw new Error('--live, or a database of your own: not both')
  // Before asking for a code, so that a mistyped name does not cost one.
  const first = await readBook(db)
  const slugs = setlist === undefined ? args : songsOn(setlistCalled(first, setlist))
  const drafts = new Map(slugs.map((slug) => [slug, timing ? null : (readDraft(slug) ?? (live ? null : lastDraft(slug)))]))
  const unknown = slugs.filter((slug) => !drafts.get(slug) && !first.songs.has(slug))
  if (!slugs.length || unknown.length) {
    throw new Error(unknown.length ? `neither in the database nor a draft here: ${unknown.join(', ')}` : 'which songs?')
  }

  if (noSegue.length && setlist === undefined) throw new Error('--no-segue needs --setlist, to say on which one')
  const elsewhere = noSegue.filter((slug) => !slugs.includes(slug))
  if (elsewhere.length) throw new Error(`not on ${setlist}: ${elsewhere.join(', ')}`)

  console.log(`Saving to ${site}.`)
  const email = await ask('Your email address: ')
  // A typo must not make a new account.
  const sent = await db.auth.signInWithOtp({ email, options: { shouldCreateUser: false } })
  if (sent.error?.code === 'otp_disabled') throw new Error(`there is no account for ${email} on ${site}`)
  must('sending the code', sent)
  const token = await ask('The code from the email: ')
  must('signing in', await db.auth.verifyOtp({ email, token, type: 'email' }))

  // Once more, because somebody may have saved a song while the code was on its way.
  const book = await readBook(db)
  const band_id = book.bandId
  const mine = must('checking who you are', await db.from('band_users').select('access').eq('band_id', band_id))
  if (!mine.length) throw new Error(`this account is not in ${book.band}`)
  const texts = must('reading the words', await db.from('song_lyrics').select('*').eq('band_id', band_id))

  const plans = slugs.map((slug) => {
    const row = book.songs.get(slug)
    const draft = drafts.get(slug)
    const saved = texts.find((text) => text.song_id === row?.id)
    const words = timing ? undefined : wordsOf(slug)
    const fields = timing ? timedFields(row!, saved?.body) : draft && draftFields(draft, row)
    const seen = seenIn(slug, place)
    // Timing goes on top of whatever is there, so there is nothing to overwrite.
    const over = timing || (overEdits && args.includes(slug))
    const inSong = fields ? songChanges(row, fields) : []
    const inWords = words ? wordChanges(saved?.body, words) : []
    const song = fateOf(inSong, row?.version, seen.song, over)
    const text = fateOf(inWords, saved?.version, seen.words, over)
    const segues = noSegue.includes(slug) ? setlistCalled(book, setlist!).items.filter((item) => item.song === slug && item.segue) : []

    console.log(`\n${draft?.title ?? row!.title}${row ? '' : '  (new)'}`)
    for (const line of [...inSong, ...inWords]) console.log(`  ${line}`)
    if (segues.length) console.log(`  segue on ${setlist}: straight into the next song → none`)
    if (song === 'same' && text === 'same' && !segues.length) console.log('  already the same')
    if (draft && song === 'same' && live) retireDraft(slug)
    if (song === 'theirs') console.log(`  LEFT ALONE: the song. Somebody changed it in the app, last on ${row!.updated_at.slice(0, 10)}.`)
    if (text === 'theirs') console.log(`  LEFT ALONE: the words. Somebody changed them in the app, last on ${saved!.updated_at.slice(0, 10)}.`)
    if (song === 'theirs' || text === 'theirs') {
      console.log(`  To replace what is there: npm run song:save -- ${live ? '--live ' : ''}--over-edits ${slug}`)
    }
    return { slug, row, draft, fields, saved, words, seen, song, text, segues }
  })

  // The app only shows songs that are on a setlist.
  const onto = new Map<string, { list: Setlist; like?: string }>()
  const lists = new Map(book.setlists.map((list) => [list.slug, list]))
  for (const { slug, row, draft } of plans) {
    if (book.setlists.some((list) => songsOn(list).includes(slug))) continue
    console.log(`\n${draft?.title ?? row!.title} is on no setlist, so the app shows it nowhere.`)
    const list = await choose(`At the end of which one should it go? (${[...lists.keys()].join(', ')}, or nothing for none) `, lists)
    if (!list) continue
    const others = new Map(list.items.flatMap((item) => (item.song ? [[item.song, item.id] as const] : [])))
    const example = [...others.keys()][0] ?? 'this-love'
    onto.set(slug, { list, like: await choose(`Who plays it? The same people as on which song there? (such as ${example}, or nothing for nobody yet) `, others) })
  }

  const work = plans.filter(({ slug, song, text, segues }) => song === 'save' || text === 'save' || onto.has(slug) || segues.length > 0)
  if (!work.length) console.log('\nNothing to save.')
  else if ((await ask(`\nSave ${work.length} song(s) to ${site}? [y/N] `)).toLowerCase() !== 'y') console.log('Nothing was saved.')
  else {
    for (const { slug, row, draft, fields, saved, words, seen, song, text, segues } of work) {
      let song_id = row?.id
      if (!song_id) {
        song_id = must(slug, await db.from('songs').insert({ band_id, slug, ...fields! }).select('id').single()).id
        if (words) must(`${slug}, words`, await db.from('song_lyrics').insert({ band_id, song_id, body: words }).select())
      } else if (song === 'save' || text === 'save') {
        // Refused when somebody saved it since it was read above. The words always go along:
        // save_song takes leaving them out to mean that there should be none.
        const { error } = await db.rpc('save_song', {
          song: song_id,
          base_version: row!.version,
          fields: (song === 'save' ? fields : row) as Json,
          lyrics: text === 'save' ? words : saved?.body,
          base_lyrics_version: saved?.version,
        })
        if (error) throw new Error(`${slug}: ${error.message}`)
      }
      // A save raises the version of what it changed by one. What stayed theirs was never seen.
      const after = (fate: string, version = 0, known: number) => (fate === 'theirs' ? known : fate === 'save' ? version + 1 : version)
      markSeen(slug, place, { song: after(song, row?.version, seen.song), words: after(text, saved?.version, seen.words) })
      if (draft && song === 'save' && live) retireDraft(slug)

      if (segues.length) {
        const ended = await db.from('setlist_items').update({ segue: false }).in('id', segues.map((item) => item.id)).select('id')
        if (must(`${slug}, segue`, ended).length !== segues.length) throw new Error(`${slug}: the segue could not be changed`)
      }
      const { list, like } = onto.get(slug) ?? {}
      if (list) {
        const position = Math.max(-1, ...list.items.map((item) => item.position)) + 1
        const made = await db.from('setlist_items').insert({ band_id, setlist_id: list.id, position, kind: 'song', song_id }).select('id').single()
        const { id } = must(`${slug}, putting it on ${list.slug}`, made)
        list.items.push({ id, position, song: slug })
        const people = like ? must('who plays', await db.from('setlist_lineup').select('role_id, member_id, position').eq('item_id', like)) : []
        if (people.length) must('who plays', await db.from('setlist_lineup').insert(people.map((p) => ({ ...p, band_id, item_id: id }))).select())
      }
      console.log(`✓ ${draft?.title ?? row!.title}${list ? `, at the end of ${list.slug}` : ''}`)
    }
    console.log('\nThe app shows it the next time it is opened with a connection.')
  }
} catch (error) {
  console.error(`\n✗ ${(error as Error).message}`)
  process.exitCode = 1
} finally {
  terminal.close()
  await db.auth.signOut().catch(() => {})
}

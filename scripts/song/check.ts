#!/usr/bin/env tsx
/**
 * Checks songs against the record: tempo, key, chords, how long each section
 * lasts, and the words. It hears the 30-second previews that shops give away.
 *
 *   npm run song:check -- hysteria               as the band has it in the app
 *   npm run song:check -- --setlist february     everything on a setlist
 *   npm run song:check -- "Muse" "Hysteria"      a new one; also starts its draft
 *
 * To change a song, start a draft with --draft, write in it, and check again. It
 * is what counts until song:save has put it on the live site.
 */
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { songFromRow } from '../../src/content/from-database.ts'
import type { Song } from '../../src/content/types.ts'
import { beatsPerBar, isCompound } from '../../src/features/music/chart.ts'
import { barsFromString } from '../../src/features/music/chart-doc.ts'
import { transposeKey } from '../../src/features/music/transpose.ts'
import { columnsFromSong } from './columns.ts'
import { openDatabase, readBook, setlistCalled, songsOn } from './database.ts'
import { draftOf, markSeen, readDraft, seenIn, startSong, writeDraft } from './draft.ts'
import {
  agreedTempo, chordReport, coverage, fitVerdict, formFromTiming, formProblems, hasChords, keyInNotes, keyVerdict, leftOutInNotes, lineUp, meterVerdict,
  parseTimed, readAlong, readByChart, singAlong, tempoVerdict,
  type FormPart, type Measured, type Verdict,
} from './report.ts'
import { clock, research, slugOf, WORK_DIR, type Research, type Text } from './research.ts'
import { labelStanzas, writeStanzas } from './sections.ts'

const args = process.argv.slice(2)
const flag = (name: string) => args.includes(name) && args.splice(args.indexOf(name), 1).length > 0
const again = flag('--again')
const words = !flag('--no-words')
const newDraft = flag('--draft')
const setlist = flag('--setlist') ? (args.shift() ?? '') : undefined

/** For a mistake of whoever typed the command: what is wrong, without where in the code. */
function stop(why: string): never {
  console.error(why)
  process.exit(1)
}
const orStop = (error: Error) => stop(error.message)

const { db, place } = openDatabase(true)
const book = await readBook(db).catch(orStop)
const songs: Record<string, Song> = {}
/** The songs that wait to be saved. */
const drafts = new Set<string>()
const isThere = (slug: string) => book.songs.has(slug) || existsSync(draftOf(slug))

let slugs = args
let isNew = false
try {
  if (setlist !== undefined) slugs = songsOn(setlistCalled(book, setlist))
  else if (args.length === 2 && !isThere(args[0]!)) {
    const [artist, title] = args as [string, string]
    const slug = slugOf(title)
    if (isThere(slug)) throw new Error(`"${title}" is already there; run: npm run song:check -- ${slug}`)
    songs[slug] = { id: slug, title, artist, meter: '4/4', structure: [], cues: [] } as unknown as Song
    slugs = [slug]
    isNew = true
  }
  for (const slug of isNew ? [] : slugs) {
    const row = book.songs.get(slug)
    const song = readDraft(slug) ?? (row && songFromRow(row))
    if (!song) continue
    songs[slug] = song
    if (newDraft && row && !existsSync(draftOf(slug))) {
      // A chart can say more than a draft can hold. Saved from one, it would lose that.
      if (!isDeepStrictEqual(columnsFromSong(song).chart, row.chart)) throw new Error(`the chart of ${slug} says more than a draft can hold; change it in the app`)
      writeDraft(song)
      markSeen(slug, place, { ...seenIn(slug, place), song: row.version })
    }
    if (existsSync(draftOf(slug))) drafts.add(slug)
  }
} catch (error) {
  orStop(error as Error)
}
const unknown = slugs.filter((slug) => !songs[slug])
if (unknown.length) stop(`neither in the database nor a draft here: ${unknown.join(', ')}`)
if (!slugs.length) stop('which song? For a new one: "Artist" "Title"')

/** Everything is measured in the smallest beats a meter counts, so in 6/8 in eighths. */
const eighths = (song: Song) => (isCompound(song.meter) ? 3 : 1)
const countsPerBar = (song: Song) => beatsPerBar(song.meter) * eighths(song)
const countsPerMinute = (song: Song) => song.tempo && song.tempo * eighths(song)

const secondsOf = (duration?: string) => {
  const [m, s] = (duration ?? '').split(':').map(Number)
  return duration ? m! * 60 + s! : undefined
}

/** What the band leaves out is still on the record, so it is put back in before the two are compared. */
const LEFT_OUT = 'left-out'
for (const slug of slugs) {
  const song = songs[slug]!
  const bars = leftOutInNotes(song.notes)
  if (!bars || !song.tempo) continue
  const seconds = secondsOf(song.duration)
  songs[slug] = {
    ...song,
    duration: seconds ? clock(seconds + (bars * beatsPerBar(song.meter) * 60) / song.tempo) : undefined,
    structure: [{ id: LEFT_OUT, label: 'Left out', repeat: 1, bars }, ...song.structure],
  }
}

/* ------------------------------------------------------- look up, listen -- */

const found = new Map<string, Research>()
const failed = new Map<string, string>()
const waiting = [...slugs]
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let slug = waiting.shift(); slug; slug = waiting.shift()) {
      const song = songs[slug]!
      const wanted = { slug, title: song.title, artist: song.artist ?? '', seconds: secondsOf(song.duration) }
      try {
        found.set(slug, await research(wanted, again))
      } catch (error) {
        failed.set(slug, (error as Error).message)
      }
    }
  }),
)

/** What the tool wrote itself, so that it can tell when somebody corrected it. */
const lyricsOf = (slug: string) => ({ file: join(WORK_DIR, slug, 'lyrics.txt'), kept: join(WORK_DIR, slug, '.cache', 'lyrics.txt') })
const read = (file: string) => (existsSync(file) ? readFileSync(file, 'utf8') : undefined)

/** Words somebody corrected in lyrics.txt are the ones to check, and are never written over. */
for (const [slug, r] of found) {
  const { file, kept } = lyricsOf(slug)
  const text = read(file)
  if (text?.trim() && text !== read(kept)) found.set(slug, { ...r, texts: [{ id: 0, copies: 1, text, timed: r.texts.find((t) => t.timed)?.timed }] })
}

const stanzasOf = (text: Text) => labelStanzas(text.text)
const formOf = (song: Song, r: Research, bpm: number, text = r.texts[0]): FormPart[] =>
  text?.timed ? formFromTiming(parseTimed(text.timed), stanzasOf(text), r.recording.seconds, bpm, countsPerBar(song)) : []

/** The catalogue's tempo at the level the chart counts, or the usual one for a new song. */
function hints(song: Song, r: Research): number[] {
  const { bpm } = r.recording
  const written = countsPerMinute(song)
  if (!bpm) return written ? [written] : []
  const near = written ?? 110
  const folded = [bpm / 2, bpm, bpm * 2].sort((a, b) => Math.abs(Math.log(a / near)) - Math.abs(Math.log(b / near)))[0]!
  return written ? [folded, written] : [folded]
}

function writeJob(song: Song, r: Research): string {
  const dir = join(WORK_DIR, song.id)
  const tempos = hints(song, r)
  const job = {
    key: song.key,
    seconds: r.recording.seconds,
    beats: countsPerBar(song),
    tempos,
    // Bars nobody has written chords for still take their time.
    sections: song.structure.map((s) => ({
      repeat: s.repeat,
      bars: s.chords
        ? resolve(barsFromString(s.chords, song.meter), song.meter)
        : Array.from({ length: s.bars ?? 1 }, () => [{ at: 0, symbol: '?' }]),
    })),
    language: languageOf(r.texts.map((t) => t.text).join('\n')),
    words,
    texts: r.texts.map((text) => {
      const stanzas = stanzasOf(text)
      const lines = text.timed
        ? lineUp(parseTimed(text.timed), stanzas).map(({ at, text: line }) => ({ at, text: line }))
        : stanzas.flatMap((s) => s.lines.map((line) => ({ at: null, text: line })))
      return { id: text.id, lines }
    }),
    form: formOf(song, r, tempos[0] ?? 120).map(({ label, from, to }) => ({ label: label ?? '(nobody sings)', from, to })),
    audio: r.previews,
  }
  writeFileSync(join(dir, 'job.json'), JSON.stringify(job, null, 1))
  return dir
}

/** Saying which language saves the model a second listen. Null lets it find out by itself. */
function languageOf(text: string): 'tr' | 'en' | null {
  if (/[ğışĞİŞ]/.test(text)) return 'tr'
  const all = text.toLowerCase().match(/[a-z']+/g) ?? []
  const common = all.filter((word) => /^(the|you|and|i|to|me|my|it|in|is|on|that)$/.test(word)).length
  return all.length > 0 && common / all.length > 0.12 ? 'en' : null
}

/** `%` spelled out, and positions as a share of the bar. */
function resolve(bars: ReturnType<typeof barsFromString>, meter: string) {
  const [top, bottom] = meter.split('/').map(Number)
  const share = ([n, d]: [number, number]) => (n / d) * (bottom! / top!)
  let last: Array<{ at: number; symbol: string }> = [{ at: 0, symbol: 'N.C.' }]
  return bars.map((bar) => {
    if (!bar.simile) last = bar.chords.map((c) => ({ at: share(c.at), symbol: c.symbol }))
    return last
  })
}

const dirs = slugs.filter((slug) => found.has(slug)).map((slug) => writeJob(songs[slug]!, found.get(slug)!))
if (dirs.length) {
  const [command, ...rest] = (process.env.SONG_PYTHON ?? 'pipx run uv run -q --script').split(' ')
  const code = await new Promise<number>((done) => {
    const child = spawn(command!, [...rest, join(import.meta.dirname, 'listen.py'), ...dirs], { stdio: ['ignore', 'pipe', 'inherit'] })
    child.stdout.on('data', (chunk: Buffer) => {
      for (const line of String(chunk).split('\n')) {
        const [, step, slug, why] = line.match(/^FAILED (\w+) ([\w-]+): (.*)$/) ?? []
        if (slug) failed.set(slug, `could not ${step}: ${why}`)
      }
    })
    child.on('close', (status, signal) => {
      if (signal) {
        console.error(`listening was stopped (${signal})${signal === 'SIGKILL' ? ', most likely because memory ran out' : ''}. Run it again: it goes on where it was.`)
        process.exit(1)
      }
      done(status ?? 1)
    })
  })
  if (code && !failed.size) throw new Error('listening stopped halfway; nothing below would be reliable')
}

/* ---------------------------------------------------------------- report -- */

const paint = (n: number) => (s: string) => (process.stdout.isTTY ? `\x1b[${n}m${s}\x1b[0m` : s)
const MARK: Record<Verdict, string> = { right: paint(32)('✓'), wrong: paint(31)('✗'), unsure: paint(33)('?'), unchecked: paint(2)('·') }
let wrong = 0
function row(mark: Verdict, name: string, text: string) {
  if (mark === 'wrong') wrong += 1
  console.log(`  ${MARK[mark]} ${name.padEnd(8)}${text}`)
}

for (const slug of slugs) {
  const song = songs[slug]!
  console.log(`\n${paint(1)(`${song.title} — ${song.artist}`)}  ${slug}${drafts.has(slug) ? '  (a draft, not saved yet)' : ''}`)
  const r = found.get(slug)
  if (!r || failed.has(slug)) {
    console.log(`  ${MARK.wrong} ${failed.get(slug)}`)
    wrong += 1
    continue
  }
  const dir = join(WORK_DIR, slug)
  const measured = JSON.parse(readFileSync(join(dir, 'measure.json'), 'utf8')) as Measured[]
  const { recording } = r
  const known = book.songs.get(slug)
  if (drafts.has(slug) && known && known.version > seenIn(slug, place).song) {
    row('unsure', 'draft', `somebody changed the song in the app after it was started, last on ${known.updated_at.slice(0, 10)}`)
  }
  if (isNew && meterVerdict(song.meter, measured).heard === 3) song.meter = '3/4'
  const played = agreedTempo(measured, recording.bpm) ?? measured[0]?.bpm
  if (isNew && played) song.tempo = Math.round(played)
  const beats = countsPerBar(song)
  const written = countsPerMinute(song)
  row(recording.confirmed ? 'right' : 'unsure', 'record',
    `${recording.album}, ${clock(recording.seconds)}${recording.confirmed ? ', two shops agree' : ', only one shop has it'}` +
      (recording.others.length ? ` (also exists as ${recording.others.slice(0, 4).join(', ')})` : ''))

  const agreed = agreedTempo(measured, recording.bpm)
  const tempo = tempoVerdict(written, agreed)
  row(tempo, 'tempo', `${song.tempo ?? 'missing'}${tempo === 'right' ? '' : ` → measured ${measured.map((m) => Math.round((m.bpm / eighths(song)) * 10) / 10).join(' and ')}, catalogue ${recording.bpm ?? 'silent'}`}`)

  const meter = meterVerdict(song.meter, measured)
  row(meter.verdict, 'meter', `${song.meter}${meter.verdict === 'wrong' ? ` → counts in ${meter.heard}` : ''}`)

  let whole = false
  const leftOut = leftOutInNotes(song.notes)
  if (song.structure.some(hasChords)) {
    const key = keyVerdict(measured)
    const other = key.verdict === 'wrong' ? transposeKey(song.key, key.shift) : null
    const onPurpose = other !== null && keyInNotes(song.notes) === other
    row(!song.key ? 'wrong' : onPurpose ? 'right' : key.verdict, 'key', (song.key ?? 'missing') +
      (onPurpose ? `; the record is in ${other}, as the notes say` : other ? ` → the record is in ${other}; if that is on purpose, put "The record is in ${other}." in the notes` : '') +
      (measured.some((m) => m.shift) ? '; below, its chords are written in the key of the chart' : ''))
    const { verdict, fit } = fitVerdict(measured)
    const bars = measured.filter((m) => !m.sameAs && m.clear).map((m) => m.clear!)
    const [unclear, heard] = [bars.reduce((n, [c, of]) => n + of - c, 0), bars.reduce((n, [, of]) => n + of, 0)]
    row(verdict, 'fit', `the chart explains ${Math.round(fit * 100)}% of what is played${unclear * 4 > heard ? `; in ${unclear} of ${heard} bars no chord can be made out` : ''}`)
    for (const s of chordReport(song, measured)) {
      if (s.section.id === LEFT_OUT) continue
      const notes = s.problems.map((p) => `bar ${p.bar} ${p.written} → ${p.heard}${p.verdict === 'unsure' ? '?' : ''}`)
      if (!s.section.chords) {
        row('unsure', 'chords', `${s.section.label}: ${s.bars} bars, no chords written yet`)
        continue
      }
      const silent = !hasChords(s.section)
        ? 'nobody plays a chord'
        : `not in the previews${s.like ? `, but written like the ${s.like}, which is right` : ''}`
      row(s.verdict, 'chords', `${s.section.label}: ${notes.join(', ') || (s.verdict === 'unchecked' ? silent : `${s.heard} of ${s.bars} bars heard`)}`)
    }
  } else row('wrong', 'chords', song.structure.length ? 'none written yet' : 'no chart yet')

  if (song.structure.length) {
    const length = coverage(song, recording.seconds, agreed ?? written ?? 120, beats)
    whole = Math.abs(length.chart - length.recording) <= 3
    row(whole ? 'right' : 'wrong', 'length', `chart ${length.chart - leftOut} bars${leftOut ? ` and ${leftOut} left out on purpose` : ''}, recording ${length.recording}`)
  }

  const speed = agreed ?? written ?? 120
  const best = pickText(r, measured)
  if (!best) row('wrong', 'words', r.texts.length ? 'no text matches what is sung' : 'none found for a recording of this length')
  else {
    const stanzas = stanzasOf(best.text)
    // A handful of words fits anywhere.
    const heard = measured
      .filter((m) => !m.sameAs && (m.wordsSung ?? 0) >= 12)
      .flatMap((m) => m.texts?.filter((t) => t.id === best.text.id).map((t) => ({ ...t, m })) ?? [])
    row(heard.length > 0 && best.fit >= 0.7 ? 'right' : 'unsure', 'words',
      `${stanzas.reduce((n, s) => n + s.lines.length, 0)} lines${best.text.id ? '' : ', as corrected in lyrics.txt'}; ` +
        (heard.map((h) => `${Math.round(h.fit * 100)}% of ${h.m.starts === null ? 'a preview' : `${clock(h.m.starts)}–${clock(h.m.starts + h.m.seconds)}`}`).join(', ') || 'too little singing to check') +
        (r.texts.length > 1 ? `; ${r.texts.length - 1} other version(s) fit worse or the same` : ''))
    // A chart of the whole song says which section every line belongs to; the words alone can only guess.
    const sections = whole && best.text.timed ? singAlong(song, parseTimed(best.text.timed), stanzas, speed, beats) : null
    if (sections) {
      const problems = formProblems(sections)
      const sung = sections.filter((s) => s.enters !== null).length
      const form = problems.length === 0 ? 'right' : problems.length * 4 <= sung ? 'unsure' : 'wrong'
      row(form, 'form', problems.join('; ') || `in all ${sung} sections with singing, it starts where the section does`)
    } else {
      const form = formOf(song, r, speed, best.text)
      if (form.length) console.log(paint(2)(`    form       ${form.map((p) => `${p.label ?? '–'} ${p.bars}`).join(' · ')}`))
    }
    if (best.text.id) {
      const text = writeStanzas(sections?.filter((s) => s.lines.length) ?? stanzas)
      for (const file of Object.values(lyricsOf(slug))) writeFileSync(file, text)
    }
  }
  if (isNew) {
    writeDraft(startSong(song, recording.seconds, agreed ?? measured[0]?.bpm, best ? formOf(song, r, speed, best.text) : []))
    markSeen(slug, place, { song: 0, words: 0 })
    drafts.add(slug)
    row('unchecked', 'draft', `started ${relative(process.cwd(), draftOf(slug))}; the key and the chords are still to be written`)
  }
  for (const m of measured.filter((m) => !m.sameAs)) {
    const form = best ? formOf(song, r, speed, best.text) : []
    for (const part of whole && m.read.some((b) => b.row != null) ? readByChart(song, m) : readAlong(m, form)) {
      const where = part.bar ? `bar ${part.bar - leftOut} ${part.label ?? '–'}` : 'somewhere'
      console.log(paint(2)(`    heard      ${where}: | ${part.chords.join(' | ')} |`))
    }
    for (const h of m.heard.filter((h) => h.alike >= 0.6 && h.of >= 2 * h.bars)) {
      console.log(paint(2)(`    repeats    ${h.label ?? ''} ${h.chords}  (${h.of} bars, ${Math.round(h.alike * 100)}% alike)`))
    }
  }
}

/** The text that fits the singing best; the most copied one only breaks a tie. */
function pickText(r: Research, measured: Measured[]): { text: Text; fit: number } | null {
  const scored = r.texts.map((text) => {
    const fits = measured.flatMap((m) => m.texts?.filter((t) => t.id === text.id).map((t) => t.fit) ?? [])
    return { text, fit: fits.length ? fits.reduce((a, b) => a + b) / fits.length : 0 }
  })
  const top = Math.max(0, ...scored.map((s) => s.fit))
  return scored.find((s) => s.fit >= top - 0.02 && s.text.timed) ?? scored.find((s) => s.fit === top) ?? null
}

console.log(wrong ? `\n${wrong} thing(s) to fix.` : '\nNothing contradicts the record.')
if (drafts.size) {
  const which = setlist !== undefined ? `--setlist ${setlist}` : [...drafts].join(' ')
  console.log(`${drafts.size} draft(s) are only on this computer. To put them in the database, with --live for the live site:\nnpm run song:save -- ${which}`)
}
process.exit(wrong ? 1 : 0)

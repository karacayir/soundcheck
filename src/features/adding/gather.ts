import { plain } from '../music/stanzas.ts'
import { asKnown, asOthers, asWritten } from './answers.ts'
import { isAnother, videosOfRecord } from './choose.ts'
import { compose, linesOf, partsFromWords, sheetOf, type Clip, type Composed, type Evidence } from './compose.ts'
import { heardUntil, readLines, readParts, readStyle } from './listening.ts'
import { NoSound } from './sound-file.ts'
import type { ChordsAnswer, Clips, Found, HeardChords, HeardPart, Known, OtherSong, Sheet, SongLines, Source, Video, Words, Written } from './types.ts'

/** Everybody who can be asked about a song. */
export interface Helpers {
  words(song: OtherSong & { seconds?: number }): Promise<Words | null>
  videos(query: string): Promise<Video[]>
  clips(song: Found): Promise<Clips>
  /** Which other songs are played in a performance. */
  others(song: OtherSong, performance: string): Promise<OtherSong[]>
  listen(source: Source, songs: SongLines[], clip: boolean, onText: (text: string) => void): Promise<string>
  chords(audio: string): Promise<string>
  chordsAnswer(id: string): Promise<ChordsAnswer>
  known(song: OtherSong, version: string, thorough: boolean): Promise<Known>
  write(sheet: Sheet): Promise<Written>
  pause(ms: number): Promise<void>
}

export interface Gathered {
  /** The song as far as it is known. Null: nothing yet. */
  song: Composed | null
  style: string | null
  video: Video | null
  /** How much of the performance was listened to, from 0 to 1. */
  heard: number
  words: 'waiting' | 'there' | 'none'
  parts: 'waiting' | 'there' | 'none'
  chords: 'waiting' | 'there' | 'none'
  /** What is missing only because somebody could not be reached: another time it may be there. */
  failed: Missing[]
  /** Of a recording: how much of it has left the phone, from 0 to 1. */
  sent?: number
  /** Why nothing will come of it, however often it is tried. */
  problem?: string
}
export type Missing = 'words' | 'parts' | 'chords'

export interface Wish {
  /** Its artist is who is known for it. */
  song: Found
  /** The performance that the band goes by. Null: the record. */
  video: Video | null
  /** Who performs it there. */
  by?: string
  /** Which performance that is, in words. Empty: the record. */
  version?: string
}

const AGAIN_AFTER_MS = [800, 2500]
/** What was refused for good is not asked for again. */
const isFinal = (error: unknown) => (error as { final?: boolean } | null)?.final === true

type Insist = <T>(task: () => Promise<T>) => Promise<T | null>

/** Asks again when somebody was busy. Null when they stay that way. */
export async function insisting<T>(task: () => Promise<T>, ask: Helpers): Promise<T | null> {
  for (let again = 0; ; again++) {
    try {
      return await task()
    } catch (error) {
      if (isFinal(error)) throw error
      if (again === AGAIN_AFTER_MS.length) return null
      await ask.pause(AGAIN_AFTER_MS[again]!)
    }
  }
}

/** How long everything else waits for whoever takes longest to look a song up. */
const LOOKING_UP_MS = 12_000
/** Which others are in a medley is worth a moment, since they are listened for. */
const OTHERS_MS = 6500
/** An answer that takes longer than this is asked for again. */
const ANSWER_MS = 15_000
/** Whoever listens writes all the time. When nothing comes for so long, nothing will. */
const SILENCE_MS = 20_000
/** Nobody waits longer than this for a song. It is finished with what is there by then. */
const ENOUGH_MS = 75_000
const FILLING_IN_MS = 20_000
/** A preview is read in 5 to 20 seconds. It is nice to have, and not worth more than this. */
const PREVIEWS_MS = 45_000

const tooSlow = async (ask: Helpers, ms: number): Promise<never> => {
  await ask.pause(ms)
  throw new Error('That takes too long.')
}
/** Fails when nothing is heard of a task for a while. The task says every time that it is still there. */
function whileAlive<T>(task: (alive: () => void) => Promise<T>, ask: Helpers): Promise<T> {
  let signs = 0
  let over = false
  const watch = async (): Promise<never> => {
    for (;;) {
      const before = signs
      await ask.pause(SILENCE_MS)
      if (over || signs === before) throw new Error('Nothing comes any more.')
    }
  }
  return Promise.race([task(() => void (signs += 1)).finally(() => (over = true)), watch()])
}

/** The songs of a performance, with the words of each. The first is the one that was asked for. */
class Songbook {
  readonly songs: Array<{ title: string; words: Words | null }> = []
  has = (title: string) => this.songs.some((song) => alike(song.title, title))
  add(title: string, words: Words | null) {
    if (!this.has(title)) this.songs.push({ title, words })
  }
  /** All of it as one text. The times are those of the record. */
  get words(): Words | null {
    const text = this.songs.flatMap(({ words }) => words?.text ?? []).join('\n\n')
    return text ? { text, timed: this.songs[0]?.words?.timed ?? null } : null
  }
  /** What the listener gets. The numbers it answers with count through `linesOf(this.words)`. */
  get lines(): SongLines[] {
    let before = 0
    const all = linesOf(this.words)
    return this.songs.flatMap(({ title }, i) => {
      const until = linesOf({ text: this.songs.slice(0, i + 1).flatMap(({ words }) => words?.text ?? []).join('\n\n'), timed: null }).length
      const lines = all.slice(before, until)
      before = until
      return lines.length ? [{ title, lines }] : []
    })
  }
}
const bare = (title: string) => plain(title.replace(/\s*[([].*$/, ''))
export const alike = (a: string, b: string) => bare(a) === bare(b) || (bare(b).length > 3 && bare(a).startsWith(bare(b))) || (bare(a).length > 3 && bare(b).startsWith(bare(a)))

/**
 * Asks everybody at once, and says what the song looks like every time one of
 * them answers. Whoever does not answer is left out: there is always a song,
 * with less in it.
 */
export async function gather({ song, video: wanted, by, version = '' }: Wish, ask: Helpers, say: (now: Gathered) => void): Promise<Gathered> {
  const now: Gathered = { song: null, style: null, video: wanted, heard: 0, words: 'waiting', parts: 'waiting', chords: 'waiting', failed: [] }
  const book = new Songbook()
  const clips: Clip[] = []
  const known: { quick?: Known; thorough?: Known; others: Known[] } = { others: [] }
  let parts: HeardPart[] | null = null
  let bpm: number | null = null
  let written: Evidence['written'] = null
  /** Another performance has its own length and its own tempo. */
  const another = wanted !== null && isAnother(wanted, song, version)

  const evidence = (sketch?: HeardPart[]): Evidence => ({
    seconds: now.video?.seconds ?? song.seconds,
    words: book.words,
    parts: sketch ?? parts,
    another,
    clips,
    bpm,
    known: [known.thorough ?? [], known.quick ?? [], known.others].flat(),
    written,
  })
  /** After this whoever still answers is too late, and changes nothing any more. */
  let closed = false
  const saying = () => closed || say({ ...now })
  const tell = (sketch?: HeardPart[]) => {
    if (closed) return
    now.song = composed(evidence(sketch)) ?? now.song
    saying()
  }
  /** Null: there is none, or nobody answered. Only the second is worth trying another time. */
  const failed = new Set<Missing>()
  const insist = <T>(task: () => Promise<T>, what?: Missing): Promise<T | null> => {
    let answered = false
    const once = async () => {
      const answer = await task()
      answered = true
      return answer
    }
    return insisting(once, ask)
      .catch(() => null)
      .finally(() => !answered && what && failed.add(what))
  }
  /** The same for an answer that comes in one piece. */
  const soon = <T>(task: () => Promise<T>, what?: Missing) => insist(() => Promise.race([task(), tooSlow(ask, ANSWER_MS)]), what)

  const getWords = soon(() => ask.words(song), 'words').then((found) => {
    book.add(song.title, found)
    now.words = found ? 'there' : 'none'
    tell()
  })

  const lookUp = (thorough: boolean) =>
    (thorough ? insist : soon)(async () => asKnown(await ask.known(song, version, thorough))).then((found) => {
      if (!found) return
      known[thorough ? 'thorough' : 'quick'] = found
      if (now.parts !== 'there' || !written) tell()
    })
  const getQuick = lookUp(false)
  const getThorough = lookUp(true)

  /** The words and the chords of another song in the same performance. */
  const learn = (others: OtherSong[]) =>
    Promise.all(
      others
        .filter(({ title }) => !book.has(title) && !alike(title, song.title))
        .slice(0, 5)
        .map(async (other) => {
          const chords = soon(async () => asKnown(await ask.known(other, '', false))).then((found) => found && known.others.push({ ...found, song: other.title }))
          const words = await soon(() => ask.words(other))
          book.add(other.title, words)
          return { words: words !== null, chords }
        }),
    )
  const learning: Array<Promise<unknown>> = []

  /** Listens to one video, and tells what it hears while it does. */
  const hear = async (video: Video): Promise<HeardPart[]> => {
    const lines = book.lines
    const count = lines.reduce((sum, { lines }) => sum + lines.length, 0)
    const read = (text: string) => readParts(text, count).map((part) => named(part, song.title, book))
    const listening = (alive: () => void) =>
      ask.listen({ video: video.id }, lines, false, (soFar) => {
        alive()
        now.heard = Math.min(1, Math.max(now.heard, heardUntil(soFar) / (video.seconds || 1)))
        // The second time only says more once it is through.
        if (parts) return saying()
        const heard = read(soFar)
        const until = heard.at(-1)?.from ?? 0
        // The part that is being written is not finished. After it comes what the words alone say.
        const rest = another ? [] : (partsFromWords(book.words, song.seconds) ?? []).filter((part) => part.from > until + 4)
        if (heard.length > 1) tell([...heard.slice(0, -1), ...(rest.length ? rest : heard.slice(-1))])
        else saying()
      })
    const text = await insist(() => whileAlive(listening, ask), 'parts')
    if (text === null) return []
    now.style ??= readStyle(text)
    return read(text)
  }

  const getParts = async () => {
    const candidates = wanted ? [wanted] : videosOfRecord((await soon(() => ask.videos(`${song.artist} ${song.title}`), 'parts')) ?? [], song).slice(0, 2)
    const others = wanted && another ? Promise.race([ask.others(song, [by, version, `a video called "${wanted.title}"`].filter(Boolean).join(', ')).then(asOthers).catch(() => []), ask.pause(OTHERS_MS).then(() => [])]) : Promise.resolve([])
    await getWords
    learning.push(...(await learn(await others)).map((l) => l.chords))
    for (const video of candidates) {
      now.video = video
      const heard = await hear(video)
      if (!heard.length) continue
      parts = heard
      break
    }
    if (parts && wanted) {
      // It went over into songs that nobody had thought of. With their words it can be listened to properly.
      const more = [...new Map(parts.flatMap((p) => (p.song && !book.has(p.song) ? [[bare(p.song), { title: p.song, artist: '' }] as const] : []))).values()]
      if (more.length) {
        tell()
        const learnt = await learn(more)
        learning.push(...learnt.map((l) => l.chords))
        if (learnt.some((l) => l.words)) {
          const again = await hear(wanted)
          if (again.length >= parts.length / 2) parts = again
        }
      }
    }
    if (parts) now.heard = 1
    else if (!wanted) now.video = null
    now.parts = parts ? 'there' : 'none'
    tell()
  }

  const getChords = async () => {
    const found = await soon(() => ask.clips(song))
    bpm = found?.bpm ?? null
    await Promise.all(
      (found?.urls ?? []).map(async (audio) => {
        const heard = readChords(audio, ask, insist, () => closed)
        await getWords
        const lines = book.lines.slice(0, 1)
        const text = lines.length ? await insist(() => whileAlive((alive) => ask.listen({ audio }, lines, true, alive), ask)) : null
        const chords = await heard
        if (!chords) return
        clips.push({ heard: chords, sung: text === null ? [] : readLines(text, lines[0]!.lines.length) })
        tell()
      }),
    )
  }

  const everybody = async () => {
    // One of them that goes wrong in a way that nobody thought of does not take the others along.
    await Promise.allSettled([getWords, getParts(), Promise.race([getChords(), ask.pause(PREVIEWS_MS)]), getQuick])
    await Promise.race([Promise.allSettled([getThorough, ...learning]), ask.pause(LOOKING_UP_MS)])
  }
  await Promise.race([everybody(), ask.pause(ENOUGH_MS)])
  // Now it is clear how many bars there are, and which of them nobody heard.
  const open = attempt(() => sheetOf(evidence(), { title: song.title, artist: song.artist, version }))
  if (open?.holes) {
    const by = await Promise.race([insist(async () => asWritten(await ask.write(open.sheet))), ask.pause(FILLING_IN_MS).then(() => null)])
    if (by) written = { layout: open.layout, by }
  }
  closed = true
  now.song = composed(evidence()) ?? now.song
  now.chords = now.song?.chart.sections.some((section) => section.bars.some((bar) => bar.chords.length)) ? 'there' : 'none'
  // Whoever had not answered by then did not answer.
  if (now.words === 'waiting') failed.add('words')
  if (now.parts === 'waiting') failed.add('parts')
  if (now.song && now.chords === 'none') failed.add('chords')
  now.words = book.words ? 'there' : 'none'
  now.parts = parts ? 'there' : 'none'
  now.failed = [...failed].filter((what) => now[what] === 'none')
  say({ ...now })
  return { ...now }
}

function attempt<T>(task: () => T): T | null {
  try {
    return task()
  } catch (error) {
    console.error(error)
    return null
  }
}
/** What people and models know may be something that no chart can be made of. What was heard and sung still can. */
const composed = (evidence: Evidence): Composed | null =>
  attempt(() => compose(evidence)) ?? (evidence.known?.length || evidence.written ? attempt(() => compose({ ...evidence, known: [], written: null })) : null)

/** The listener has its own way of writing titles, and gives one to the song itself now and then. */
function named({ song: title, ...part }: HeardPart, own: string, book: Songbook): HeardPart {
  if (!title || alike(title, own)) return part
  return { ...part, song: book.songs.find((song) => alike(song.title, title))?.title ?? title }
}

const LOOK_EVERY_MS = 700
/** A clip takes 5 to 20 seconds, a whole song a minute or two. */
const PATIENCE_MS = 6 * 60_000

async function readChords(audio: string, ask: Helpers, insist: Insist, closed = () => false): Promise<HeardChords | null> {
  // Now and then it is too busy, and says so only after a while. Then it starts over.
  return insist(async () => {
    const id = await Promise.race([ask.chords(audio), tooSlow(ask, ANSWER_MS)])
    for (let waited = 0; waited < PATIENCE_MS && !closed(); waited += LOOK_EVERY_MS) {
      await ask.pause(LOOK_EVERY_MS)
      const answer = await Promise.race([ask.chordsAnswer(id), tooSlow(ask, ANSWER_MS)])
      if (answer.state === 'done') return answer.heard
      if (answer.state === 'failed') throw new Error('The chord reader gave up.')
    }
    throw new Error('The chord reader takes too long.')
  })
}

/** Somebody who has to listen to it did not answer. Another time they may. */
export class Unanswered extends NoSound {}

/**
 * A recording of the band's own, or any file with all of a performance in it.
 * Every bar of it is heard. Null: whoever listened found no song in it.
 */
export async function gatherRecording(
  audio: string,
  seconds: number,
  title: string,
  words: Words | null,
  ask: Helpers,
  say: (heard: number, chords: boolean) => void,
): Promise<{ song: Composed; style: string | null } | null> {
  const insist: Insist = (task) => insisting(task, ask)
  const lines = linesOf(words)
  let heard = 0
  let read = false
  const [text, chords] = await Promise.all([
    insist(() => ask.listen({ audio }, lines.length ? [{ title, lines }] : [], false, (soFar) => say((heard = Math.min(1, heardUntil(soFar) / seconds)), read))),
    readChords(audio, ask, insist).then((chords) => {
      read = chords !== null
      say(heard, read)
      return chords
    }),
  ])
  if (text === null) throw new Unanswered('Nobody could listen to it just now. Try again in a moment.')
  const parts = readParts(text, lines.length)
  if (!parts.length) return null
  // Its chords are all that somebody wanted of it, and the song may have better ones than none.
  if (!chords) throw new Unanswered('Nobody could read the chords just now. Try again in a moment.')
  const song = compose({
    seconds,
    words: words && { ...words, timed: null },
    parts,
    another: false,
    clips: [{ heard: chords, sung: [], whole: true }],
    bpm: null,
  })
  return song && { song, style: readStyle(text!) }
}

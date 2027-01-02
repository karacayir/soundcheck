import { keyOf } from '@/content'
import type { Song } from '@/content/types'
import { api, ApiError } from '@/features/adding/api'
import { whenFilled } from '@/features/adding/job'
import { videoIn } from '@/features/adding/search'
import { changesOf, type Change, type Where } from '@/features/song/changes'
import type { SongDoc } from '@/features/song/doc'
import type { EditSession } from '@/features/song/edit/session'
import { createStore, useStore } from '@/lib/store'
import { canDo, carryOut } from './do'
import { sheetOf } from './sheet'
import type { AskedFor, Turn } from './turns'

/**
 * The chat next to a song. What the model asks for happens here, one thing
 * after the other while it is still talking, as changes that are marked on the
 * page and wait for somebody to save them.
 */
export interface Message {
  id: number
  from: 'person' | 'app'
  text: string
  /** How many places it changed, and the song after that: as long as it is like that, it can be taken back. */
  changed?: number
  after?: SongDoc
  /** Nothing came of it. */
  failed?: boolean
}
export interface Talk {
  messages: Message[]
  /** What it is busy with, in words. Null: it listens to you. */
  doing: string | null
}

/** What the chat needs of the page that it is on. */
export interface Hands {
  song: () => Song
  /** The song as it is on screen. */
  doc: () => SongDoc
  /** Starts editing, unless somebody is at it already. Null when that does not work. */
  session: () => Promise<EditSession | null>
  /** Brings the place of a change on screen, if it can not be seen. */
  show: (where: Where, away?: boolean) => void
  /** Goes to where something is about to happen, and is there when it is done. */
  bring: (where: Where) => Promise<void>
}

const NOTHING: Talk = { messages: [], doing: null }
const talks = createStore<Record<string, Talk>>({})
export const useTalk = (slug: string): Talk => useStore(talks, (all) => all[keyOf(slug)] ?? NOTHING)

/** What was said, the way the server wants to hear it again. */
const turns = new Map<string, Turn[]>()
const running = new Map<string, AbortController>()
let last = 0

const change = (slug: string, how: (talk: Talk) => Talk) => talks.set((all) => ({ ...all, [slug]: how(all[slug] ?? NOTHING) }))
const patch = (slug: string, id: number, how: (message: Message) => Partial<Message>) =>
  change(slug, (talk) => ({ ...talk, messages: talk.messages.map((m) => (m.id === id ? { ...m, ...how(m) } : m)) }))
const doing = (slug: string, what: string | null) => change(slug, (talk) => ({ ...talk, doing: what }))

const THINKING = 'Thinking'
/** More than this goes back and forth only when something went wrong. */
const MOST_ROUNDS = 8
/** How much of a long conversation it still has in mind. */
const MEMORY = 40

function remember(slug: string, ...more: Turn[]): void {
  const all = [...(turns.get(slug) ?? []), ...more]
  // It has to begin with somebody asking for something.
  const from = all.findIndex((turn, i) => i >= all.length - MEMORY && turn.from === 'person')
  turns.set(slug, all.slice(Math.max(0, from)))
}

export function say(song: string, text: string, hands: Hands): void {
  // From here on `slug` is what `keyOf` made of it: it goes on while another band is open.
  const slug = keyOf(song)
  change(slug, (talk) => ({ ...talk, messages: [...talk.messages.filter((m) => !m.failed), { id: ++last, from: 'person', text }] }))
  remember(slug, { from: 'person', text })
  void answer(slug, hands)
}

/** The same once more, after the connection was gone. */
export function sayAgain(song: string, hands: Hands): void {
  const slug = keyOf(song)
  change(slug, (talk) => ({ ...talk, messages: talk.messages.filter((m) => !m.failed) }))
  void answer(slug, hands)
}

export const stopTalking = (song: string, band?: string): void => running.get(keyOf(song, band))?.abort()

async function answer(slug: string, hands: Hands): Promise<void> {
  // What was asked while it was still busy is answered in one go with that.
  running.get(slug)?.abort()
  const stop = new AbortController()
  running.set(slug, stop)
  const id = ++last
  const here = () => running.get(slug) === stop && !stop.signal.aborted
  const write = (text: string) => {
    if (!here()) return
    change(slug, (talk) => (talk.messages.some((m) => m.id === id) ? talk : { ...talk, messages: [...talk.messages, { id, from: 'app', text: '' }] }))
    patch(slug, id, (m) => ({ text: m.text + text }))
  }
  let before: SongDoc | null = null
  try {
    doing(slug, THINKING)
    await whenFilled(slug, () => here() && doing(slug, 'Still listening to the song. This comes right after'))
    before = hands.doc()
    for (let round = 0; round < MOST_ROUNDS && here(); round++) {
      const results: Extract<Turn, { from: 'tools' }>['results'] = []
      let kept: unknown[] = []
      let work = Promise.resolve()
      if (round) doing(slug, THINKING)
      let begun = false
      await api.talk(sheetOf(hands.doc(), hands.song().links), turns.get(slug)!, stop.signal, (said) => {
        if ('kept' in said) kept = said.kept
        else if ('say' in said) {
          // What it says after it has done something is a thought of its own.
          const wrote = talks.get()[slug]?.messages.find((m) => m.id === id)?.text
          write(!begun && wrote ? ` ${said.say.trimStart()}` : said.say)
          begun = true
        } else work = work.then(async () => void results.push({ id: said.call.id, name: said.call.name, said: await carry(slug, said.call, hands, `asked ${id}`, stop.signal) }))
      })
      await work
      if (!here()) return
      remember(slug, { from: 'app', kept })
      if (!results.length) break
      remember(slug, { from: 'tools', results })
    }
  } catch (error) {
    if (!here()) return
    write('')
    patch(slug, id, (m) => ({ text: m.text || (error instanceof ApiError ? error.message : 'No connection.'), failed: true }))
  } finally {
    if (before) {
      const after = hands.doc()
      const changed = changesOf(before, after).length
      if (changed) {
        write('')
        patch(slug, id, (m) => ({ text: m.text || 'Done.', changed, after }))
      }
    }
    if (running.get(slug) === stop) {
      running.delete(slug)
      doing(slug, null)
    }
  }
}

/** Does one thing, and says how that went. */
async function carry(slug: string, call: AskedFor, hands: Hands, step: string, signal: AbortSignal): Promise<string> {
  if (signal.aborted) return 'They stopped you.'
  if (call.name === 'listen' || call.name === 'look_up') return ask(slug, call, hands, signal)
  const session = await hands.session()
  if (!session) return 'It did not work: the song cannot be changed right now. There may be no connection.'
  let before = hands.doc()
  if (call.name === 'undo') {
    for (let n = Math.min(20, Math.max(1, Number(call.arguments['steps']) || 1)); n > 0; n--) session.undo()
    return hands.doc() === before ? 'There was nothing to take back.' : 'Done.'
  }
  if (!canDo(call.name)) return 'It did not work: the app cannot do that.'
  let done = carryOut(session.state.get().doc, call)
  if ('problem' in done) return `It did not work: ${done.problem}`
  const [first] = changesOf(before, done.doc)
  if (!first) return 'It was like that already.'
  // First to the place, and then it happens: they see what becomes of what.
  await hands.bring(whereNow(first, done.doc))
  if (signal.aborted) return 'They stopped you.'
  // On the way there they may have changed something themselves.
  const now = session.state.get().doc
  if (now !== before) {
    before = now
    done = carryOut(now, call)
    if ('problem' in done) return `It did not work: ${done.problem}`
  }
  const { doc } = done
  session.change(() => doc, step, true)
  // Something new is only there once the page has drawn it, and it may have gone somewhere else.
  requestAnimationFrame(() => requestAnimationFrame(() => hands.show(first.where, true)))
  return done.said
}

/** Where a change is going to be seen, while it has not happened yet. */
function whereNow({ kind, where }: Change, after: SongDoc): Where {
  if (where.kind === 'gone') return { kind: 'section', section: where.section }
  if (kind !== 'new' || where.kind !== 'section') return where
  const behind = after.sections[after.sections.findIndex((s) => s.id === where.section) - 1]
  return behind ? { kind: 'section', section: behind.id } : where
}

/** Questions that take somebody with ears, or the web. */
async function ask(slug: string, { name, arguments: args }: AskedFor, hands: Hands, signal: AbortSignal): Promise<string> {
  const { links } = hands.song()
  const doc = hands.doc()
  const question = String(args['question'] ?? '')
  const video = name === 'listen' ? videoIn(links.youtube ?? '') : null
  if (name === 'listen' && !video) return 'There is no recording of this song that you can listen to.'
  doing(slug, video ? 'Listening to it again' : 'Looking it up')
  const ids = Array.isArray(args['sections']) ? args['sections'].map(String) : []
  const starts = doc.sections.map((s) => links.starts?.[s.id])
  const places = ids.map((id) => doc.sections.findIndex((s) => s.id === id)).filter((i) => i >= 0 && starts[i] !== undefined)
  const from = places.length ? starts[Math.min(...places)] : undefined
  const to = places.length ? starts.slice(Math.max(...places) + 1).find((at) => at !== undefined) : undefined
  try {
    return await api.ask({ question, song: sheetOf(doc, links), ...(video ? { video } : {}), ...(from === undefined ? {} : { from, ...(to === undefined ? {} : { to }) }) }, signal)
  } catch (error) {
    if (signal.aborted) throw error
    return `It did not work: ${error instanceof ApiError ? error.message : 'there is no connection.'}`
  } finally {
    if (!signal.aborted) doing(slug, THINKING)
  }
}

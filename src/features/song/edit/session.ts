import { getContent, keyOf, patchSong } from '@/content'
import type { Json } from '@/lib/database.types'
import { explain, supabase } from '@/lib/backend'
import { createStore, safeStorage } from '@/lib/store'
import type { Made } from '@/features/adding/job'
import { docFromRow, rowFromDoc, songFromDoc, type SongDoc } from '../doc'
import { mergeDocs, same } from '../merge'

/**
 * One person changing one song. Until they save it, it is theirs: a draft on
 * their device that neither a dead battery nor the way to another song loses.
 * Saving puts it together with what others saved meanwhile.
 */

export type SaveStatus =
  | 'open'
  | 'saving'
  /** Saved as far as this person is concerned, but there is no connection. */
  | 'waiting'
  /** Somebody else changed the same places. Nothing was saved yet. */
  | 'clash'

export interface EditState {
  doc: SongDoc
  /** What the band has. The difference is what there is to save. */
  stored: SongDoc
  status: SaveStatus
  /** Why it is waiting. */
  problem: string
  /** After a clash: the song with the other person's version of those places. */
  theirs: SongDoc | null
  /** The last thing that happened is that it was saved. `together`: with what somebody else had changed. */
  saved: 'alone' | 'together' | null
  canUndo: boolean
  canRedo: boolean
}

const KEPT = 'soundcheck:edits:v2'
export interface Draft {
  before: SongDoc
  doc: SongDoc
  /** Save was pressed already. */
  wanted?: boolean
}

function kept(): Record<string, Draft> {
  try {
    return (JSON.parse(safeStorage.read(KEPT) ?? '{}') as Record<string, Draft> | null) ?? {}
  } catch {
    return {}
  }
}

/** By `keyOf` the song: changes that the band does not have yet. */
export const drafts = createStore(kept(), (all) => safeStorage.write(KEPT, JSON.stringify(all)))

const AGAIN_AFTER_MS = 20_000
/** Typing a word is one step to undo, not one for each letter. */
const ONE_STEP_MS = 1500

async function load(id: string): Promise<{ version: number; doc: SongDoc; wordsVersion: number | null }> {
  const db = await supabase()
  const [song, lyrics] = await Promise.all([
    db.from('songs').select('*').eq('id', id).single(),
    db.from('song_lyrics').select('body, version').eq('song_id', id).maybeSingle(),
  ])
  if (song.error ?? lyrics.error) throw song.error ?? lyrics.error
  return { version: song.data!.version, doc: docFromRow(song.data!, lyrics.data?.body ?? ''), wordsVersion: lyrics.data?.version ?? null }
}

export class EditSession {
  readonly state
  private past: SongDoc[] = []
  private future: SongDoc[] = []
  private step = { tag: '', at: 0 }
  private timer: ReturnType<typeof setTimeout> | undefined
  private saving: Promise<void> | null = null
  /** Left while something was still on its way. There is never a second one for the same song. */
  private static readonly left = new Map<string, EditSession>()
  static readonly onItsWay = (song: string) => EditSession.left.has(keyOf(song))

  /** With the tools out, right now. */
  private static readonly out = new Map<string, EditSession>()
  /** By `keyOf` the song. What comes from elsewhere goes in through it: it does not look at the draft again. */
  static readonly at = (key: string) => EditSession.out.get(key) ?? EditSession.left.get(key)
  private isForgotten = false
  /** The song was taken back before anybody else had it. What was written in it goes nowhere. */
  static forget(key: string): void {
    const session = EditSession.at(key)
    if (session) {
      session.isForgotten = true
      clearTimeout(session.timer)
      window.removeEventListener('online', session.retry)
      EditSession.left.delete(key)
    }
    drafts.set(({ [key]: _gone, ...others }) => others)
  }

  /** It goes on when its page is gone, and by then another band can be open. */
  private readonly band = getContent().band.slug
  private readonly key: string

  private constructor(
    readonly song: string,
    private readonly id: string,
    private versions: { song: number; words: number | null },
    start: Pick<EditState, 'doc' | 'stored' | 'status' | 'theirs'>,
    /** A song that is still on its way into the database has to get there first. */
    private readonly made: Made | null,
  ) {
    this.key = keyOf(song, this.band)
    EditSession.out.set(this.key, this)
    this.state = createStore<EditState>({ ...start, problem: '', saved: null, canUndo: false, canRedo: false })
    window.addEventListener('online', this.retry)
  }

  /**
   * Straight from the database, never the copy on the device: an edit has to
   * start from the newest version. A draft goes on top. Only one that was made
   * here a moment ago is known to be empty, with or without a connection.
   */
  static async open(song: string, made: Made | null = null): Promise<EditSession> {
    const key = keyOf(song)
    const left = EditSession.left.get(key)
    if (left) {
      EditSession.left.delete(key)
      EditSession.out.set(key, left)
      return left
    }
    const id = getContent().remote?.songs[song]
    if (!id) throw { message: 'network' }
    const { version, doc: stored, wordsVersion } = made ? { version: 1, doc: made.doc, wordsVersion: null } : await load(id)
    const draft = drafts.get()[key]
    const merged = draft && mergeDocs(draft.before, draft.doc, stored)
    const start = {
      stored,
      doc: merged?.doc ?? stored,
      status: merged?.clash ? ('clash' as const) : ('open' as const),
      theirs: merged?.clash ? merged.theirs : null,
    }
    const session = new EditSession(song, id, { song: version, words: wordsVersion }, start, made)
    session.keep()
    if (draft?.wanted && !merged?.clash) void session.save()
    return session
  }

  private get doc(): SongDoc {
    return this.state.get().doc
  }

  private set(patch: Partial<EditState>): void {
    this.state.set((state) => ({ ...state, ...patch, canUndo: this.past.length > 0, canRedo: this.future.length > 0 }))
  }

  /** Changes with the same tag, made in one go, are undone in one go. `always`: however long that takes. */
  change(how: (doc: SongDoc) => SongDoc, tag = '', always = false): void {
    const before = this.doc
    const doc = how(before)
    if (doc === before) return
    const now = Date.now()
    if (!tag || tag !== this.step.tag || (!always && now - this.step.at > ONE_STEP_MS)) this.past = [...this.past.slice(-199), before]
    this.step = { tag, at: now }
    this.future = []
    this.show(doc)
  }

  undo = (): void => {
    const before = this.past.pop()
    if (!before) return
    this.future.push(this.doc)
    this.step.tag = ''
    this.show(before)
  }

  redo = (): void => {
    const next = this.future.pop()
    if (!next) return
    this.past.push(this.doc)
    this.step.tag = ''
    this.show(next)
  }

  private show(doc: SongDoc): void {
    const { status } = this.state.get()
    // Something new after Save was pressed has to be saved with a press of its own.
    this.set({ doc, saved: null, ...(status === 'waiting' ? { status: 'open' as const, problem: '' } : {}) })
    this.keep()
  }

  private keep(): void {
    if (this.isForgotten) return
    const { [this.key]: old, ...others } = drafts.get()
    const { doc, stored, status } = this.state.get()
    const wanted = status === 'waiting' || status === 'saving'
    if (!same(doc, stored)) drafts.set({ ...others, [this.key]: { before: stored, doc, wanted } })
    else if (old) drafts.set(others)
  }

  private retry = (): void => {
    if (this.state.get().status === 'waiting') void this.save()
  }

  /** For the whole band. After a clash: with what is on screen now. */
  save = (): Promise<void> => {
    clearTimeout(this.timer)
    this.saving ??= this.send().finally(() => {
      this.saving = null
      if (EditSession.left.get(this.key) === this) this.close()
    })
    return this.saving
  }

  private async send(together = false): Promise<void> {
    const { doc, stored } = this.state.get()
    if (same(doc, stored)) return this.set({ status: 'open', problem: '', theirs: null })
    this.set({ status: 'saving', problem: '', theirs: null })
    this.keep()
    try {
      await this.made?.arrives()
      const { error } = await (await supabase()).rpc('save_song', {
        song: this.id,
        base_version: this.versions.song,
        fields: rowFromDoc(doc) as unknown as Json,
        lyrics: doc.lyrics,
        base_lyrics_version: this.versions.words ?? undefined,
      })
      if (error) throw error
    } catch (error) {
      if ((error as { code?: string }).code === 'PT409') {
        const how = await this.catchUp()
        if (how === 'fits') return this.send(true)
        if (how === 'clash') return
      }
      if (this.isForgotten) return
      this.set({ status: 'waiting', problem: explain(error) })
      this.timer = setTimeout(this.retry, AGAIN_AFTER_MS)
      return this.keep()
    }
    // A save raises the version of what it changed by one.
    const songToo = !same(rowFromDoc(doc), rowFromDoc(stored))
    const wordsToo = doc.lyrics !== stored.lyrics
    this.versions = {
      song: this.versions.song + (songToo ? 1 : 0),
      words: wordsToo ? (this.versions.words ?? 0) + 1 : this.versions.words,
    }
    // Something may have been changed while it was on its way.
    this.set({ stored: doc, status: 'open', saved: this.doc === doc ? (together ? 'together' : 'alone') : null })
    this.keep()
    this.share(doc)
  }

  /** Somebody else saved first. */
  private async catchUp(): Promise<'fits' | 'clash' | 'offline'> {
    try {
      const { version, doc: newest, wordsVersion } = await load(this.id)
      const { doc, stored } = this.state.get()
      const merged = mergeDocs(stored, doc, newest)
      this.versions = { song: version, words: wordsVersion }
      // Undoing goes back over one's own steps, and not over what the others did.
      this.past = this.past.map((step) => mergeDocs(stored, step, newest).doc)
      this.future = []
      this.set({ doc: merged.doc, stored: newest, status: merged.clash ? 'clash' : 'saving', theirs: merged.clash ? merged.theirs : null })
      this.keep()
      return merged.clash ? 'clash' : 'fits'
    } catch {
      return 'offline'
    }
  }

  /** Back to what the band has. It can be undone until the page is left. */
  discard(): void {
    this.change(() => this.state.get().stored)
    this.set({ status: 'open', problem: '', theirs: null })
    this.keep()
  }

  /** The rest of the app shows it too, without asking the database. */
  private share(doc: SongDoc): void {
    const song = getContent(this.band).songs[this.song]
    if (song) patchSong(this.song, songFromDoc(doc, song), this.band)
  }

  /** What was not saved stays on the device. What is on its way still goes. */
  close(): void {
    this.keep()
    if (EditSession.out.get(this.key) === this) EditSession.out.delete(this.key)
    if (this.state.get().status === 'waiting' || this.saving) {
      EditSession.left.set(this.key, this)
    } else {
      EditSession.left.delete(this.key)
      window.removeEventListener('online', this.retry)
    }
  }
}

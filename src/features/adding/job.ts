import { BAND_SLUG, getContent, keepOnTop, keyOf, nowAt, patchContent, patchSong, sketchSong } from '@/content'
import type { Dataset, Song } from '@/content/types'
import { engine } from '@/features/audio/engine'
import { songFromDoc, type SongDoc } from '@/features/song/doc'
import { refreshContent } from '@/content/sync'
import { drafts } from '@/features/song/edit/session'
import { same } from '@/features/song/merge'
import { explain } from '@/lib/backend'
import { ALL_SONGS } from '@/lib/paths'
import { withoutSong } from '@/features/setlist/order'
import { createStore, safeStorage, useStore } from '@/lib/store'
import { api, ApiError } from './api'
import { insertOnSetlist, insertSong, takeBack, updateAbout, updateSong, usualLineup, type Base } from './book'
import { wordsOf } from './find-words'
import { alike, gather, type Gathered, type Helpers, type Wish } from './gather'
import { slugOf } from './slug'
import { guessedFrom, isAnother, versionOf } from './choose'
import type { Found, Video } from './types'
import { isUnchecked, UNCHECKED } from './unchecked'

/**
 * Songs that are being added. One is on the setlist the moment it is picked,
 * and fills in by itself while people do something else: it goes on when they
 * leave the page, and starts over when they come back after closing the app.
 */
export interface Job {
  id: string
  itemId: string
  slug: string
  /** Whose book it goes into. Somebody can open another band while it fills in. */
  band: string
  /** `ALL_SONGS`: into the book, and onto no setlist. */
  concert: string
  /** Made for this setlist, or in the band's book before. */
  made: boolean
  wish: Wish
  /** It is in the database, so that others see it. */
  stored: boolean
  /**
   * `partly`: it is in the book with all that there was, but somebody could not
   * be reached. `stuck`: it could not be stored. Both are tried again.
   */
  state: 'working' | 'done' | 'partly' | 'stuck'
  problem: string
  got: Omit<Gathered, 'song'> | null
  /** What was stored the last time, to tell apart what somebody has changed since. */
  base?: Base
  /** How often it was tried without anybody asking for it. */
  tries?: number
}

const KEPT = 'soundcheck:adding:v1'
function kept(): Record<string, Job> {
  try {
    const jobs = (JSON.parse(safeStorage.read(KEPT) ?? '{}') as Record<string, Job> | null) ?? {}
    // What is finished is in the band's book.
    const open = Object.entries(jobs).filter(([, job]) => job.state !== 'done')
    return Object.fromEntries(open.map(([key, job]) => [key, { ...job, band: job.band ?? BAND_SLUG }]))
  } catch {
    return {}
  }
}
/** By `keyOf` the song. */
const jobs = createStore(kept(), (all) => safeStorage.write(KEPT, JSON.stringify(all)))

/** Of the band that is open. */
export const useJob = (slug: string): Job | undefined => useStore(jobs, (all) => all[keyOf(slug)])

const change = (key: string, patch: Partial<Job>) => jobs.set((all) => (all[key] ? { ...all, [key]: { ...all[key], ...patch } } : all))
const drop = (key: string) => jobs.set(({ [key]: _gone, ...others }) => others)

/* -------------------------------------------------------- on this device -- */

const emptySong = ({ slug, wish: { song, by } }: Job): Song => ({
  id: slug,
  title: song.title,
  artist: by || song.artist || undefined,
  meter: '4/4',
  feel: 'straight',
  style: 'pop',
  countIn: 1,
  duration: song.seconds ? `${Math.floor(song.seconds / 60)}:${String(song.seconds % 60).padStart(2, '0')}` : undefined,
  structure: [],
  cues: [],
  transitions: {},
  links: {},
  tags: [UNCHECKED],
})

/** On the setlist of this device, whatever the database knows. */
function show(dataset: Dataset, job: Job): Dataset {
  if (!dataset.remote) return dataset
  const concerts = dataset.concerts.map((concert) =>
    concert.slug !== job.concert || concert.setlist.some((entry) => entry.kind === 'song' && entry.song === job.slug)
      ? concert
      : { ...concert, setlist: [...concert.setlist, { kind: 'song' as const, song: job.slug, lineup: usualLineup(concert.setlist), segue: false }] },
  )
  return {
    ...dataset,
    concerts,
    songs: { ...dataset.songs, [job.slug]: dataset.songs[job.slug] ?? emptySong(job) },
    remote: { ...dataset.remote, songs: { ...dataset.remote.songs, [job.slug]: job.id } },
  }
}
keepOnTop((dataset) =>
  Object.values(jobs.get())
    // What is in the book already comes from there, with everything that others did to it.
    .filter((job) => nowAt(job.band) === dataset.band.slug && job.state !== 'done' && !job.base)
    .reduce((all, job) => {
      const next = show(all, job)
      // The database only gets it when it is finished. This device knows more.
      const here = getContent(job.band).songs[job.slug]
      return here && job.made ? { ...next, songs: { ...next.songs, [job.slug]: here } } : next
    }, dataset),
)

/** Nothing changes under somebody who is playing. */
const quiet = () =>
  new Promise<void>((resolve) => {
    if (!engine.playing) return resolve()
    const leave = engine.subscribe(() => {
      if (engine.playing) return
      leave()
      resolve()
    })
  })

/* ---------------------------------------------------------------- adding -- */

/** A song from the band's book. It has everything already. */
export function addKnown(slug: string, concert: string): void {
  const id = getContent().remote!.songs[slug]!
  const { title, artist = '' } = getContent().songs[slug]!
  begin({ id, slug, band: getContent().band.slug, concert, made: false, wish: { song: { title, artist, seconds: 0 }, video: null } })
}

/** A song that the band does not have. Gives the address that it has from now on. */
export function addNew(wish: Wish, concert: string): string {
  const { songs, band } = getContent()
  const base = slugOf(wish.song.title)
  let slug = base
  for (let n = 2; songs[slug] ?? jobs.get()[keyOf(slug)]; n++) slug = `${base}-${n}`
  begin({ id: crypto.randomUUID(), slug, band: band.slug, concert, made: true, wish })
  return slug
}

function begin(job: Pick<Job, 'id' | 'slug' | 'band' | 'concert' | 'made' | 'wish'>): void {
  const whole: Job = { ...job, itemId: crypto.randomUUID(), stored: false, state: 'working', problem: '', got: null }
  const key = keyOf(job.slug, job.band)
  jobs.set((all) => ({ ...all, [key]: whole }))
  patchContent((dataset) => show(dataset, whole), job.band)
  void run(key)
}

export const helpers: Helpers = {
  words: (song) => wordsOf(song.title, song.artist, song.seconds),
  others: (song, performance) => api.others(song, performance),
  known: (...args) => api.known(...args),
  write: (sheet) => api.write(sheet),
  videos: (q) => api.videos(q),
  clips: (song) => api.clips(song),
  listen: (...args) => api.listen(...args),
  chords: (audio) => api.chords(audio),
  chordsAnswer: (id) => api.chordsAnswer(id),
  pause: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}

const emptyDoc = ({ wish: { song, by } }: Job): SongDoc => ({
  title: song.title, artist: by || song.artist, key: null, meter: '4/4', tempo: null, feel: 'straight', style: 'pop', countIn: 1,
  seconds: song.seconds || null, notes: '', transitionIn: '', transitionOut: '', sections: [], cues: [], timing: {}, lyrics: '',
})

function docOf(job: Job, { song, style, video }: Gathered): SongDoc {
  const empty = emptyDoc(job)
  if (!song) return empty
  const { version = '' } = job.wish
  const another = job.wish.video !== null && video !== null && isAnother(video, job.wish.song, version)
  return {
    ...empty,
    key: song.key,
    tempo: song.tempo,
    meter: song.meter,
    style: style ?? 'pop',
    seconds: another ? video.seconds : empty.seconds,
    // Who only reads the chart later cannot know this otherwise.
    notes: another && song.key ? `The running order is from ${version || `"${video.title}"`}. The key is that of the record.` : '',
    sections: song.chart.sections,
    timing: song.chart.timing ?? {},
    lyrics: song.lyrics,
  }
}

const running = new Set<string>()
/** What is on its way to the database right now. Never fails: that is for whoever sent it. */
const storing = new Map<string, Promise<unknown>>()
/** Somebody who is busy is not busy for long. After this it waits until the app is opened again. */
const ONCE_MORE_MS = 30_000
const MOST_TRIES = 4
/** Not oftener than this is a song on screen drawn again while it fills in. */
const REDRAW_MS = 180

async function run(key: string): Promise<void> {
  if (running.has(key)) return
  running.add(key)
  const alive = () => jobs.get()[key] !== undefined
  const job = jobs.get()[key]!
  const { slug, band } = job
  /** What was missing the last time. Then the song on screen is a good one already, and stays until there is a better one. */
  const missing = job.base ? (job.got?.failed ?? []) : null
  if (!missing) change(key, { state: 'working', problem: '' })
  try {
    const stored = store(job)
    const sent = stored.catch(() => {}).finally(() => storing.get(key) === sent && storing.delete(key))
    storing.set(key, sent)
    // Without an artist or a video it is a song of their own, and nobody else can know anything about it.
    if (job.made && (job.wish.song.artist || job.wish.video)) {
      const found = job.wish.song.seconds && !job.wish.video ? job : await identify(job)
      if (found !== job) change(key, { wish: found.wish })
      let base: Base = job.base ?? { doc: emptyDoc(job), song: 1, words: null }
      let drawn = 0
      const draw = (now: Gathered) => {
        const { song: _song, ...got } = now
        const late = performance.now() - drawn > REDRAW_MS
        if (!alive() || (!late && now.heard < 1 && now.heard > 0)) return
        drawn = performance.now()
        if (missing) return change(key, { got: { ...got, failed: missing } })
        change(key, { got })
        const song = getContent(band).songs[slug]
        if (now.song && song && !engine.playing) sketchSong(slug, songFromDoc(docOf(found, now), song), band)
      }
      const all = await gather(found.wish, helpers, draw)
      await stored
      if (!alive()) return
      // Nothing better came of it, or somebody is changing the song this very moment.
      if (missing && (all.failed.length >= missing.length || drafts.get()[key])) return change(key, { state: 'partly', got: job.got })
      await quiet()
      const wanted = docOf(found, all)
      base = await updateSong(job.id, wanted, base)
      const { song: _song, ...got } = all
      const song = getContent(band).songs[slug]
      // Where its parts begin is only true for these parts. Somebody may have made others of them by now.
      const links = same(base.doc.sections, wanted.sections) ? linksOf(all, found.wish) : (song?.links ?? {})
      if (Object.keys(links).length) await updateAbout(job.id, { links })
      if (song) patchSong(slug, { ...songFromDoc(base.doc, song), links }, band)
      if (!all.failed.length) return change(key, { got, state: 'done', base: undefined })
      change(key, { got, state: 'partly', base })
      if (!missing) setTimeout(() => goOnWith(key), ONCE_MORE_MS)
    } else {
      await stored
      change(key, { state: 'done' })
    }
  } catch (error) {
    if (missing) change(key, { state: 'partly', got: job.got })
    else change(key, { state: 'stuck', problem: error instanceof ApiError ? error.message : explain(error) })
  } finally {
    running.delete(key)
  }
}

function linksOf({ video, song, parts }: Gathered, { version }: Wish): Song['links'] {
  if (!song) return {}
  const unheard = Object.keys(song.unheard).length ? { unheard: song.unheard } : {}
  if (!video || parts !== 'there') return unheard
  const starts = Object.fromEntries(song.chart.sections.map((section, i) => [section.id, Math.round(song.starts[i]! * 100) / 100]))
  return { youtube: `https://www.youtube.com/watch?v=${video.id}`, starts, ...(version ? { version } : {}), ...unheard }
}

async function store(job: Job): Promise<void> {
  if (job.stored) return
  // It cannot be stored in a band that this device knows nothing of yet.
  if (!getContent(job.band).remote) await refreshContent(job.band)
  if (!getContent(job.band).remote) throw { code: '42501' }
  if (job.made) {
    const number = await insertSong({ id: job.id, slug: job.slug, doc: emptyDoc(job) }, job.band)
    // From here on it can be passed on.
    patchSong(job.slug, { number }, job.band)
  }
  const key = keyOf(job.slug, job.band)
  const wanted = () => job.concert !== ALL_SONGS && jobs.get()[key]?.concert === job.concert
  const listed = wanted()
  if (listed) await insertOnSetlist(job.itemId, job.id, job.concert, job.band)
  // Taken back while it was on its way.
  if (!jobs.get()[key]) return takeBack(job.itemId, job.made ? job : null)
  // Or only taken off the setlist.
  if (listed && !wanted()) await takeBack(job.itemId, null)
  change(key, { stored: true })
}

/** What a video says about itself. */
export const saidOf = (video: Video) => `${video.title} (${video.channel})`

/**
 * Whoever uploads a video writes anything above it. Which song it is, by whom
 * and who plays it there, takes somebody who knows music. How long the record
 * is, the shops know.
 */
async function identify(job: Job): Promise<Job> {
  const { video, ...wish } = job.wish
  const meant = video && !wish.by ? await api.meant(saidOf(video)).catch(() => null) : null
  // A song that was picked from the shops is that song.
  const { title, artist } = wish.song.seconds ? wish.song : meant?.title ? meant : video && wish.song.title === video.title ? guessedFrom(video) : wish.song
  const by = wish.by || meant?.by || undefined
  const version = video ? versionOf({ artist, by, version: wish.version || meant?.version }) : ''
  let song: Found = { ...wish.song, title, artist }
  if (!song.seconds) {
    const shop = await api.songs(`${artist} ${title}`).catch(() => [])
    const found = shop.find((s) => alike(s.title, title)) ?? (meant ? undefined : shop[0])
    song = { ...song, seconds: found?.seconds ?? video?.seconds ?? 0, art: found?.art ?? video?.art }
  }
  return { ...job, wish: { song, video, ...(by ? { by } : {}), ...(version ? { version } : {}) } }
}

/* ----------------------------------------------------------------- after -- */

/** Resolves when nothing is being written into this song any more. `waiting` is called when that takes a while. */
export function whenFilled(key: string, waiting: () => void): Promise<void> {
  const busy = () => jobs.get()[key]?.state === 'working'
  if (!busy()) return Promise.resolve()
  waiting()
  return new Promise((resolve) => {
    const leave = jobs.subscribe(() => {
      if (busy()) return
      leave()
      resolve()
    })
  })
}

/** Somebody wants it now, and sees that it is being done. */
export function tryAgain(slug: string): void {
  const key = keyOf(slug)
  if (jobs.get()[key]?.state === 'partly') change(key, { state: 'working' })
  void run(key)
}

export async function undo(slug: string): Promise<void> {
  const key = keyOf(slug)
  const job = jobs.get()[key]
  if (!job) return
  drop(key)
  patchContent((dataset) => {
    const { [slug]: _gone, ...songs } = dataset.songs
    return {
      ...dataset,
      // A song that is gone is on no setlist, wherever it was put since.
      concerts: dataset.concerts.map((c) => (job.made || c.slug === job.concert ? { ...c, setlist: withoutSong(c.setlist, slug) } : c)),
      songs: job.made ? songs : dataset.songs,
    }
  })
  if (job.stored) await takeBack(job.itemId, job.made ? job : null)
}

/* ------------------------------------ removed while it is being added -- */

/**
 * Off this setlist, but not out of the book: a new song goes on filling in
 * there. False when this is not a song that is being added to this setlist.
 */
export function leaveSetlist(slug: string, concert: string, band: string): boolean {
  const key = keyOf(slug, band)
  if (jobs.get()[key]?.concert !== concert) return false
  change(key, { concert: ALL_SONGS })
  return true
}

export function returnToSetlist(slug: string, concert: string, band: string): void {
  const key = keyOf(slug, band)
  const job = jobs.get()[key]
  if (job?.concert !== ALL_SONGS) return
  change(key, { concert })
  if (!job.stored) void run(key)
}

/** One that the band had before has nothing left to do once it is on no setlist. */
export function doneAdding(slug: string, band: string): void {
  const job = jobs.get()[keyOf(slug, band)]
  if (job && !job.made && job.concert === ALL_SONGS) drop(keyOf(slug, band))
}

/** False: it did not get there yet. When it does, it goes onto its setlist by itself. */
export async function isStored(slug: string, band: string): Promise<boolean> {
  const key = keyOf(slug, band)
  await storing.get(key)
  return jobs.get()[key]?.stored ?? true
}

/** Nothing more is done about a song. Gives what was going on, for when it comes back. */
export function stopAdding(slug: string, band: string): Job | null {
  const key = keyOf(slug, band)
  const job = jobs.get()[key]
  drop(key)
  return job ?? null
}

export async function goOnAdding(job: Job): Promise<void> {
  const key = keyOf(job.slug, job.band)
  jobs.set((all) => ({ ...all, [key]: job }))
  if (job.state === 'done') return
  // It can have arrived after it was stopped, and was taken back then.
  await storing.get(key)
  if (!job.stored && running.has(key)) await store(job)
  void run(key)
}

/** Somebody looked through it. */
export async function markChecked(slug: string): Promise<void> {
  const song = getContent().songs[slug]
  const id = getContent().remote?.songs[slug]
  if (!song || !id) return
  const tags = song.tags.filter((tag) => tag !== UNCHECKED)
  patchSong(slug, { tags })
  drop(keyOf(slug))
  try {
    await updateAbout(id, { tags })
  } catch (error) {
    patchSong(slug, { tags: song.tags })
    throw error
  }
}

/** What was on its way when the app was closed, or when the connection went. */
export function goOn(): void {
  for (const key of Object.keys(jobs.get())) goOnWith(key)
}
function goOnWith(key: string): void {
  const job = jobs.get()[key]
  if (!job || job.state === 'done') return
  // It is stored, so the band has it. Somebody may have looked through it since, or taken it off again.
  if (job.base) {
    const song = getContent(job.band).songs[job.slug]
    if (!song || !isUnchecked(song)) return drop(key)
    // What nobody answers for days is not going to come.
    if ((job.tries ?? 0) >= MOST_TRIES) return change(key, { state: 'done', base: undefined })
    change(key, { tries: (job.tries ?? 0) + 1 })
  }
  void run(key)
}

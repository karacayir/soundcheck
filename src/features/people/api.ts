import { supabase } from '@/lib/backend'
import type { Tables } from '@/lib/database.types'
import { addressOf } from './address'
import { genresNamed } from './genres'
import { meantInstrument } from './instruments'
import { countriesNamed, countryOf } from './places'
import type { BandCard, EventCard, Person, PublicProfile } from './types'

/** Reading people, bands and events. Row level security decides what comes back. */

const PERSON = 'user_id, slug, name, photo, instruments, city, country'
const BAND = 'id, slug, name, tagline, photo, genres, followers, city, country'
const EVENT = 'id, slug, number, title, held_on, starts_at, venue, photo, rsvp_open, bands!inner(slug, name, photo)'

/** Enough for one page of each. More is found by typing. */
const MOST = 48

export interface DiscoverBand extends BandCard {
  /** What there is to play in it. */
  plays: string[]
  members: number
}
export interface Discovered {
  people: (Person & { genres: string[] })[]
  bands: DiscoverBand[]
  events: EventCard[]
}

/** The day it is here, and not in Greenwich. */
export const today = (): string => new Date().toLocaleDateString('sv')

export type Shelf = 'people' | 'bands' | 'events'

/** What one word can mean. Somebody or something is found when each word fits in one of these ways. */
export interface Wanted {
  /** For `search` and `slug`, where the accents are gone already: "Doğa" is found by "doga". Any of these, or none when it is no part of a name. */
  like: string[]
  plays: string | null
  genres: string[]
  countries: string[]
  /** "Bands" says what to look for. Everything else has to be called that. */
  shelf: Shelf | null
}
/** Two letters are in the middle of most names, and only mean something at the beginning of a word. */
function likes(word: string): string[] {
  const looked = addressOf(word)
  return looked.length > 2 ? [`%${looked}%`] : [`${looked}%`, `% ${looked}%`, `%-${looked}%`]
}
/** They say how the others belong together. */
const LITTLE = new Set('a an the in from near at of and for who that which with is are play plays playing based around music'.split(' '))

const SHELVES: Record<string, Shelf> = {
  band: 'bands',
  group: 'bands',
  musician: 'people',
  player: 'people',
  people: 'people',
  person: 'people',
  event: 'events',
  gig: 'events',
  concert: 'events',
  show: 'events',
}
/** `last`: somebody may still be typing it, and the list must not go empty between "funk" and "funk bands". */
function shelfOf(word: string, last: boolean): Shelf | null {
  const typed = word.toLowerCase()
  const one = Object.keys(SHELVES).find((name) => typed === name || typed === `${name}s` || (last && typed.length > 2 && name.startsWith(typed)))
  return one ? SHELVES[one]! : null
}

/** "Drummer in Istanbul" is somebody who is both, and "funk bands in London" are bands that are both. */
export function wantedOf(typed: string): Wanted[] {
  // "London, UK": what comes after the comma is the country, and nothing else.
  const [, before = '', code = ''] = /^(.+),\s*([a-z]{2})$/i.exec(typed.trim()) ?? []
  const country = countryOf(code)
  const words = (country ? before : typed).split(/[\s,/]+/).filter((word) => addressOf(word))
  // There is a band called The Who.
  const telling = words.filter((word) => !LITTLE.has(word.toLowerCase()))
  const all: Wanted[] = []
  const left = telling.length ? telling : words
  for (let i = 0; i < left.length; ) {
    // Some countries have several words, and the longest name is the one that is meant.
    let long = left.length - i
    while (long > 1 && !countriesNamed(left.slice(i, i + long).join(' ')).length) long--
    const said = left.slice(i, i + long).join(' ')
    const one = long === 1
    const shelf = one ? shelfOf(said, words.length > 1 && i === left.length - 1) : null
    all.push({
      like: likes(said),
      plays: one && !shelf ? meantInstrument(said) : null,
      genres: one && !shelf ? genresNamed(said) : [],
      countries: countriesNamed(said),
      shelf,
    })
    i += long
  }
  if (country) all.push({ like: [], plays: null, genres: [], countries: [country], shelf: null })
  return all
}

/** `plays`: only people and bands with that instrument. A typed word can also be one: "drummer". */
export async function discover(typed = '', plays: string | null = null): Promise<Discovered> {
  const db = await supabase()
  let people = db.from('profiles').select(`${PERSON}, genres`).order('created_at', { ascending: false }).limit(MOST)
  let bands = db
    .from('bands')
    .select(`${BAND}, band_roles(slug, position), band_members(count)`)
    .is('personal_of', null)
    .order('followers', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(MOST)
  let events = db
    .from('events')
    .select(EVENT)
    .is('archived_at', null)
    .or(`held_on.is.null,held_on.gte.${today()}`)
    .order('held_on', { nullsFirst: false })
    .limit(MOST)
  if (plays) people = people.contains('instruments', [plays])
  for (const { like, plays, genres, countries, shelf } of wantedOf(typed)) {
    const both = like.map((one) => `search.like.${one}`)
    if (genres.length) both.push(`genres.ov.{${genres.join()}}`)
    if (countries.length) both.push(`country.in.(${countries.join()})`)
    if (shelf !== 'people') people = people.or([...both, ...(plays ? [`instruments.cs.{${plays}}`] : [])].join())
    if (shelf !== 'bands') bands = bands.or(both.join())
    // An event has a venue, and not a city.
    if (shelf !== 'events' && like.length) events = events.or(like.map((one) => `slug.like.${one}`).join())
  }
  const [p, b, e] = await Promise.all([people, bands, events])
  if (p.error ?? b.error ?? e.error) throw p.error ?? b.error ?? e.error
  return {
    people: p.data!,
    bands: b.data!.map(({ band_roles, band_members, ...band }) => ({
      ...band,
      plays: [...band_roles].sort((x, y) => x.position - y.position).map((r) => r.slug),
      members: (band_members as unknown as { count: number }[])[0]?.count ?? 0,
    })),
    events: e.data!,
  }
}

export type PlaysIn = Omit<BandCard, 'city' | 'country'> & { plays: string[] }
export interface PersonPage {
  /** Null: there is nobody with that address, or not for this account. The two are not told apart. */
  person: PublicProfile | null
  bands: PlaysIn[]
  events: EventCard[]
  songs: Pick<Tables<'songs'>, 'id' | 'slug' | 'number' | 'title' | 'artist' | 'key' | 'tempo'>[]
  /** Where their own songs are. */
  book: string | null
  follows: boolean
}

export async function personPage(slug: string, me: string): Promise<PersonPage> {
  const db = await supabase()
  const { data: person, error } = await db.from('profiles').select('*').eq('slug', slug).maybeSingle()
  if (error) throw error
  if (!person) return { person: null, bands: [], events: [], songs: [], book: null, follows: false }
  const [bands, book, follow] = await Promise.all([
    db.rpc('profile_bands', { person: person.user_id }),
    db.from('bands').select('slug, songs(id, slug, number, title, artist, key, tempo, archived_at)').eq('personal_of', person.user_id).maybeSingle(),
    db.from('profile_follows').select('followed').eq('follower', me).eq('followed', person.user_id),
  ])
  if (bands.error ?? book.error ?? follow.error) throw bands.error ?? book.error ?? follow.error
  const ids = bands.data!.map((b) => b.id)
  const events = ids.length
    ? await db.from('events').select(EVENT).in('band_id', ids).is('archived_at', null).or(`held_on.is.null,held_on.gte.${today()}`).order('held_on', { nullsFirst: false }).limit(12)
    : null
  if (events?.error) throw events.error
  return {
    person: person as PublicProfile,
    bands: bands.data!,
    events: events?.data ?? [],
    songs: (book.data?.songs ?? [])
      .filter((s) => !s.archived_at)
      .map(({ archived_at: _, ...song }) => song)
      .sort((a, b) => a.title.localeCompare(b.title, 'tr')),
    book: book.data?.slug ?? null,
    follows: follow.data!.length > 0,
  }
}

export interface BandPage {
  /** By the id of the name on the roster. */
  people: Record<string, Person>
  followers: number
  follows: boolean
}
export async function bandPage(id: string, me: string | undefined): Promise<BandPage> {
  const db = await supabase()
  const [band, people, follow] = await Promise.all([
    db.from('bands').select('followers').eq('id', id).single(),
    me ? db.rpc('band_people', { band: id }) : null,
    me ? db.from('band_follows').select('band_id').eq('follower', me).eq('band_id', id) : null,
  ])
  if (band.error) throw band.error
  return {
    people: Object.fromEntries((people?.data ?? []).map(({ member_id, ...person }) => [member_id, { name: '', city: null, country: null, ...person }])),
    followers: band.data.followers,
    follows: Boolean(follow?.data?.length),
  }
}

export type Circle = { who: 'followers' | 'following'; of: string } | { who: 'band'; of: string }

/** The people, and for somebody's "following" the bands as well. */
export async function circle({ who, of }: Circle): Promise<{ people: Person[]; bands: BandCard[] }> {
  const db = await supabase()
  if (who === 'band') {
    const { data, error } = await db.from('band_follows').select(`profiles!inner(${PERSON})`).eq('band_id', of).order('created_at', { ascending: false }).limit(200)
    if (error) throw error
    return { people: data.map((row) => row.profiles), bands: [] }
  }
  if (who === 'followers') {
    const { data, error } = await db
      .from('profile_follows')
      .select(`profiles!profile_follows_follower_fkey!inner(${PERSON})`)
      .eq('followed', of)
      .order('created_at', { ascending: false })
      .limit(200)
    if (error) throw error
    return { people: data.map((row) => row.profiles), bands: [] }
  }
  const [people, bands] = await Promise.all([
    db.from('profile_follows').select(`profiles!profile_follows_followed_fkey!inner(${PERSON})`).eq('follower', of).order('created_at', { ascending: false }).limit(200),
    db.from('band_follows').select(`bands!inner(${BAND})`).eq('follower', of).order('created_at', { ascending: false }).limit(200),
  ])
  if (people.error ?? bands.error) throw people.error ?? bands.error
  return { people: people.data!.map((row) => row.profiles), bands: bands.data!.map((row) => row.bands) }
}

export async function follow(what: 'person' | 'band', id: string, on: boolean, me: string): Promise<void> {
  const db = await supabase()
  const { error } =
    what === 'person'
      ? on
        ? await db.from('profile_follows').insert({ followed: id })
        : await db.from('profile_follows').delete().eq('follower', me).eq('followed', id)
      : on
        ? await db.from('band_follows').insert({ band_id: id })
        : await db.from('band_follows').delete().eq('follower', me).eq('band_id', id)
  // Followed already, from another device.
  if (error && error.code !== '23505') throw error
}

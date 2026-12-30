import { supabase } from '@/lib/backend'
import type { Tables } from '@/lib/database.types'
import { addressOf } from './address'
import { meantInstrument } from './instruments'
import { countriesNamed } from './places'
import type { BandCard, EventCard, Person, PublicProfile } from './types'

/** Reading people, bands and events. Row level security decides what comes back. */

const PERSON = 'user_id, slug, name, photo, instruments, city, country'
const BAND = 'id, slug, name, tagline, photo, genres, followers'
const EVENT = 'id, slug, title, held_on, starts_at, venue, photo, rsvp_open, bands!inner(slug, name, photo)'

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

export interface Wanted {
  /** For `search` and `slug`, where the accents are gone already: "Doğa" is found by "doga". */
  like: string
  /** The word can also be an instrument, or a country. */
  plays: string | null
  countries: string[]
}
/** They say how the others belong together. */
const LITTLE = new Set(['a', 'an', 'the', 'in', 'from', 'near', 'at', 'of', 'and', 'for', 'who', 'play', 'plays', 'based'])

/** "Drummer in Istanbul" is somebody who is both. "Istanbul, TR" is one place. */
export function wantedOf(typed: string): Wanted[] {
  const place = /^(.+),\s*([a-z]{2})$/i.exec(typed.trim())
  const words = place ? [`${place[1]} ${place[2]}`] : typed.split(/[\s,/]+/).filter((word) => addressOf(word))
  const telling = words.length > 1 ? words.filter((word) => !LITTLE.has(word.toLowerCase())) : words
  const all: Wanted[] = []
  for (let i = 0; i < telling.length; i++) {
    const word = telling[i]!
    // The rest of it, for "United Kingdom".
    const rest = telling.slice(i).join(' ')
    const named = place ? [] : countriesNamed(rest)
    const whole = named.length > 0 && i < telling.length - 1
    all.push({
      like: `%${addressOf(whole ? rest : word)}%`,
      plays: place || whole ? null : meantInstrument(word),
      countries: named.length ? named : place ? [] : countriesNamed(word),
    })
    if (whole) break
  }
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
  for (const { like, plays, countries } of wantedOf(typed)) {
    people = people.or([`search.like.${like}`, plays && `instruments.cs.{${plays}}`, countries.length && `country.in.(${countries.join()})`].filter(Boolean).join())
    bands = bands.like('search', like)
    events = events.like('slug', like)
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

export type PlaysIn = BandCard & { plays: string[] }
export interface PersonPage {
  /** Null: there is nobody with that address, or not for this account. The two are not told apart. */
  person: PublicProfile | null
  bands: PlaysIn[]
  events: EventCard[]
  songs: Pick<Tables<'songs'>, 'id' | 'slug' | 'title' | 'artist' | 'key' | 'tempo'>[]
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
    db.from('bands').select('slug, songs(id, slug, title, artist, key, tempo, archived_at)').eq('personal_of', person.user_id).maybeSingle(),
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

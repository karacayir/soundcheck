/** As the database has them (see docs/SCHEMA.md). */

export type Visibility = 'public' | 'private'

/** What everybody who may see a person gets of them. */
export interface Person {
  user_id: string
  slug: string
  name: string
  photo: string | null
  instruments: string[]
  /** Both or neither (see `places.ts`). */
  city: string | null
  country: string | null
}

export interface PublicProfile extends Person {
  first_name: string
  last_name: string | null
  about: string | null
  genres: string[]
  visibility: Visibility
  followers: number
  following: number
  created_at: string
}

/** One's own, with what nobody else can read. */
export interface Profile extends PublicProfile {
  profile_details: { born_on: string | null; reasons: string[] } | null
}

export interface BandCard {
  id: string
  slug: string
  name: string
  tagline: string | null
  photo: string | null
  genres: string[]
  followers: number
  /** Both or neither (see `places.ts`). */
  city: string | null
  country: string | null
}

export interface EventCard {
  id: string
  slug: string
  number: number
  title: string
  held_on: string | null
  starts_at: string | null
  venue: string | null
  photo: string | null
  rsvp_open: boolean
  bands: { slug: string; name: string; photo: string | null }
}

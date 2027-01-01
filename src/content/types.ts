import type { z } from 'zod'
import type {
  BandSchema,
  ConcertSchema,
  CueSchema,
  MemberSchema,
  RoleSchema,
  SectionSchema,
  SetlistEntrySchema,
  SongSchema,
} from './schema'

export type Member = z.infer<typeof MemberSchema>
export type Role = z.infer<typeof RoleSchema>
export type Band = z.infer<typeof BandSchema> & {
  /** A file in the bucket `photos` (see `features/people/photo.ts`). */
  photo?: string
  genres?: string[]
  /** Where it is from: both or neither (see `features/people/places.ts`). */
  city?: string
  country?: string
  /** Only the people in it can see it. */
  isPrivate?: boolean
  /** Not a band but the songs of one person: their account. */
  personal?: string
}
export type Concert = z.infer<typeof ConcertSchema> & {
  /** `20:30`, local to the venue. */
  startsAt?: string
  /** Guests may say whether they are coming. */
  rsvpOpen?: boolean
  photo?: string
  /** What it is shared by (see `lib/paths.ts`). Not in the copy that comes with the app. */
  number?: number
  /** The same for its setlist alone. */
  setlistNumber?: number
  /** What is played there is only for the band. This is what the band itself sees. */
  setlistPrivate?: boolean
  /** And this is what anybody else sees: there is a setlist, and it is not for them. */
  setlistHidden?: boolean
}
export type SetlistEntry = z.infer<typeof SetlistEntrySchema>
export type SongEntry = Extract<SetlistEntry, { kind: 'song' }>
export type BreakEntry = Extract<SetlistEntry, { kind: 'break' }>
export type Song = z.infer<typeof SongSchema> & {
  /** What it is shared by (see `lib/paths.ts`). */
  number?: number
}
export type Section = z.infer<typeof SectionSchema>
export type Cue = z.infer<typeof CueSchema>

/** A setlist entry with its running number and the song attached, ready to render. */
export type SetlistItem =
  | (SongEntry & { position: number; number: number; song_: Song })
  | (BreakEntry & { position: number })

/** The whole content set, shipped to the browser as one JSON blob. */
export interface Dataset {
  band: Band
  concerts: Concert[]
  songs: Record<string, Song>
  /** Fields the band still has to fill in, surfaced by `npm run content:check`. */
  todos: ContentTodo[]
  /** Database ids, present once the content came from there and can be edited. */
  remote?: RemoteIds
}

export interface RemoteIds {
  bandId: string
  members: Record<string, string>
  events: Record<string, string>
  songs: Record<string, string>
}

export interface ContentTodo {
  song: string
  title: string
  missing: string[]
}

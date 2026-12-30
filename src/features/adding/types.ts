/** What the app and its server tell each other about a song that is being added. */

/** A song in the shops. */
export interface Found {
  title: string
  artist: string
  seconds: number
  art?: string
}

/** One performance of a song that everybody can watch. */
export interface Video {
  id: string
  title: string
  channel: string
  seconds: number
  art: string
}

/** What somebody means who types more than a title. */
export interface Meant {
  title: string
  /** Who is known for the song: this is how its words and chords are found. */
  artist: string
  /** Who performs it here, as a setlist says it. */
  by: string
  /** "Live at the Grammys 2014", or empty. */
  version: string
}
export type OtherSong = Pick<Found, 'title' | 'artist'>

/** The lines of a song, each different one once. A medley has several of these. */
export interface SongLines {
  title: string
  lines: string[]
}

/** What is known about a song without listening to it. Chords are as somebody would type them, one string for a bar. */
export interface Known {
  key: string
  tempo: number
  meter: string
  sections: Array<{ label: string; bars: string[]; note: string }>
  /** It is about this other song of a medley. */
  song?: string
}

/** A chart with holes in it, for somebody to fill. */
export interface Sheet {
  title: string
  artist: string
  version: string
  key: string | null
  tempo: number | null
  meter: string
  /** `bars`: what was heard, empty where nobody heard anything. `sung`: how the lines begin, and in which bar. */
  sections: Array<{ label: string; song?: string; bars: string[]; sung: Array<{ bar: number; words: string }> }>
  known: Known[]
}
export interface Written {
  /** `n` counts the sections from 1. Fewer bars than a section has are played round and round. */
  sections: Array<{ n: number; bars: string[]; known: boolean }>
}

export interface Words {
  text: string
  /** `[01:23.45] line`, against the record. */
  timed: string | null
}

/** Pieces of the record that the shops let everybody hear, 30 seconds each. */
export interface Clips {
  urls: string[]
  /** What the shop says, sometimes twice or half of what people count. */
  bpm: number | null
}

/** One part of a performance, as it is played. Times are seconds. */
export interface HeardPart {
  label: string
  /** The title of another song, when this part of a medley is taken from one. */
  song?: string
  from: number
  /** What the band has to know about it. */
  note: string
  sung: SungLine[]
}

export interface SungLine {
  /** Which of the lines that were asked about, from 1. 0: words that are not among them. */
  n: number
  at: number
}

/** What a chord reader makes of a recording. Times are seconds. */
export interface HeardChords {
  chords: Array<{ from: number; to: number; symbol: string }>
  beats: number[]
  /** The first beat of every bar. */
  downs: number[]
  key: string | null
}

export type ChordsAnswer = { state: 'working' } | { state: 'failed' } | { state: 'done'; heard: HeardChords }

/** What can be listened to: a video by its id, or sound that the server knows the address of. */
export type Source = { video: string } | { audio: string }

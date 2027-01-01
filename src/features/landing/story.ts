import type { Song } from '@/content/types'
import { scoreOf } from '@/features/music/score'

/**
 * What the landing page is about: one week of a band that does not exist, and
 * a song that nobody has recorded. Both are made up for this page, so that
 * nobody's words are on it and no real band is shown to strangers.
 */

const four = (from = 0) => [from, from + 8, from + 16, from + 24]

const VERSE = '| Dm7 | Bbmaj7 | F | C | Dm7 | Bbmaj7 | Gm7 | A7 |'
const CHORUS = '| Gm7 | C | Am7 | Dm7 | Gm7 | C | F | A7 |'

const CHORUS_WORDS = `Two streets over, turn it up
I know the part where you get stuck
Two streets over, please don't stop
One more time, from the top`

export const SONG: Song = {
  id: 'two-streets-over',
  title: 'Two Streets Over',
  artist: 'The Sunday Lamps',
  key: 'Dm',
  meter: '4/4',
  tempo: 112,
  feel: 'straight',
  style: 'disco',
  countIn: 0,
  duration: '2:00',
  structure: [
    { id: 'intro', label: 'Intro', chords: '| Dm7 | Bbmaj7 | Gm7 | A7 |', repeat: 1 },
    { id: 'verse-1', label: 'Verse 1', chords: VERSE, repeat: 1 },
    { id: 'chorus-1', label: 'Chorus', chords: CHORUS, repeat: 1 },
    { id: 'verse-2', label: 'Verse 2', chords: VERSE, repeat: 1 },
    { id: 'chorus-2', label: 'Chorus 2', chords: CHORUS, repeat: 1 },
    { id: 'bridge', label: 'Bridge', chords: '| Bbmaj7 | C | Am7 | Dm7 | Bbmaj7 | C | A7sus4 | A7 |', repeat: 1 },
    { id: 'chorus-3', label: 'Last chorus', chords: CHORUS, repeat: 1 },
    { id: 'outro', label: 'Outro', chords: '| Gm7 | A7 | Dm7 | Dm7 |', repeat: 1 },
  ],
  cues: [],
  transitions: {},
  links: {},
  tags: [],
  lyrics: `[Verse 1]
Window open, end of May
Somebody's learning how to play
Same four bars, the same mistake
I put the kettle on and wait

[Chorus]
${CHORUS_WORDS}

[Verse 2]
Now it's August, getting late
You don't make the same mistake
There's a bass line, there's a drum
Windows open, one by one

[Chorus 2]
${CHORUS_WORDS}

[Bridge]
When you play a bigger room
I'll be the one who knows the tune
Somewhere near the back, you'll see
Singing it in the wrong key

[Last chorus]
${CHORUS_WORDS}

[Outro]
One more time, from the top`,
  timing: {
    'verse-1': four(),
    'chorus-1': four(),
    'verse-2': four(),
    'chorus-2': four(),
    bridge: four(),
    'chorus-3': four(),
    outro: [0],
  },
}

export const SCORE = scoreOf(SONG)
export const BEATS = SCORE.bars * SCORE.perBar
export const beatOfSection = (id: string) => SCORE.sections.find((section) => section.id === id)!.from

/** How somebody reads a song. The same choices as on the song page. */
export interface Look {
  view: 'words' | 'bars'
  /** Of the words, in pixels. */
  size?: number
  /** Chords above the words. */
  chords?: boolean
  /** Words below the bars. */
  words?: boolean
  /** In semitones. */
  up?: number
  /** The whole song at a glance, on top. */
  map?: boolean
}

export interface Player {
  name: string
  plays: string
  /** What their page looks like, in a sentence. */
  reads: string
  look: Look
}

export const PLAYERS: readonly Player[] = [
  { name: 'Ines', plays: 'vocals', reads: 'The words, large enough to read from the stand. They light up as they are sung.', look: { view: 'words', size: 33 } },
  { name: 'Tom', plays: 'guitar', reads: 'The words too, with every chord above the word it falls on.', look: { view: 'words', size: 25, chords: true } },
  { name: 'Mika', plays: 'saxophone', reads: 'The chart in E minor, because that is how a tenor sax reads it. The band stays in D minor.', look: { view: 'bars', words: true, up: 2 } },
  { name: 'Ruth', plays: 'bass', reads: 'Bars, and nothing but bars.', look: { view: 'bars' } },
  { name: 'Ada', plays: 'drums', reads: 'The shape of the song first: how long it is, and where it gets loud.', look: { view: 'bars', map: true } },
  { name: 'Leo', plays: 'keys', reads: 'The chart with the words below, to hear where the singer is.', look: { view: 'bars', words: true } },
]
export const playerOf = (plays: string) => PLAYERS.find((player) => player.plays === plays)!

export const BAND = { name: 'Late Trams', city: 'Lisbon, PT', address: 'late-trams' }

export type Entry = { kind: 'song'; song: string; key: string; tempo: number; seconds: number } | { kind: 'break'; title: string; minutes: number }

export const NIGHT: readonly Entry[] = [
  { kind: 'song', song: 'Kettle On', key: 'F', tempo: 92, seconds: 192 },
  { kind: 'song', song: 'Half Past Nowhere', key: 'G', tempo: 124, seconds: 220 },
  { kind: 'song', song: 'Slow Tram Home', key: 'C', tempo: 70, seconds: 262 },
  { kind: 'song', song: SONG.title, key: SONG.key!, tempo: SONG.tempo!, seconds: 120 },
  { kind: 'break', title: 'Break', minutes: 15 },
  { kind: 'song', song: 'Borrowed Amp', key: 'E', tempo: 138, seconds: 178 },
  { kind: 'song', song: 'Good Coat', key: 'A', tempo: 104, seconds: 205 },
  { kind: 'song', song: 'Last One Out', key: 'D', tempo: 150, seconds: 185 },
]

/** The Saturday that comes, so that the poster is never one of a show that is over. */
export function nextSaturday(today = new Date()): string {
  const day = new Date(today)
  day.setDate(day.getDate() + ((6 - day.getDay() + 7) % 7 || 7))
  return [day.getFullYear(), String(day.getMonth() + 1).padStart(2, '0'), String(day.getDate()).padStart(2, '0')].join('-')
}

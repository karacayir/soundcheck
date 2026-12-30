/**
 * What people play. The database keeps only the short names; what they are
 * called, which icon they have and where on a stage they stand is here. A new
 * one needs an entry in this list and a drawing in `InstrumentIcon.tsx`.
 */

import { plain } from '@/features/music/stanzas'

/** Who stands where, seen from the audience: 0 is at the front. */
export type Depth = 0 | 1 | 2

export interface Instrument {
  id: string
  label: string
  /** What somebody who plays it is called: "Find a drummer". */
  player: string
  group: Group
  depth: Depth
  /** What else people type when they look for it. */
  also?: string
}

export const GROUPS = {
  band: 'In a band',
  strings: 'Strings',
  winds: 'Woodwind',
  brass: 'Brass',
  more: 'More',
} as const
export type Group = keyof typeof GROUPS

export const INSTRUMENTS: readonly Instrument[] = [
  { id: 'vocals', label: 'Vocals', player: 'singer', group: 'band', depth: 0, also: 'voice singing vokal soprano alto tenor choir' },
  { id: 'guitar', label: 'Guitar', player: 'guitarist', group: 'band', depth: 1, also: 'gitar electric acoustic' },
  { id: 'bass', label: 'Bass', player: 'bassist', group: 'band', depth: 1, also: 'bas' },
  { id: 'drums', label: 'Drums', player: 'drummer', group: 'band', depth: 2, also: 'davul kit' },
  { id: 'keys', label: 'Keys', player: 'keyboard player', group: 'band', depth: 1, also: 'keyboard synth organ klavye' },
  { id: 'piano', label: 'Piano', player: 'pianist', group: 'band', depth: 1, also: 'piyano grand' },
  { id: 'saxophone', label: 'Saxophone', player: 'saxophonist', group: 'winds', depth: 0, also: 'saksafon alto tenor sax' },
  { id: 'percussion', label: 'Percussion', player: 'percussionist', group: 'band', depth: 2, also: 'congas cajon timpani perküsyon darbuka' },

  { id: 'violin', label: 'Violin', player: 'violinist', group: 'strings', depth: 0, also: 'keman fiddle' },
  { id: 'viola', label: 'Viola', player: 'violist', group: 'strings', depth: 0, also: 'viyola' },
  { id: 'cello', label: 'Cello', player: 'cellist', group: 'strings', depth: 0, also: 'çello viyolonsel' },
  { id: 'double-bass', label: 'Double bass', player: 'double bass player', group: 'strings', depth: 1, also: 'kontrbas upright contrabass' },
  { id: 'harp', label: 'Harp', player: 'harpist', group: 'strings', depth: 1, also: 'arp' },

  { id: 'flute', label: 'Flute', player: 'flautist', group: 'winds', depth: 1, also: 'flüt piccolo ney' },
  { id: 'clarinet', label: 'Clarinet', player: 'clarinettist', group: 'winds', depth: 1, also: 'klarnet' },
  { id: 'oboe', label: 'Oboe', player: 'oboist', group: 'winds', depth: 1, also: 'obua cor anglais' },
  { id: 'bassoon', label: 'Bassoon', player: 'bassoonist', group: 'winds', depth: 1, also: 'fagot' },

  { id: 'trumpet', label: 'Trumpet', player: 'trumpeter', group: 'brass', depth: 2, also: 'trompet cornet flugelhorn' },
  { id: 'horn', label: 'French horn', player: 'horn player', group: 'brass', depth: 2, also: 'korno' },
  { id: 'trombone', label: 'Trombone', player: 'trombonist', group: 'brass', depth: 2 },
  { id: 'tuba', label: 'Tuba', player: 'tuba player', group: 'brass', depth: 2, also: 'euphonium' },

  { id: 'baglama', label: 'Bağlama', player: 'bağlama player', group: 'more', depth: 0, also: 'saz baglama lute oud ud' },
  { id: 'ukulele', label: 'Ukulele', player: 'ukulele player', group: 'more', depth: 1, also: 'uke' },
  { id: 'accordion', label: 'Accordion', player: 'accordionist', group: 'more', depth: 1, also: 'akordeon' },
  { id: 'decks', label: 'Decks', player: 'DJ', group: 'more', depth: 2, also: 'dj turntables producer electronic' },
  { id: 'conducting', label: 'Conducting', player: 'conductor', group: 'more', depth: 0, also: 'conductor şef baton' },
  { id: 'sound', label: 'Sound desk', player: 'sound engineer', group: 'more', depth: 2, also: 'mixing engineer foh producer' },
]

const byId = new Map(INSTRUMENTS.map((i) => [i.id, i]))

/** Bands name their parts themselves, so there can be one that is not in the list. */
export function instrumentOf(id: string): Instrument {
  return (
    byId.get(id) ?? {
      id,
      label: id.charAt(0).toUpperCase() + id.slice(1).replaceAll('-', ' '),
      player: 'musician',
      group: 'more',
      depth: 1,
    }
  )
}

/** "drummer", "keman" and "sax" are all somebody looking for an instrument. */
export function meantInstrument(typed: string): string | null {
  const looked = plain(typed)
  if (looked.length < 3) return null
  return INSTRUMENTS.find((i) => plain(`${i.label} ${i.player} ${i.also ?? ''}`).split(' ').some((word) => word.startsWith(looked)))?.id ?? null
}

/** "a drummer", "an oboist". */
export function aPlayerOf(id: string): string {
  const { player } = instrumentOf(id)
  return `${/^[aeio]/i.test(player) ? 'an' : 'a'} ${player}`
}

const CLASSICAL = new Set(INSTRUMENTS.filter((i) => ['strings', 'winds', 'brass'].includes(i.group) && i.id !== 'saxophone').map((i) => i.id))

/** Whoever plays the cello should not have to look for Baroque behind Metal. */
export const isClassical = (instruments: readonly string[]): boolean =>
  instruments.length > 0 && (CLASSICAL.has(instruments[0]!) || instruments[0] === 'conducting')

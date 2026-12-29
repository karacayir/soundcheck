/**
 * What the band plays: for every genre its own instruments, and a pattern for
 * quiet parts and one for loud parts.
 *
 * A pattern has one character per sixteenth of a 4/4 bar, 16 in all; spaces
 * only help reading. In 6/8 it has one per eighth, 6 to a bar. Two bars in a
 * row make a two-bar pattern.
 *
 *   drums   X hard   x softer   o barely   - nothing
 *   bass    1 3 5 7 of the chord, 8 the octave, n the next chord's root, a the note that leads there
 *   guitar, keys
 *           D down, U up (small: softer), x muted strings, m short and dull,
 *           1 to 6 single notes of the chord from the bottom
 *           . let it ring   - stop
 *
 * A chord that changes while the last one rings is struck again by itself.
 */

export const STYLE_IDS = [
  'pop', 'rock', 'hardrock', 'funk', 'disco', 'dance', 'rnb', 'ballad', 'reggae', 'latin',
] as const
export type StyleId = (typeof STYLE_IDS)[number]

export type Piece =
  | 'kick' | 'snare' | 'rim' | 'clap' | 'hat' | 'pedal' | 'open' | 'ride' | 'bell' | 'crash' | 'high' | 'mid' | 'low'
  | 'shaker' | 'tambourine' | 'conga' | 'tumba' | 'claves' | 'cowbell'

export type Drums = Partial<Record<Piece, string>>

export interface Part {
  drums: Drums
  bass: string
  guitar: string
  keys: string
}

/**
 * How a chord is laid on the instrument: `barre` over all strings, `power` root,
 * fifth and octave, `top` a small chord high up, `close` within one octave,
 * `wide` the same with the root in the left hand.
 */
export type Voicing = 'barre' | 'power' | 'top' | 'close' | 'wide'

export interface Groove {
  label: string
  kit: 'drums-studio' | 'drums-rock' | 'drums-electro'
  bass: string
  /** Takes the brightness off the bass, above so many Hz. */
  bassCut?: number
  guitar: { sound: string; voicing: Voicing }
  keys: { sound: string; voicing: Voicing }
  /** How far back the second and fourth sixteenth sit: 0.5 is straight, 0.66 a full swing. */
  swing?: number
  /** How much of the room is heard, 1 being normal. */
  room?: number
  /** How loud each plays, measured so that the genres are alike and the drums and the bass carry them. */
  mix: Record<'drums' | 'bass' | 'guitar' | 'keys', number>
  quiet: Part
  loud: Part
  /** The same two in 6/8. */
  quiet6: Part
  loud6: Part
  /** Replaces the drums in the last half bar of a section. */
  fill: Drums
  fill6: Drums
}

const ROCK6: Pick<Groove, 'quiet6' | 'loud6' | 'fill6'> = {
  quiet6: {
    drums: { kick: 'X----- X----x', snare: '---X-- ---X--', hat: 'XoxXox XoxXox' },
    bass: '1..1.. 1..1.5',
    guitar: 'D..... D..d..',
    keys: 'D.....',
  },
  loud6: {
    drums: { kick: 'X----x X-x---', snare: '---X-- ---X--', ride: 'XoxXox XoxXox' },
    bass: '1.11.1 1.11.5',
    guitar: 'D..D.U D..D.U',
    keys: 'D..D..',
  },
  fill6: { kick: 'X--', snare: 'X-x', high: '-X-', low: '--X' },
}

const SLOW6: Pick<Groove, 'quiet6' | 'loud6' | 'fill6'> = {
  quiet6: {
    drums: { kick: 'X----- X----o', rim: '---X--', hat: 'xoxxox' },
    bass: '1..... 1....5',
    guitar: '135653',
    keys: 'D..d..',
  },
  loud6: {
    drums: { kick: 'X----x X-----', snare: '---X--', ride: 'xoxxox' },
    bass: '1..1.. 1..1.5',
    guitar: 'D..D.U',
    keys: 'D..D..',
  },
  fill6: { kick: 'X--', snare: 'x--', high: '-x-', low: '--X' },
}

export const GROOVES: Record<StyleId, Groove> = {
  pop: {
    label: 'Pop',
    kit: 'drums-studio',
    bass: 'bass-finger',
    guitar: { sound: 'guitar-clean', voicing: 'top' },
    keys: { sound: 'piano', voicing: 'wide' },
    mix: { drums: 1.02, bass: 0.81, guitar: 0.37, keys: 0.49 },
    quiet: {
      drums: { kick: 'X--- ---- x-x- ----', snare: '---- x--- ---- x---', hat: 'x-o- x-o- x-o- x-o-' },
      bass: '1... ..1. 1... ..5.',
      guitar: '1.3. 2.3. 4.3. 2.3.',
      keys: 'D... .... d... ....',
    },
    loud: {
      drums: {
        kick: 'X--- --x- X-x- ----  X--- --x- X-x- ---x', snare: '---- X--- ---- X---',
        hat: 'X-x- X-x- X-x- X-x-', tambourine: '---- x--- ---- x---',
      },
      bass: '1.1. 1.1. 1.1. 1.5.',
      guitar: 'D... D.U. ..U. D.U.',
      keys: 'D... ..D. .... D...',
    },
    ...SLOW6,
    fill: { kick: 'X--- ----', snare: 'x-xx X---', low: '---- --X-', high: '---- X---' },
  },

  rock: {
    label: 'Rock',
    kit: 'drums-rock',
    bass: 'bass-pick',
    guitar: { sound: 'guitar-crunch', voicing: 'power' },
    keys: { sound: 'organ', voicing: 'close' },
    mix: { drums: 1.04, bass: 0.81, guitar: 0.49, keys: 0.24 },
    quiet: {
      drums: { kick: 'X--- ---- x-X- ----', snare: '---- X--- ---- X---', hat: 'X-x- X-x- X-x- X-x-' },
      bass: '1.1. 1.1. 1.1. 1.1.',
      guitar: 'D... .... D.d. ....',
      keys: 'D... .... .... ....',
    },
    loud: {
      drums: {
        kick: 'X-x- ---- X-X- ----  X-x- --x- X-X- --x-', snare: '---- X--- ---- X---', open: 'X--- X--- X--- X---',
      },
      bass: '1.1. 1.1. 1.1. 1.5.',
      guitar: 'D... D.D. ..D. D.U.',
      keys: 'D... .... D... ....',
    },
    ...ROCK6,
    fill: { kick: 'X--- X---', snare: 'X-XX ----', high: '---- XX--', low: '---- --XX' },
  },

  hardrock: {
    label: 'Hard rock',
    kit: 'drums-rock',
    bass: 'bass-pick',
    guitar: { sound: 'guitar-heavy', voicing: 'power' },
    keys: { sound: 'organ', voicing: 'close' },
    mix: { drums: 0.87, bass: 0.85, guitar: 0.55, keys: 0.21 },
    quiet: {
      drums: { kick: 'X--- --X- X-X- ----', snare: '---- X--- ---- X---', hat: 'X-X- X-X- X-X- X-X-' },
      bass: '1.1. 1.1. 1.1. 1.1.',
      guitar: 'D.m. m.m. D.m. m.m.',
      keys: 'D... .... .... ....',
    },
    loud: {
      drums: {
        kick: 'X-X- --X- X-X- --X-  X-X- --X- X-X- X-XX', snare: '---- X--- ---- X---', open: 'X--- X--- X--- X---',
        bell: '--x- --x- --x- --x-',
      },
      bass: '1.1. 1.1. 1.1. 1.1.',
      guitar: 'D... ..D. ..D. D...',
      keys: 'D... .... D... ....',
    },
    ...ROCK6,
    fill: { kick: 'X-X- X-X-', snare: 'XXXX ----', high: '---- XX--', mid: '---- --X-', low: '---- ---X' },
  },

  funk: {
    label: 'Funk',
    kit: 'drums-studio',
    bass: 'bass-finger',
    guitar: { sound: 'guitar-clean', voicing: 'top' },
    keys: { sound: 'wurlitzer', voicing: 'close' },
    mix: { drums: 0.98, bass: 1.31, guitar: 0.53, keys: 0.54 },
    swing: 0.54,
    room: 0.5,
    quiet: {
      drums: {
        kick: 'X--- ---x --x- -x--  X--x ---- -xX- ----', snare: '---- X--o -o-- X--o', hat: 'Xoxo xoxo Xoxo xoxo',
      },
      bass: '1--1 --8- --1- 7-8-  1--1 --8- 5-7- --a-',
      guitar: '--x- D-xx -xd- x-Dx',
      keys: '---- --D- ---- -d--',
    },
    loud: {
      drums: {
        kick: 'X-x- ---x -xX- ----', snare: '---- X--o -o-- X-o-', clap: '---- X--- ---- X---', hat: 'Xoxo Xoxo Xoxo Xo--',
        open: '---- ---- ---- --x-',
      },
      bass: '1-1- --8- 1--1 7-5-  1-1- --8- 1--1 5-a-',
      guitar: 'xxDx xxDx xDxx DxUx',
      keys: 'D--D --D- ---- D-d-',
    },
    ...SLOW6,
    fill: { kick: 'X--- --X-', snare: 'X-oX -XoX', high: '---- ----', low: '---- ----' },
  },

  disco: {
    label: 'Disco',
    kit: 'drums-studio',
    bass: 'bass-finger',
    guitar: { sound: 'guitar-clean', voicing: 'top' },
    keys: { sound: 'rhodes', voicing: 'close' },
    mix: { drums: 0.92, bass: 1.25, guitar: 0.46, keys: 0.53 },
    room: 0.7,
    quiet: {
      drums: { kick: 'X--- X--- X--- X---', snare: '---- X--- ---- X---', hat: 'x-o- x-o- x-o- x-o-', pedal: '--x- --x- --x- --x-' },
      bass: '1..1 --8- 1-1- 8-5-',
      guitar: 'D-xD xxDx xDxx DxUx',
      keys: 'D... .... --d- ....',
    },
    loud: {
      drums: {
        kick: 'X--- X--- X--- X---', snare: '---- X--- ---- X---', clap: '---- X--- ---- X---', hat: 'Xo-- Xo-- Xo-- Xo--',
        open: '--X- --X- --X- --X-', tambourine: 'x-xo x-xo x-xo x-xo',
      },
      bass: '1-8- 1-8- 1-8- 1-8-',
      guitar: 'DxxD xxDx xDxx DxUx',
      keys: '--D- --D- --D- -D--',
    },
    ...SLOW6,
    fill: { kick: 'X--- X---', snare: 'X-XX X-XX', high: '---- ----', open: '---- --X-' },
  },

  dance: {
    label: 'Dance',
    kit: 'drums-electro',
    bass: 'bass-synth',
    guitar: { sound: 'guitar-clean', voicing: 'top' },
    keys: { sound: 'strings', voicing: 'close' },
    mix: { drums: 0.93, bass: 1.07, guitar: 0.38, keys: 0.43 },
    quiet: {
      drums: { kick: 'X--- X--- X--- X---', clap: '---- x--- ---- x---', hat: '--x- --x- --x- --x-' },
      bass: '--1. --1. --1. --1.',
      guitar: '1-2- 3-2- 4-2- 3-2-',
      keys: 'D... .... .... ....',
    },
    loud: {
      drums: {
        kick: 'X--- X--- X--- X---', clap: '---- X--- ---- X---', snare: '---- x--- ---- x---', hat: 'oxox oxox oxox oxox',
        open: '--X- --X- --X- --X-',
      },
      bass: '1-11 1-11 1-11 1-18',
      guitar: '1-23 -2-3 4-23 -2-3',
      keys: 'D..D ..D. ..D. D...',
    },
    ...SLOW6,
    fill: { kick: 'X--- X---', snare: 'x-x- XXXX', clap: '---- X---' },
  },

  rnb: {
    label: 'R&B',
    kit: 'drums-studio',
    bass: 'bass-finger',
    guitar: { sound: 'guitar-clean', voicing: 'top' },
    keys: { sound: 'rhodes', voicing: 'close' },
    mix: { drums: 1.09, bass: 1.02, guitar: 0.63, keys: 0.42 },
    swing: 0.58,
    quiet: {
      drums: { kick: 'X--- --x- -x-- ----', rim: '---- X--- ---- X---', hat: 'x-o- x-oo x-o- x-o-' },
      bass: '1... ..-1 ..5. ..--',
      guitar: '--3. ..-- 4.2. ..--',
      keys: 'D... .... ..d. ....',
    },
    loud: {
      drums: {
        kick: 'X--x --x- -xX- ----', snare: '---- X--o ---- X--o', clap: '---- x--- ---- x---', hat: 'x-xo x-xx x-xo x-x-',
        open: '---- ---- ---- ---x',
      },
      bass: '1..1 ..-1 ..5. 7.8.',
      guitar: 'D-x- --d- x-D- --x-',
      keys: 'D... ..D. ..D. ....',
    },
    ...SLOW6,
    fill: { kick: 'X--- ----', snare: 'x-oX -xX-', low: '---- ---x' },
  },

  ballad: {
    label: 'Ballad',
    kit: 'drums-studio',
    bass: 'bass-finger',
    guitar: { sound: 'guitar-acoustic', voicing: 'barre' },
    keys: { sound: 'piano', voicing: 'wide' },
    mix: { drums: 1.01, bass: 0.86, guitar: 0.47, keys: 0.62 },
    room: 1.6,
    quiet: {
      drums: { kick: 'X--- ---- --x- ----', rim: '---- x--- ---- x---', hat: 'x-o- x-o- x-o- x-o-' },
      bass: '1... .... 1... ....',
      guitar: '1.3. 4.5. 6.5. 4.3.',
      keys: 'D... .... d... ....',
    },
    loud: {
      drums: { kick: 'X--- ---x x-X- ----', snare: '---- X--- ---- X---', ride: 'x-x- x-x- x-x- x-x-' },
      bass: '1... ..1. 1... 5...',
      guitar: 'D... D.U. ..U. D.U.',
      keys: 'D... d... D... d...',
    },
    ...SLOW6,
    fill: { kick: 'X--- ----', high: 'x--- x---', low: '---- --X-', snare: '--x- ----' },
  },

  reggae: {
    label: 'Reggae',
    kit: 'drums-studio',
    bass: 'bass-finger',
    guitar: { sound: 'guitar-clean', voicing: 'top' },
    keys: { sound: 'organ', voicing: 'close' },
    mix: { drums: 1.1, bass: 1.26, guitar: 0.57, keys: 0.46 },
    bassCut: 450,
    swing: 0.55,
    room: 1.3,
    quiet: {
      drums: { kick: '---- ---- X--- ----', rim: '---- ---- X--- ----', hat: 'x-X- x-Xo x-X- x-X-' },
      bass: '1..1 --5. --8. 5.--',
      guitar: '--D- --D- --D- --D-',
      keys: '--d- --d- --d- --d-',
    },
    loud: {
      drums: { kick: 'X--- X--- X--- X---', rim: '---x --x- ---- ----', snare: '---- ---- X--- ----', hat: 'x-X- x-X- x-X- x-Xo' },
      bass: '1..1 --5. 8.5. --5.',
      guitar: '--D- --DU --D- --DU',
      keys: '--D- -dD- --D- -dD-',
    },
    ...SLOW6,
    fill: { kick: 'X--- ----', rim: 'X--X --X-', high: '---- X-X-', low: '---- ---X' },
  },

  latin: {
    label: 'Latin',
    kit: 'drums-studio',
    bass: 'bass-finger',
    guitar: { sound: 'guitar-acoustic', voicing: 'top' },
    keys: { sound: 'piano', voicing: 'close' },
    mix: { drums: 0.83, bass: 0.87, guitar: 0.43, keys: 0.51 },
    quiet: {
      drums: { kick: 'X--x X--x X--x X--x', claves: 'x--x --x- --x- x---', shaker: 'Xoxo Xoxo Xoxo Xoxo', conga: '---- x--- ---- --xx' },
      bass: '1..5 ..8. 1..5 ..8.',
      guitar: 'D--U --D- --U- D-x-',
      keys: 'D... .... ..d. ....',
    },
    loud: {
      drums: {
        kick: 'X--x X--x X--x X--x', snare: '---- x--- ---- x---', cowbell: 'X--- x--- X--- x---', shaker: 'Xoxo Xoxo Xoxo Xoxo',
        conga: '--x- X--- --x- X-xx', tumba: '---- --XX ---- ----',
      },
      bass: '1..5 ..8. 1..5 ..n.',
      guitar: 'D-xU xUD- D-xU xUD-',
      keys: '1-34 -2-4 -13- 4-2-',
    },
    ...SLOW6,
    fill: { kick: 'X--- X---', conga: 'X-XX ----', tumba: '---- X-XX', high: '---- --X-' },
  },
}

/** A groove for whatever a song says, also one this version does not know. */
export function grooveOf(style: string): Groove {
  return GROOVES[style as StyleId] ?? GROOVES.pop
}

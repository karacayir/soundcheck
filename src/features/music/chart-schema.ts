import { z } from 'zod'

/**
 * The stored form of a chord chart: `songs.chart` in the database.
 *
 * The one-line bar string (`"| Am | C F |"`) stays the quick way to type a
 * chart, but it can only split a bar evenly and has one meter per song. This
 * document can say everything a lead sheet can: a meter or key change on any
 * bar, a chord on any beat, numbered endings, segno, coda and fine.
 *
 * Positions are exact fractions of a whole note, `[1, 4]` being one quarter
 * note into the bar, so triplets and 7/8 never pick up rounding errors.
 *
 * Kept apart from the conversions in chart-doc.ts so that zod never reaches the
 * browser bundle: the app only imports types from here.
 */

const Meter = z.string().regex(/^\d{1,2}\/\d{1,2}$/, 'must look like 4/4, 6/8, 7/8')
const Fraction = z.tuple([z.number().int().min(0), z.number().int().min(1)])

export const ChartChordSchema = z.strictObject({
  at: Fraction,
  /** As written: `Am7`, `D/F#`, or `N.C.` for no chord. */
  symbol: z.string().min(1).max(40),
})

export const ChartBarSchema = z.strictObject({
  /** Drawn as `%`: plays the previous bar again. */
  simile: z.literal(true).optional(),
  chords: z.array(ChartChordSchema).default([]),
  /** Changes that take effect from this bar until the next change. */
  meter: Meter.optional(),
  key: z.string().max(20).optional(),
  repeatStart: z.literal(true).optional(),
  /** Closes a repeat; the number is how many times the passage is played. */
  repeatEnd: z.number().int().min(2).max(99).optional(),
  /** Played only on these passes: `[1]` is a first ending. */
  endings: z.array(z.number().int().min(1)).min(1).optional(),
  marker: z.enum(['segno', 'coda', 'fine']).optional(),
  /** `{ to: 'segno', until: 'coda' }` is D.S. al Coda. */
  jump: z
    .strictObject({ to: z.enum(['start', 'segno']), until: z.enum(['end', 'fine', 'coda']) })
    .optional(),
})

export const ChartSectionSchema = z.strictObject({
  id: z.string().min(1).max(100),
  label: z.string().min(1).max(200),
  repeat: z.number().int().min(1).max(99).default(1),
  cue: z.string().optional(),
  bars: z.array(ChartBarSchema).max(2000),
})

/** A note for the band. On one bar of a section, on the section, or on the whole song. */
export const ChartCueSchema = z.strictObject({
  at: z.string().optional(),
  /** Which bar of that section, from 0. */
  bar: z.number().int().min(0).optional(),
  text: z.string().min(1),
})

/**
 * When each line of the words begins, in beats from the start of the section
 * that it belongs to, by section id. Below zero is a pickup. `null` is a line
 * nobody has placed: the app works out where it goes (see `score.ts`).
 */
export const TimingSchema = z.record(z.string(), z.array(z.number().nullable()))

export const ChartDocSchema = z.strictObject({
  schema: z.literal(1),
  sections: z.array(ChartSectionSchema).max(200),
  cues: z.array(ChartCueSchema),
  timing: TimingSchema.optional(),
})

export type ChartDoc = z.infer<typeof ChartDocSchema>
export type ChartBar = z.infer<typeof ChartBarSchema>
export type ChartSectionDoc = z.infer<typeof ChartSectionSchema>
export type Timing = z.infer<typeof TimingSchema>
export type Frac = z.infer<typeof Fraction>

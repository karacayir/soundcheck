/**
 * The five inks. tokens.css carries the same values for CSS; this copy is for
 * the things that paint pixels themselves — the grain canvas and the icons.
 */
export const PALETTE = {
  paper: '#fff0dc',
  orange: '#ff8f2b',
  red: '#e8382c',
  blue: '#1f4bff',
  night: '#07080f',
} as const

export type Ink = keyof typeof PALETTE

export type Rgb = readonly [number, number, number]

export function rgb(ink: Ink): Rgb {
  const n = Number.parseInt(PALETTE[ink].slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/**
 * Pictures of people who do not exist, and logos of bands that do not either.
 * Each was made for this page, and the names were looked up to belong to nobody
 * who plays. They are not kept on the phone with the rest of the app, as nobody
 * needs them on a stage.
 */
const PICTURES = import.meta.glob<string>('./people/*.webp', { eager: true, query: '?url', import: 'default' })

export const face = (name: string): string => PICTURES[`./people/${name.toLowerCase()}.webp`]!

/** In the colours of the app, and of grain like everything that it draws. */
export const LOGOS: Record<string, string> = {
  'Late Trams': face('late-trams'),
  'Corner Brass': face('corner-brass'),
  'Salt & Static': face('salt-and-static'),
}

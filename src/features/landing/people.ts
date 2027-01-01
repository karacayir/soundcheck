/**
 * Pictures of people who do not exist: each was made for this page, and the
 * names were looked up to belong to nobody who plays. They are not kept on the
 * phone with the rest of the app, as nobody needs them on a stage.
 */
const FACES = import.meta.glob<string>('./people/*.webp', { eager: true, query: '?url', import: 'default' })

export const face = (name: string): string => FACES[`./people/${name.toLowerCase()}.webp`]!

const sign = (inside: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${inside}</svg>`)}`

/** Dots that fall apart towards one corner. */
const static_ = Array.from({ length: 36 }, (_, i) => {
  const [x, y] = [i % 6, Math.floor(i / 6)]
  const r = Math.max(1.2, 7.4 - 0.72 * (x + y) + (((i * 7) % 5) - 2) * 0.5)
  return `<circle cx="${15 + x * 14}" cy="${15 + y * 14}" r="${r.toFixed(1)}"/>`
}).join('')

/** What the bands have for a logo. */
export const LOGOS: Record<string, string> = {
  'Late Trams': sign(
    '<path fill="#ff8f2b" d="M0 0h100v100H0z"/><path fill="#07080f" d="M27 77V43a23 23 0 0 1 46 0v34a5 5 0 0 1-5 5H32a5 5 0 0 1-5-5z"/><path fill="#fff0dc" d="M35 55V43a15 15 0 0 1 30 0v12z"/><circle cx="50" cy="68.5" r="5.5" fill="#ff8f2b"/><path stroke="#07080f" stroke-width="4.5" stroke-linecap="round" d="M50 20v-7M40 12.5h20M34 89h32"/>',
  ),
  'Corner Brass': sign(
    `<path fill="#e8382c" d="M0 0h100v100H0z"/><g fill="none" stroke="#fff0dc" stroke-width="8">${[20, 38, 56, 74].map((r) => `<circle cx="0" cy="100" r="${r}"/>`).join('')}</g><circle cx="76" cy="24" r="7" fill="#fff0dc"/>`,
  ),
  'Salt & Static': sign(`<path fill="#fff0dc" d="M0 0h100v100H0z"/><g fill="#1f4bff">${static_}</g>`),
}

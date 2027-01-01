/** The same address the database would give it (see fill_song_slug in the migrations). */
export function slugOf(title: string): string {
  const from = 'çğıöşüâîûÇĞİÖŞÜÂÎÛ'
  const to = 'cgiosuaiuCGIOSUAIU'
  const ascii = [...title].map((c) => (from.includes(c) ? to[from.indexOf(c)]! : c)).join('')
  return ascii.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60).replace(/-$/, '') || 'song'
}

/** The same address with something behind it that nobody else has. However long the first part is, it stays an address. */
export const withTail = (slug: string, tail: string): string => `${slug.slice(0, 50).replace(/-$/, '')}-${tail}`

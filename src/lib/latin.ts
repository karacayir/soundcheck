/** The letters that Unicode cannot take the accent off. The database has the same (`slug_of` in the migrations). */
const ALONE: Record<string, string> = { ı: 'i', ø: 'o', Ø: 'O', ł: 'l', Ł: 'L', đ: 'd', Đ: 'D', ß: 'ss', æ: 'ae', Æ: 'Ae', œ: 'oe', Œ: 'Oe' }

/** Without accents: "Şişli" is Sisli and "Łódź" is Lodz. Nearly every word has none, and costs nothing. */
export function unaccented(text: string): string {
  if (/^[\x00-\x7f]*$/.test(text)) return text
  return text
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/[ıøØłŁđĐßæÆœŒ]/g, (letter) => ALONE[letter]!)
}

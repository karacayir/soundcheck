/**
 * A date of birth is typed, and not picked: a calendar opens on today, and that
 * is hundreds of taps away. Only digits count, in the order people write them
 * in where they are.
 */
export type Part = 'day' | 'month' | 'year'
export type Order = readonly Part[]

export function orderFor(locale?: string): Order {
  const parts = new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', year: 'numeric' }).formatToParts(new Date(2001, 1, 3))
  const order = parts.map((p) => p.type).filter((type): type is Part => ['day', 'month', 'year'].includes(type))
  return order.length === 3 ? order : ['day', 'month', 'year']
}

const LENGTH: Record<Part, number> = { day: 2, month: 2, year: 4 }
/** After one of these nothing can follow: a day that begins with 4 is the 4th. */
const COMPLETE: Record<Part, RegExp> = { day: /^[4-9]/, month: /^[2-9]/, year: /^$/ }

/** Splits what was typed into its parts, and puts in the zeros that nobody types. */
function split(typed: string, order: Order): string[] {
  const groups = typed.split(/\D+/).filter(Boolean)
  // Whoever types "5/3/1990" says where each part ends.
  const said = groups.length > 1 || /\d\D+$/.test(typed)
  let rest = typed.replace(/\D/g, '')
  const out: string[] = []
  for (const [i, part] of order.entries()) {
    if (!rest) break
    let take = rest.slice(0, LENGTH[part])
    if (said && groups[i] && groups[i].length < LENGTH[part] && (groups[i + 1] || /\D$/.test(typed)) && rest.startsWith(groups[i])) take = groups[i]
    else if (COMPLETE[part].test(take)) take = take.charAt(0)
    rest = rest.slice(take.length)
    const over = Boolean(rest) || (said && take === groups[i] && (Boolean(groups[i + 1]) || /\D$/.test(typed))) || COMPLETE[part].test(take)
    out.push(part !== 'year' && over ? take.padStart(2, '0') : take)
  }
  return out
}

const BETWEEN = ' / '

/** What to show for what was typed. `before` is what was there, to tell taking away from adding. */
export function typeDate(typed: string, before: string, order: Order): string {
  // What the browser fills in by itself.
  const filled = /^(\d{4})-(\d\d)-(\d\d)$/.exec(typed.trim())
  if (filled) {
    const parts = { year: filled[1]!, month: filled[2]!, day: filled[3]! }
    return order.map((part) => parts[part]).join(BETWEEN)
  }
  // Through a gap that nobody typed, straight to the digit before it.
  if (typed.length < before.length) return typed.replace(/\D+$/, '')
  const parts = split(typed, order)
  const last = parts.length - 1
  const full = parts[last]?.length === LENGTH[order[last]!]
  return parts.join(BETWEEN) + (full && parts.length < 3 ? BETWEEN : '')
}

/** `1990-05-17`, or null as long as it is not a day that there was. */
export function dateOf(shown: string, order: Order): string | null {
  const groups = shown.split(/\D+/).filter(Boolean)
  if (groups.length !== 3) return null
  const at = (part: Part) => groups[order.indexOf(part)]!
  const [y, m, d] = [Number(at('year')), Number(at('month')), Number(at('day'))]
  const date = new Date(Date.UTC(y, m - 1, d))
  if (at('year').length !== 4 || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null
  return `${at('year')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

export function shownFor(date: string | null | undefined, order: Order): string {
  return date ? typeDate(date, '', order) : ''
}

export const YOUNGEST = 13

export function ageOn(born: string, now = new Date()): number {
  const [y, m, d] = born.split('-').map(Number) as [number, number, number]
  const years = now.getFullYear() - y
  return now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d) ? years - 1 : years
}

/** Why it cannot be right, or nothing. */
export function problemWith(shown: string, order: Order): string {
  const digits = shown.replace(/\D/g, '').length
  if (digits < 8) return ''
  const born = dateOf(shown, order)
  if (!born) return 'There is no such day.'
  const age = ageOn(born)
  if (age < 0 || age > 115) return 'Check the year.'
  if (age < YOUNGEST) return `You have to be at least ${YOUNGEST} to use Soundcheck.`
  return ''
}

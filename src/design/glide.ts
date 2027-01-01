/** What comes and what goes in a list moves the rest of the page. This makes it a movement, and not a jump. */

const MS = 320
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)'
const GLIDE = 'glide'

export const moveless = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches

/** Everything in a list, and everything above and below it on the page. */
function beside(list: Element): Element[] {
  const all = [...list.children]
  for (let at = list; at.parentElement && !at.matches('main, body'); at = at.parentElement) all.push(...[...at.parentElement.children].filter((other) => other !== at))
  return all
}

/** `change` has to be done with the page when it returns (see `flushSync`). */
export function glide(list: Element | null, change: () => void): void {
  if (!list || moveless()) return change()
  // Where it can be seen right now, also when it is still on its way from the last time.
  const was = new Map(beside(list).map((el) => [el, el.getBoundingClientRect().top]))
  change()
  const now = new Set([...was.keys(), ...(list.isConnected ? beside(list) : [])])
  for (const el of now) for (const old of el.getAnimations()) if (old.id === GLIDE) old.cancel()
  const ways = [...now].filter((el) => el.isConnected).map((el) => ({ el, by: was.has(el) ? was.get(el)! - el.getBoundingClientRect().top : null }))
  for (const { el, by } of ways) {
    if (by === null) el.animate({ opacity: [0, 1] }, { duration: MS, easing: 'ease-out', id: GLIDE })
    else if (Math.abs(by) >= 1) el.animate({ transform: [`translateY(${by}px)`, 'none'] }, { duration: MS, easing: EASE, id: GLIDE })
  }
}

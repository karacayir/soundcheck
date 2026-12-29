/**
 * Moves the page to a height that need not be a whole pixel. A browser only
 * scrolls by whole ones, and slowly that is a jerk every few frames. What is
 * missing, less than one, is made up for by moving the song on the page.
 */
export function movePage(to: number): void {
  window.scrollTo(0, to)
  const missing = to - window.scrollY
  // More than that: the page ends here.
  shift(Math.abs(missing) < 1 ? missing : 0)
}

/** Somebody else moves it from here on. */
export const releasePage = (): void => shift(0)

function shift(by: number): void {
  const song = document.querySelector<HTMLElement>('[data-score]')
  if (song) song.style.transform = by ? `translate3d(0, ${-by}px, 0)` : ''
}

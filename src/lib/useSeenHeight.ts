import { useLayoutEffect } from 'react'

/** The part of the screen that the keyboard leaves. */
export function useSeenHeight(): void {
  useLayoutEffect(() => {
    const seen = window.visualViewport
    if (!seen) return
    const set = () => document.documentElement.style.setProperty('--sc-seen', `${Math.round(seen.height)}px`)
    set()
    seen.addEventListener('resize', set)
    return () => {
      seen.removeEventListener('resize', set)
      document.documentElement.style.removeProperty('--sc-seen')
    }
  }, [])
}

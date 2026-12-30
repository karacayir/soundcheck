import { useEffect, useState } from 'react'
import { tick } from './haptic'

/** Long enough to be read. */
const SAID_MS = 2200

/** Passing on the address of something here. `done` for a moment after it has worked. */
export function useSharing(): { done: 'copied' | 'shared' | null; copy: (path: string) => Promise<void>; share: (path: string, title: string) => Promise<void> } {
  const [done, setDone] = useState<'copied' | 'shared' | null>(null)
  useEffect(() => {
    if (!done) return
    const timer = setTimeout(() => setDone(null), SAID_MS)
    return () => clearTimeout(timer)
  }, [done])

  const copy = async (path: string) => {
    const link = window.location.origin + path
    try {
      await navigator.clipboard.writeText(link)
      tick()
      setDone('copied')
    } catch {
      // Some browsers refuse. Then somebody copies it from here by hand.
      window.prompt('Copy this link', link)
    }
  }
  return {
    done,
    copy,
    share: async (path, title) => {
      // On a phone, its own menu with the chats in it. On a computer that menu is a detour, and a link is what people paste.
      const phone = window.matchMedia('(pointer: coarse)').matches
      if (!phone || !navigator.share) return copy(path)
      try {
        await navigator.share({ title, url: window.location.origin + path })
        setDone('shared')
      } catch (error) {
        // Closed again without choosing anybody.
        if ((error as Error).name !== 'AbortError') await copy(path)
      }
    },
  }
}

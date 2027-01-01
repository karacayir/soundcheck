import { useEffect, useLayoutEffect, useState } from 'react'
import { useAccount } from '@/features/account/account'
import { doneAsking, forgetBand, isUnasked, openBand, useContent, useUnasked } from '.'
import { isStale, refreshContent } from './sync'

/** Longer than this nobody waits for the database when there is something to show. */
const PATIENCE_MS = 4000

/** For a page below a band's address. What the device has of it is there at once. */
export function useOpenBand(slug: string | undefined): 'here' | 'loading' | 'missing' {
  const { band } = useContent()
  const { userId } = useAccount()
  const [missing, setMissing] = useState<string | null>(null)
  const unasked = useUnasked(slug)

  useLayoutEffect(() => {
    if (slug) openBand(slug)
  }, [slug])

  useEffect(() => {
    if (!slug) return
    let gone = false
    // Again for another account: it may see other bands.
    const known = openBand(slug)
    const waits = isUnasked(slug)
    if (known && !waits && !isStale(slug)) return
    const timer = waits ? setTimeout(doneAsking, PATIENCE_MS) : undefined
    refreshContent(slug).then(
      (found) => {
        clearTimeout(timer)
        if (!found) forgetBand(slug)
        if (gone) return
        if (found) openBand(slug)
        setMissing(found ? null : slug)
      },
      () => {
        clearTimeout(timer)
        if (waits) doneAsking()
        if (!gone && !known) setMissing(slug)
      },
    )
    return () => {
      gone = true
      clearTimeout(timer)
    }
  }, [slug, userId])

  if (slug && band.slug === slug && !unasked) return 'here'
  return !slug || missing === slug ? 'missing' : 'loading'
}

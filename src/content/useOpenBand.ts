import { useEffect, useLayoutEffect, useState } from 'react'
import { useAccount } from '@/features/account/account'
import { BAND_SLUG, forgetBand, nowAt, openBand, useContent } from '.'
import { isStale, refreshContent } from './sync'

/** For a page below a band's address. What the device has of it is there at once. */
export function useOpenBand(slug: string | undefined): 'here' | 'loading' | 'missing' {
  const { band } = useContent()
  const { userId } = useAccount()
  const [missing, setMissing] = useState<string | null>(null)

  useLayoutEffect(() => {
    if (slug) openBand(slug)
  }, [slug])

  useEffect(() => {
    if (!slug) return
    let gone = false
    // Again for another account: it may see other bands.
    const known = openBand(slug)
    if (known && !isStale(slug)) return
    refreshContent(slug).then(
      (found) => {
        if (!found && slug !== nowAt(BAND_SLUG)) forgetBand(slug)
        if (gone) return
        if (found) {
          openBand(slug)
          setMissing(null)
        } else setMissing(slug === nowAt(BAND_SLUG) ? null : slug)
      },
      () => !gone && !known && setMissing(slug),
    )
    return () => {
      gone = true
    }
  }, [slug, userId])

  if (slug && band.slug === slug) return 'here'
  return !slug || missing === slug ? 'missing' : 'loading'
}

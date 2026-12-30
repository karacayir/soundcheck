import { useLayoutEffect, type ReactNode } from 'react'
import { Outlet, useParams } from 'react-router-dom'
import { Lost } from '@/app/Lost'
import { OnItsWay } from '@/app/OnItsWay'
import { useContent, useNowAt } from '@/content'
import { useOpenBand } from '@/content/useOpenBand'
import { sayWhoIAm } from '@/features/account/account'
import { whoAmIHere } from '@/features/session/prefs'

/** Everything below a band's address reads the band that is open. This opens it. */
export function OpenBand({ children }: { children?: ReactNode }) {
  const address = useNowAt(useParams().address ?? '')
  const state = useOpenBand(address)
  const { band } = useContent()

  // Before anything is drawn: the same person has another name on every roster.
  useLayoutEffect(() => {
    if (state !== 'here') return
    whoAmIHere()
    sayWhoIAm()
  }, [state, band.slug])

  if (state === 'missing') return <Lost asked />
  if (state === 'loading') return <OnItsWay />
  return children ?? <Outlet />
}

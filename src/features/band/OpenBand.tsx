import { useLayoutEffect, type ReactNode } from 'react'
import { Outlet, useParams } from 'react-router-dom'
import { Page, TopBar } from '@/app/Shell'
import { useContent, useNowAt } from '@/content'
import { useOpenBand } from '@/content/useOpenBand'
import { GhostPage } from '@/design/Ghost'
import { sayWhoIAm } from '@/features/account/account'
import { whoAmIHere } from '@/features/session/prefs'
import { NotFound } from '@/routes/NotFound'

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

  if (state === 'missing') return <NotFound />
  if (state === 'loading') {
    return (
      <>
        <TopBar />
        <Page>
          <GhostPage />
        </Page>
      </>
    )
  }
  return children ?? <Outlet />
}

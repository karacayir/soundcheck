import { useLayoutEffect } from 'react'
import { Navigate, Outlet, useMatch, useParams } from 'react-router-dom'
import { Page, TopBar } from '@/app/Shell'
import { useContent } from '@/content'
import { useOpenBand } from '@/content/useOpenBand'
import { GhostPage } from '@/design/Ghost'
import { sayWhoIAm, useAccount } from '@/features/account/account'
import { whoAmIHere } from '@/features/session/prefs'
import { useSeen } from '@/features/people/seen'
import { supabase } from '@/lib/backend'
import { NotFound } from '@/routes/NotFound'

/** Everything below a band's address reads the band that is open. This opens it. */
export function OpenBand() {
  const { bandSlug } = useParams()
  const state = useOpenBand(bandSlug)
  const { band } = useContent()
  const itself = useMatch('/bands/:bandSlug')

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
  // Somebody's own songs have no page but theirs.
  if (band.personal && itself) return <ToThePerson userId={band.personal} />
  return <Outlet />
}

function ToThePerson({ userId }: { userId: string }) {
  const account = useAccount()
  const mine = account.userId === userId ? account.profile?.slug : undefined
  const { value, problem } = useSeen(mine ? null : `who:${userId}`, async () => {
    const { data, error } = await (await supabase()).from('profiles').select('slug').eq('user_id', userId).maybeSingle()
    if (error) throw error
    return data?.slug ?? null
  })
  const slug = mine ?? value
  if (slug) return <Navigate to={`/people/${slug}`} replace />
  return slug === null || problem ? <NotFound /> : <TopBar />
}

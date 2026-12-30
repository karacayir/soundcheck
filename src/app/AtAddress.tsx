import { useEffect } from 'react'
import { Navigate, Outlet, useLocation, useParams } from 'react-router-dom'
import { getContent, isKnown, useNowAt } from '@/content'
import { GhostPage } from '@/design/Ghost'
import { useAccount } from '@/features/account/account'
import { BandScreen } from '@/features/band/BandScreen'
import { OpenBand } from '@/features/band/OpenBand'
import { Members } from '@/features/people/Members'
import { ProfileScreen } from '@/features/people/ProfileScreen'
import { useHasSeen } from '@/features/people/seen'
import { lookAgain, useWhose } from '@/features/people/whose'
import { linkedAs, type Kind } from '@/lib/paths'
import { NotFound } from '@/routes/NotFound'
import { Page, PageAir, PageHead, TopBar } from './Shell'

/** Everything below /<address>. Whoever comes by an old one, or by one in capitals, goes on to the one it has now. */
export function AtAddress() {
  const { address = '' } = useParams()
  const { pathname, search, hash } = useLocation()
  const [, , ...below] = pathname.split('/')
  const typed = address.toLowerCase()
  const at = useNowAt(typed)

  const moved = at !== typed
  useEffect(() => {
    if (moved) lookAgain(typed)
  }, [moved, typed])

  const onward = <Navigate to={{ pathname: `/${[at, ...below].join('/')}`, search, hash }} replace />
  if (typed !== address) return onward
  return (
    <>
      {/* The page stays while its address changes: somebody may be reading it, or be in the middle of changing it. */}
      {moved && onward}
      {below.some(Boolean) ? <Outlet /> : <Whose at={at} />}
    </>
  )
}

/** The page of a person or a band. Deeper ones are always a band's, or somebody's own songs, and find out for themselves. */
function Whose({ at }: { at: string }) {
  const { profile } = useAccount()
  const { found, problem } = useWhose(at)
  const seen = useHasSeen(`person:${at}`)

  // Known at once for everybody who was here before, also without a connection.
  let kind: Kind | undefined = found?.kind
  if (profile?.slug === at) kind = 'person'
  else if (!kind && isKnown(at)) kind = getContent(at).band.personal ? 'person' : 'band'
  kind ??= linkedAs(at) ?? (seen ? 'person' : undefined)

  if (kind === 'person') {
    return (
      <Members>
        <ProfileScreen address={at} />
      </Members>
    )
  }
  if (kind === 'band') {
    return (
      <OpenBand>
        <BandScreen />
      </OpenBand>
    )
  }
  if (found === null) return <NotFound />
  return (
    <>
      <TopBar />
      <PageAir />
      <Page>{problem ? <PageHead title="Not right now." lead={problem} /> : <GhostPage />}</Page>
    </>
  )
}

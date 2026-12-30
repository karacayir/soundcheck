import { Navigate } from 'react-router-dom'
import { useAccount } from '@/features/account/account'
import { bandPath } from '@/lib/paths'
import { Landing } from './Landing'

/**
 * Who is here already does not need to be told what this is. Somebody without a
 * profile goes to their band and not to the welcome: they may be on a stage.
 */
export function Home() {
  const { profile, memberships } = useAccount()
  if (profile) return <Navigate to="/discover" replace />
  const band = memberships.find((m) => !m.band.personal)?.band
  if (band) return <Navigate to={bandPath(band.slug)} replace />
  return <Landing />
}

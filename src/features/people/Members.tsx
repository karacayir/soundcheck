import type { ReactNode } from 'react'
import { Link, Navigate, Outlet, useLocation } from 'react-router-dom'
import { Page, PageAir, PageHead, TopBar } from '@/app/Shell'
import { GhostPage } from '@/design/Ghost'
import { Button } from '@/design/primitives'
import { useAccount } from '@/features/account/account'

/** People and what they do are only for people who are here themselves. */
export function Members({ children }: { children?: ReactNode }) {
  const { status, profile } = useAccount()
  const { pathname, search } = useLocation()
  const here = encodeURIComponent(pathname + search)

  if (profile) return children ?? <Outlet />
  if (status === 'in' && profile === null) return <Navigate to={`/welcome?next=${here}`} replace />
  return (
    <>
      <TopBar />
      <PageAir />
      <Page>
        {status === 'out' ? (
          <PageHead title="For members." lead="Soundcheck is invite only. Bands and musicians show themselves to people who are here too.">
            <div className="flex gap-3">
              <Link to={`/account?next=${here}`}>
                <Button variant="solid" size="lg">
                  Sign in
                </Button>
              </Link>
              <Link to="/">
                <Button size="lg">What is Soundcheck?</Button>
              </Link>
            </div>
          </PageHead>
        ) : (
          <GhostPage />
        )}
      </Page>
    </>
  )
}

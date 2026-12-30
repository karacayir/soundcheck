import { Link } from 'react-router-dom'
import { Page, PageAir, PageHead, TopBar } from '@/app/Shell'
import { Button } from '@/design/primitives'
import { useAccount } from '@/features/account/account'

export function NotFound() {
  const { status } = useAccount()
  return (
    <>
      <TopBar back="/" backLabel="Home" />
      <PageAir />
      <Page className="pb-8">
        <PageHead
          title="We couldn't find that."
          lead={
            status === 'out'
              ? 'It isn’t here any more, or it is private. If it is your band, sign in to see it.'
              : 'The band, event or song you were looking for isn’t here any more, or it is private.'
          }
        >
          <div className="flex gap-3">
            <Link to="/">
              <Button variant="solid">Go home</Button>
            </Link>
            {status === 'out' && (
              <Link to={`/account?next=${encodeURIComponent(window.location.pathname)}`}>
                <Button>Sign in</Button>
              </Link>
            )}
          </div>
        </PageHead>
      </Page>
    </>
  )
}

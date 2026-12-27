import { Link } from 'react-router-dom'
import { Page, PageAura, PageHead, TopBar } from '@/app/Shell'
import { useContent } from '@/content'
import { Button } from '@/design/primitives'
import { signOut, useAccount } from './account'
import { SignIn } from './SignIn'

export function AccountScreen() {
  const account = useAccount()
  const { band } = useContent()
  const { membership } = account

  return (
    <>
      <TopBar back="/bands" backLabel="Bands" title="Account" />
      <PageAura />
      <Page>
        {account.status === 'in' ? (
          <>
            <PageHead
              title={membership?.member?.name ?? 'Signed in'}
              lead={
                membership
                  ? `You can edit ${band.name}${membership.access === 'owner' ? ' and invite people to it' : ''}.`
                  : `This account is not part of ${band.name}. To edit, open the invite link the band sent you.`
              }
              kicker={<span>{account.contact}</span>}
            />
            <div className="flex gap-2">
              <Link to={`/bands/${band.slug}`}>
                <Button variant="solid">Go to {band.name}</Button>
              </Link>
              <Button onClick={() => void signOut()}>Sign out</Button>
            </div>
          </>
        ) : (
          <>
            <PageHead title="Sign in" lead="Only needed to edit songs or to say you are coming to a show." />
            {account.status === 'out' && <SignIn />}
          </>
        )}
      </Page>
    </>
  )
}

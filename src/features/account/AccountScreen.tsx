import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Page, PageAura, PageHead, TopBar } from '@/app/Shell'
import { useContent } from '@/content'
import { Problem } from '@/design/form'
import { Button } from '@/design/primitives'
import { explain } from '@/lib/backend'
import { saveName, signOut, useAccount } from './account'
import { NameFields } from './NameFields'
import { SignIn } from './SignIn'

export function AccountScreen() {
  const account = useAccount()
  const { band, fullName } = useContent()
  const { membership } = account

  return (
    <>
      <TopBar back="/bands" backLabel="Bands" title="Account" />
      <PageAura />
      <Page>
        {account.status === 'in' ? (
          <>
            <PageHead
              title={membership?.member ? fullName(membership.member.slug) : 'Signed in'}
              lead={
                membership
                  ? `You can edit ${band.name}${membership.access === 'owner' ? ' and invite people to it' : ''}.`
                  : `This account is not part of ${band.name}. To edit, open the invite link the band sent you.`
              }
              kicker={<span>{account.contact}</span>}
            />
            {membership?.member && <NameForm key={membership.member.id} member={membership.member} />}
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

function NameForm({ member }: { member: { id: string; slug: string; name: string } }) {
  const { names, remote } = useContent()
  const saved = names?.[member.slug]
  const [name, setName] = useState(saved ?? { first: '', last: '' })
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  // Arrives a moment after the page does.
  useEffect(() => {
    if (saved) setName(saved)
  }, [saved])

  if (!remote) return null

  const save = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setProblem('')
    try {
      await saveName(member.id, remote.bandId, name)
    } catch (error) {
      setProblem(explain(error))
    } finally {
      setBusy(false)
    }
  }

  const unchanged = name.first.trim() === saved?.first && name.last.trim() === saved.last
  return (
    <form className="mb-8 flex max-w-sm flex-col items-start gap-3" onSubmit={(e) => void save(e)}>
      <NameFields value={name} onChange={setName} />
      <p className="m-0 text-[13px] text-ink-3">
        Your band sees your full name. Everyone else sees {member.name}.
      </p>
      <Problem>{problem}</Problem>
      <Button type="submit" size="sm" disabled={busy || unchanged || !name.first.trim()}>
        {unchanged ? 'Name saved' : 'Save name'}
      </Button>
    </form>
  )
}

import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Page, PageAura, PageHead, TopBar } from '@/app/Shell'
import { useContent } from '@/content'
import { Field, Input, Problem } from '@/design/form'
import { Button } from '@/design/primitives'
import { explain } from '@/lib/backend'
import { saveFullName, signOut, useAccount } from './account'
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
            {membership?.member && <FullName key={membership.member.id} member={membership.member} />}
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

function FullName({ member }: { member: { id: string; slug: string; name: string } }) {
  const { band, fullNames, remote } = useContent()
  const saved = fullNames?.[member.slug] ?? ''
  const [name, setName] = useState(saved)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  // Arrives a moment after the page does.
  useEffect(() => setName(saved), [saved])

  if (!remote) return null

  const save = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setProblem('')
    try {
      await saveFullName(member.id, remote.bandId, name)
    } catch (error) {
      setProblem(explain(error))
    } finally {
      setBusy(false)
    }
  }

  const unchanged = name.trim() === saved
  return (
    <form className="mb-8 flex max-w-sm flex-col items-start gap-3" onSubmit={(e) => void save(e)}>
      <Field
        label="Full name"
        hint={`Only ${band.name} sees this. The setlist says ${member.name}.`}
        className="w-full"
      >
        <Input
          required
          maxLength={200}
          autoComplete="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <Problem>{problem}</Problem>
      <Button type="submit" size="sm" disabled={busy || unchanged || !name.trim()}>
        {saved && unchanged ? 'Name saved' : 'Save name'}
      </Button>
    </form>
  )
}

import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Page, PageAura, PageHead, TopBar } from '@/app/Shell'
import { Field, Input, Problem } from '@/design/form'
import { Button } from '@/design/primitives'
import { explain, supabase } from '@/lib/backend'
import { reloadAccount, useAccount } from './account'
import { SignIn } from './SignIn'

interface Person {
  id: string
  name: string
}
interface Invite {
  band: string
  band_slug: string
  member: Person | null
  open_members: Person[]
}

/**
 * `/join#<secret>`. The secret sits after the #, which browsers never send to
 * a server, so it stays out of access logs.
 */
export function JoinScreen() {
  const account = useAccount()
  const navigate = useNavigate()
  const [token] = useState(() => window.location.hash.slice(1))
  const [invite, setInvite] = useState<Invite | null | undefined>(undefined)
  const [picked, setPicked] = useState<Person | null>(null)
  const [fullName, setFullName] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  useEffect(() => {
    void (async () => {
      const { data, error } = await (await supabase()).rpc('peek_invite', { token })
      if (error) setProblem(explain(error))
      setInvite((data as Invite | null) ?? null)
    })()
  }, [token])

  const person = invite?.member ?? picked

  const accept = async () => {
    setBusy(true)
    setProblem('')
    try {
      const { data, error } = await (await supabase()).rpc('accept_invite', {
        token,
        member: person?.id,
        full_name: fullName,
      })
      if (error) throw error
      await reloadAccount()
      navigate(`/bands/${data as string}`, { replace: true })
    } catch (error) {
      setProblem(explain(error))
      setBusy(false)
    }
  }

  return (
    <>
      <TopBar title="Join" />
      <PageAura />
      <Page>
        {invite === null && (
          <PageHead
            title="This invite no longer works"
            lead={problem || 'It has expired or was already used. Ask the band for a new one.'}
          />
        )}
        {invite && (
          <>
            <PageHead
              title={`Join ${invite.band}`}
              lead={
                invite.member
                  ? `You were invited as ${invite.member.name}.`
                  : 'Pick your name from the list and it is yours.'
              }
            />
            {account.status === 'out' && <SignIn />}
            {account.status === 'in' && (
              <div className="flex flex-col items-start gap-4">
                <p className="m-0 text-[14.5px] text-ink-2">Signed in as {account.contact}</p>
                {person ? (
                  <form
                    className="flex w-full max-w-sm flex-col items-start gap-4"
                    onSubmit={(e) => {
                      e.preventDefault()
                      void accept()
                    }}
                  >
                    <Field
                      label="Your full name"
                      hint={`Only ${invite.band} sees this. The setlist says ${person.name}.`}
                      className="w-full"
                    >
                      <Input
                        autoFocus
                        required
                        maxLength={200}
                        autoComplete="name"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                      />
                    </Field>
                    <div className="flex gap-2">
                      <Button type="submit" variant="solid" disabled={busy || !fullName.trim()}>
                        Join as {person.name}
                      </Button>
                      {!invite.member && (
                        <Button variant="quiet" onClick={() => setPicked(null)}>
                          Not me
                        </Button>
                      )}
                    </div>
                  </form>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {invite.open_members.map((member) => (
                      <Button key={member.id} onClick={() => setPicked(member)}>
                        {member.name}
                      </Button>
                    ))}
                  </div>
                )}
                <Problem>{problem}</Problem>
              </div>
            )}
          </>
        )}
      </Page>
    </>
  )
}

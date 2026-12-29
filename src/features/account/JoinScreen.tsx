import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Page, PageAura, PageHead, TopBar } from '@/app/Shell'
import { Problem } from '@/design/form'
import { Button } from '@/design/primitives'
import { explain, supabase } from '@/lib/backend'
import { reloadAccount, useAccount } from './account'
import { NameFields } from './NameFields'
import { SignIn } from './SignIn'

interface Person {
  id: string
  /** First and last name together. */
  name: string
  first: string
  last: string | null
}
interface Invite {
  band: string
  band_slug: string
  member: Person | null
  open_members: Person[]
}

/**
 * `/join?band=<slug>#<secret>`. The secret sits after the #, which browsers
 * never send to a server, so it stays out of access logs. The band is only
 * there for the link's preview (see worker/preview.ts).
 */
export function JoinScreen() {
  const account = useAccount()
  const navigate = useNavigate()
  const [token] = useState(() => window.location.hash.slice(1))
  const [invite, setInvite] = useState<Invite | null | undefined>(undefined)
  const [person, setPerson] = useState<Person | null>(null)
  const [name, setName] = useState({ first: '', last: '' })
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  /** With the name the band has for them, to correct if it is wrong. */
  const pick = (who: Person) => {
    setPerson(who)
    setName({ first: who.first, last: who.last ?? '' })
  }

  useEffect(() => {
    void (async () => {
      const { data, error } = await (await supabase()).rpc('peek_invite', { token })
      if (error) setProblem(explain(error))
      const found = data as unknown as Invite | null
      setInvite(found)
      if (found?.member) pick(found.member)
    })()
  }, [token])

  const accept = async () => {
    setBusy(true)
    setProblem('')
    try {
      const { data, error } = await (await supabase()).rpc('accept_invite', {
        token,
        member: person?.id,
        first_name: name.first,
        last_name: name.last,
      })
      if (error) throw error
      await reloadAccount()
      navigate(`/bands/${data}`, { replace: true })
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
                    <NameFields autoFocus value={name} onChange={setName} />
                    <p className="m-0 text-[13px] text-ink-3">
                      Correct it if it is wrong. Everyone who opens the site can see it.
                    </p>
                    <div className="flex gap-2">
                      <Button type="submit" variant="solid" disabled={busy || !name.first.trim()}>
                        Join
                      </Button>
                      {!invite.member && (
                        <Button variant="quiet" onClick={() => setPerson(null)}>
                          Not me
                        </Button>
                      )}
                    </div>
                  </form>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {invite.open_members.map((member) => (
                      <Button key={member.id} onClick={() => pick(member)}>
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

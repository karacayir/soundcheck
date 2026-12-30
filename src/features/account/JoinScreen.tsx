import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Page, PageAir, PageHead, TopBar } from '@/app/Shell'
import { GhostPage } from '@/design/Ghost'
import { Problem } from '@/design/form'
import { Button } from '@/design/primitives'
import { PersonPhoto } from '@/features/people/Portrait'
import { explain, supabase } from '@/lib/backend'
import { bandPath } from '@/lib/paths'
import { reloadAccount, useAccount } from './account'
import { SignIn } from './SignIn'

interface Named {
  id: string
  /** First and last name together. */
  name: string
  first: string
  last: string | null
}
interface ToBand {
  kind: 'band'
  band: string
  band_slug: string
  member: Named | null
  open_members: Named[]
}
interface FromPerson {
  kind: 'person'
  from: string
  first: string
  photo: string | null
  instruments: string[]
}
type Invite = ToBand | FromPerson

/** The link says which kind it is, and is not always right: people cut addresses short. */
async function peek(token: string, bandFirst: boolean): Promise<Invite | null> {
  const db = await supabase()
  const band = async (): Promise<Invite | null> => {
    const { data, error } = await db.rpc('peek_invite', { token })
    if (error) throw error
    return data ? { ...(data as unknown as ToBand), kind: 'band' } : null
  }
  const person = async (): Promise<Invite | null> => {
    const { data, error } = await db.rpc('peek_personal_invite', { token })
    if (error) throw error
    return data ? { ...(data as unknown as FromPerson), kind: 'person' } : null
  }
  return bandFirst ? ((await band()) ?? (await person())) : ((await person()) ?? (await band()))
}

/**
 * `/join#<secret>`, and `/join?band=<slug>#<secret>` for a place in a band. The
 * secret sits after the #, which browsers never send to a server, so it stays
 * out of access logs. The band is only there for the link's preview (see
 * worker/preview.ts).
 */
export function JoinScreen() {
  const { status, contact, profile } = useAccount()
  const navigate = useNavigate()
  const [token] = useState(() => window.location.hash.slice(1))
  const [invite, setInvite] = useState<Invite | null | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  useEffect(() => {
    peek(token, window.location.search.includes('band=')).then(setInvite, (error: unknown) => {
      setProblem(explain(error))
      setInvite(null)
    })
  }, [token])

  /** Then to the welcome, for whoever is new. */
  const go = useCallback(
    async (to: string) => {
      await reloadAccount()
      void navigate(profile ? to : `/welcome${to === '/discover' ? '' : `?next=${encodeURIComponent(to)}`}`, { replace: true })
    },
    [navigate, profile],
  )
  const act = useCallback(async (action: () => Promise<void>) => {
    setBusy(true)
    setProblem('')
    try {
      await action()
    } catch (error) {
      setProblem(explain(error))
      setBusy(false)
    }
  }, [])

  const joinAs = (person: Named) =>
    act(async () => {
      const { data, error } = await (await supabase()).rpc('accept_invite', {
        token,
        member: person.id,
        // Whoever has a profile has said what they are called.
        first_name: profile?.first_name ?? person.first,
        last_name: (profile ? profile.last_name : person.last) ?? undefined,
      })
      if (error) throw error
      await go(bandPath(data))
    })

  // An invite from a person asks nothing more than who somebody is.
  const taken = useRef(false)
  useEffect(() => {
    if (status !== 'in' || invite?.kind !== 'person' || taken.current) return
    taken.current = true
    void act(async () => {
      const { error } = await (await supabase()).rpc('accept_personal_invite', { token })
      if (error) throw error
      await go('/discover')
    })
  }, [status, invite, token, act, go])

  return (
    <>
      <TopBar />
      <PageAir />
      <Page>
        {invite === undefined && <GhostPage />}
        {invite === null && (
          <PageHead
            title="This invite no longer works"
            lead={problem || 'It has expired or was already used. Ask for a new one.'}
          />
        )}
        {invite?.kind === 'person' && (
          <>
            <PersonPhoto photo={invite.photo} instruments={invite.instruments} size={96} className="mt-12 !bg-card" />
            <div className="-mt-8 sm:-mt-12">
              <PageHead title={`${invite.first} wants you here.`} lead="Setlists, lyrics and charts for the songs you play, alone or with your band. Soundcheck is invite only, and this is your invite." />
            </div>
          </>
        )}
        {invite?.kind === 'band' && (
          <PageHead
            title={`Join ${invite.band}`}
            lead={invite.member ? `They saved you a place as ${invite.member.name}.` : 'Everybody in the band has a place here. Which one is yours?'}
          />
        )}
        {invite && status === 'out' && <SignIn mayJoin />}
        {invite && status === 'in' && (
          <div className="flex flex-col items-start gap-4">
            {invite.kind === 'band' &&
              (invite.member ? (
                <Button size="lg" variant="solid" disabled={busy} onClick={() => void joinAs(invite.member!)}>
                  Join
                </Button>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {invite.open_members.map((member) => (
                    <Button key={member.id} size="lg" disabled={busy} onClick={() => void joinAs(member)}>
                      {member.name}
                    </Button>
                  ))}
                </div>
              ))}
            <p className="m-0 text-[14px] text-ink-3">Signed in as {contact}</p>
            <Problem>{problem}</Problem>
          </div>
        )}
      </Page>
    </>
  )
}

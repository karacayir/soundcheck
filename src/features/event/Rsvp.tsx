import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useContent } from '@/content'
import type { Concert } from '@/content/types'
import { Field, Input, Problem } from '@/design/form'
import { Button, Num, SectionHead, Segmented, Stepper } from '@/design/primitives'
import { useAccount } from '@/features/account/account'
import { SignIn } from '@/features/account/SignIn'
import { explain, supabase } from '@/lib/backend'

type Status = 'going' | 'maybe' | 'declined'
interface Answer {
  user_id: string
  name: string
  status: Status
  guests: number
}

const WORDS: Record<Status, string> = { going: 'Going', maybe: 'Maybe', declined: "Can't" }

/** "Are you coming?" Anyone may answer; only the band sees who did. */
export function Rsvp({ concert }: { concert: Concert }) {
  const account = useAccount()
  const { remote } = useContent()
  const [answers, setAnswers] = useState<Answer[]>([])
  const [headcount, setHeadcount] = useState<number | null>(null)
  const [signingIn, setSigningIn] = useState(false)
  const [draft, setDraft] = useState<Omit<Answer, 'user_id'>>({ name: '', status: 'going', guests: 0 })
  const [saved, setSaved] = useState(false)
  const [problem, setProblem] = useState('')

  const eventId = remote?.events[concert.slug]
  const { userId } = account
  const name = account.profile?.name

  const load = useCallback(async () => {
    if (!eventId) return
    const db = await supabase()
    const count = await db.rpc('event_headcount', { event: eventId })
    setHeadcount(count.error ? null : (count.data))
    if (!userId) return setAnswers([])
    const { data } = await db
      .from('event_rsvps')
      .select('user_id, name, status, guests')
      .eq('event_id', eventId)
      .order('created_at')
    const all = (data as Answer[] | null) ?? []
    setAnswers(all)
    const mine = all.find((a) => a.user_id === userId)
    if (mine) {
      setDraft({ name: mine.name, status: mine.status, guests: mine.guests })
      setSaved(true)
    } else if (name) setDraft((d) => (d.name ? d : { ...d, name }))
  }, [eventId, userId, name])

  useEffect(() => void load(), [load])

  if (!eventId) return null

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setProblem('')
    const { error } = await (await supabase())
      .from('event_rsvps')
      .upsert({ event_id: eventId, band_id: remote!.bandId, ...draft }, { onConflict: 'event_id,user_id' })
    if (error) return setProblem(explain(error))
    setSaved(true)
    await load()
  }

  const change = (patch: Partial<typeof draft>) => {
    setDraft((d) => ({ ...d, ...patch }))
    setSaved(false)
  }

  return (
    <section className="mb-12">
      <SectionHead title={account.membership ? 'Who is coming' : 'Are you coming?'}>
        {headcount ? (
          <>
            <Num className="font-semibold text-ink">{headcount}</Num> coming so far.
          </>
        ) : (
          account.membership ? 'Nobody has answered yet.' : 'Let the band know.'
        )}
      </SectionHead>

      {account.status !== 'in' &&
        (signingIn ? (
          <SignIn mayJoin />
        ) : (
          <Button variant="solid" onClick={() => setSigningIn(true)}>
            RSVP
          </Button>
        ))}

      {account.status === 'in' && (
        <form className="flex max-w-sm flex-col items-start gap-4" onSubmit={(e) => void submit(e)}>
          <Segmented
            className="w-full"
            value={draft.status}
            onChange={(status) => change({ status })}
            options={(Object.keys(WORDS) as Status[]).map((value) => ({ value, label: WORDS[value] }))}
          />
          <Field label="Your name" className="w-full">
            <Input required maxLength={100} value={draft.name} onChange={(e) => change({ name: e.target.value })} />
          </Field>
          {draft.status !== 'declined' && (
            <div>
              <div className="sc-label mb-1.5">Bringing along</div>
              <Stepper
                value={draft.guests}
                decreaseLabel="One guest fewer"
                increaseLabel="One guest more"
                canDecrease={draft.guests > 0}
                canIncrease={draft.guests < 10}
                onDecrease={() => change({ guests: draft.guests - 1 })}
                onIncrease={() => change({ guests: draft.guests + 1 })}
              />
            </div>
          )}
          <Problem>{problem}</Problem>
          <Button type="submit" variant="solid" disabled={saved || !draft.name.trim()}>
            {saved ? 'Answer saved' : 'Send answer'}
          </Button>
        </form>
      )}

      {account.membership && answers.length > 0 && (
        <ul className="m-0 mt-6 flex list-none flex-col gap-1.5 p-0" aria-label="Answers">
          {answers.map((a) => (
            <li key={a.user_id} className="flex gap-3 text-[15px]">
              <span className="sc-tight font-medium">{a.name}</span>
              <span className="text-ink-3">
                {WORDS[a.status]}
                {a.guests > 0 && a.status !== 'declined' && ` +${a.guests}`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

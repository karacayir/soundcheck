import { useCallback, useEffect, useState } from 'react'
import { useContent } from '@/content'
import { Input, Problem } from '@/design/form'
import { Button, Chip, Sheet } from '@/design/primitives'
import { explain, supabase } from '@/lib/backend'

interface Seat {
  member_id: string | null
  user_id: string
  access: string
}
interface Pending {
  id: string
  member_id: string | null
  email: string | null
}

/** Owner only: who has taken their name on the roster, and invites for the rest. */
export function PeopleSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { band, fullName, remote } = useContent()
  const [seats, setSeats] = useState<Seat[]>([])
  const [pending, setPending] = useState<Pending[]>([])
  const [link, setLink] = useState<{ who: string; url: string } | null>(null)
  const [emails, setEmails] = useState<Record<string, string>>({})
  const [problem, setProblem] = useState('')
  const bandId = remote?.bandId

  const load = useCallback(async () => {
    if (!bandId) return
    const db = await supabase()
    const [users, invites] = await Promise.all([
      db.from('band_users').select('member_id, user_id, access').eq('band_id', bandId),
      db
        .from('band_invites')
        .select('id, member_id, email')
        .eq('band_id', bandId)
        .gt('uses_left', 0)
        .gt('expires_at', new Date().toISOString()),
    ])
    if (users.error || invites.error) setProblem(explain(users.error ?? invites.error))
    setSeats((users.data as Seat[] | null) ?? [])
    setPending((invites.data as Pending[] | null) ?? [])
  }, [bandId])

  useEffect(() => {
    if (open) void load()
    else setLink(null)
  }, [open, load])

  const act = async (action: () => Promise<{ error: unknown }>) => {
    setProblem('')
    const { error } = await action()
    if (error) setProblem(explain(error))
    await load()
  }

  const invite = (who: string, args: { member?: string; uses?: number; email?: string }) =>
    act(async () => {
      const { data, error } = await (await supabase()).rpc('create_invite', { band: bandId, ...args })
      if (error) return { error }
      const url = `${window.location.origin}/join#${data as string}`
      setLink({ who, url })
      // Shown as well as copied: some browsers refuse the clipboard here.
      await navigator.clipboard?.writeText(url).catch(() => {})
      return { error: null }
    })

  const free = band.members.filter((m) => !seats.some((s) => s.member_id === remote?.members[m.id]))

  return (
    <Sheet open={open} onClose={onClose} title="People">
      <p className="mb-4 text-[14.5px] leading-relaxed text-ink-2">
        Send someone their link and they take over their name here. Add an email address instead and
        it happens by itself when they sign in with it. Invites last 14 days.
      </p>

      {link && (
        <div className="mb-4 rounded-md bg-accent-soft p-4">
          <div className="sc-label mb-1.5 !text-accent">Link for {link.who}, copied</div>
          <Input readOnly value={link.url} onFocus={(e) => e.target.select()} aria-label="Invite link" />
        </div>
      )}
      <Problem>{problem}</Problem>

      {free.length > 0 && (
        <Button className="my-3" onClick={() => void invite('everyone', { uses: free.length })}>
          One link for everyone, they pick their name
        </Button>
      )}

      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {band.members.map((member) => {
          const id = remote?.members[member.id]
          const seat = seats.find((s) => s.member_id === id)
          const waiting = pending.filter((p) => p.member_id === id)
          return (
            <li key={member.id} className="rounded-md bg-sunk px-3.5 py-3">
              <div className="flex min-h-8 items-center gap-2">
                <span className="sc-tight min-w-0 flex-1 truncate text-[16px] font-medium">{fullName(member.id)}</span>
                {seat ? (
                  <>
                    <Chip tone="accent">{seat.access === 'owner' ? 'owner' : 'joined'}</Chip>
                    {seat.access !== 'owner' && (
                      <Button
                        size="sm"
                        variant="quiet"
                        onClick={() => {
                          if (!window.confirm(`Remove ${member.name}'s access? Their name stays on the roster.`)) return
                          void act(async () =>
                            (await supabase()).from('band_users').delete().eq('band_id', bandId!).eq('user_id', seat.user_id),
                          )
                        }}
                      >
                        Remove
                      </Button>
                    )}
                  </>
                ) : (
                  <>
                    {waiting.length > 0 && (
                      <Button
                        size="sm"
                        variant="quiet"
                        onClick={() =>
                          void act(async () =>
                            (await supabase()).from('band_invites').delete().in('id', waiting.map((w) => w.id)),
                          )
                        }
                      >
                        Cancel invite
                      </Button>
                    )}
                    <Button size="sm" variant="solid" onClick={() => void invite(member.name, { member: id })}>
                      Copy link
                    </Button>
                  </>
                )}
              </div>
              {!seat && (
                <form
                  className="mt-2 flex items-center gap-2"
                  onSubmit={(e) => {
                    e.preventDefault()
                    void invite(member.name, { member: id, email: emails[member.id] }).then(() =>
                      setEmails((all) => ({ ...all, [member.id]: '' })),
                    )
                  }}
                >
                  <Input
                    type="email"
                    required
                    aria-label={`Email for ${member.name}`}
                    placeholder={waiting.find((w) => w.email)?.email ?? 'Email'}
                    value={emails[member.id] ?? ''}
                    onChange={(e) => setEmails((all) => ({ ...all, [member.id]: e.target.value }))}
                    className="!bg-card"
                  />
                  <Button type="submit" size="sm">
                    Save
                  </Button>
                </form>
              )}
            </li>
          )
        })}
      </ul>
    </Sheet>
  )
}

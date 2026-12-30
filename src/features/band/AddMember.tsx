import { useEffect, useState, type FormEvent } from 'react'
import { getContent, useContent } from '@/content'
import { refreshContent } from '@/content/sync'
import { Problem } from '@/design/form'
import { Button, cx, Sheet } from '@/design/primitives'
import { NameFields } from '@/features/account/NameFields'
import { slugOf } from '@/features/adding/slug'
import { InstrumentIcon } from '@/features/people/InstrumentIcon'
import { instrumentOf } from '@/features/people/instruments'
import { InstrumentPicker } from '@/features/people/pickers'
import { explain, supabase } from '@/lib/backend'
import { slotsOf } from './NewBand'

/** A place in the band. Whoever it is for can take it over with an invite, and can play in setlists without one. */
export function AddMember({ open, part, onClose, onAdded }: { open: boolean; /** The empty place that was tapped. */ part: string | null; onClose: () => void; onAdded: () => void }) {
  const { band } = useContent()
  const [name, setName] = useState({ first: '', last: '' })
  const [plays, setPlays] = useState<string[]>([])
  const [other, setOther] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  useEffect(() => {
    if (!open) return
    setName({ first: '', last: '' })
    setPlays(part ? [part] : [])
    setOther(false)
    setProblem('')
  }, [open, part])

  const parts = [...band.roles.map((r) => r.id), ...plays.filter((p) => !band.roles.some((r) => r.id === p))]
  const flip = (id: string) => setPlays(plays.includes(id) ? plays.filter((p) => p !== id) : [...plays, id])

  const add = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setProblem('')
    try {
      await addMember(name, plays)
      await refreshContent()
      onAdded()
      onClose()
    } catch (error) {
      setProblem(explain(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Add a member">
      <form className="flex flex-col gap-5" onSubmit={(e) => void add(e)}>
        <NameFields autoFocus value={name} onChange={setName} />
        <div>
          <div className="sc-label mb-2">Plays</div>
          <div className="flex flex-wrap gap-2">
            {parts.map((id) => {
              const on = plays.includes(id)
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => flip(id)}
                  className={cx(
                    'sc-tight flex h-11 items-center gap-2 rounded-full pr-4 pl-3 text-[15px] font-medium transition-[background-color,color,transform] duration-150 active:scale-[0.97]',
                    on ? 'bg-accent text-on-accent' : 'bg-sunk text-ink-2 hover:bg-lift hover:text-ink',
                  )}
                >
                  <InstrumentIcon id={id} size={19} />
                  {band.roles.find((r) => r.id === id)?.label ?? instrumentOf(id).label}
                </button>
              )
            })}
            <button type="button" onClick={() => setOther(!other)} className="sc-tight h-11 rounded-full px-4 text-[15px] font-medium text-ink-2 transition-colors duration-150 hover:bg-sunk hover:text-ink">
              {other ? 'Done' : 'Something else'}
            </button>
          </div>
          {other && (
            <div className="sc-arrive mt-4 rounded-lg bg-bg p-3">
              <InstrumentPicker value={plays} onChange={setPlays} />
            </div>
          )}
        </div>
        <Problem>{problem}</Problem>
        <Button type="submit" variant="solid" size="lg" disabled={busy || !name.first.trim() || !plays.length}>
          {busy ? 'Adding…' : 'Add'}
        </Button>
        <p className="m-0 -mt-2 text-center text-[13.5px] text-ink-3">You can send them an invite in the next step, or later.</p>
      </form>
    </Sheet>
  )
}

async function addMember(name: { first: string; last: string }, plays: readonly string[]): Promise<void> {
  const { band, remote, memberById } = getContent()
  if (!remote) throw { code: '42501' }
  const db = await supabase()
  const band_id = remote.bandId
  const base = slugOf(name.first)
  let slug = base
  for (let n = 2; memberById.has(slug); n++) slug = `${base}-${n}`

  const missing = plays.filter((p) => !band.roles.some((r) => r.id === p))
  if (missing.length) {
    const made = await db.from('band_roles').insert(
      missing.map((id, i) => ({ band_id, slug: id, label: instrumentOf(id).label, slots: slotsOf(id), view: id === 'vocals' ? 'singer' : 'musician', position: band.roles.length + i })),
    )
    if (made.error) throw made.error
  }
  const roles = await db.from('band_roles').select('id, slug').eq('band_id', band_id)
  if (roles.error) throw roles.error
  const member_id = crypto.randomUUID()
  const member = await db.from('band_members').insert({ id: member_id, band_id, slug, first_name: name.first.trim(), last_name: name.last.trim() || null, position: band.members.length })
  if (member.error) throw member.error
  const rows = plays.flatMap((part, position) => {
    const role = roles.data.find((r) => r.slug === part)
    return role ? [{ member_id, role_id: role.id, band_id, position }] : []
  })
  const linked = await db.from('member_roles').insert(rows)
  if (linked.error) throw linked.error
}

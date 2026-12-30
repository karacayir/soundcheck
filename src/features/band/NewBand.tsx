import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Field, Input, Problem } from '@/design/form'
import { Button, cx, Sheet } from '@/design/primitives'
import { reloadAccount, useAccount, useOwnPlace } from '@/features/account/account'
import { forBand, forgetStanding, madeFor, useStanding } from '@/features/people/address'
import { AddressInput } from '@/features/people/AddressInput'
import { InstrumentIcon } from '@/features/people/InstrumentIcon'
import { instrumentOf, isClassical } from '@/features/people/instruments'
import { InstrumentPicker } from '@/features/people/pickers'
import { PlacePicker } from '@/features/people/PlacePicker'
import type { Place } from '@/features/people/places'
import { explain, supabase } from '@/lib/backend'
import { bandPath } from '@/lib/paths'

/** What a band usually has. Somebody who plays the viola usually has another kind of band. */
export function usualParts(mine: readonly string[]): string[] {
  const usual = isClassical(mine) ? ['violin', 'viola', 'cello'] : ['vocals', 'guitar', 'bass', 'keys', 'drums']
  const main = mine[0]
  return !main || usual.includes(main) ? usual : [...usual, main]
}

/** How many people can have a part in one song. On paper each of them is a column. */
export const slotsOf = (part: string): number => ({ vocals: 3, guitar: 2, violin: 2 })[part] ?? 1

const NONE: string[] = []

export function NewBand({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { profile } = useAccount()
  const navigate = useNavigate()
  const instruments = useMemo(() => profile?.instruments ?? [], [profile?.instruments])
  const [name, setName] = useState('')
  const [address, setAddress] = useState('')
  const offers = useMemo(() => forBand(name), [name])
  const taken = useStanding(address ? [address] : NONE).of(address) === 'taken'
  const [parts, setParts] = useState<string[]>([])
  const [mine, setMine] = useState<string[]>([])
  const [place, setPlace] = useState<Place | null>(null)
  const home = useOwnPlace()
  const [choosing, setChoosing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  useEffect(() => {
    if (!open) return
    const usual = usualParts(instruments)
    setName('')
    setAddress('')
    setParts(usual)
    setMine(instruments.filter((i) => usual.includes(i)).slice(0, 1))
    setPlace(null)
    setChoosing(false)
    setProblem('')
    // Only when it opens: the account is read again when the wifi comes back, and after the band is made.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const create = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setProblem('')
    try {
      const { data, error } = await (await supabase()).rpc('create_band', {
        name: name.trim(),
        address: address || undefined,
        ...place,
        parts: parts.map((slug) => ({ slug, label: instrumentOf(slug).label, slots: slotsOf(slug), mine: mine.includes(slug) })),
      })
      if (error) throw error
      await reloadAccount()
      onClose()
      void navigate(`${bandPath(data)}?tab=members`)
    } catch (error) {
      forgetStanding()
      setProblem(explain(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="New band">
      <form className="flex flex-col gap-6" onSubmit={(e) => void create(e)}>
        <Field label="What are you called?">
          <Input required autoFocus maxLength={200} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>

        {name.trim() && (
          <div className="sc-arrive -mt-1">
            <div className="sc-label mb-1.5">Address, if you want to choose it</div>
            <AddressInput value={address} onChange={setAddress} offers={offers} made={madeFor(name)} />
          </div>
        )}

        <div>
          <div className="sc-label mb-2">What is there to play? Tap what you play yourself</div>
          <div className="flex flex-wrap gap-2">
            {parts.map((part) => {
              const on = mine.includes(part)
              return (
                <button
                  key={part}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setMine(on ? mine.filter((m) => m !== part) : [...mine, part])}
                  className={cx(
                    'sc-tight flex h-11 items-center gap-2 rounded-full pr-4 pl-3 text-[15px] font-medium transition-[background-color,color,transform] duration-150 active:scale-[0.97]',
                    on ? 'bg-accent text-on-accent' : 'bg-sunk text-ink-2 hover:bg-lift hover:text-ink',
                  )}
                >
                  <InstrumentIcon id={part} size={19} />
                  {instrumentOf(part).label}
                </button>
              )
            })}
            <button type="button" onClick={() => setChoosing(!choosing)} className="sc-tight h-11 rounded-full px-4 text-[15px] font-medium text-ink-2 transition-colors duration-150 hover:bg-sunk hover:text-ink">
              {choosing ? 'Done' : 'Change'}
            </button>
          </div>
          {choosing && (
            <div className="sc-arrive mt-4 rounded-lg bg-bg p-3">
              <InstrumentPicker
                value={parts}
                onChange={(next) => {
                  setParts(next)
                  setMine((before) => before.filter((m) => next.includes(m)))
                }}
              />
            </div>
          )}
        </div>

        <div className="sc-raised">
          <div className="sc-label mb-2">City, if you want to be found there</div>
          <PlacePicker label="City of the band" value={place} first={home} onChange={setPlace} />
        </div>

        <Problem>{problem}</Problem>
        <Button type="submit" variant="solid" size="lg" disabled={busy || !name.trim() || !parts.length || address.length === 1 || taken}>
          {busy ? 'Making it…' : 'Make the band'}
        </Button>
        <p className="m-0 -mt-3 text-center text-[13.5px] text-ink-3">Private until you say otherwise. A photo, songs and people come next.</p>
      </form>
    </Sheet>
  )
}

import { Check } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { useContent } from '@/content'
import { refreshContent } from '@/content/sync'
import type { Concert } from '@/content/types'
import { Field, Input, Problem } from '@/design/form'
import { Button, Sheet } from '@/design/primitives'
import { explain, supabase } from '@/lib/backend'

/** Band only: when, where, and whether guests can answer. */
export function EventSheet({
  concert,
  open,
  onClose,
}: {
  concert: Concert
  open: boolean
  onClose: () => void
}) {
  const { remote } = useContent()
  const [draft, setDraft] = useState(concert)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  useEffect(() => {
    if (open) setDraft(concert)
  }, [open, concert])

  const save = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setProblem('')
    try {
      const { data, error } = await (await supabase())
        .from('events')
        .update({
          title: draft.title.trim(),
          held_on: draft.date || null,
          starts_at: draft.startsAt || null,
          venue: draft.venue?.trim() || null,
          doors: draft.doors?.trim() || null,
          rsvp_open: draft.rsvpOpen ?? false,
        })
        .eq('id', remote!.events[concert.slug]!)
        .select('id')
      if (error) throw error
      if (data.length === 0) throw { code: '42501' }
      await refreshContent()
      onClose()
    } catch (error) {
      setProblem(explain(error))
    } finally {
      setBusy(false)
    }
  }

  const text = (key: 'title' | 'date' | 'startsAt' | 'venue' | 'doors') => ({
    value: draft[key] ?? '',
    onChange: (e: { target: { value: string } }) => setDraft((d) => ({ ...d, [key]: e.target.value })),
  })

  return (
    <Sheet open={open} onClose={onClose} title="Edit event">
      <form className="flex flex-col gap-4" onSubmit={(e) => void save(e)}>
        <Field label="Title">
          <Input required maxLength={300} {...text('title')} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date">
            <Input type="date" {...text('date')} />
          </Field>
          <Field label="Starts">
            <Input type="time" {...text('startsAt')} />
          </Field>
          <Field label="Venue">
            <Input {...text('venue')} />
          </Field>
          <Field label="Doors">
            <Input {...text('doors')} />
          </Field>
        </div>
        <Button
          className="self-start"
          aria-pressed={Boolean(draft.rsvpOpen)}
          variant={draft.rsvpOpen ? 'solid' : 'soft'}
          onClick={() => setDraft((d) => ({ ...d, rsvpOpen: !d.rsvpOpen }))}
        >
          {draft.rsvpOpen && <Check size={14} strokeWidth={2.75} />} Guests can RSVP
        </Button>
        <Problem>{problem}</Problem>
        <Button type="submit" variant="solid" disabled={busy}>
          Save
        </Button>
      </form>
    </Sheet>
  )
}

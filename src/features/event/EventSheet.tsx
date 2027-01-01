import { useEffect, useState, type FormEvent } from 'react'
import { getContent, useContent } from '@/content'
import { refreshContent } from '@/content/sync'
import type { Concert } from '@/content/types'
import { Field, Input, Problem } from '@/design/form'
import { Button, Sheet } from '@/design/primitives'
import { setlistOf } from '@/features/adding/book'
import { slugOf, withTail } from '@/features/adding/slug'
import { ChoiceRow } from '@/features/people/pickers'
import { POSTER, removePhoto } from '@/features/people/photo'
import { PhotoField } from '@/features/people/PhotoPicker'
import { PosterPhoto } from '@/features/people/Portrait'
import type { Visibility } from '@/features/people/types'
import { VisibilityPicker } from '@/features/people/VisibilityPicker'
import { explain, supabase } from '@/lib/backend'
import { ALL_SONGS } from '@/lib/paths'

type Draft = Pick<Concert, 'title' | 'date' | 'startsAt' | 'venue' | 'doors' | 'rsvpOpen' | 'photo' | 'setlistPrivate'>
const EMPTY: Draft = { title: '' }

/** Band only: when, where, whether guests can answer, and whether they see what is played. Without a `concert` it makes one. */
export function EventSheet({
  concert = null,
  open,
  onClose,
  onMade,
}: {
  concert?: Concert | null
  open: boolean
  onClose: () => void
  onMade?: (slug: string) => void
}) {
  const { band, remote } = useContent()
  const [draft, setDraft] = useState<Draft>(concert ?? EMPTY)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  useEffect(() => {
    if (!open) return
    setDraft(concert ?? EMPTY)
    setProblem('')
    // Only when it opens: anything that changes in the band makes a new `concert`, and what is typed must not go with the old one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const save = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setProblem('')
    try {
      const fields = {
        title: draft.title.trim(),
        held_on: draft.date || null,
        starts_at: draft.startsAt || null,
        venue: draft.venue?.trim() || null,
        doors: draft.doors?.trim() || null,
        rsvp_open: draft.rsvpOpen ?? false,
        photo: draft.photo ?? null,
      }
      const visibility: Visibility = draft.setlistPrivate ? 'private' : 'public'
      // First: what is to be a secret must not be left out because something after it went wrong.
      if (concert && Boolean(concert.setlistPrivate) !== Boolean(draft.setlistPrivate)) await showSetlist(concert.slug, band.slug, visibility)
      if (concert) {
        const { data, error } = await (await supabase()).from('events').update(fields).eq('id', remote!.events[concert.slug]!).select('id')
        if (error) throw error
        if (data.length === 0) throw { code: '42501' }
        if (concert.photo && concert.photo !== draft.photo) void removePhoto(concert.photo)
      }
      const made = concert ? null : await makeEvent(fields, visibility)
      await refreshContent()
      onClose()
      if (made) onMade?.(made)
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
    <Sheet open={open} onClose={onClose} title={concert ? 'Edit event' : 'New event'}>
      <form className="flex flex-col gap-4" onSubmit={(e) => void save(e)}>
        <PhotoField
          shape={POSTER}
          label="Poster"
          frame="aspect-[4/5] h-[min(46dvh,400px)] rounded-lg"
          has={Boolean(draft.photo)}
          onChange={(photo) => setDraft((d) => ({ ...d, photo: photo ?? undefined }))}
        >
          <span className="relative block aspect-[4/5] w-[84px] overflow-hidden rounded-md bg-sunk">{draft.photo && <PosterPhoto photo={draft.photo} />}</span>
        </PhotoField>
        <Field label="Title">
          <Input required maxLength={300} autoComplete="off" placeholder={concert ? undefined : 'Friday at the Club'} {...text('title')} />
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
        <div className="rounded-lg bg-bg">
          <ChoiceRow on={Boolean(draft.rsvpOpen)} title="Guests can RSVP" onClick={() => setDraft((d) => ({ ...d, rsvpOpen: !d.rsvpOpen }))}>
            Anybody with the link can say whether they are coming.
          </ChoiceRow>
        </div>
        <div className="sc-raised">
          <div className="sc-label mb-2">Setlist</div>
          <VisibilityPicker
            label="Who can see the setlist"
            value={draft.setlistPrivate ? 'private' : 'public'}
            onChange={(visibility) => setDraft((d) => ({ ...d, setlistPrivate: visibility === 'private' }))}
            words={{
              public: band.isPrivate ? 'Whoever can see the band. For now that is only you, because the band is private.' : 'Anybody with the link can see what you play.',
              private: band.isPrivate ? 'Only the band, also once the band is public.' : 'Only the band. Everybody else sees the event without its songs.',
            }}
          />
        </div>
        <Problem>{problem}</Problem>
        <Button type="submit" variant="solid" size="lg" disabled={busy || !draft.title.trim()}>
          {concert ? 'Save' : 'Make the event'}
        </Button>
      </form>
    </Sheet>
  )
}

async function showSetlist(event: string, band: string, visibility: Visibility): Promise<void> {
  const setlist = await setlistOf(event, band)
  const { data, error } = await (await supabase()).from('setlists').update({ visibility }).eq('id', setlist).select('id')
  if (error) throw error
  if (!data.length) throw { code: '42501' }
}

/** With an empty setlist, so that songs can go onto it straight away. */
async function makeEvent(fields: { title: string } & Record<string, unknown>, visibility: Visibility): Promise<string> {
  const { remote, concerts } = getContent()
  if (!remote) throw { code: '42501' }
  const db = await supabase()
  const base = slugOf(fields.title)
  // The page of all songs has this address.
  const taken = (slug: string) => slug === ALL_SONGS || concerts.some((c) => c.slug === slug)
  let slug = base
  for (let n = 2; taken(slug); n++) slug = `${base}-${n}`
  const setlist_id = crypto.randomUUID()
  const setlist = await db.from('setlists').insert({ id: setlist_id, band_id: remote.bandId, slug: withTail(slug, setlist_id.slice(0, 8)), title: fields.title, visibility })
  if (setlist.error) throw setlist.error
  const row = { ...fields, band_id: remote.bandId, setlist_id }
  const made = await db.from('events').insert({ ...row, slug })
  if (!made.error) return slug
  // One that was put away still has the address.
  if (made.error.code !== '23505') throw made.error
  slug = withTail(base, setlist_id.slice(0, 4))
  const again = await db.from('events').insert({ ...row, slug })
  if (again.error) throw again.error
  return slug
}

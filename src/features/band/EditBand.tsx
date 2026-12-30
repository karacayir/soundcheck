import { useEffect, useMemo, useState } from 'react'
import { useContent } from '@/content'
import { refreshContent } from '@/content/sync'
import type { Band } from '@/content/types'
import { Field, Input, Problem } from '@/design/form'
import { cx, Sheet } from '@/design/primitives'
import { reloadAccount, useOwnPlace } from '@/features/account/account'
import { forBand } from '@/features/people/address'
import { AddressField } from '@/features/people/AddressInput'
import { GenrePicker } from '@/features/people/pickers'
import { removePhoto, SQUARE } from '@/features/people/photo'
import { PhotoField } from '@/features/people/PhotoPicker'
import { PlacePicker } from '@/features/people/PlacePicker'
import type { Place } from '@/features/people/places'
import { BandPhoto } from '@/features/people/Portrait'
import { VisibilityPicker } from '@/features/people/VisibilityPicker'
import { useSaving } from '@/features/people/useSaving'
import { supabase } from '@/lib/backend'
import type { TablesUpdate } from '@/lib/database.types'

const placeIn = ({ city, country }: Band): Place | null => (city && country ? { city, country } : null)

/** Owner only. Saves by itself: nothing here can go wrong in front of an audience. */
export function EditBand({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { band, remote } = useContent()
  const mine = useOwnPlace()
  const [name, setName] = useState(band.name)
  const offers = useMemo(() => forBand(name), [name])
  const [tagline, setTagline] = useState(band.tagline ?? '')
  const [genres, setGenres] = useState<string[]>(band.genres ?? [])
  const [place, setPlace] = useState(() => placeIn(band))
  const [isPrivate, setPrivate] = useState(Boolean(band.isPrivate))

  useEffect(() => {
    if (!open) return
    setName(band.name)
    setTagline(band.tagline ?? '')
    setGenres(band.genres ?? [])
    setPlace(placeIn(band))
    setPrivate(Boolean(band.isPrivate))
    // Only when it opens: what is typed must not be replaced by what was just saved.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const { save, now, state, problem } = useSaving(async (patch: TablesUpdate<'bands'>) => {
    const { data, error } = await (await supabase()).from('bands').update(patch).eq('id', remote!.bandId).select('id')
    if (error) throw error
    if (!data.length) throw { code: '42501' }
    await refreshContent()
    // The menu has its name and its picture.
    if ('name' in patch || 'photo' in patch) await reloadAccount()
  })
  const close = () => {
    void now()
    onClose()
  }

  return (
    <Sheet open={open} onClose={close} title="Edit band">
      <div className="flex flex-col gap-6">
        <PhotoField
          shape={SQUARE}
          label="Photo of the band"
          frame="size-[min(72vw,320px)] rounded-2xl"
          has={Boolean(band.photo)}
          onChange={async (photo) => {
            const before = band.photo
            save({ photo })
            if ((await now()) && before) void removePhoto(before)
          }}
        >
          <BandPhoto photo={band.photo} name={band.name} size={96} />
        </PhotoField>
        <Field label="Name">
          <Input
            required
            maxLength={200}
            autoComplete="off"
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              if (e.target.value.trim()) save({ name: e.target.value.trim() })
            }}
          />
        </Field>
        {remote && (
          <div>
            <div className="sc-label mb-1.5">Address</div>
            <AddressField now={band.slug} offers={offers} band={remote.bandId} />
          </div>
        )}
        <Field label="In one line">
          <Input
            maxLength={200}
            placeholder="Seven people, one groove"
            value={tagline}
            onChange={(e) => {
              setTagline(e.target.value)
              save({ tagline: e.target.value.trim() || null })
            }}
          />
        </Field>
        <div className="sc-raised">
          <div className="sc-label mb-2">Plays</div>
          <GenrePicker
            value={genres}
            instruments={band.roles.map((r) => r.id)}
            onChange={(next) => {
              setGenres(next)
              save({ genres: next })
            }}
          />
        </div>
        <div className="sc-raised">
          <div className="sc-label mb-2">Based in</div>
          <PlacePicker
            label="City of the band"
            value={place}
            first={mine}
            onChange={(next) => {
              setPlace(next)
              save({ city: next?.city ?? null, country: next?.country ?? null })
            }}
          />
        </div>
        <VisibilityPicker
          value={isPrivate ? 'private' : 'public'}
          onChange={(visibility) => {
            setPrivate(visibility === 'private')
            save({ visibility })
          }}
          words={{
            public: 'On Discover, and open to anybody with the link, also to guests without an account.',
            private: 'Only the people in the band can see it, its songs and its events.',
          }}
        />
        <Problem>{problem}</Problem>
        <p role="status" className={cx('m-0 h-5 text-center text-[13.5px] text-ink-3 transition-opacity duration-200', state === 'resting' && 'opacity-0')}>
          {state === 'saving' ? 'Saving…' : 'Saved'}
        </p>
      </div>
    </Sheet>
  )
}

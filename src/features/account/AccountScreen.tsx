import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { Page, PageAir, PageHead, TopBar } from '@/app/Shell'
import { refreshContent } from '@/content/sync'
import { Field, Problem, TextArea } from '@/design/form'
import { Button, cx, Segmented } from '@/design/primitives'
import { forPerson } from '@/features/people/address'
import { AddressField } from '@/features/people/AddressInput'
import { BirthdayInput } from '@/features/people/BirthdayInput'
import { dateOf, orderFor, problemWith, shownFor } from '@/features/people/birthday'
import { InstrumentIcon } from '@/features/people/InstrumentIcon'
import { instrumentOf } from '@/features/people/instruments'
import { removePhoto, SQUARE } from '@/features/people/photo'
import { PhotoField } from '@/features/people/PhotoPicker'
import { ChoiceRow, GenrePicker, InstrumentPicker, MainPicker } from '@/features/people/pickers'
import { PlacePicker } from '@/features/people/PlacePicker'
import { PersonPhoto } from '@/features/people/Portrait'
import type { Profile } from '@/features/people/types'
import { useSaving } from '@/features/people/useSaving'
import { VisibilityPicker } from '@/features/people/VisibilityPicker'
import { setPrefs, usePrefs } from '@/features/session/prefs'
import { safeNext } from '@/features/welcome/reasons'
import { supabase } from '@/lib/backend'
import { personPath } from '@/lib/paths'
import { patchProfile, signOut, useAccount } from './account'
import { NameFields } from './NameFields'
import { SignIn } from './SignIn'

export function AccountScreen() {
  const { status, contact, profile } = useAccount()
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'))
  // Whoever signs in here wants to go somewhere, and not to their settings.
  const wasOut = useRef(false)
  if (status === 'out') wasOut.current = true
  if (status === 'in' && (next || wasOut.current)) return <Navigate to={next ?? '/'} replace />

  return (
    <>
      <TopBar back={profile ? personPath(profile.slug) : '/'} backLabel={profile ? 'Your profile' : 'Home'} title={status === 'in' ? 'Settings' : 'Sign in'} />
      <PageAir density={0.2} />
      <Page>
        {status === 'out' && (
          <>
            <PageHead title="Sign in" lead="With the address you were invited at, or that your band knows you by." />
            <SignIn />
            <p className="m-0 mt-10 max-w-sm text-[14px] leading-relaxed text-ink-3">Soundcheck is invite only. No invite yet? Ask your band, or anybody who is here already.</p>
          </>
        )}
        {status === 'in' && (
          <>
            <PageHead title="Settings" />
            {profile ? (
              <Settings key={profile.user_id} profile={profile} />
            ) : (
              <Part title="You">
                <Link to="/welcome">
                  <Button variant="solid" size="lg">
                    Make your profile
                  </Button>
                </Link>
              </Part>
            )}
            <OnStage />
            <Part title="Account">
              <p className="m-0 mb-4 text-[15.5px] text-ink-2">
                Signed in as <span className="text-ink">{contact}</span>
              </p>
              <Button onClick={() => void signOut()}>Sign out</Button>
            </Part>
          </>
        )}
      </Page>
    </>
  )
}

function Part({ title, about, children }: { title: string; about?: string; children: ReactNode }) {
  return (
    <section className="grid gap-x-10 gap-y-4 pb-12 sm:grid-cols-[200px_1fr]">
      <div>
        <h2 className="m-0 text-[20px]">{title}</h2>
        {about && <p className="m-0 mt-1 text-[14px] leading-snug text-ink-3">{about}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  )
}

type Own = Partial<Pick<Profile, 'first_name' | 'last_name' | 'photo' | 'about' | 'instruments' | 'genres' | 'city' | 'country' | 'visibility'>> & { born_on?: string | null }

/** There is no button to save it. What is changed is there at once, and on its way a moment later. */
function Settings({ profile }: { profile: Profile }) {
  const order = orderFor()
  const [name, setName] = useState({ first: profile.first_name, last: profile.last_name ?? '' })
  const [about, setAbout] = useState(profile.about ?? '')
  const [birthday, setBirthday] = useState(shownFor(profile.profile_details?.born_on, order))
  const [choosing, setChoosing] = useState(false)
  const offers = useMemo(() => forPerson(name.first, name.last, profile.instruments), [name, profile.instruments])

  const { save, now, state, problem } = useSaving(async ({ born_on, ...own }: Own) => {
    const db = await supabase()
    if (Object.keys(own).length) {
      const { data, error } = await db.from('profiles').update(own).eq('user_id', profile.user_id).select('name')
      if (error) throw error
      if (!data[0]) throw { code: '42501' }
      patchProfile({ name: data[0].name })
      // The bands they are in, and their own songs, have the same name and parts.
      if ('first_name' in own || 'last_name' in own || 'instruments' in own) await refreshContent().catch(() => {})
    }
    if (born_on !== undefined) {
      const { error } = await db.from('profile_details').update({ born_on }).eq('user_id', profile.user_id)
      if (error) throw error
    }
  })
  /** On screen first, everywhere it is shown. */
  const change = (own: Own) => {
    const { born_on, ...shown } = own
    patchProfile({ ...shown, ...(born_on === undefined ? {} : { profile_details: { reasons: profile.profile_details?.reasons ?? [], born_on } }) })
    save(own)
  }

  return (
    <>
      <Part title="You" about="Your name is the same in every band you are in.">
        <div className="flex flex-col gap-5">
          <PhotoField
            shape={SQUARE}
            label="Your photo"
            frame="size-[min(72vw,320px)] rounded-full"
            has={Boolean(profile.photo)}
            onChange={async (photo) => {
              const before = profile.photo
              change({ photo })
              if ((await now()) && before) void removePhoto(before)
            }}
          >
            <PersonPhoto photo={profile.photo} instruments={profile.instruments} size={104} />
          </PhotoField>
          <NameFields
            value={name}
            onChange={(typed) => {
              setName(typed)
              const first = typed.first.trim()
              if (first) change({ first_name: first, last_name: typed.last.trim() || null })
            }}
          />
          <Field label="About you" hint={about.length > 220 ? `${300 - about.length} letters left` : undefined}>
            <TextArea
              rows={3}
              maxLength={300}
              placeholder="Left-handed, loud, always early."
              value={about}
              onChange={(e) => {
                setAbout(e.target.value)
                change({ about: e.target.value.trim() || null })
              }}
            />
          </Field>
        </div>
      </Part>

      <Part title="Username" about="The address of your page.">
        <AddressField label="Username" now={profile.slug} offers={offers} />
      </Part>

      <Part title="You play" about="The main one stands in for you when you have no photo.">
        {choosing ? (
          <div className="sc-arrive">
            <InstrumentPicker value={profile.instruments} onChange={(instruments) => instruments.length > 0 && change({ instruments })} />
            <Button className="mt-4" onClick={() => setChoosing(false)}>
              Done
            </Button>
          </div>
        ) : (
          <div className="flex flex-col items-start gap-3">
            <div className="w-full">
              {profile.instruments.length > 1 ? (
                <MainPicker value={profile.instruments} onChange={(instruments) => change({ instruments })} />
              ) : (
                <span className="sc-tight flex items-center gap-3 py-2 text-[17px] font-medium">
                  <InstrumentIcon id={profile.instruments[0]!} size={28} weight={1.4} />
                  {instrumentOf(profile.instruments[0]!).label}
                </span>
              )}
            </div>
            <Button onClick={() => setChoosing(true)}>Change what you play</Button>
          </div>
        )}
      </Part>

      <Part title="Where you play" about="Your city, and nothing closer.">
        <PlacePicker
          value={profile.city && profile.country ? { city: profile.city, country: profile.country } : null}
          onChange={(place) => change({ city: place?.city ?? null, country: place?.country ?? null })}
        />
        <p className="m-0 mt-3 text-[12.5px] text-ink-3">
          Cities from{' '}
          <a href="https://www.geonames.org" target="_blank" rel="noreferrer" className="underline decoration-ink-3/50 underline-offset-2 hover:text-ink">
            GeoNames
          </a>
          , CC BY 4.0.
        </p>
      </Part>

      <Part title="You like">
        <GenrePicker value={profile.genres} instruments={profile.instruments} onChange={(genres) => change({ genres })} />
      </Part>

      <Part title="Who can see you">
        <VisibilityPicker
          value={profile.visibility}
          onChange={(visibility) => change({ visibility })}
          words={{ public: 'Everybody on Soundcheck can find you and see the songs you play.', private: 'Only the people you share a band with.' }}
        />
      </Part>

      <Part title="Birthday" about="Only you can see it.">
        <BirthdayInput
          value={birthday}
          onChange={(shown) => {
            setBirthday(shown)
            const born_on = shown ? dateOf(shown, order) : null
            if (!shown || (born_on && !problemWith(shown, order))) change({ born_on })
          }}
          className="h-11 text-[22px] font-medium"
        />
      </Part>

      <Status state={state} problem={problem} onAgain={() => void now()} />
    </>
  )
}

/** Says that it was saved, since nobody pressed anything. */
function Status({ state, problem, onAgain }: { state: 'resting' | 'saving' | 'saved'; problem: string; onAgain: () => void }) {
  const [said, setSaid] = useState('Saved')
  useEffect(() => {
    if (state !== 'resting') setSaid(state === 'saving' ? 'Saving…' : 'Saved')
  }, [state])
  return (
    <div className="safe-b pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-4">
      {problem ? (
        <div className="sc-sh-lg sc-arrive pointer-events-auto flex min-h-12 items-center gap-3 rounded-[26px] bg-raised py-1.5 pr-1.5 pl-5">
          <Problem>{problem}</Problem>
          <Button size="sm" onClick={onAgain}>
            Try again
          </Button>
        </div>
      ) : (
        <span role="status" className={cx('sc-tight rounded-full bg-sunk px-4 py-2 text-[13.5px] font-medium text-ink-2 transition-opacity duration-200', state === 'resting' && 'opacity-0')}>
          {said}
        </span>
      )}
    </div>
  )
}

function OnStage() {
  const prefs = usePrefs()
  return (
    <Part title="On stage" about="On this device only.">
      <div className="flex flex-col gap-4">
        <div>
          <div className="sc-label mb-2">Songs open with</div>
          <Segmented
            value={prefs.view ?? 'auto'}
            onChange={(view) => setPrefs({ view: view === 'auto' ? null : view })}
            options={[
              { value: 'auto', label: 'What you play' },
              { value: 'singer', label: 'Lyrics' },
              { value: 'musician', label: 'Chords' },
            ]}
          />
        </div>
        <ChoiceRow on={prefs.keepAwake} title="Keep the screen awake" onClick={() => setPrefs({ keepAwake: !prefs.keepAwake })}>
          While a song is open.
        </ChoiceRow>
      </div>
    </Part>
  )
}

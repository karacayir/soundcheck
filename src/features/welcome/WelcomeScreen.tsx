import { ArrowLeft, ArrowRight } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { Page, PageHead, TopBar } from '@/app/Shell'
import { getContent } from '@/content'
import { useAir } from '@/design/dust/Atmosphere'
import { Figures } from '@/design/dust/Figures'
import { Problem } from '@/design/form'
import { Button, cx, IconButton } from '@/design/primitives'
import { reloadAccount, useAccount } from '@/features/account/account'
import { forgetStanding, forPerson, SHORTEST, useStanding } from '@/features/people/address'
import { AddressInput } from '@/features/people/AddressInput'
import { BirthdayInput } from '@/features/people/BirthdayInput'
import { dateOf, orderFor, problemWith } from '@/features/people/birthday'
import { genreLabel } from '@/features/people/genres'
import { DRAWINGS } from '@/features/people/InstrumentIcon'
import { instrumentOf, isClassical } from '@/features/people/instruments'
import { playsLine } from '@/features/people/lists'
import { previewOf, removePhoto, SQUARE, uploadPhoto } from '@/features/people/photo'
import { Cropper, FileDrop, usePicture } from '@/features/people/PhotoPicker'
import { ChoiceRow, GenrePicker, InstrumentPicker, MainPicker } from '@/features/people/pickers'
import { PlacePicker } from '@/features/people/PlacePicker'
import { allCities, placeLabel } from '@/features/people/places'
import { PersonPhoto } from '@/features/people/Portrait'
import { VisibilityPicker } from '@/features/people/VisibilityPicker'
import { explain, supabase } from '@/lib/backend'
import { bandPath, personPath } from '@/lib/paths'
import { useStore } from '@/lib/store'
import { useSeenHeight } from '@/lib/useSeenHeight'
import { draftStore, forgetDraft, setDraft, stepAt, stepsFor, type Step } from './draft'
import { landingFor, reasonsFor, safeNext } from './reasons'

/**
 * One question at a time, in the order somebody would ask them in a rehearsal
 * room: who are you, and what do you play. What they answer shapes what comes
 * after it. Everything but the name and the instrument can be left out.
 */
export function WelcomeScreen() {
  const account = useAccount()
  const [params] = useSearchParams()
  const [invited, setInvited] = useState(true)
  const [leaving, setLeaving] = useState(false)
  const { status, userId, profile, memberships } = account

  useEffect(() => {
    if (!userId || profile || memberships.length) return
    void (async () => {
      const { data, error } = await (await supabase()).rpc('am_i_invited')
      if (!error) setInvited(data)
    })()
  }, [userId, profile, memberships.length])

  if (status === 'out') return <Navigate to={`/account?next=${encodeURIComponent(`/welcome?${params}`)}`} replace />
  if (profile && !leaving) return <Navigate to={safeNext(params.get('next')) ?? personPath(profile.slug)} replace />
  if (!invited) {
    return (
      <>
        <TopBar />
        <Page>
          <PageHead title="By invitation." lead="Soundcheck grows one musician at a time. Ask somebody who is here already for a link, and open it on this phone.">
            <Link to="/">
              <Button size="lg">Back to the start</Button>
            </Link>
          </PageHead>
        </Page>
      </>
    )
  }
  return <Questions onLeaving={setLeaving} />
}

const READY = 'Next'
const NONE: string[] = []

function Questions({ onLeaving }: { onLeaving: (leaving: boolean) => void }) {
  const { memberships } = useAccount()
  const draft = useStore(draftStore)
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const next = safeNext(params.get('next'))
  const steps = stepsFor(draft)
  const step = stepAt(params.get('step'), draft)
  const at = steps.indexOf(step)
  const band = memberships.find((m) => !m.band.personal)
  useSeenHeight()

  // The cloud goes from blue to orange on the way: that is how far it is.
  useAir({ heat: 0.08 + (0.84 * at) / (steps.length - 1), spread: 0.5, density: 0.32, blob: [0.9, 0, 0.9, 0.5] })

  // What the band calls them is a good guess.
  useEffect(() => {
    if (draftStore.get().first || !band?.member) return
    const known = getContent(band.band.slug).memberById.get(band.member.slug)
    if (known) setDraft({ first: known.first, last: known.last ?? '' })
  }, [band])

  const before = useRef(at)
  const way = at < before.current ? -1 : 1
  useEffect(() => {
    before.current = at
    window.scrollTo(0, 0)
  }, [at])

  const goTo = (to: Step, replace = false) =>
    setParams(
      (now) => {
        now.set('step', to)
        return now
      },
      { replace },
    )
  const back = () => {
    // The same as the phone's own back, when that is where it goes.
    if ((window.history.state as { idx?: number } | null)?.idx) void navigate(-1)
    else goTo(steps[at - 1] ?? 'name', true)
  }

  const photo = usePicture()
  const [preview, setPreview] = useState<string | null>(null)
  /** On its way while the next questions are answered. */
  const sending = useRef<Promise<string | null> | null>(null)
  const sent = useRef('')
  const send = () => {
    const which = JSON.stringify(photo.cut)
    // Looked at again, and left the way it was.
    if (!photo.picture || (sending.current && sent.current === which)) return
    sent.current = which
    void removePhoto(draft.photo)
    setPreview(previewOf(photo.picture, SQUARE, photo.cut))
    const now = uploadPhoto(photo.picture, SQUARE, photo.cut)
    sending.current = now.then((path) => {
      if (sending.current) setDraft({ photo: path })
      return path
    })
    // Said at the end, when it matters.
    sending.current.catch(() => {})
  }

  // Looked up while they choose a photo, so that both are there when they are asked for.
  const early = at >= steps.indexOf('photo')
  const offers = useMemo(() => forPerson(draft.first.trim(), draft.last.trim(), draft.instruments), [draft.first, draft.last, draft.instruments])
  const standing = useStanding(early ? offers : NONE)
  const address = draft.address ?? offers.find((a) => standing.of(a) !== 'taken') ?? offers[0] ?? ''
  useEffect(() => {
    if (early) allCities().catch(() => {})
  }, [early])

  // Not before the page is gone, or it would begin again for a moment.
  const done = useRef(false)
  useEffect(() => () => void (done.current && forgetDraft()), [])

  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const finish = async () => {
    setBusy(true)
    setProblem('')
    onLeaving(true)
    try {
      let path = draftStore.get().photo
      if (sending.current) {
        try {
          path = await sending.current
        } catch {
          sending.current = null
          setPreview(null)
          throw new Error('Your photo did not arrive. Go on without it, or choose it again. You can always add one later.')
        }
      }
      const { data, error } = await (await supabase()).rpc('create_profile', {
        first_name: draft.first.trim(),
        last_name: draft.last.trim() || undefined,
        instruments: draft.instruments,
        photo: path ?? undefined,
        genres: draft.genres,
        born_on: dateOf(draft.birthday, orderFor()) ?? undefined,
        reasons: draft.reasons,
        visibility: draft.visibility,
        address: address || undefined,
        city: draft.place?.city,
        country: draft.place?.country,
      })
      if (error) throw error
      const to = landingFor({ reasons: draft.reasons, band: band?.band.slug, handle: data, next })
      await reloadAccount()
      done.current = true
      await navigate(to, { replace: true })
    } catch (error) {
      onLeaving(false)
      setProblem(explain(error))
      setBusy(false)
      // Somebody was faster.
      if ((error as { hint?: string } | null)?.hint === 'address') {
        forgetStanding()
        goTo('username')
      }
    }
  }

  const main = instrumentOf(draft.instruments[0] ?? '')
  const name = draft.first.trim()
  const partly = draft.birthday !== '' && (dateOf(draft.birthday, orderFor()) === null || problemWith(draft.birthday, orderFor()) !== '')

  const asked: Record<Step, { title: ReactNode; about?: ReactNode; body: ReactNode; go: string; ready?: boolean; onGo?: () => void }> = {
    name: {
      title: 'What do people call you?',
      about: 'The way it should stand on a poster.',
      body: <NameInput first={draft.first} last={draft.last} />,
      go: READY,
      ready: name !== '',
    },
    instruments: {
      title: <>What do you play, {name}?</>,
      about: 'Everything you would say yes to.',
      body: <InstrumentPicker value={draft.instruments} onChange={(instruments) => setDraft({ instruments })} />,
      go: READY,
      ready: draft.instruments.length > 0,
    },
    main: {
      title: 'Which one is you?',
      about: 'The one you would save from a fire. It stands next to your name.',
      body: <MainPicker value={draft.instruments} onChange={(instruments) => setDraft({ instruments })} />,
      go: READY,
    },
    photo: {
      title: 'Show your face?',
      about: photo.picture ? 'Move it, and pinch to come closer.' : `Or don’t. Then ${main.label.toLowerCase()} it is, and everybody knows what you play.`,
      body: photo.picture ? (
        <div className="flex flex-col items-center gap-2">
          <Cropper picture={photo.picture} shape={SQUARE} cut={photo.cut} onCut={photo.move} className="size-[min(70vw,300px)] rounded-full" />
          <Button variant="quiet" onClick={photo.clear}>
            Another one
          </Button>
        </div>
      ) : (
        <FileDrop
          label="Choose a photo"
          onFile={(file) => {
            sending.current = null
            setPreview(null)
            void photo.open(file)
          }}
          className="group mx-auto flex w-fit flex-col items-center gap-5 !rounded-3xl"
        >
          <PersonPhoto photo={preview ?? draft.photo} instruments={draft.instruments} className="size-[min(56vw,240px)] !bg-card transition-colors duration-150 group-hover:!bg-sunk" />
          <span className="sc-tight flex h-12 items-center rounded-full bg-sunk px-6 text-[15.5px] font-medium transition-colors duration-150 group-hover:bg-lift">Choose a photo</span>
          <Problem>{photo.problem}</Problem>
        </FileDrop>
      ),
      go: photo.picture || preview || draft.photo ? READY : main.id === 'vocals' ? 'Go by the microphone' : `Go by the ${main.label.toLowerCase()}`,
      onGo: send,
    },
    username: {
      title: 'Pick a username.',
      about: 'It is the address of your page. You can change it later.',
      body: <AddressInput label="Username" suggest value={address} onChange={(address) => setDraft({ address })} offers={offers} className="h-16 text-[clamp(20px,5.6vw,28px)]" />,
      go: READY,
      ready: address.length >= SHORTEST && standing.of(address) !== 'taken',
    },
    place: {
      title: 'Where do you play?',
      about: 'Your city is enough. It is all that anybody sees.',
      body: <PlacePicker value={draft.place} onChange={(place) => setDraft({ place })} />,
      go: draft.place ? READY : 'Skip',
    },
    genres: {
      title: 'What gets you going?',
      about: 'As many as you like.',
      body: <GenrePicker value={draft.genres} onChange={(genres) => setDraft({ genres })} instruments={draft.instruments} />,
      go: draft.genres.length ? READY : 'Skip',
    },
    birthday: {
      title: 'When were you born?',
      about: 'Only you can see it. You can leave it out.',
      body: <BirthdayInput autoFocus value={draft.birthday} onChange={(birthday) => setDraft({ birthday })} className="h-16 text-[clamp(28px,8.4vw,44px)] font-medium" />,
      go: draft.birthday ? READY : 'Skip',
      ready: !partly,
    },
    reason: {
      title: 'What brings you here?',
      about: 'We start you off there.',
      body: (
        <div className="flex flex-col gap-2">
          {reasonsFor(isClassical(draft.instruments)).map(({ id, title, about, icon: Icon }) => (
            <ChoiceRow
              key={id}
              on={draft.reasons.includes(id)}
              title={title}
              icon={<Icon size={20} strokeWidth={1.9} />}
              onClick={() => setDraft({ reasons: draft.reasons.includes(id) ? draft.reasons.filter((r) => r !== id) : [...draft.reasons, id] })}
            >
              {about}
            </ChoiceRow>
          ))}
        </div>
      ),
      go: draft.reasons.length ? READY : 'Skip',
    },
    card: {
      title: 'This is you.',
      body: (
        <div className="flex flex-col gap-8">
          <div className="flex items-center gap-5 rounded-2xl bg-card p-5 sm:p-6">
            <PersonPhoto photo={preview ?? draft.photo} instruments={draft.instruments} className="size-[92px] sm:size-[116px]" />
            <div className="min-w-0">
              <div className="sc-tight text-[clamp(24px,6vw,32px)] leading-tight font-medium text-balance">{[name, draft.last.trim()].filter(Boolean).join(' ')}</div>
              <div className="mt-1.5 text-[15px] text-accent">{playsLine(draft.instruments, 4)}</div>
              <div className="mt-1 truncate text-[14px] text-ink-2">{[draft.place && placeLabel(draft.place), address && `/${address}`].filter(Boolean).join(' · ')}</div>
              {draft.genres.length > 0 && <div className="mt-1 text-[14px] text-ink-3">{draft.genres.slice(0, 5).map(genreLabel).join(', ')}</div>}
            </div>
          </div>
          <VisibilityPicker
            value={draft.visibility}
            onChange={(visibility) => setDraft({ visibility })}
            words={{ public: 'Everybody on Soundcheck can find you and see the songs you play.', private: 'Only the people you share a band with.' }}
          />
        </div>
      ),
      go: busy ? 'One moment…' : 'Come in',
      ready: !busy,
      onGo: () => void finish(),
    },
  }
  const now = asked[step]
  const ready = now.ready ?? true
  const go = (event?: FormEvent) => {
    event?.preventDefault()
    if (!ready) return
    setProblem('')
    now.onGo?.()
    const to = steps[at + 1]
    if (to) goTo(to)
  }
  // Without a field to type in, Enter has nothing to submit.
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || (event.target as Element).closest('input[type=text], button, a, label')) return
    event.preventDefault()
    go()
  }

  return (
    <form
      onSubmit={go}
      onKeyDown={onKeyDown}
      className="safe-t mx-auto flex min-h-[var(--sc-seen,100dvh)] max-w-[620px] flex-col px-5"
      style={{ '--sc-way': way } as CSSProperties}
    >
      <div className="flex h-16 shrink-0 items-center gap-4">
        <IconButton aria-label="Back" onClick={back} className={cx('!bg-transparent -ml-2 transition-opacity', at === 0 && 'pointer-events-none opacity-0')} tabIndex={at === 0 ? -1 : 0}>
          <ArrowLeft size={19} strokeWidth={2.1} />
        </IconButton>
        <div role="progressbar" aria-label="Welcome" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={at + 1} className="flex flex-1 justify-center gap-1.5">
          {steps.map((s, i) => (
            <span key={s} className={cx('h-1 rounded-full transition-[width,background-color] duration-300 ease-[var(--ease-smooth)]', i === at ? 'w-6 bg-accent' : i < at ? 'w-2 bg-ink-3' : 'w-2 bg-lift')} />
          ))}
        </div>
        <Link to={band ? bandPath(band.band.slug) : '/'} className="sc-tight -mr-2 rounded-full px-2 py-2 text-[14px] text-ink-3 transition-colors duration-150 hover:text-ink">
          Later
        </Link>
      </div>

      {(step === 'instruments' || step === 'main') && <Gathering id={draft.instruments[0]} />}

      <div key={step} className={cx('sc-step flex-1 pb-8', step === 'instruments' || step === 'main' ? 'pt-2' : 'pt-[clamp(20px,9vh,96px)]')}>
        <h1 className="sc-display m-0 text-[clamp(34px,8.6vw,54px)] text-balance">{now.title}</h1>
        {now.about && <p className="m-0 mt-3 text-[16.5px] leading-snug text-ink-2">{now.about}</p>}
        <div className="mt-8">{now.body}</div>
      </div>

      <div className="safe-b sticky bottom-0 z-10 -mx-5 bg-linear-to-t from-bg from-70% to-transparent px-5 pt-8 pb-4">
        <Problem>{problem}</Problem>
        <Button type="submit" variant={now.go === 'Skip' ? 'soft' : 'solid'} size="lg" disabled={!ready} className="mt-2 !h-14 w-full !text-[17px]">
          {now.go}
          {step !== 'card' && now.go !== 'Skip' && <ArrowRight size={18} strokeWidth={2.25} />}
        </Button>
      </div>
    </form>
  )
}

/** A cloud, until there is something to be. */
function Gathering({ id }: { id: string | undefined }) {
  const figure = useMemo(() => ({ name: id ?? 'cloud', paths: id ? (DRAWINGS[id] ?? []) : [] }), [id])
  return <Figures figure={figure} className="h-[clamp(112px,21vh,190px)] w-full shrink-0" />
}

const BIG = 'sc-tight block w-full bg-transparent py-2 text-[clamp(30px,8.4vw,46px)] font-medium text-ink outline-none placeholder:text-ink-3/50 focus-visible:outline-none'

function NameInput({ first, last }: { first: string; last: string }) {
  const second = useRef<HTMLInputElement>(null)
  return (
    <div className="flex flex-col gap-1">
      <input
        autoFocus
        type="text"
        aria-label="First name"
        placeholder="First name"
        autoComplete="given-name"
        autoCapitalize="words"
        enterKeyHint="next"
        maxLength={100}
        value={first}
        onChange={(e) => setDraft({ first: e.target.value })}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || last || !first.trim()) return
          e.preventDefault()
          second.current?.focus()
        }}
        className={BIG}
      />
      <input
        ref={second}
        type="text"
        aria-label="Last name, if you like"
        placeholder="Last name"
        autoComplete="family-name"
        autoCapitalize="words"
        enterKeyHint="next"
        maxLength={100}
        value={last}
        onChange={(e) => setDraft({ last: e.target.value })}
        className={BIG}
      />
    </div>
  )
}

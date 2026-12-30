import { Check, X } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { Problem } from '@/design/form'
import { Button, cx } from '@/design/primitives'
import { chooseAddress } from '@/features/account/account'
import { explain } from '@/lib/backend'
import { tick } from '@/lib/haptic'
import { forgetStanding, LONGEST, SHORTEST, typeAddress, useStanding, type Standing } from './address'

/**
 * Where the page of a person or a band is. Says with every letter whether it is
 * free, and has something to offer when it is not.
 */
export function AddressInput({
  value,
  onChange,
  offers,
  suggest = false,
  made,
  band,
  label = 'Address',
  className,
}: {
  value: string
  onChange: (address: string) => void
  /** What else it could be. */
  offers: readonly string[]
  /** Offer it before the one that is there turns out to be taken. */
  suggest?: boolean
  /** What it will be if nobody chooses. */
  made?: string
  /** For the page of a band that is there already. */
  band?: string
  label?: string
  className?: string
}) {
  const about = useId()
  const asked = made ? [made, `${made}-2`, `${made}-3`] : []
  const { of, failed } = useStanding([...(value ? [value] : asked), ...offers].slice(0, 10), band)
  const state = value ? of(value) : undefined
  // Until the next letter has its answer, so that nothing jumps in between.
  const last = useRef(state)
  if (state || !value) last.current = state
  const taken = last.current === 'taken'
  const free = taken || suggest ? offers.filter((address) => address !== value && of(address) === 'free').slice(0, 3) : []
  const otherwise = asked.find((address) => of(address) === 'free')

  return (
    <div>
      <span className={cx('flex items-center gap-0.5 rounded-md bg-sunk px-3.5 focus-within:outline-2 focus-within:outline-accent', className ?? 'h-11 text-[16px]')}>
        <span aria-hidden className="text-ink-3">
          /
        </span>
        <input
          type="text"
          aria-label={label}
          aria-describedby={about}
          aria-invalid={state === 'taken'}
          autoCapitalize="none"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="next"
          maxLength={LONGEST}
          placeholder={otherwise ?? made}
          value={value}
          onChange={(e) => onChange(typeAddress(e.target.value))}
          className="sc-tight min-w-0 flex-1 bg-transparent font-medium text-ink outline-none placeholder:text-ink-3/60 focus-visible:outline-none"
        />
        <Mark state={state} waiting={value.length >= SHORTEST && !state && !failed} />
      </span>
      <p id={about} role="status" className="m-0 mt-2 min-h-[21px] truncate text-[14px] text-ink-3">
        <Says value={value} state={state} failed={failed} otherwise={otherwise} made={made} />
      </p>
      {free.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="text-[14px] text-ink-3">{taken ? 'Still free' : 'Or'}</span>
          {free.map((address) => (
            <button
              key={address}
              type="button"
              onClick={() => {
                tick()
                onChange(address)
              }}
              className="sc-tight h-10 rounded-full bg-sunk px-3.5 text-[14.5px] font-medium text-ink-2 transition-[background-color,color,transform] duration-150 hover:bg-lift hover:text-ink active:scale-[0.96]"
            >
              /{address}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function Mark({ state, waiting }: { state: Standing | undefined; waiting: boolean }) {
  if (waiting) return <span aria-hidden className="sc-ghost-of size-2 shrink-0 rounded-full bg-ink-3" />
  if (!state) return null
  const Icon = state === 'taken' ? X : Check
  return (
    <span aria-hidden className={cx('sc-arrive flex size-6 shrink-0 items-center justify-center rounded-full', state === 'taken' ? 'bg-lift text-ink-2' : 'bg-accent-soft text-accent')}>
      <Icon size={14} strokeWidth={2.75} />
    </span>
  )
}

function Says({ value, state, failed, otherwise, made }: { value: string; state: Standing | undefined; failed: boolean; otherwise: string | undefined; made: string | undefined }) {
  const { host } = window.location
  if (!value) return otherwise ? <>Left empty, it will be {host}/{otherwise}</> : made === undefined ? null : <>Left empty, it gets one of its own.</>
  if (value.length < SHORTEST) return <>One more letter.</>
  if (state === 'taken') return <span className="text-accent">/{value} is taken.</span>
  if (state === 'yours') return <>{host}/{value} is yours.</>
  if (state === 'free') return <><span className="text-ink">Free.</span> {host}/{value}</>
  return failed ? <>We cannot look right now. It is checked when you save it.</> : <>{host}/{value}</>
}

/** For a page that is there already. Not saved with every letter, or they would take every beginning of it on the way. */
export function AddressField({ now, offers, band, label }: { now: string; offers: readonly string[]; band?: string; label?: string }) {
  const [typed, setTyped] = useState(now)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const { of } = useStanding([typed], band)
  const other = typed !== now && typed.length >= SHORTEST && !typed.endsWith('-') && of(typed) !== 'taken'

  const take = async () => {
    setBusy(true)
    setProblem('')
    try {
      await chooseAddress(typed, band)
      tick()
    } catch (error) {
      setProblem(explain(error))
    } finally {
      forgetStanding()
      setBusy(false)
    }
  }

  return (
    <div>
      <AddressInput
        value={typed}
        onChange={(address) => {
          setTyped(address)
          setProblem('')
        }}
        offers={typed === now ? [] : offers}
        band={band}
        label={label}
      />
      <Problem>{problem}</Problem>
      {other && (
        <div className="sc-arrive mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button variant="solid" disabled={busy} onClick={() => void take()}>
            {busy ? 'One moment…' : `Change to /${typed}`}
          </Button>
          <span className="text-[13.5px] text-ink-3">Links to /{now} keep working.</span>
        </div>
      )}
    </div>
  )
}

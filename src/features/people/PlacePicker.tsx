import { MapPin, X } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { cx, IconButton } from '@/design/primitives'
import { tick } from '@/lib/haptic'
import { allCities, countryName, findCities, likelyCities, placeLabel, type Listed, type Place } from './places'

const chip = 'sc-tight h-11 rounded-full px-4 text-[15px] font-medium transition-[background-color,color,transform] duration-150 active:scale-[0.96]'

/** Any part of a city finds the city, and that is all that is kept. */
export function PlacePicker({
  value,
  onChange,
  autoFocus,
  label = 'Your city',
  first = null,
}: {
  value: Place | null
  onChange: (place: Place | null) => void
  autoFocus?: boolean
  /** Whose it is. */
  label?: string
  /** The likeliest one of all. */
  first?: Place | null
}) {
  const [typed, setTyped] = useState('')
  const [at, setAt] = useState(0)
  const [cities, setCities] = useState<Awaited<ReturnType<typeof allCities>> | null>(null)
  const [failed, setFailed] = useState(false)
  const id = useId()

  // It is there before the first letter.
  useEffect(() => {
    let gone = false
    allCities().then(
      (all) => !gone && setCities(all),
      () => !gone && setFailed(true),
    )
    return () => {
      gone = true
    }
  }, [failed])

  const found = useMemo(() => (cities && typed.trim() ? findCities(cities, typed) : []), [cities, typed])
  const likely = useMemo(() => {
    const near = cities ? likelyCities(cities) : []
    return first ? [first, ...near.filter((place) => placeLabel(place) !== placeLabel(first))].slice(0, 4) : near
  }, [cities, first])

  /** Somebody who chose it goes on with Enter, and somebody who took it away starts typing. */
  const then = useRef(false)
  const focus = (element: HTMLElement | null) => {
    if (element && then.current) element.focus({ preventScroll: true })
    if (element) then.current = false
  }
  const pick = (place: Listed) => {
    tick()
    then.current = true
    setTyped('')
    setAt(0)
    onChange({ city: place.city, country: place.country })
  }
  const onKeyDown = (event: KeyboardEvent) => {
    // Half a city is not an answer yet, and Enter would go on without it.
    if (event.key === 'Enter' && typed.trim() && !found.length) return event.preventDefault()
    if (!found.length) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') setAt((at + (event.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length)
    else if (event.key === 'Enter') pick(found[at] ?? found[0]!)
    else if (event.key === 'Escape') setTyped('')
    else return
    event.preventDefault()
  }

  if (value) {
    return (
      <span ref={focus} tabIndex={-1} className="sc-arrive inline-flex h-12 max-w-full items-center gap-2 rounded-full bg-accent-soft pr-1.5 pl-4 text-accent outline-none focus-visible:outline-none">
        <MapPin aria-hidden size={17} strokeWidth={2.1} className="shrink-0" />
        <span className="sc-tight truncate text-[17px] font-medium">{placeLabel(value)}</span>
        <IconButton size="sm" aria-label="Take the city away"
          className="!bg-transparent !text-accent"
          onClick={() => {
            then.current = true
            onChange(null)
          }}
        >
          <X size={15} strokeWidth={2.25} />
        </IconButton>
      </span>
    )
  }
  return (
    <div>
      <label className="flex h-12 items-center gap-2.5 rounded-full bg-card px-4 text-ink-3 transition-colors duration-150 focus-within:bg-sunk">
        <MapPin aria-hidden size={17} strokeWidth={2.1} className="shrink-0" />
        <input
          ref={focus}
          type="text"
          role="combobox"
          aria-label={label}
          aria-expanded={found.length > 0}
          aria-controls={id}
          aria-activedescendant={found.length ? `${id}-${at}` : undefined}
          autoFocus={autoFocus}
          placeholder={label}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          value={typed}
          onFocus={() => setFailed(false)}
          onChange={(e) => {
            setTyped(e.target.value)
            setAt(0)
          }}
          onKeyDown={onKeyDown}
          className="min-w-0 flex-1 bg-transparent text-[16px] text-ink outline-none placeholder:text-ink-3 focus-visible:outline-none"
        />
      </label>
      {found.length > 0 ? (
        <ul id={id} role="listbox" aria-label="Cities" className="sc-arrive m-0 mt-2 list-none rounded-lg bg-card p-1.5">
          {found.map((place, i) => (
            <li
              key={`${placeLabel(place)}${place.region ?? ''}${i}`}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === at}
              onPointerEnter={() => setAt(i)}
              onClick={() => pick(place)}
              className={cx('flex min-h-[52px] cursor-pointer flex-col justify-center rounded-md px-3.5 py-1.5 transition-colors duration-100', i === at && 'bg-sunk')}
            >
              <span className="sc-tight truncate text-[16px] leading-snug font-medium">{placeLabel(place)}</span>
              <span className="truncate text-[13.5px] text-ink-3">{[place.as, place.region, countryName(place.country)].filter(Boolean).join(', ')}</span>
            </li>
          ))}
        </ul>
      ) : typed.trim() ? (
        <p role="status" className="m-0 mt-3 px-1 text-[14.5px] text-ink-3">
          {failed ? 'No connection. You can add it later.' : cities ? 'Not in our list. Try the nearest larger one.' : 'One moment…'}
        </p>
      ) : (
        likely.length > 0 && (
          <div className="sc-appear mt-4 flex flex-wrap gap-2">
            {likely.map((place) => (
              <button key={placeLabel(place)} type="button" onClick={() => pick(place)} className={cx(chip, 'bg-card text-ink-2 hover:bg-sunk hover:text-ink')}>
                {placeLabel(place)}
              </button>
            ))}
          </div>
        )
      )}
    </div>
  )
}

import { Check, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { cx } from '@/design/primitives'
import { plain } from '@/features/music/stanzas'
import { tick } from '@/lib/haptic'
import { genresFor } from './genres'
import { InstrumentIcon } from './InstrumentIcon'
import { GROUPS, INSTRUMENTS, instrumentOf, type Group, type Instrument } from './instruments'

/** Shared by the welcome and the settings, so that they are learned once. */

const press = 'transition-[background-color,color,transform,box-shadow] duration-150 ease-out active:scale-[0.96]'

function Tile({ instrument, place, onClick }: { instrument: Instrument; /** -1: not chosen. 0: the main one. */ place: number; onClick: () => void }) {
  const on = place >= 0
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => {
        tick()
        onClick()
      }}
      className={cx(
        'relative flex aspect-square flex-col items-center justify-center gap-2 rounded-lg px-1 text-center',
        press,
        on ? 'bg-accent-soft text-accent shadow-[inset_0_0_0_1.5px_var(--sc-accent)]' : 'bg-card text-ink-2 hover:bg-sunk hover:text-ink',
      )}
    >
      <InstrumentIcon id={instrument.id} size={34} weight={1.4} />
      <span className="sc-tight text-[13px] leading-tight font-medium">{instrument.label}</span>
      {place === 0 && <span className="absolute top-1.5 left-2.5 font-mono text-[10.5px]">main</span>}
    </button>
  )
}

const ORDER = Object.keys(GROUPS) as Group[]

export function InstrumentPicker({ value, onChange }: { value: readonly string[]; onChange: (instruments: string[]) => void }) {
  const [typed, setTyped] = useState('')
  const [all, setAll] = useState(() => value.some((id) => instrumentOf(id).group !== 'band'))
  const looked = plain(typed)
  const found = looked ? INSTRUMENTS.filter((i) => plain(`${i.label} ${i.player} ${i.also ?? ''}`).split(' ').some((word) => word.startsWith(looked)) || plain(i.label).startsWith(looked)) : null

  const flip = (id: string) => onChange(value.includes(id) ? value.filter((other) => other !== id) : [...value, id].slice(0, 12))
  const grid = (list: readonly Instrument[]) => (
    <div className="grid grid-cols-3 gap-2 min-[400px]:grid-cols-4 sm:grid-cols-5">
      {list.map((instrument) => (
        <Tile key={instrument.id} instrument={instrument} place={value.indexOf(instrument.id)} onClick={() => flip(instrument.id)} />
      ))}
    </div>
  )

  return (
    <div className="flex flex-col gap-5">
      <label className="flex h-11 items-center gap-2.5 rounded-full bg-card px-4 text-ink-3 focus-within:bg-sunk">
        <Search aria-hidden size={16} strokeWidth={2.25} />
        <input
          type="text"
          aria-label="Look for an instrument"
          placeholder="Oboe, saz, turntables…"
          autoComplete="off"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          className="min-w-0 flex-1 bg-transparent text-[16px] text-ink outline-none placeholder:text-ink-3 focus-visible:outline-none"
        />
      </label>
      {found ? (
        found.length ? grid(found) : <p className="m-0 py-6 text-center text-[15px] text-ink-3">Not in the list yet. Pick the closest one.</p>
      ) : (
        ORDER.filter((group) => all || group === 'band').map((group) => (
          <div key={group}>
            {all && <div className="sc-label mb-2">{GROUPS[group]}</div>}
            {grid(INSTRUMENTS.filter((i) => i.group === group))}
          </div>
        ))
      )}
      {!all && !found && (
        <button type="button" onClick={() => setAll(true)} className={cx('sc-tight h-12 rounded-full bg-card text-[15px] font-medium text-ink-2 hover:bg-sunk hover:text-ink', press)}>
          Strings, winds, brass and more
        </button>
      )}
    </div>
  )
}

/** Which of them is the picture of somebody without a photo. */
export function MainPicker({ value, onChange }: { value: readonly string[]; onChange: (instruments: string[]) => void }) {
  // They stay where they are. Only the mark moves.
  const [order] = useState(() => [...value])
  const shown = [...order.filter((id) => value.includes(id)), ...value.filter((id) => !order.includes(id))]
  return (
    <div role="radiogroup" aria-label="Main instrument" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {shown.map((id) => {
        const on = value[0] === id
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => {
              tick()
              onChange([id, ...value.filter((other) => other !== id)])
            }}
            className={cx(
              'flex items-center gap-3 rounded-lg px-4 py-4 text-left',
              press,
              on ? 'bg-accent-soft text-accent shadow-[inset_0_0_0_1.5px_var(--sc-accent)]' : 'bg-card text-ink-2 hover:bg-sunk hover:text-ink',
            )}
          >
            <InstrumentIcon id={id} size={30} weight={1.4} />
            <span className="sc-tight text-[16px] font-medium">{instrumentOf(id).label}</span>
          </button>
        )
      })}
    </div>
  )
}

export function GenrePicker({ value, onChange, instruments }: { value: readonly string[]; onChange: (genres: string[]) => void; instruments: readonly string[] }) {
  const genres = useMemo(() => genresFor(instruments), [instruments])
  return (
    <div className="flex flex-wrap gap-2">
      {genres.map(({ id, label }) => {
        const on = value.includes(id)
        return (
          <button
            key={id}
            type="button"
            aria-pressed={on}
            onClick={() => {
              tick()
              onChange(on ? value.filter((other) => other !== id) : [...value, id].slice(0, 20))
            }}
            className={cx('sc-tight h-11 rounded-full px-4 text-[15px] font-medium', press, on ? 'bg-accent text-on-accent' : 'bg-card text-ink-2 hover:bg-sunk hover:text-ink')}
          >
            {label}
          </button>
        )
      })}
    </div>
  )
}

/** A choice with a sentence next to it. */
export function ChoiceRow({ on, title, children, icon, onClick, role = 'checkbox' }: { on: boolean; title: string; children?: string; icon?: React.ReactNode; onClick: () => void; role?: 'checkbox' | 'radio' }) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={on}
      onClick={() => {
        tick()
        onClick()
      }}
      className={cx('flex w-full items-center gap-4 rounded-lg px-4 py-3.5 text-left', press, on ? 'bg-accent-soft' : 'bg-card hover:bg-sunk')}
    >
      {icon && <span className={cx('flex w-6 justify-center transition-colors duration-150', on ? 'text-accent' : 'text-ink-3')}>{icon}</span>}
      <span className="min-w-0 flex-1">
        <span className="sc-tight block text-[16.5px] font-medium">{title}</span>
        {children && <span className="mt-0.5 block text-[14px] leading-snug text-ink-2">{children}</span>}
      </span>
      <span
        aria-hidden
        className={cx('flex size-6 shrink-0 items-center justify-center rounded-full transition-colors duration-150', on ? 'bg-accent text-on-accent' : 'bg-sunk text-transparent')}
      >
        <Check size={14} strokeWidth={3} />
      </span>
    </button>
  )
}

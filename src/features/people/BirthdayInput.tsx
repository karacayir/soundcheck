import { useMemo } from 'react'
import { cx } from '@/design/primitives'
import { ageOn, dateOf, orderFor, problemWith, typeDate, type Part } from './birthday'

const GHOST: Record<Part, string> = { day: 'DD', month: 'MM', year: 'YYYY' }

export function BirthdayInput({ value, onChange, autoFocus, className }: { value: string; onChange: (shown: string) => void; autoFocus?: boolean; className?: string }) {
  const order = useMemo(() => orderFor(), [])
  const ghost = order.map((part) => GHOST[part]).join(' / ')
  const problem = problemWith(value, order)
  const born = problem ? null : dateOf(value, order)

  return (
    <div>
      <label className="relative block">
        <span className="sr-only">Date of birth, {order.join(', ')}</span>
        {/* What is still missing shows through behind what is there. */}
        <span aria-hidden className={cx('sc-num pointer-events-none absolute inset-0 flex items-center whitespace-pre text-ink-3/60', className)}>
          <span className="invisible">{value}</span>
          {ghost.slice(value.length)}
        </span>
        <input
          autoFocus={autoFocus}
          type="text"
          inputMode="numeric"
          autoComplete="bday"
          enterKeyHint="next"
          aria-invalid={Boolean(problem)}
          value={value}
          onChange={(e) => onChange(typeDate(e.target.value, value, order))}
          onSelect={(e) => {
            const end = e.currentTarget.value.length
            if (e.currentTarget.selectionStart !== end || e.currentTarget.selectionEnd !== end) e.currentTarget.setSelectionRange(end, end)
          }}
          className={cx('sc-num relative w-full bg-transparent outline-none focus-visible:outline-none', className)}
        />
      </label>
      {/* Spelled out, so that nobody has to wonder which one was the month. */}
      <p role={problem ? 'alert' : undefined} className={cx('m-0 mt-2 min-h-6 text-[15px]', problem ? 'text-accent' : 'text-ink-2')}>
        {problem ||
          (born && `${new Date(`${born}T12:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}. You are ${ageOn(born)}.`)}
      </p>
    </div>
  )
}

import { useState } from 'react'
import { cx } from '@/design/primitives'

export const CODE_LENGTH = 6

/**
 * One box per digit, drawn over a single real input. With one input, pasting,
 * the keyboard's "from Messages" suggestion, deleting and screen readers all
 * work by themselves; six separate inputs would have to imitate each of them.
 */
export function CodeInput({
  label,
  value,
  onChange,
  disabled,
  wrong,
}: {
  label: string
  value: string
  onChange: (digits: string) => void
  disabled?: boolean
  wrong?: boolean
}) {
  const [focused, setFocused] = useState(false)
  const active = Math.min(value.length, CODE_LENGTH - 1)

  return (
    <label className="block w-full">
      <span className="sc-label mb-2 block">{label}</span>
      <span className="relative block">
        <span aria-hidden className="grid grid-cols-6 gap-2">
          {Array.from({ length: CODE_LENGTH }, (_, i) => (
            <span
              key={i}
              data-box
              className={cx(
                'sc-num flex h-14 items-center justify-center rounded-md bg-sunk text-[24px] font-semibold',
                'ring-2 transition-shadow duration-150',
                wrong ? 'ring-red' : focused && i === active ? 'ring-accent' : 'ring-transparent',
                disabled && 'opacity-40',
              )}
            >
              {value[i] ??
                (focused && i === active && !disabled && (
                  <span className="h-6 w-0.5 animate-pulse rounded-full bg-accent" />
                ))}
            </span>
          ))}
        </span>
        <input
          autoFocus
          required
          type="text"
          name="one-time-code"
          inputMode="numeric"
          autoComplete="one-time-code"
          value={value}
          readOnly={disabled}
          aria-invalid={wrong}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, CODE_LENGTH))}
          // Typing always continues at the end, wherever the tap landed.
          onSelect={(e) => {
            const end = e.currentTarget.value.length
            if (e.currentTarget.selectionStart !== end || e.currentTarget.selectionEnd !== end) {
              e.currentTarget.setSelectionRange(end, end)
            }
          }}
          className="absolute inset-0 size-full bg-transparent text-[16px] text-transparent caret-transparent outline-none selection:bg-transparent"
        />
      </span>
    </label>
  )
}

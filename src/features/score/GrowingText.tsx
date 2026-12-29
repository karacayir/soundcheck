import { useEffect, useRef, type CSSProperties } from 'react'
import { cx } from '@/design/primitives'

/**
 * Text that is edited where it stands, in the type it is read in. It is as tall
 * as what is in it: an invisible copy of the text holds the space.
 */
export function GrowingText({
  value,
  onChange,
  onDone,
  autoFocus,
  oneLine = false,
  className,
  style,
  ...rest
}: {
  value: string
  onChange: (value: string) => void
  /** Enter in a text of one line, or leaving it. */
  onDone?: () => void
  /** Puts the cursor at the end of this line, from 0. */
  autoFocus?: number
  oneLine?: boolean
  className?: string
  style?: CSSProperties
  placeholder?: string
  maxLength?: number
  'aria-label': string
}) {
  const ref = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const el = ref.current
    if (autoFocus === undefined || !el) return
    // Only lines that are sung count, like everywhere else.
    let [end, sung] = [0, -1]
    for (const line of el.value.split('\n')) {
      if (line.trim()) sung += 1
      end += line.length + 1
      if (sung === autoFocus) break
    }
    el.focus({ preventScroll: true })
    el.setSelectionRange(Math.max(0, end - 1), Math.max(0, end - 1))
  }, [autoFocus])

  const shared = 'col-start-1 row-start-1 w-full min-w-0 whitespace-pre-wrap break-words [font:inherit] [letter-spacing:inherit] [line-height:inherit]'
  return (
    <div className={cx('grid', className)} style={style}>
      <div aria-hidden className={cx(shared, 'invisible')}>
        {(value || rest.placeholder || '') + '\u200b'}
      </div>
      <textarea
        ref={ref}
        rows={1}
        value={value}
        spellCheck={false}
        onChange={(e) => onChange(oneLine ? e.target.value.replace(/\n/g, ' ') : e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' || (oneLine && e.key === 'Enter')) e.currentTarget.blur()
        }}
        onBlur={onDone}
        className={cx(shared, 'm-0 resize-none overflow-hidden bg-transparent p-0 text-inherit outline-none placeholder:text-ink-3/70')}
        {...rest}
      />
    </div>
  )
}

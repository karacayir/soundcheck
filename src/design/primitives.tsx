import { X } from 'lucide-react'
import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ComponentProps, type PointerEvent, type ReactNode } from 'react'

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ')
}

/* ------------------------------------------------------------------ text -- */

export function Label({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('sc-label', className)}>{children}</div>
}

export function Num({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cx('sc-num', className)}>{children}</span>
}

/** Small mono tag. */
export function Chip({
  children,
  tone = 'default',
  className,
}: {
  children: ReactNode
  tone?: 'default' | 'accent' | 'solid' | 'signal'
  className?: string
}) {
  const tones = {
    default: 'bg-sunk text-ink-2',
    accent: 'bg-accent-soft text-accent',
    solid: 'bg-accent text-on-accent',
    signal: 'bg-signal/12 text-signal',
  } as const
  return (
    <span
      className={cx(
        'inline-flex h-[22px] items-center gap-1 rounded-full px-2 font-mono text-[11.5px] font-medium',
        'tracking-[-0.02em]',
        'whitespace-nowrap',
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  )
}

/** Section heading. Title, optional supporting line, optional action. */
export function SectionHead({
  title,
  children,
  action,
  className,
}: {
  title: ReactNode
  children?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={cx('mb-4 flex items-end justify-between gap-4', className)}>
      <div className="min-w-0">
        <h2 className="m-0 text-[clamp(24px,4vw,30px)] leading-tight">{title}</h2>
        {children && <p className="m-0 mt-1 text-[14px] leading-snug text-ink-2">{children}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  )
}

/** A row of figures, straight on the page. */
export function Stats({ items }: { items: Array<{ label: string; value: ReactNode }> }) {
  return (
    <div
      className="flex flex-wrap gap-x-10 gap-y-4"
    >
      {items.map((item) => (
        <div key={item.label} >
          <div className="sc-label">{item.label}</div>
          <div className="sc-num mt-1 text-[22px] leading-tight font-medium">{item.value}</div>
        </div>
      ))}
    </div>
  )
}

/* --------------------------------------------------------------- buttons -- */

type ButtonProps = ComponentProps<'button'> & {
  variant?: 'solid' | 'soft' | 'quiet'
  size?: 'sm' | 'md' | 'lg'
  active?: boolean
}

export function Button({
  variant = 'soft',
  size = 'md',
  active = false,
  className,
  ...rest
}: ButtonProps) {
  const sizes = {
    sm: 'h-8 px-3 text-[13px] gap-1.5',
    md: 'h-10 px-4 text-[14px] gap-2',
    lg: 'h-12 px-5 text-[15px] gap-2',
  } as const

  const variants = {
    solid: 'bg-accent text-on-accent hover:bg-accent-hover',
    soft: active
      ? 'bg-accent-soft text-accent'
      : 'bg-sunk text-ink hover:bg-lift',
    quiet: active ? 'bg-sunk text-ink' : 'text-ink-2 hover:bg-sunk hover:text-ink',
  } as const

  return (
    <button
      type="button"
      className={cx(
        'sc-tight inline-flex shrink-0 items-center justify-center rounded-full font-medium',
        'transition-[background-color,color,transform,opacity] duration-150 ease-out active:scale-[0.97]',
        'disabled:pointer-events-none disabled:opacity-40',
        sizes[size],
        variants[variant],
        className,
      )}
      {...rest}
    />
  )
}

export function IconButton({
  className,
  active,
  size = 'md',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean; size?: 'sm' | 'md' }) {
  return (
    <button
      type="button"
      className={cx(
        'inline-flex shrink-0 items-center justify-center rounded-full',
        'transition-[background-color,color,transform,opacity] duration-150 ease-out active:scale-90',
        'disabled:pointer-events-none disabled:opacity-30',
        size === 'sm' ? 'size-8' : 'size-10',
        active
          ? 'bg-accent text-on-accent'
          : 'bg-sunk text-ink-2 hover:bg-lift hover:text-ink',
        className,
      )}
      {...rest}
    />
  )
}

/** Segmented control. One thumb, which slides to wherever you tap. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  className,
}: {
  options: Array<{ value: T; label: ReactNode }>
  value: T
  onChange: (value: T) => void
  className?: string
}) {
  const at = options.findIndex((option) => option.value === value)
  return (
    <div role="tablist" className={cx('relative flex rounded-full bg-sunk p-1', className)}>
      <span
        aria-hidden
        className="absolute inset-y-1 left-1 rounded-full bg-ink transition-transform duration-260 ease-[var(--ease-smooth)]"
        style={{
          width: `calc((100% - 0.5rem) / ${options.length})`,
          transform: `translateX(${Math.max(0, at) * 100}%)`,
        }}
      />
      {options.map((option) => {
        const selected = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(option.value)}
            className={cx(
              'relative flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full text-[14px]',
              'sc-tight font-medium transition-colors duration-300 ease-[var(--ease-smooth)]',
              selected
                ? 'text-bg'
                : 'text-ink-3 hover:text-ink',
            )}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

/* ---------------------------------------------------------------- blocks -- */

/** Accent aside, for cues and anything the band must not miss. */
export function Callout({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-lg bg-accent-soft px-5 py-3.5 text-[15px] leading-snug font-medium text-accent">
      {children}
    </div>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="sc-card px-6 py-12 text-center">
      <div className="mx-auto max-w-[34ch] text-[14.5px] leading-relaxed text-ink-3">
        {children}
      </div>
    </div>
  )
}

export function Stepper({
  value,
  onDecrease,
  onIncrease,
  onReset,
  onValue,
  valueLabel,
  canDecrease = true,
  canIncrease = true,
  decreaseLabel,
  increaseLabel,
  highlight = false,
  trailing,
}: {
  value: ReactNode
  onDecrease: () => void
  onIncrease: () => void
  onReset?: () => void
  /** For a value that can also be picked from more than one step away. */
  onValue?: () => void
  valueLabel?: string
  canDecrease?: boolean
  canIncrease?: boolean
  decreaseLabel: string
  increaseLabel: string
  highlight?: boolean
  trailing?: ReactNode
}) {
  const arrow =
    'flex w-8 items-center justify-center text-[17px] text-ink-3 transition-colors ' +
    'hover:text-ink disabled:opacity-25 disabled:hover:text-ink-3'

  return (
    <div
      className={cx(
        'inline-flex h-10 items-stretch overflow-hidden rounded-full transition-colors',
        highlight ? 'bg-accent-soft' : 'bg-sunk',
      )}
    >
      <button type="button" aria-label={decreaseLabel} disabled={!canDecrease} onClick={onDecrease} className={arrow}>
        −
      </button>
      <button
        type="button"
        onClick={onValue ?? onReset}
        disabled={!onReset && !onValue}
        aria-label={valueLabel}
        title={valueLabel ?? (onReset ? 'Reset' : undefined)}
        className={cx(
          'sc-num flex min-w-11 items-center justify-center px-1 text-[16px] font-semibold',
          highlight ? 'text-accent' : 'text-ink',
          onReset || onValue ? 'hover:opacity-70' : 'cursor-default',
        )}
      >
        {value}
      </button>
      <button type="button" aria-label={increaseLabel} disabled={!canIncrease} onClick={onIncrease} className={arrow}>
        +
      </button>
      {trailing}
    </div>
  )
}

/** How far down it has to be pulled to close, and how fast is a flick. */
const PULLED = 96
const FLICK = 0.5

/**
 * A panel: from below on a phone, where it can be pulled down again, and in the
 * middle of a wide screen. A native dialog, so it takes the focus, gives it
 * back, and closes on Escape by itself.
 */
export function Sheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  // It still shows what was in it while it closes.
  const [shown, setShown] = useState(open)
  if (open && !shown) setShown(true)
  const last = useRef(children)
  if (open) last.current = children

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (open || !dialog.open) return
    dialog.close()
    const timer = setTimeout(() => setShown(false), 280)
    return () => clearTimeout(timer)
  }, [open, shown])

  const pull = useRef({ from: 0, at: 0, y: 0 })
  const onDown = (event: PointerEvent) => {
    if (event.pointerType === 'mouse' || (event.target as Element).closest('button')) return
    event.currentTarget.setPointerCapture(event.pointerId)
    pull.current = { from: event.clientY, at: event.timeStamp, y: 0 }
    ref.current?.setAttribute('data-pulled', '')
  }
  const onMove = (event: PointerEvent) => {
    if (!ref.current?.hasAttribute('data-pulled')) return
    pull.current.y = Math.max(0, event.clientY - pull.current.from)
    ref.current.style.setProperty('--sc-pull', `${pull.current.y}px`)
  }
  const onUp = (event: PointerEvent) => {
    const dialog = ref.current
    if (!dialog?.hasAttribute('data-pulled')) return
    dialog.removeAttribute('data-pulled')
    dialog.style.removeProperty('--sc-pull')
    const { y, at } = pull.current
    if (y > PULLED || (y > 16 && y / (event.timeStamp - at) > FLICK)) onClose()
  }

  if (!open && !shown) return null

  return (
    <dialog
      ref={ref}
      aria-label={title}
      className="sc-sheet"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      // Everything inside is in the div, so a click on the dialog itself is one next to it.
      onPointerDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <div className="safe-b flex max-h-[88dvh] flex-col">
        <div
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          className="relative flex shrink-0 touch-none items-center justify-between px-5 pt-6 pb-3 sm:touch-auto sm:pt-5"
        >
          <span aria-hidden className="absolute top-2 left-1/2 h-1 w-9 -translate-x-1/2 rounded-full bg-lift sm:hidden" />
          <h2 className="m-0 text-[22px]">{title}</h2>
          <IconButton size="sm" onClick={onClose} aria-label="Close">
            <X size={15} strokeWidth={2.25} />
          </IconButton>
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-5 pb-6">{open ? children : last.current}</div>
      </div>
    </dialog>
  )
}

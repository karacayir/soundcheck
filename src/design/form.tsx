import { ChevronDown } from 'lucide-react'
import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react'
import { cx } from './primitives'

const FIELD =
  'w-full rounded-md bg-sunk px-3.5 text-[16px] text-ink placeholder:text-ink-3 ' +
  'transition-colors disabled:opacity-40'

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string
  hint?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <label className={cx('block', className)}>
      <span className="sc-label mb-1.5 block">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-[13px] text-ink-3">{hint}</span>}
    </label>
  )
}

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cx(FIELD, 'h-11', className)} {...rest} />
}

export function TextArea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cx(FIELD, 'py-3 leading-relaxed', className)} {...rest} />
}

export function Select({ className, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cx(FIELD, 'h-11 appearance-none', className)} {...rest} />
}

/** A choice among the other figures of a song, in the shape of a `Stepper`. */
export function PillSelect({
  highlight = false,
  children,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement> & { highlight?: boolean }) {
  return (
    <span className="relative inline-flex">
      <select
        className={cx(
          'sc-tight h-10 cursor-pointer appearance-none rounded-full pr-9 pl-4 text-[15px] font-semibold transition-colors',
          highlight ? 'bg-accent-soft text-accent' : 'bg-sunk text-ink',
        )}
        {...rest}
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden
        size={14}
        strokeWidth={2.25}
        className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-ink-3"
      />
    </span>
  )
}

export function Problem({ children }: { children: ReactNode }) {
  if (!children) return null
  return (
    <p role="alert" className="m-0 text-[14px] font-medium text-accent">
      {children}
    </p>
  )
}

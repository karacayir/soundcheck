import type { CSSProperties, ReactNode } from 'react'
import { cx } from '@/design/primitives'
import { useSeen } from './scroll'

/** Comes up a little as it is scrolled to. Once: whoever scrolls back finds it where it was. `after` is its place in line. */
export function Arrive({ children, after = 0, className }: { children: ReactNode; after?: number; className?: string }) {
  const [ref, seen] = useSeen<HTMLDivElement>('0px 0px -12% 0px', true)
  return (
    <div ref={ref} data-here={seen || undefined} style={{ '--after': after } as CSSProperties} className={cx('sc-come', className)}>
      {children}
    </div>
  )
}

/** When it is in the week of the band, what happens, and what that looks like with the app. */
export function Telling({ when, title, children, className }: { when: string; title: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <Arrive className={className}>
      <p className="sc-num m-0 mb-4 text-[14px] font-medium text-ink-3 sm:text-[15px]">{when}</p>
      <h2 className="sc-display m-0 max-w-[15ch] text-balance text-[clamp(42px,8.2vw,88px)]">{title}</h2>
      {children && <p className="m-0 mt-5 max-w-[50ch] text-[17px] leading-relaxed text-pretty text-ink-2 sm:mt-6 sm:text-[19px]">{children}</p>}
    </Arrive>
  )
}

/** A few things that are true as well, in a line each. */
export function Facts({ items, className }: { items: Array<{ title: string; body: string }>; className?: string }) {
  return (
    <ul className={cx('m-0 grid list-none gap-x-10 gap-y-7 p-0 sm:grid-cols-3', className)}>
      {items.map(({ title, body }, i) => (
        <li key={title}>
          <Arrive after={i} className="sc-rule bg-top pt-5">
            <h3 className="m-0 text-[18px] leading-snug">{title}</h3>
            <p className="m-0 mt-1.5 text-[15px] leading-relaxed text-pretty text-ink-2">{body}</p>
          </Arrive>
        </li>
      ))}
    </ul>
  )
}

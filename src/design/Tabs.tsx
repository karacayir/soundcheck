import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { cx } from './primitives'

/** Parts of one page. The line underneath slides to whichever is open. */
export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  className,
}: {
  tabs: ReadonlyArray<{ value: T; label: string; count?: number | undefined }>
  value: T
  onChange: (value: T) => void
  className?: string
}) {
  const list = useRef<HTMLDivElement>(null)
  const [line, setLine] = useState<{ left: number; width: number } | null>(null)

  useLayoutEffect(() => {
    const root = list.current!
    const measure = () => {
      const tab = root.querySelector<HTMLElement>('[aria-selected=true]')
      if (tab) setLine({ left: tab.offsetLeft, width: tab.offsetWidth })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(root)
    // The names are wider once the font is there.
    void document.fonts?.ready.then(measure)
    return () => observer.disconnect()
  }, [value, tabs.length])

  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
    if (!step) return
    event.preventDefault()
    const to = (tabs.findIndex((tab) => tab.value === value) + step + tabs.length) % tabs.length
    onChange(tabs[to]!.value)
    list.current!.querySelectorAll<HTMLElement>('[role=tab]')[to]!.focus()
  }

  return (
    <div className={cx('sc-rule bg-bottom', className)}>
      <div ref={list} role="tablist" onKeyDown={onKeyDown} className="sc-scroll-x relative -mx-2 flex overflow-x-auto">
        {tabs.map((tab) => {
          const on = tab.value === value
          return (
            <button
              key={tab.value}
              type="button"
              role="tab"
              id={`tab-${tab.value}`}
              aria-selected={on}
              aria-controls="tab"
              tabIndex={on ? 0 : -1}
              onClick={() => onChange(tab.value)}
              className={cx(
                'sc-tight flex h-12 shrink-0 items-center gap-1.5 px-2.5 text-[16px] font-medium transition-colors duration-150 min-[400px]:px-3',
                on ? 'text-ink' : 'text-ink-3 hover:text-ink-2',
              )}
            >
              {tab.label}
              {tab.count ? <span className={cx('sc-num text-[12px]', on ? 'text-accent' : 'text-ink-3')}>{tab.count}</span> : null}
            </button>
          )
        })}
        {line && (
          <span
            aria-hidden
            style={{ transform: `translateX(${line.left + 10}px)`, width: Math.max(0, line.width - 20) }}
            className="absolute bottom-0 left-0 h-[2px] rounded-full bg-accent transition-[transform,width] duration-260 ease-[var(--ease-smooth)]"
          />
        )}
      </div>
    </div>
  )
}

export function TabPanel({ value, children }: { value: string; children: ReactNode }) {
  return (
    <div key={value} id="tab" role="tabpanel" aria-labelledby={`tab-${value}`} className="sc-appear pt-6">
      {children}
    </div>
  )
}

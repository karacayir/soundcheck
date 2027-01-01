import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { cx } from '../primitives'
import { riverSamples, type Stretch } from './heat'
import { useDust } from './useDust'

/**
 * A set as a current of dust: coloured by tempo, wider where it is faster,
 * and gone where the band is off stage. Runs down the edge of the setlist, or
 * along the bottom of a card. An edge, and never a background: words go on it
 * nowhere.
 */
export function River({
  stretches,
  length,
  vertical = false,
  middle = 0.5,
  density = 0.95,
  className,
}: {
  stretches: Stretch[]
  length: number
  vertical?: boolean
  /** Where the current runs across the canvas: 0 hugs the edge, 0.5 is centred. */
  middle?: number | { phone: number; wide: number }
  density?: number
  className?: string
}) {
  const river = useMemo(() => riverSamples(stretches, length), [stretches, length])
  const ref = useDust('river', () => ({
    uniforms: {
      uVertical: vertical ? 1 : 0,
      uDensity: density,
      uMiddle:
        typeof middle === 'number' ? middle : innerWidth < 640 ? middle.phone : middle.wide,
    },
    river,
  }))
  return <canvas ref={ref} aria-hidden className={cx('sc-dust', className)} />
}

/** A river next to a list: each row, direct children with `data-row`, is as long as it turned out, since long titles wrap. */
export function useRows(rows: ReadonlyArray<Pick<Stretch, 'heat' | 'presence'>>): { ref: RefObject<HTMLDivElement | null>; stretches: Stretch[]; length: number } {
  const ref = useRef<HTMLDivElement>(null)
  const [river, setRiver] = useState<{ stretches: Stretch[]; length: number }>({ stretches: [], length: 1 })

  useLayoutEffect(() => {
    const list = ref.current
    if (!list) return
    const measure = () => {
      const boxes = [...list.querySelectorAll<HTMLElement>(':scope > [data-row]')]
      setRiver({
        length: list.offsetHeight,
        stretches: boxes.flatMap((box, i) => (rows[i] ? [{ ...rows[i], from: box.offsetTop, to: box.offsetTop + box.offsetHeight }] : [])),
      })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(list)
    return () => observer.disconnect()
  }, [rows])

  return { ref, ...river }
}

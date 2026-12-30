import { useMemo } from 'react'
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

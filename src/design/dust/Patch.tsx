import { useRef } from 'react'
import { useMedia } from '@/lib/useMedia'
import { cx } from '../primitives'
import { beating, IN_HAND, quietIn, sounding, WIDE, type Blob } from './Atmosphere'
import { reducedMotion, scrolling } from './clock'
import { useDust } from './useDust'

/** The words around it hardly ever move. So often it looks where they are, and never while the page is scrolled. */
const LOOKS_MS = 900
/** On a tablet there is room beside the words. It stays at the edge there, as on any large screen, and takes up no more of it. */
const atTheEdge = ([x, y, rx, ry]: Blob): Blob => [x > 0.5 ? 1.04 : -0.04, y, rx * 0.42, ry]

/**
 * A breath of dust for a screen that is held in a hand, in the place of the one
 * cloud that goes along everywhere else. A small screen is full of words, and a
 * cloud that stands still behind them is under every one of them for a moment,
 * and has to be drawn again for every step of a scroll. This one belongs to a
 * place on the page and goes away with it, which costs nothing at all.
 *
 * It goes into something that is `relative`, and is as wide as that.
 */
export function Patch({ heat, spread, density, blob, className }: { heat: number; spread: number; density: number; /** From its own corner, as of a cloud. */ blob: Blob; /** Where it is, and how high. */ className?: string }) {
  return useMedia(IN_HAND) ? <Dust heat={heat} spread={spread} density={density} blob={blob} className={className} /> : null
}

function Dust({ heat, spread, density, blob, className }: Parameters<typeof Patch>[0]) {
  const words = useRef({ at: -Infinity, places: [] as number[] })
  const ref = useDust(
    'aura',
    (at, canvas) => {
      const known = words.current
      if (at - known.at > LOOKS_MS && !(known.places.length && scrolling())) words.current = { at, places: quietIn(canvas) }
      const beat = beating()
      const [x, y, rx, ry] = canvas.clientWidth > WIDE ? atTheEdge(blob) : blob
      return {
        uniforms: {
          uHeat: heat,
          uSpread: spread,
          uDensity: density * (1 + 0.34 * beat),
          uBlob: [x, y, rx * (1 + 0.07 * beat), ry * (1 + 0.07 * beat)],
          uHush: [3, 46],
          uQuiet: words.current.places,
          uPointer: [0, 0, 0],
        },
      }
    },
    // It rests with everything else, unless there is something to hear.
    () => !reducedMotion() && sounding() && 'slowly',
  )
  return <canvas ref={ref} aria-hidden data-patch className={cx('sc-dust pointer-events-none absolute inset-x-0 -z-[1] w-full print:hidden', className)} />
}

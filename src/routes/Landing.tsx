import { useEffect, type ComponentType } from 'react'
import { PageAir, TopBar } from '@/app/Shell'
import type { Air } from '@/design/dust/Atmosphere'
import { Bring } from '@/features/landing/Bring'
import { Concert } from '@/features/landing/Concert'
import { Ending } from '@/features/landing/Ending'
import { Friday } from '@/features/landing/Friday'
import { Hero } from '@/features/landing/Hero'
import { NowPlaying } from '@/features/landing/NowPlaying'
import { Opening } from '@/features/landing/Opening'
import { Saturday } from '@/features/landing/Saturday'
import { SmallThings } from '@/features/landing/SmallThings'
import { Sunday } from '@/features/landing/Sunday'
import { Thursday } from '@/features/landing/Thursday'
import { Tuesday } from '@/features/landing/Tuesday'
import { Band, wanted } from '@/features/landing/tune'
import { useReading } from '@/features/landing/useReading'
import { Wednesday } from '@/features/landing/Wednesday'
import { useStore } from '@/lib/store'

interface Chapter {
  id: string
  /** In the bar, for whoever wants to know how far the week is. */
  day?: string
  air: Partial<Air>
  Scene: ComponentType
  className?: string
}

const APART = 'pt-[20vh] sm:pt-[26vh]'

/**
 * A band's week, from the song that somebody names to the night that it is
 * played. One cloud goes along with it. It is the colour of tempo everywhere
 * in the app, and here it is how close the night is: cold on Tuesday, hot on
 * Saturday.
 */
const WEEK: readonly Chapter[] = [
  { id: 'hello', Scene: Hero, air: { heat: 0.66, spread: 1, density: 0.5, blob: [0.6, 0.8, 0.95, 0.24], wideBlob: [0.98, 0.3, 0.46, 0.66] } },
  { id: 'the-week', Scene: Opening, air: { heat: 0.2, spread: 0.6, density: 0.16, blob: [1, 0.96, 0.9, 0.24], wideBlob: [1.04, 0.8, 0.36, 0.6] } },
  { id: 'tuesday', day: 'Tuesday', Scene: Tuesday, air: { heat: 0, spread: 0.4, density: 0.26, blob: [0, 1, 1, 0.2], wideBlob: [-0.04, 0.9, 0.24, 0.6] } },
  { id: 'bring', day: 'Tuesday', Scene: Bring, air: { heat: 0.08, spread: 0.5, density: 0.22, blob: [1, 0.04, 0.9, 0.22], wideBlob: [1.04, 0.1, 0.26, 0.6] } },
  { id: 'wednesday', day: 'Wednesday', Scene: Wednesday, className: APART, air: { heat: 0.22, spread: 0.6, density: 0.24, blob: [1, 0.98, 0.9, 0.2], wideBlob: [1.04, 0.85, 0.24, 0.6] } },
  { id: 'thursday', day: 'Thursday', Scene: Thursday, className: APART, air: { heat: 0.42, spread: 0.7, density: 0.24, blob: [1, 0.06, 0.9, 0.22], wideBlob: [1.02, 0.1, 0.34, 0.6] } },
  { id: 'friday', day: 'Friday', Scene: Friday, className: APART, air: { heat: 0.6, spread: 0.7, density: 0.24, blob: [0, 0.98, 0.9, 0.2], wideBlob: [-0.04, 0.8, 0.24, 0.6] } },
  { id: 'saturday', day: 'Saturday', Scene: Saturday, className: APART, air: { heat: 0.8, spread: 0.6, density: 0.28, blob: [1, 0.06, 0.9, 0.24], wideBlob: [1.02, 0.12, 0.36, 0.66] } },
  { id: 'concert', day: 'Saturday', Scene: Concert, className: APART, air: { heat: 0.95, spread: 0.5, density: 0.15, blob: [0.5, 1, 1.1, 0.2], wideBlob: [0.5, 1.04, 0.9, 0.3] } },
  { id: 'sunday', day: 'Sunday', Scene: Sunday, className: APART, air: { heat: 0.5, spread: 0.8, density: 0.22, blob: [0, 0.04, 0.9, 0.22], wideBlob: [-0.04, 0.12, 0.28, 0.6] } },
  { id: 'small-things', Scene: SmallThings, className: APART, air: { heat: 0.4, spread: 0.9, density: 0.18, blob: [1, 0.96, 0.8, 0.22], wideBlob: [1.04, 0.6, 0.24, 0.6] } },
  { id: 'come-in', Scene: Ending, air: { heat: 0.66, spread: 1, density: 0.5, blob: [0.66, 0.99, 1.1, 0.24], wideBlob: [0.9, 0.78, 0.56, 0.5] } },
]
const IDS = WEEK.map(({ id }) => id)

export function Landing() {
  const at = WEEK[useReading(IDS)]!
  const isWanted = useStore(wanted)
  // The instruments are only fetched for somebody who has a look around.
  useEffect(() => {
    if (isWanted) return
    const want = () => wanted.set(true)
    const signs = ['scroll', 'pointerdown', 'keydown'] as const
    for (const sign of signs) window.addEventListener(sign, want, { passive: true, once: true })
    return () => {
      for (const sign of signs) window.removeEventListener(sign, want)
    }
  }, [isWanted])

  return (
    <>
      <TopBar wide title={at.day ?? ''} />
      <PageAir tall stays {...at.air} />
      <main className="overflow-x-clip">
        {WEEK.map(({ id, Scene, className }) => (
          <section key={id} id={id} className={className}>
            <Scene />
          </section>
        ))}
      </main>
      <NowPlaying />
      {isWanted && <Band />}
    </>
  )
}

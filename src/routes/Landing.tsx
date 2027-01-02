import { useEffect, type ComponentType } from 'react'
import { PageAir, TopBar } from '@/app/Shell'
import { IN_HAND, usePulse, type Air, type Blob, type Pulse } from '@/design/dust/Atmosphere'
import { tempoHeat } from '@/design/dust/heat'
import { Patch } from '@/design/dust/Patch'
import { cx } from '@/design/primitives'
import { engine } from '@/features/audio/engine'
import { AtHome } from '@/features/landing/AtHome'
import { Bring } from '@/features/landing/Bring'
import { Changes } from '@/features/landing/Changes'
import { Ending } from '@/features/landing/Ending'
import { Everybody } from '@/features/landing/Everybody'
import { Filling } from '@/features/landing/Filling'
import { Found } from '@/features/landing/Found'
import { Hero } from '@/features/landing/Hero'
import { NowPlaying } from '@/features/landing/NowPlaying'
import { Opening } from '@/features/landing/Opening'
import { SmallThings } from '@/features/landing/SmallThings'
import { TheNight } from '@/features/landing/TheNight'
import { Band, loop, useTune, wanted } from '@/features/landing/tune'
import { useReading } from '@/features/landing/useReading'
import { useStore } from '@/lib/store'
import { useMedia } from '@/lib/useMedia'

interface Chapter {
  id: string
  air: Pick<Air, 'heat' | 'spread' | 'density' | 'wideBlob'>
  /** On a phone it has a little of it for itself, and this is where: at its beginning, where there is room. */
  patch?: Blob
  Scene: ComponentType
  className?: string
}

/** One size between all of them, and not more of it on a tall screen. */
const APART = 'pt-(--sc-apart)'

/**
 * A band's week, from the song that somebody names to the night that it is
 * played. One cloud goes along with it. It is the colour of tempo everywhere
 * in the app, and here it is how close the night is: cold at first, hot when
 * they play. Only where somebody picks a tempo, it is the colour of that.
 */
const WEEK: readonly Chapter[] = [
  { id: 'hello', Scene: Hero, air: { heat: 0.66, spread: 1, density: 0.38, wideBlob: [0.98, 0.3, 0.46, 0.66] } },
  { id: 'the-week', Scene: Opening, air: { heat: 0.2, spread: 0.6, density: 0.16, wideBlob: [1.04, 0.8, 0.36, 0.6] }, patch: [0.56, 0.2, 0.62, 0.3] },
  { id: 'filling', Scene: Filling, className: APART, air: { heat: 0, spread: 0.4, density: 0.2, wideBlob: [-0.04, 0.9, 0.24, 0.6] }, patch: [0.94, 0.4, 0.5, 0.44] },
  { id: 'bring', Scene: Bring, air: { heat: 0.08, spread: 0.5, density: 0.17, wideBlob: [1.04, 0.1, 0.26, 0.6] }, patch: [0.2, 0.2, 0.55, 0.3] },
  { id: 'everybody', Scene: Everybody, className: APART, air: { heat: 0.22, spread: 0.6, density: 0.19, wideBlob: [1.04, 0.85, 0.24, 0.6] }, patch: [0.96, 0.42, 0.5, 0.44] },
  { id: 'at-home', Scene: AtHome, className: APART, air: { heat: 0.42, spread: 0.7, density: 0.19, wideBlob: [1.02, 0.1, 0.34, 0.6] }, patch: [0.1, 0.24, 0.6, 0.3] },
  { id: 'changes', Scene: Changes, className: APART, air: { heat: 0.6, spread: 0.7, density: 0.19, wideBlob: [-0.04, 0.8, 0.24, 0.6] }, patch: [0.96, 0.36, 0.5, 0.42] },
  { id: 'the-night', Scene: TheNight, className: APART, air: { heat: 0.8, spread: 0.6, density: 0.22, wideBlob: [1.02, 0.12, 0.36, 0.66] }, patch: [0.94, 0.4, 0.54, 0.44] },
  { id: 'found', Scene: Found, className: APART, air: { heat: 0.5, spread: 0.8, density: 0.18, wideBlob: [-0.04, 0.12, 0.28, 0.6] }, patch: [0.96, 0.36, 0.5, 0.42] },
  { id: 'small-things', Scene: SmallThings, className: APART, air: { heat: 0.5, spread: 0.9, density: 0.15, wideBlob: [1.04, 0.6, 0.24, 0.6] }, patch: [0.14, 0.24, 0.6, 0.3] },
  { id: 'come-in', Scene: Ending, air: { heat: 0.66, spread: 1, density: 0.38, wideBlob: [0.9, 0.78, 0.56, 0.5] } },
]
const IDS = WEEK.map(({ id }) => id)

/** The cloud beats with the song of the page: quietly while it is only seen, and more when the band is heard. */
const beats = (): Pulse | null => {
  const { beat } = loop
  return beat === null ? null : { beat, beatLasts: loop.position.spb, strength: engine.playing ? 1 : 0.55 }
}

/** One cloud behind all of it. It knows by itself where somebody is, so that the rest of the page has nothing to do with it. */
function Cloud() {
  const { id, air } = WEEK[useReading(IDS)]!
  const { tempo } = useTune()
  return <PageAir tall stays {...air} {...(id === 'at-home' && { heat: tempoHeat(tempo) })} />
}

export function Landing() {
  const inHand = useMedia(IN_HAND)
  const isWanted = useStore(wanted)
  usePulse(beats)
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
      <TopBar wide />
      {!inHand && <Cloud />}
      <main className="overflow-x-clip [--sc-apart:clamp(108px,17vh,150px)] sm:[--sc-apart:clamp(130px,20vh,210px)]">
        {WEEK.map(({ id, Scene, className, air, patch }) => (
          <section key={id} id={id} className={cx('relative', className)}>
            {patch && <Patch {...air} density={Math.max(0.27, air.density * 1.3)} blob={patch} className="top-0 h-[300px]" />}
            <Scene />
          </section>
        ))}
      </main>
      <NowPlaying />
      {isWanted && <Band />}
    </>
  )
}

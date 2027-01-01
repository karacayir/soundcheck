import { Pause } from 'lucide-react'
import { useEffect, useState } from 'react'
import { cx } from '@/design/primitives'
import { BarCounter, BeatIndicator } from '@/features/audio/TransportBar'
import { SCORE, SONG } from './story'
import { hush, useAtHand, useSounding } from './tune'

const LEAVES_MS = 420

/** While the band plays it can be stopped from anywhere on the page. Where there is a button for it already, a second one only gets in the way. */
export function NowPlaying() {
  const sounding = useSounding() === 'playing'
  const atHand = useAtHand()
  const shown = sounding && !atHand
  const [there, setThere] = useState(shown)
  if (shown && !there) setThere(true)
  useEffect(() => {
    if (shown) return
    const timer = setTimeout(() => setThere(false), LEAVES_MS)
    return () => clearTimeout(timer)
  }, [shown])
  if (!there) return null

  return (
    <div className={cx('safe-b pointer-events-none fixed inset-x-0 bottom-0 z-40 transition-opacity duration-400 [animation:sc-fade_500ms_ease-out]', !shown && 'opacity-0')}>
      <div role="group" aria-label="Now playing" className={cx('sc-sh-lg sc-arrive relative mx-auto mb-4 flex w-fit items-center gap-4 rounded-full bg-card py-2 pr-6 pl-2', shown && 'pointer-events-auto')}>
        <button
          type="button"
          onClick={hush}
          aria-label={`Stop ${SONG.title}`}
          className="flex size-11 items-center justify-center rounded-full bg-accent text-on-accent transition-transform duration-200 ease-[var(--ease-smooth)] active:scale-90"
        >
          <Pause size={15} strokeWidth={0} fill="currentColor" />
        </button>
        <span className="sc-tight text-[15px] font-medium whitespace-nowrap">{SONG.title}</span>
        <BeatIndicator beatsPerBar={SCORE.perBar} />
        <span className="w-[6.5em] text-right text-[11.5px] max-sm:hidden">
          <BarCounter totalBars={SCORE.bars} from={null} />
        </span>
      </div>
    </div>
  )
}

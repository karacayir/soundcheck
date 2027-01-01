import { Pause, Play, X } from 'lucide-react'
import { useCallback, useRef, useState } from 'react'
import { Num, cx } from '@/design/primitives'
import { engine } from './engine'
import { useTransport } from './useBand'

export function PlayButton({ disabled }: { disabled?: boolean }) {
  const { playing } = useTransport()
  return (
    <button
      type="button"
      onClick={() => void engine.toggle()}
      disabled={disabled}
      aria-label={playing ? 'Stop' : 'Play'}
      className={cx(
        'inline-flex size-11 shrink-0 items-center justify-center rounded-full transition-all',
        'duration-200 ease-[var(--ease-smooth)] active:scale-90',
        'disabled:pointer-events-none disabled:opacity-30',
        playing ? 'bg-accent text-on-accent' : 'bg-ink text-bg hover:opacity-90',
      )}
    >
      {playing ? (
        <Pause size={15} strokeWidth={0} fill="currentColor" />
      ) : (
        <Play size={15} strokeWidth={0} fill="currentColor" className="ml-0.5" />
      )}
    </button>
  )
}

/** Beat dots. The count-in reads differently from the bar so you can't confuse them. */
export function BeatIndicator({ beatsPerBar }: { beatsPerBar: number }) {
  const { position, playing } = useTransport()
  const active = playing && position ? position.beatInBar : -1
  const countIn = Boolean(playing && position?.isCountIn)

  return (
    <div className="flex items-center gap-1.5" aria-hidden>
      {Array.from({ length: beatsPerBar }, (_, i) => {
        const on = i === active
        return (
          <span
            key={i}
            className={cx(
              'block rounded-full transition-all duration-100',
              on ? 'size-2' : 'size-1.5',
              on ? (countIn ? 'bg-signal' : i === 0 ? 'bg-accent' : 'bg-ink') : 'bg-ink-3/30',
            )}
          />
        )
      })}
    </div>
  )
}

export function BarCounter({ totalBars, from }: { totalBars: number; from: number | null }) {
  const { position, playing } = useTransport()
  if (!playing && from !== null) {
    return (
      <button
        type="button"
        aria-label={`Begins at bar ${from}. Go back to the top`}
        onClick={() => engine.seek(0)}
        className="sc-num -my-1 flex items-center gap-1 py-1 text-[11.5px] font-medium whitespace-nowrap text-accent"
      >
        from {from} <X size={11} strokeWidth={2.5} />
      </button>
    )
  }
  if (!playing || !position) return null
  if (position.isCountIn) {
    return (
      <span className="font-mono text-[11.5px] font-medium whitespace-nowrap text-signal">count in</span>
    )
  }
  return (
    <Num className="text-[11.5px] font-medium whitespace-nowrap text-ink-3">
      bar {position.bar + 1}/{totalBars}
    </Num>
  )
}

/** Tap four times to set the tempo, the way every drummer already expects. */
export function useTapTempo(onTempo: (bpm: number) => void) {
  const taps = useRef<number[]>([])
  const [pending, setPending] = useState(0)

  const tap = useCallback(() => {
    const now = performance.now()
    // A long gap means a new attempt, not a very slow song.
    if (taps.current.length && now - taps.current[taps.current.length - 1]! > 2500) {
      taps.current = []
    }
    taps.current.push(now)
    if (taps.current.length > 5) taps.current.shift()
    setPending(taps.current.length)

    if (taps.current.length >= 2) {
      const gaps = taps.current.slice(1).map((t, i) => t - taps.current[i]!)
      const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length
      const bpm = Math.round(60000 / mean)
      if (bpm >= 30 && bpm <= 300) onTempo(bpm)
    }
  }, [onTempo])

  /** It was not a tap after all: the finger went on to scroll. */
  const untap = useCallback(() => {
    taps.current.pop()
    setPending(taps.current.length)
  }, [])

  return { tap, untap, taps: pending }
}

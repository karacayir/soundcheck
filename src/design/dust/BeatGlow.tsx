import { useEffect, useRef } from 'react'
import { engine } from '@/features/audio/engine'
import { dustClock } from './clock'
import { tempoHeat } from './heat'
import { useDust } from './useDust'

/** Each hit is mostly gone by the time the next one lands. */
const DECAY_BEATS = 0.55
/** Thrown up, and not switched on. */
const RISES_S = 0.07

/**
 * The beat, for the corner of your eye. Dust jumps along the bottom of the
 * screen on every beat, left to right through the bar, with the one landing
 * highest. It is colourless through the count-in and takes the song's colour
 * on bar one. The bed underneath fills from the left as the song goes by.
 */
export function BeatGlow({
  tempo,
  beatsPerBar,
  totalBars,
}: {
  tempo: number
  beatsPerBar: number
  totalBars: number
}) {
  const hits = useRef<Array<{ beat: number; at: number; time: number; force: number }>>([])
  const ref = useDust(
    'beat',
    () => {
      const position = engine.position
      if (!engine.playing || !position) hits.current = []
      else if (hits.current[0]?.time !== position.time) {
        hits.current.unshift({
          beat: position.absBeat,
          time: position.time,
          at: (position.beatInBar + 0.5) / beatsPerBar,
          force: position.beatInBar === 0 ? 1 : 0.72,
        })
        hits.current.length = Math.min(hits.current.length, 4)
      }

      const heard = engine.audioTime
      const at = [0, 0, 0, 0]
      const force = [0, 0, 0, 0]
      hits.current.forEach((hit, i) => {
        at[i] = hit.at
        const since = Math.max(0, heard - hit.time)
        const risen = Math.min(1, since / RISES_S)
        force[i] = hit.force * risen * risen * (3 - 2 * risen) * Math.exp(-since / (60 / tempo) / DECAY_BEATS)
      })

      const beats = Math.max(1, totalBars * beatsPerBar)
      const beat = engine.beat
      const progress = beat !== null && totalBars > 0 ? (beat % beats) / beats : -1
      return {
        uniforms: {
          uHeat: tempoHeat(tempo),
          uSpread: 0.45,
          uDensity: 0.95,
          uBeatAt: at,
          uBeatForce: force,
          uProgress: progress,
          uMono: position?.isCountIn ? 1 : 0,
        },
      }
    },
    () => engine.playing,
  )

  // Starting from a pedal or the space bar has to wake the clock too.
  useEffect(() => engine.subscribe(() => dustClock().wake()), [])

  return <canvas ref={ref} aria-hidden className="sc-dust absolute inset-x-0 bottom-0 h-64 w-full" />
}

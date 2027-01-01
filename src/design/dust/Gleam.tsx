import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { cx } from '../primitives'
import { dustClock, reducedMotion } from './clock'
import { dust } from './gl'
import { useDust } from './useDust'

/** Room for the grains that come loose, in pixels. */
const ROOM = 12
const COMES_MS = 1100
const GOES_MS = 800
/** How fast the light goes around, in pixels a second. */
const PACE = 64

/** It keeps going while nobody touches anything, as in a demonstration. */
export const KeepsGleaming = createContext(false)

/**
 * A fine line of grains around something that was just made or changed, with a
 * light that slowly goes around it. It is drawn from one corner when it comes,
 * and blows away when it goes. Like all dust it rests when nobody is there, but
 * then the line can still be seen: it says something.
 *
 * It goes inside of what it is around, which has to be `relative`.
 */
export function Gleam({
  on,
  round = 14,
  out = 0,
  columns,
}: {
  on: boolean
  /** Of the corners, in pixels. */
  round?: number
  /** How far outside of the edge. */
  out?: number
  /** In a grid: around these of its columns, and not around all of it. */
  columns?: string
}) {
  const [there, setThere] = useState(on)
  if (on && !there) setThere(true)
  useEffect(() => {
    if (on || !there) return
    const timer = setTimeout(() => setThere(false), reducedMotion() ? 0 : GOES_MS)
    return () => clearTimeout(timer)
  }, [on, there])
  if (!there) return null
  // Without it nobody would know what was changed.
  if (!dust().ready) return <span aria-hidden data-gleam style={{ inset: -out, borderRadius: round, gridColumn: columns }} className={cx('pointer-events-none absolute z-20 border border-accent/60', !on && 'hidden')} />
  return (
    <span aria-hidden data-gleam={on ? 'on' : 'off'} style={{ inset: -(out + ROOM), gridColumn: columns }} className="pointer-events-none absolute z-20">
      <Line on={on} round={round} />
    </span>
  )
}

/** From one column of a row to another, both included. */
export type Run = readonly [from: number, to: number]

/** Around some of what stands next to each other in a grid. What is not among `runs` any more blows away first. */
export function Gleams({ runs, round, out }: { runs: readonly Run[]; round?: number; out?: number }) {
  const [before, setBefore] = useState(runs)
  const now = runs.map(([from, to]) => `${from} ${to}`).join()
  useEffect(() => {
    const timer = setTimeout(() => setBefore(runs), GOES_MS)
    return () => clearTimeout(timer)
    // `now` is `runs`, by value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now])
  const gone = before.filter(([from]) => !runs.some(([other]) => other === from))
  return [...runs, ...gone].map((run) => <Gleam key={run[0]} on={runs.includes(run)} round={round} out={out} columns={`${run[0] + 1} / ${run[1] + 2}`} />)
}

/** Finer than other dust where the screen can show it. */
const fine = () => (window.devicePixelRatio >= 2 ? 0.5 : 1)

function Line({ on, round }: { on: boolean; round: number }) {
  const keeps = useContext(KeepsGleaming)
  const [cell] = useState(fine)
  const way = useRef({ come: 0, gone: 0, at: 0 })
  const wanted = useRef(on)
  wanted.current = on

  const ref = useDust(
    'edge',
    (now, canvas) => {
      const is = way.current
      const dt = is.at ? Math.min(64, now - is.at) : 0
      is.at = now
      if (reducedMotion()) Object.assign(is, { come: 1, gone: 0 })
      else if (wanted.current) Object.assign(is, { come: Math.min(1, is.come + dt / COMES_MS), gone: Math.max(0, is.gone - dt / 240) })
      else is.gone = Math.min(1, is.gone + dt / GOES_MS)
      const around = 2 * (canvas.clientWidth + canvas.clientHeight - 4 * ROOM)
      return {
        uniforms: {
          uHeat: 0.94,
          uSpread: 0.3,
          uDensity: 1,
          uEdge: [ROOM, round, cell, (dustClock().time * PACE * 2) / Math.max(200, around)],
          uDrawn: [gently(is.come), gently(is.gone)],
        },
      }
    },
    () => keeps || (wanted.current ? way.current.come < 1 || way.current.gone > 0 : way.current.gone < 1),
    cell,
  )
  useEffect(() => dustClock().wake(), [on, keeps])
  return <canvas ref={ref} className="sc-dust size-full" />
}

const gently = (t: number) => t * t * (3 - 2 * t)

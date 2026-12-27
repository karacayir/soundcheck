import { useEffect, useRef, type CSSProperties } from 'react'
import { useEffectiveTheme } from '@/features/session/prefs'
import { rgb } from '../palette'
import { CELL } from './gl'
import { renderPatch } from './patch'

/** How far the dust spills past the bar it is marking, in CSS pixels. */
const SPILL = 15

export interface Box {
  x: number
  y: number
  width: number
  height: number
}

/** The sounding bar: a block of dust that slides from bar to bar. */
export function Playhead({ box }: { box: Box | null }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const theme = useEffectiveTheme()
  const width = Math.round(((box?.width ?? 0) + SPILL * 2) / CELL)
  const height = Math.round(((box?.height ?? 0) + SPILL * 2) / CELL)
  const visible = box !== null

  useEffect(() => {
    const canvas = ref.current
    if (!canvas || !visible) return
    canvas.width = width
    canvas.height = height
    const ink = rgb(theme === 'dark' ? 'orange' : 'blue')
    const pixels = renderPatch(width, height, (SPILL * 1.5) / CELL, ink)
    canvas.getContext('2d')?.putImageData(new ImageData(pixels, width, height), 0, 0)
  }, [visible, width, height, theme])

  if (!box) return null
  const style: CSSProperties = {
    width: box.width + SPILL * 2,
    height: box.height + SPILL * 2,
    transform: `translate(${box.x - SPILL}px, ${box.y - SPILL}px)`,
  }
  return (
    <canvas
      ref={ref}
      aria-hidden
      style={style}
      className="sc-dust absolute top-0 left-0 transition-transform duration-100 ease-[var(--ease-smooth)]"
    />
  )
}

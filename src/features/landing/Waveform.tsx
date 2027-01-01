import { useEffect, useRef } from 'react'
import { rgb } from '@/design/palette'
import { cx } from '@/design/primitives'
import { isLoud } from '@/features/audio/arrange'
import { BEATS, SCORE } from './story'

/** Pixels from one bar to the next, and how wide a bar is. */
const PITCH = 4
const WIDE = 2

/** The same for the same place, always. */
const hash = (x: number, y: number) => {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return n - Math.floor(n)
}

/** How loud the song is there, from 0 to 1. */
function loudness(beat: number): number {
  const section = SCORE.sections.findLast((s) => s.from <= beat)!
  const into = (beat - section.from) / section.beats
  const level = isLoud(section.label) ? 0.86 : section.id === 'intro' ? 0.34 : 0.5
  // Every part grows a little towards its end, and the song dies away.
  return level * (0.86 + 0.14 * into) * (section.id === 'outro' ? 1 - 0.8 * into : 1)
}

/** A recording, in grain: solid in the middle, and loose at the tips. */
export function Waveform({ lit = false, className }: { lit?: boolean; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    const draw = () => {
      const width = (canvas.width = canvas.clientWidth)
      const height = (canvas.height = canvas.clientHeight)
      const context = canvas.getContext('2d')
      if (!context || !width || !height) return
      const image = context.createImageData(width, height)
      const inks = lit ? [rgb('orange'), rgb('orange'), rgb('red')] : [rgb('paper')]
      const speck = rgb('paper')
      for (let x = 0; x < width; x++) {
        if (x % PITCH >= WIDE) continue
        const bar = Math.floor(x / PITCH)
        const reach = (height / 2) * loudness((x / width) * BEATS) * (0.55 + 0.45 * hash(bar, 1))
        for (let y = 0; y < height; y++) {
          const off = Math.abs(y + 0.5 - height / 2) / Math.max(1, reach)
          if (off > 1.25 || hash(x, y) > 1.3 - off * off) continue
          const roll = hash(y, x)
          const [r, g, b] = lit && roll > 0.94 ? speck : inks[Math.floor(roll * inks.length * 0.999)]!
          image.data.set([r, g, b, lit ? 255 : 44], (y * width + x) * 4)
        }
      }
      context.putImageData(image, 0, 0)
    }
    draw()
    const observer = new ResizeObserver(draw)
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [lit])
  return <canvas ref={ref} aria-hidden className={cx('sc-dust', className)} />
}

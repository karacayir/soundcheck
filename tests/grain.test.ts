import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { renderGrain, type Stops } from '../src/design/grain'
import { PALETTE, rgb } from '../src/design/palette'

const stops: Stops = [
  [0.3, 'paper'],
  [0.7, 'blue'],
]

describe('renderGrain', () => {
  it('draws the same dust every time, so a redraw never shimmers', () => {
    const options = { stops, field: 'sweep', spread: 0.2 } as const
    expect(renderGrain(40, 30, options)).toEqual(renderGrain(40, 30, options))
  })

  it('settles on the solid ink at both ends, so a seam meets its bands cleanly', () => {
    const w = 50
    const h = 50
    const pixels = renderGrain(w, h, { stops, field: 'down', spread: 0.25 })
    for (let x = 0; x < w; x++) {
      expect([...pixels.slice(x * 4, x * 4 + 3)]).toEqual([...rgb('paper')])
      const last = ((h - 1) * w + x) * 4
      expect([...pixels.slice(last, last + 3)]).toEqual([...rgb('blue')])
    }
  })
})

describe('clear', () => {
  it('fades opacity only, so no foreign tint creeps in at the edge', () => {
    const fade: Stops = [
      [0.2, 'clear'],
      [0.8, 'blue'],
    ]
    const pixels = renderGrain(20, 20, { stops: fade, field: 'down', spread: 0.1 })
    expect(pixels[3]).toBe(0)
    expect(pixels.at(-1)).toBe(255)
    for (let o = 0; o < pixels.length; o += 4) {
      expect([...pixels.slice(o, o + 3)]).toEqual([...rgb('blue')])
    }
  })
})

describe('palette', () => {
  it('matches the values in tokens.css and the favicon', () => {
    const css = readFileSync('src/design/tokens.css', 'utf8')
    const favicon = readFileSync('public/favicon.svg', 'utf8')
    for (const [ink, hex] of Object.entries(PALETTE)) {
      expect(css).toContain(`--color-${ink}: ${hex};`)
      expect(favicon).toContain(hex)
    }
  })
})

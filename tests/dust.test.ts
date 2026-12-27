import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { RIVER_SAMPLES, riverSamples, tempoHeat } from '../src/design/dust/heat'
import { renderPatch } from '../src/design/dust/patch'
import { PALETTE, rgb } from '../src/design/palette'

describe('tempoHeat', () => {
  it('runs from slow to fast and stays in range', () => {
    expect(tempoHeat(40)).toBe(0)
    expect(tempoHeat(200)).toBe(1)
    expect(tempoHeat(96)).toBeLessThan(tempoHeat(125))
  })

  it('puts a song with no tempo in the middle, not at the slow end', () => {
    expect(tempoHeat(null)).toBe(0.5)
  })
})

describe('riverSamples', () => {
  const at = (river: Uint8Array, share: number) => {
    const i = Math.floor(share * RIVER_SAMPLES) * 4
    return { heat: river[i]! / 255, width: river[i + 1]!, density: river[i + 2]! }
  }
  const river = riverSamples(
    [
      { from: 0, to: 100, heat: 0.1, presence: 1 },
      { from: 100, to: 200, heat: null, presence: 1 },
      { from: 200, to: 300, heat: 0.9, presence: 0.3 },
      { from: 300, to: 400, heat: 0.9, presence: 1 },
    ],
    400,
  )

  it('clears through the break', () => {
    expect(at(river, 0.375)).toMatchObject({ width: 0, density: 0 })
  })

  it('runs wider for faster songs, and fainter for ones you sit out', () => {
    expect(at(river, 0.875).width).toBeGreaterThan(at(river, 0.125).width)
    expect(at(river, 0.625).density).toBeLessThan(at(river, 0.875).density)
  })
})

describe('renderPatch', () => {
  const w = 60
  const h = 40
  const pixels = renderPatch(w, h, 10, rgb('blue'))
  const alpha = (x: number, y: number) => pixels[(y * w + x) * 4 + 3]!

  it('is solid behind the chord and broken up at the rim', () => {
    for (let x = 20; x < 40; x++) expect(alpha(x, h / 2)).toBe(255)
    const rim = Array.from({ length: w }, (_, x) => alpha(x, 1)).filter(Boolean)
    expect(rim.length).toBeLessThan(w * 0.25)
    expect(alpha(0, 0)).toBe(0)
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

import type { Rgb } from '../palette'

/**
 * A soft-edged block: solid in the middle, breaking up into grains towards the
 * rim. Drawn once on the CPU, so it can then be moved around by CSS for free.
 * Returns RGBA for `width` × `height` cells; the outer `feather` cells are dust.
 */
export function renderPatch(
  width: number,
  height: number,
  feather: number,
  [r, g, b]: Rgb,
): Uint8ClampedArray<ArrayBuffer> {
  const pixels = new Uint8ClampedArray(width * height * 4)
  const corner = feather * 1.6
  let seed = 0x5ca1ab1e
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) | 0
      const roll = (seed >>> 8) / 0x1000000
      // Distance inwards from a rounded rectangle the size of the canvas.
      const dx = Math.max(corner - x - 0.5, x + 0.5 - (width - corner), 0)
      const dy = Math.max(corner - y - 0.5, y + 0.5 - (height - corner), 0)
      const inside = dx > 0 && dy > 0 ? corner - Math.hypot(dx, dy) : corner - Math.max(dx, dy)
      const k = Math.min(1, Math.max(0, inside / feather))
      if (k < 1 && roll >= k * k * (3 - 2 * k)) continue
      pixels.set([r, g, b, 255], (y * width + x) * 4)
    }
  }
  return pixels
}

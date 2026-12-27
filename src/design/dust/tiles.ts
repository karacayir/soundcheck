/**
 * Three dust tiles of rising density, each containing all the grains of the
 * one before. Stacked in a CSS mask they let any element appear out of dust
 * (see `sc-condense` in tokens.css) with no canvas of its own.
 */
const SIZE = 96

export function installDustTiles(): void {
  const canvas = document.createElement('canvas')
  canvas.width = SIZE
  canvas.height = SIZE
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const rolls = Float32Array.from({ length: SIZE * SIZE }, () => Math.random())
  for (const density of [25, 50, 75]) {
    const image = ctx.createImageData(SIZE, SIZE)
    rolls.forEach((roll, i) => {
      image.data[i * 4 + 3] = roll * 100 < density ? 255 : 0
    })
    ctx.putImageData(image, 0, 0)
    document.documentElement.style.setProperty(`--sc-dust-${density}`, `url(${canvas.toDataURL()})`)
  }
}

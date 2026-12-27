import { rgb, type Ink } from '../palette'
import { RIVER_SAMPLES } from './heat'
import { FRAGMENT, VERTEX } from './shader'

/** Size of one grain, in CSS pixels. */
export const CELL = 1.5

export type Uniforms = Record<string, number | readonly number[]>

const MODES = { aura: 0, river: 1, beat: 2, veil: 3 } as const
export type Mode = keyof typeof MODES

/**
 * One WebGL context for the whole app. Phones allow only a handful, so every
 * dust canvas is a plain 2D one that this renderer stamps into. Returns null
 * where WebGL is missing: dust is decoration, and the app reads fine without.
 */
class DustRenderer {
  private canvas = document.createElement('canvas')
  private gl: WebGLRenderingContext | null = null
  private locations = new Map<string, WebGLUniformLocation | null>()
  private program: WebGLProgram | null = null

  constructor() {
    this.canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault()
      this.gl = null
    })
    this.canvas.addEventListener('webglcontextrestored', () => this.setup())
    this.setup()
  }

  get ready(): boolean {
    return this.gl !== null
  }

  private setup(): void {
    const gl = this.canvas.getContext('webgl', { alpha: true, antialias: false, depth: false })
    if (!gl) return
    const program = gl.createProgram()
    for (const [type, source] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, FRAGMENT],
    ] as const) {
      const shader = gl.createShader(type)
      if (!shader) return
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        console.warn('dust shader:', gl.getShaderInfoLog(shader))
        return
      }
      gl.attachShader(program, shader)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return
    gl.useProgram(program)

    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const position = gl.getAttribLocation(program, 'aPos')
    gl.enableVertexAttribArray(position)
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)

    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)

    this.program = program
    this.locations.clear()
    this.gl = gl
    this.set('uBlue', unit('blue'))
    this.set('uRed', unit('red'))
    this.set('uOrange', unit('orange'))
  }

  private set(name: string, value: number | readonly number[]): void {
    const { gl, program } = this
    if (!gl || !program) return
    if (!this.locations.has(name)) this.locations.set(name, gl.getUniformLocation(program, name))
    const at = this.locations.get(name) ?? null
    if (typeof value === 'number') gl.uniform1f(at, value)
    else if (value.length === 2) gl.uniform2fv(at, value)
    else if (value.length === 3) gl.uniform3fv(at, value)
    else gl.uniform4fv(at, value)
  }

  /** Draws one frame of `mode` over the whole of `target`. */
  draw(
    target: CanvasRenderingContext2D,
    mode: Mode,
    theme: 'light' | 'dark',
    uniforms: Uniforms,
    river?: Uint8Array,
  ): void {
    const { gl, canvas } = this
    if (!gl) return
    const { width, height } = target.canvas
    // Grow only: resizing reallocates, and canvases take turns all day.
    if (canvas.width < width) canvas.width = width
    if (canvas.height < height) canvas.height = height
    gl.viewport(0, 0, width, height)
    gl.clear(gl.COLOR_BUFFER_BIT)

    if (this.program) gl.uniform1i(gl.getUniformLocation(this.program, 'uMode'), MODES[mode])
    this.set('uSize', [width, height])
    this.set('uSpeck', unit(theme === 'dark' ? 'paper' : 'night'))
    this.set('uMono', 0)
    for (const [name, value] of Object.entries(uniforms)) this.set(name, value)
    if (river) {
      const { TEXTURE_2D, RGBA, UNSIGNED_BYTE } = gl
      gl.texImage2D(TEXTURE_2D, 0, RGBA, RIVER_SAMPLES, 1, 0, RGBA, UNSIGNED_BYTE, river)
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3)

    target.clearRect(0, 0, width, height)
    target.drawImage(canvas, 0, canvas.height - height, width, height, 0, 0, width, height)
  }
}

export function unit(ink: Ink): readonly number[] {
  return rgb(ink).map((c) => c / 255)
}

let renderer: DustRenderer | null = null

export function dust(): DustRenderer {
  renderer ??= new DustRenderer()
  return renderer
}

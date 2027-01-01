import { rgb, type Ink } from '../palette'
import { RIVER_SAMPLES } from './heat'
import { fragmentOf, vertexOf, type Mode } from './shader'

/** Size of one grain, in CSS pixels. A whole number, or some come out larger than others. */
export const CELL = 1

export type Uniforms = Record<string, number | readonly number[]>

/** The net that what is smooth is worked out on: fine enough that nobody sees it (see `vertexOf`). */
const NET = [48, 56] as const
function net(): { corners: Float32Array; triangles: Uint16Array } {
  const [across, up] = NET
  const corners: number[] = []
  for (let j = 0; j <= up; j++) for (let i = 0; i <= across; i++) corners.push((i / across) * 2 - 1, (j / up) * 2 - 1)
  const triangles: number[] = []
  for (let j = 0; j < up; j++) {
    for (let i = 0; i < across; i++) {
      const at = j * (across + 1) + i
      const above = at + across + 1
      triangles.push(at, at + 1, above, at + 1, above + 1, above)
    }
  }
  return { corners: new Float32Array(corners), triangles: new Uint16Array(triangles) }
}

export type { Mode }

interface Program {
  program: WebGLProgram
  locations: Map<string, WebGLUniformLocation | null>
}

/**
 * One WebGL context for the whole app. Phones allow only a handful, so every
 * dust canvas is a plain 2D one that this renderer stamps into. Returns null
 * where WebGL is missing: dust is decoration, and the app reads fine without.
 */
class DustRenderer {
  private canvas = document.createElement('canvas')
  private gl: WebGLRenderingContext | null = null
  private programs = new Map<Mode, Program>()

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
    this.programs.clear()

    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    const { corners, triangles } = net()
    gl.bufferData(gl.ARRAY_BUFFER, corners, gl.STATIC_DRAW)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, triangles, gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)

    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)

    this.gl = gl
  }

  /** The program for `mode`, made the first time it is needed. A page without a river never pays for one. */
  private use(gl: WebGLRenderingContext, mode: Mode): Program | null {
    const made = this.programs.get(mode)
    if (made) {
      gl.useProgram(made.program)
      return made
    }
    const program = gl.createProgram()
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertexOf(mode)],
      [gl.FRAGMENT_SHADER, fragmentOf(mode)],
    ] as const) {
      const shader = gl.createShader(type)
      if (!shader) return null
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        console.warn('dust shader:', gl.getShaderInfoLog(shader))
        this.gl = null
        return null
      }
      gl.attachShader(program, shader)
    }
    gl.bindAttribLocation(program, 0, 'aPos')
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      this.gl = null
      return null
    }
    gl.useProgram(program)
    const entry: Program = { program, locations: new Map() }
    this.programs.set(mode, entry)
    this.set(gl, entry, 'uBlue', unit('blue'))
    this.set(gl, entry, 'uRed', unit('red'))
    this.set(gl, entry, 'uOrange', unit('orange'))
    this.set(gl, entry, 'uSpeck', unit('paper'))
    return entry
  }

  private set(gl: WebGLRenderingContext, { program, locations }: Program, name: string, value: number | readonly number[]): void {
    if (!locations.has(name)) locations.set(name, gl.getUniformLocation(program, name))
    const at = locations.get(name) ?? null
    if (typeof value === 'number') gl.uniform1f(at, value)
    else if (value.length === 2) gl.uniform2fv(at, value)
    else if (value.length === 3) gl.uniform3fv(at, value)
    else gl.uniform4fv(at, value)
  }

  /** Draws one frame of `mode` over the whole of `target`. */
  draw(
    target: CanvasRenderingContext2D,
    mode: Mode,
    uniforms: Uniforms,
    river?: Uint8Array,
  ): void {
    const { gl, canvas } = this
    if (!gl) return
    const program = this.use(gl, mode)
    if (!program) return
    const { width, height } = target.canvas
    // Grow only: resizing reallocates, and canvases take turns all day.
    if (canvas.width < width) canvas.width = width
    if (canvas.height < height) canvas.height = height
    gl.viewport(0, 0, width, height)
    gl.clear(gl.COLOR_BUFFER_BIT)

    this.set(gl, program, 'uSize', [width, height])
    this.set(gl, program, 'uMono', 0)
    this.set(gl, program, 'uAhead', 0)
    this.set(gl, program, 'uHush', [0, 0])
    for (const [name, value] of Object.entries(uniforms)) this.set(gl, program, name, value)
    if (river) {
      const { TEXTURE_2D, RGBA, UNSIGNED_BYTE } = gl
      gl.texImage2D(TEXTURE_2D, 0, RGBA, RIVER_SAMPLES, 1, 0, RGBA, UNSIGNED_BYTE, river)
    }
    gl.drawElements(gl.TRIANGLES, NET[0] * NET[1] * 6, gl.UNSIGNED_SHORT, 0)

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

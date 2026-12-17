import type { Look, Move } from '../model'

export const filters: Record<Look, string> = {
  natural: 'none',
  amber: 'sepia(.34) saturate(1.45) contrast(1.05) brightness(1.06)',
  arctic: 'saturate(.82) hue-rotate(19deg) contrast(1.1)',
  noir: 'grayscale(1) contrast(1.22)',
  vivid: 'saturate(1.5) contrast(1.12)',
  film: 'sepia(.3) contrast(.89) brightness(1.06) saturate(.9)',
}
export function inferLook(prompt: string): Look {
  if (/(monochrome|noir|black[- ]and[- ]white|b&w|gr[ae]yscale)/i.test(prompt)) return 'noir'
  if (/(vintage|retro|analogue|analog|film)/i.test(prompt)) return 'film'
  if (/(vivid|intense|vibrant|saturat)/i.test(prompt)) return 'vivid'
  if (/(arctic|blue|cool|cold|frost)/i.test(prompt)) return 'arctic'
  if (/(amber|warm|golden|sunset|sunrise|orange)/i.test(prompt)) return 'amber'
  return 'natural'
}

const vertex = `#version 300 es
precision highp float;
uniform sampler2D uDepth;
uniform vec4 uCamera;
uniform vec2 uFit;
uniform float uFraming;
uniform float uYaw;
uniform vec2 uGrid;
out vec2 vUV;
out float vDepth;
void main() {
  vec2 grid = vec2(mod(float(gl_VertexID), uGrid.x), floor(float(gl_VertexID)/uGrid.x));
  vUV = grid / (uGrid - 1.);
  float depth = texture(uDepth, vUV).r;
  vDepth = depth;
  // Unproject a regular grid into a view-space mesh using inverse depth.
  float z = 1. / (0.22 + 0.78 * depth);
  vec2 offset = (1. - 2. * uFraming) * (uFit - 1.);
  vec3 p = vec3((vUV * 2. - 1.) * uFit + offset, 1.) * z - uCamera.xyz;
  float c = cos(uYaw), s = sin(uYaw);
  p.xz = mat2(c,-s,s,c)*p.xz;
  gl_Position = vec4(p.x * uCamera.w, -p.y * uCamera.w, p.z - .8, p.z);
}`
const fragment = `#version 300 es
precision highp float;
uniform sampler2D uImage;
uniform float uEclipse;
in vec2 vUV;
in float vDepth;
out vec4 color;
void main() {
  vec3 rgb = texture(uImage, vUV).rgb;
  float ring = abs(length((vUV - vec2(.651,.334)) * vec2(1.777,1.)) - .225);
  float glow = exp(-16. * ring);
  rgb += uEclipse * vec3(1., .56, .18) * (glow + .13) * (1. - vDepth);
  color = vec4(rgb,1.);
}`

export function motion(move: Move, t: number, strength: number) {
  const a = strength / 100
  const path = t * 0.56 + 0.44 * t * t * (3 - 2 * t)
  const sweep = (path - 0.5) * 2
  switch (move) {
    case 'push':
    case 'pull': {
      const d = (move === 'pull' ? 1 - path : path) * a
      return { x: 0, y: 0, z: 0.16 * d, zoom: 1.001 + 0.105 * d, yaw: 0 }
    }
    case 'left':
    case 'right': {
      const sign = move === 'right' ? 1 : -1
      return {
        x: sign * sweep * 0.106 * a,
        y: 0,
        z: 0,
        zoom: 1.004 + 0.154 * a,
        yaw: -0.028 * sign * sweep * a,
      }
    }
    case 'rise':
      return { x: 0, y: -sweep * 0.12 * a, z: 0.04 * a * path, zoom: 1.006 + 0.14 * a, yaw: 0 }
    case 'orbit':
      return {
        x: sweep * 0.225 * a,
        y: -0.018 * a,
        z: Math.cos(1.6 * sweep) * 0.06 * a,
        zoom: 1.008 + 0.185 * a,
        yaw: 0.095 * sweep * a,
      }
    default:
      return { x: 0, y: 0, z: 0, zoom: 1, yaw: 0 }
  }
}
function compile(gl: WebGL2RenderingContext, type: number, source: string) {
  const shader = gl.createShader(type)!
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
    throw new Error('The depth shader could not be compiled.')
  return shader
}

/** One GPU context per player. Only the active source and its neighbor need resident textures. */
export class Camera {
  readonly canvas = document.createElement('canvas')
  private gl: WebGL2RenderingContext
  private program: WebGLProgram
  private textures = new Map<HTMLImageElement, WebGLTexture>()
  private count: number
  private uniforms: Record<string, WebGLUniformLocation> = {}
  constructor(width: number, height: number) {
    this.canvas.width = width
    this.canvas.height = height
    const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true })
    if (!gl) throw new Error('WebGL 2 is unavailable.')
    this.gl = gl
    const program = gl.createProgram()!
    this.program = program
    for (const shader of [compile(gl, gl.VERTEX_SHADER, vertex), compile(gl, gl.FRAGMENT_SHADER, fragment)]) {
      gl.attachShader(program, shader)
      gl.deleteShader(shader)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('Could not initialize the camera.')
    gl.useProgram(program)
    gl.enable(gl.DEPTH_TEST)
    gl.viewport(0, 0, width, height)
    const nx = Math.min(320, Math.max(144, Math.ceil(width / 4))),
      ny = Math.min(252, Math.max(92, Math.ceil(height / 4)))
    this.count = (nx - 1) * (ny - 1) * 6
    const indices = new Uint32Array(this.count)
    for (let y = 0, i = 0; y < ny - 1; y++)
      for (let x = 0; x < nx - 1; x++) {
        const start = x + y * nx
        indices[i++] = start
        indices[i++] = start + nx
        indices[i++] = start + 1
        indices[i++] = start + 1
        indices[i++] = start + nx
        indices[i++] = start + nx + 1
      }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW)
    for (const k of ['Image', 'Depth', 'Fit', 'Framing', 'Camera', 'Yaw', 'Eclipse', 'Grid'])
      this.uniforms[k] = gl.getUniformLocation(program, 'u' + k)!
    gl.uniform1i(this.uniforms.Image, 0)
    gl.uniform1i(this.uniforms.Depth, 1)
    gl.uniform2f(this.uniforms.Grid, nx, ny)
  }
  private texture(image: HTMLImageElement, unit: number) {
    const gl = this.gl
    gl.activeTexture(gl.TEXTURE0 + unit)
    const cached = this.textures.get(image)
    if (cached) {
      gl.bindTexture(gl.TEXTURE_2D, cached)
      return
    }
    const texture = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, texture)
    for (const parameter of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, parameter, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
    gl.generateMipmap(gl.TEXTURE_2D)
    this.textures.set(image, texture)
    if (this.textures.size > 10) {
      const first = this.textures.keys().next().value!
      gl.deleteTexture(this.textures.get(first)!)
      this.textures.delete(first)
    }
  }
  draw(
    image: HTMLImageElement,
    depth: HTMLImageElement,
    move: Move,
    t: number,
    strength: number,
    eclipse: boolean,
    framing = 0.5,
  ) {
    const { gl, canvas, uniforms } = this
    this.texture(image, 0)
    this.texture(depth, 1)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    const fit = (image.width * canvas.height) / (image.height * canvas.width)
    const pos = motion(move, t, strength)
    gl.uniform2f(uniforms.Fit, Math.max(fit, 1), Math.max(1 / fit, 1))
    gl.uniform1f(uniforms.Framing, framing)
    gl.uniform4f(uniforms.Camera, pos.x, pos.y, pos.z, pos.zoom)
    gl.uniform1f(uniforms.Yaw, pos.yaw)
    gl.uniform1f(uniforms.Eclipse, eclipse ? 0.066 * Math.sin(t * 6.28) : 0)
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_INT, 0)
    return canvas
  }
  dispose() {
    this.gl.deleteProgram(this.program)
    this.gl.getExtension('WEBGL_lose_context')?.loseContext()
    this.textures.clear()
  }
}

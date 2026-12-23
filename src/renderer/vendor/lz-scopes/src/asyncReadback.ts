// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
// Asynchronous CPU readback of a browser-decoded picture (camera, screen/window capture, video
// files), #127. Source.cpuFrame() used to draw the <video> into a 2D canvas and call getImageData:
// the main thread waits until the GPU has finished and copies the pixels over – a stall of several
// milliseconds under ANGLE/D3D11 (docs/research/windows-und-ndi.md), at up to 15 times a second
// for every source that any QC check, panel or probe looks at.
//
// Here the picture goes GPU → GPU into a texture, a full-screen pass scales it down (960 px wide at
// most, mip-mapped so a 4K picture is averaged and not sampled) into a render target, and
// readPixels writes it into a pixel pack buffer. A fence marks the end of the GPU work; poll() takes
// the pixels only after the fence has signalled (`clientWaitSync` with timeout 0), so the main
// thread never waits. The result arrives with the next call after the GPU is done (a few ms later);
// the same scheme as the statistics in src/gpuStats.ts.
//
// Row 0 of the result is the top of the picture, like getImageData. The picture is taken as the
// browser hands it over (no colour conversion on upload), like the statistics path.

const VS = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;
// vUv.y = 0 is the bottom row of the target, which readPixels returns first: it must hold the picture's top row,
// and texture row 0 (t = 0) is the top of an uploaded picture.
const FS = `#version 300 es
precision highp float;
uniform sampler2D uTex;
in vec2 vUv;
out vec4 o;
void main() { o = vec4(texture(uTex, vUv).rgb, 1.0); }`;

export class AsyncReadback {
  private gl: WebGL2RenderingContext;
  private prog: WebGLProgram;
  private tex: WebGLTexture;
  private target: WebGLTexture;
  private fbo: WebGLFramebuffer;
  private pbo: WebGLBuffer;
  private fence: WebGLSync | null = null;
  private job: { w: number; h: number } | null = null;
  private size = { w: 0, h: 0 };
  private canvas: OffscreenCanvas | HTMLCanvasElement;

  /** null when WebGL2 is missing. */
  static create(): AsyncReadback | null {
    try {
      const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(1, 1) : document.createElement('canvas');
      const gl = c.getContext('webgl2', { antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false }) as WebGL2RenderingContext | null;
      return gl ? new AsyncReadback(c, gl) : null;
    } catch { return null; }
  }

  private constructor(canvas: OffscreenCanvas | HTMLCanvasElement, gl: WebGL2RenderingContext) {
    this.canvas = canvas;
    this.gl = gl;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
    this.prog = p;
    this.tex = gl.createTexture()!;
    this.target = gl.createTexture()!;
    this.fbo = gl.createFramebuffer()!;
    this.pbo = gl.createBuffer()!;
  }

  /** Context lost (GPU process gone, driver reset): this instance is finished, create a new one. */
  get lost() { return this.gl.isContextLost(); }

  /** A job is still on the GPU. */
  get busy() { return this.job !== null; }

  /** Queues the readback of `el` (sw × sh pixels) scaled to w × h; false while the previous job runs. */
  submit(el: TexImageSource, sw: number, sh: number, w: number, h: number): boolean {
    if (this.job) return false;
    const gl = this.gl;
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    // mip chain only when the picture shrinks by more than 2: a 1080p picture at 960 px is sampled bilinearly like drawImage does
    const mips = sw >= 2 * w;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, el);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (mips) { gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); }
    else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    if (this.size.w !== w || this.size.h !== h) {
      this.size = { w, h };
      gl.bindTexture(gl.TEXTURE_2D, this.target);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.target, 0);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pbo);
      gl.bufferData(gl.PIXEL_PACK_BUFFER, w * h * 4, gl.STREAM_READ);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, this.tex);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, w, h);
    gl.useProgram(this.prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(gl.getUniformLocation(this.prog, 'uTex'), 0);
    gl.disable(gl.BLEND);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pbo);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    this.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    this.job = { w, h };
    return true;
  }

  /** The finished picture (RGBA, row 0 = top), or null while the GPU is still working. Never blocks. */
  poll(): { px: Uint8ClampedArray; w: number; h: number } | null {
    const gl = this.gl;
    if (!this.job || !this.fence) return null;
    const s = gl.clientWaitSync(this.fence, 0, 0);
    if (s !== gl.ALREADY_SIGNALED && s !== gl.CONDITION_SATISFIED) return null;
    gl.deleteSync(this.fence); this.fence = null;
    const { w, h } = this.job;
    this.job = null;
    const px = new Uint8ClampedArray(w * h * 4);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pbo);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, px as unknown as ArrayBufferView);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    return { px, w, h };
  }

  dispose() {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
    this.job = null; this.fence = null;
  }
}

import { attachHand, HandRenderer } from './hand.js';
import type { ParameterId, Puppet, PuppetLayer, Values } from './format.js';
import { HairSprings } from './motion.js';
import { clampValues, jointFrames, moveLayer, noSway, roomFor, type Moved, type Sway } from './rig.js';

const vertex = `#version 300 es
precision highp float;
in vec3 at; in vec3 normal; in vec2 uv; in float tip;
uniform vec4 view; uniform vec2 pixels; uniform float ink; uniform float face;
out vec2 st; out float facing; out float dist;
void main() {
  dist = tip; st = uv; facing = face * normal.z;
  // Depth towards the viewer. 2 m either way is far more than a figure needs.
  gl_Position = vec4((at.x - view.x) * view.z, (at.y - view.y) * view.w, -at.z * .5, 1.);
  if (ink > 0.) { float l = max(.27, length(normal.xy)); gl_Position.xy += normal.xy / l * ink * 2. / pixels; gl_Position.z += .0002 + .00035 * face; }
}`;
const fragment = `#version 300 es
precision highp float;
in vec2 st; in float facing; in float dist; out vec4 color;
uniform sampler2D art; uniform vec4 line; uniform bool soft; uniform float opacity; uniform float palm;
void main() {
  vec4 c = texture(art, st);
  // Thin folds of a face turn away for a moment. Only its outline is drawn.
  if (line.a > 0.) { if (facing > .65) discard; color = vec4(line.rgb, 1.); return; }
  if (soft) { if (c.a < .004) discard; color = c * opacity * (1. - palm * smoothstep(-.0006,.0006,dist)); return; }
  if (c.a < .5) discard;
  // The picture's colour is already multiplied by its edge.
  color = vec4(c.rgb / c.a, 1.);
}`;

interface Drawn { hand?: ReturnType<typeof attachHand>; layer: PuppetLayer; moved: Moved; array: WebGLVertexArrayObject; at: WebGLBuffer; normal: WebGLBuffer; count: number; ink: { rgb: [number, number, number]; width: number } | null }

/** Draws a puppet with WebGL 2. One draw a layer, and one more for its outline. */
export class PuppetPlayer {
  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private readonly layers: Drawn[] = [];
  private readonly textures: WebGLTexture[] = [];
  private readonly hands?: HandRenderer;
  private readonly springs: HairSprings;
  private readonly spot: Record<string, WebGLUniformLocation | null> = {};
  private readonly sway: Sway = noSway();
  values: Values = {};
  private shown: ReadonlySet<string> | null = null;
  /** Hair swings with the head. */
  physics = true;
  /** The part of the canvas in view. Starts as all of it. */
  view: { x: number; y: number; height: number };
  background: [number, number, number, number] = [0, 0, 0, 0];

  static async open(canvas: HTMLCanvasElement | OffscreenCanvas, puppet: Puppet): Promise<PuppetPlayer> {
    const pictures = await Promise.all(puppet.pictures.map(({ bytes, type }) => createImageBitmap(new Blob([bytes as BlobPart], { type }), { premultiplyAlpha: 'premultiply', colorSpaceConversion: 'none' })));
    return new PuppetPlayer(canvas, puppet, pictures);
  }

  private constructor(readonly canvas: HTMLCanvasElement | OffscreenCanvas, readonly puppet: Puppet, pictures: ImageBitmap[]) {
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, stencil: true, premultipliedAlpha: true, preserveDrawingBuffer: true }) as WebGL2RenderingContext | null;
    if (!gl) throw new Error('This browser cannot draw puppets. It needs WebGL 2.');
    this.gl = gl; this.springs = new HairSprings(puppet);
    const { left, right, bottom, top } = puppet.header.canvas;
    this.view = { x: (left + right) / 2, y: (bottom + top) / 2, height: top - bottom };
    this.program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type)!; gl.shaderSource(shader, source); gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error('The puppet drawing code did not compile: ' + gl.getShaderInfoLog(shader));
      gl.attachShader(this.program, shader); gl.deleteShader(shader);
    }
    gl.linkProgram(this.program);
    for (const name of ['view', 'pixels', 'ink', 'face', 'line', 'soft', 'art', 'opacity', 'palm']) this.spot[name] = gl.getUniformLocation(this.program, name);
    for (const picture of pictures) {
      const texture = gl.createTexture(); this.textures.push(texture);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture); picture.close();
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    const buffer = (data: ArrayBufferView | number, name: string | null, width: number, target: number = gl.ARRAY_BUFFER) => {
      const made = gl.createBuffer(); gl.bindBuffer(target, made);
      if (typeof data === 'number') gl.bufferData(target, data, gl.DYNAMIC_DRAW); else gl.bufferData(target, data, gl.STATIC_DRAW);
      if (name) { const slot = gl.getAttribLocation(this.program, name); if (slot >= 0) { gl.enableVertexAttribArray(slot); gl.vertexAttribPointer(slot, width, gl.FLOAT, false, 0, 0); } }
      return made;
    };
    for (const layer of puppet.layers) {
      const array = gl.createVertexArray(); gl.bindVertexArray(array);
      const at = buffer(layer.points.byteLength, 'at', 3), normal = buffer(layer.points.byteLength, 'normal', 3);
      buffer(layer.uvs, 'uv', 2); buffer(layer.triangles, null, 0, gl.ELEMENT_ARRAY_BUFFER);
      const { ink } = layer.part;
      const hand = layer.part.hand && attachHand(puppet,layer);
      if (hand) buffer(hand.distance,'tip',1);
      this.layers.push({ layer, hand, moved: roomFor(layer), array, at, normal, count: layer.triangles.length, ink: ink ? { rgb: [1, 3, 5].map((i) => parseInt(ink.color.slice(i, i + 2), 16) / 255) as [number, number, number], width: ink.width } : null });
    }
    gl.bindVertexArray(null);
    if (this.layers.some((d) => d.hand)) this.hands = new HandRenderer(gl);
  }

  set(values: Values) { Object.assign(this.values, values); }
  get(id: ParameterId) { return this.values[id] ?? 0; }

  /** Moves everything on by `seconds` and draws it. */
  draw(seconds = 0) {
    const { gl, puppet } = this, { width, height } = this.canvas, v = clampValues(this.values, puppet.header.limits), frames = jointFrames(puppet, v);
    if (this.physics) this.sway.set(this.springs.update(this.values, seconds)); else this.sway.fill(0);
    gl.viewport(0, 0, width, height);
    const [r, g, b, a] = this.background;
    gl.clearColor(r * a, g * a, b * a, a); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.enable(gl.CULL_FACE); gl.useProgram(this.program);
    const sy = 2 / this.view.height, sx = (sy * height) / width;
    gl.uniform4f(this.spot.view!, this.view.x, this.view.y, sx, sy); gl.uniform2f(this.spot.pixels!, width, height); gl.uniform1i(this.spot.art!, 0);
    gl.uniform1f(this.spot.opacity!, 1);
    if (puppet.header.drawing === 'painted') return this.paint(v, frames);
    const shown = this.layers.filter(({ layer }) => (this.shown ? this.shown.has(layer.part.id) : layer.part.visible));
    for (const d of shown) {
      moveLayer(puppet, d.layer, v, this.sway, d.moved, frames);
      gl.bindVertexArray(d.array);
      gl.bindBuffer(gl.ARRAY_BUFFER, d.at); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d.moved.points);
      gl.bindBuffer(gl.ARRAY_BUFFER, d.normal); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d.moved.normals);
      gl.bindTexture(gl.TEXTURE_2D, this.textures[d.layer.part.texture]!);
      if (d.layer.part.role === 'lashes') continue;
      gl.cullFace(gl.BACK); gl.uniform1f(this.spot.ink!, 0); gl.uniform4f(this.spot.line!, 0, 0, 0, 0); gl.uniform1i(this.spot.soft!, 0);
      if (d.layer.part.role === 'clothing') gl.disable(gl.CULL_FACE); else gl.enable(gl.CULL_FACE);
      gl.drawElements(gl.TRIANGLES, d.count, gl.UNSIGNED_INT, 0);
    }
    // Outlines last: the far side of each layer, a little larger, showing only around its edge.
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.FRONT);
    for (const d of shown) {
      if (!d.ink) continue;
      gl.bindVertexArray(d.array); gl.uniform1f(this.spot.face!, Number(d.layer.part.role === 'face')); gl.uniform1f(this.spot.ink!, d.ink.width * (d.layer.part.role === 'face' ? 0.77 : 1) * (height / this.view.height) / 520); gl.uniform4f(this.spot.line!, ...d.ink.rgb, 1);
      gl.drawElements(gl.TRIANGLES, d.count, gl.UNSIGNED_INT, 0);
    }
    // Lashes have soft edges, so they are drawn over everything that is behind them.
    gl.uniform1f(this.spot.ink!, 0); gl.uniform4f(this.spot.line!, 0, 0, 0, 0); gl.uniform1i(this.spot.soft!, 1);
    gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    for (const d of shown) {
      if (d.layer.part.role !== 'lashes') continue;
      gl.bindVertexArray(d.array); gl.bindTexture(gl.TEXTURE_2D, this.textures[d.layer.part.texture]!);
      gl.drawElements(gl.TRIANGLES, d.count, gl.UNSIGNED_INT, 0);
    }
    gl.depthMask(true); gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  /** Soft-edged art, laid on each other from back to front. A clipped layer shows only on the one that holds it. */
  private paint(v: Required<Values>, frames: ReturnType<typeof jointFrames>) {
    const { gl, puppet } = this, by = new Map(this.layers.map((d) => [d.layer.part.id, d]));
    for (const d of this.layers) {
      moveLayer(puppet, d.layer, v, this.sway, d.moved, frames);
      gl.bindBuffer(gl.ARRAY_BUFFER, d.at); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d.moved.points);
    }
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform1f(this.spot.ink!, 0); gl.uniform4f(this.spot.line!, 0, 0, 0, 0);
    const lay = (d: Drawn) => { gl.bindVertexArray(d.array); gl.bindTexture(gl.TEXTURE_2D, this.textures[d.layer.part.texture]!); gl.drawElements(gl.TRIANGLES, d.count, gl.UNSIGNED_INT, 0); };
    for (const d of this.layers) {
      const { id, visible, clip, fade } = d.layer.part, holder = clip === undefined ? undefined : by.get(clip);
      if (!(this.shown ? this.shown.has(id) : visible)) continue;
      if (!this.shown && holder && !holder.layer.part.visible) continue;
      const [start, end] = fade?.range ?? [0, 1];
      const progress = fade ? Math.min(1, Math.max(0, (v[fade.channel] - start) / (end - start))) : 0;
      const alpha = fade && !this.shown ? (fade.reverse ? 1 - progress : progress) : 1;
      if (alpha <= 0) continue;
      let palm = 0;
      if (d.hand && this.hands) {
        const frame = d.hand.axes(d.moved,v);
        palm = Math.min(1,Math.max(0,frame.activity/0.145));
        palm = palm*palm*(3-2*palm);
        if (palm > 0) {
          const {x,y,height} = this.view;
          this.hands.draw(d.hand,frame,palm*alpha,[x,y,2*this.canvas.height/this.canvas.width/height,2/height]);
          gl.useProgram(this.program);
        }
      }
      gl.uniform1f(this.spot.palm!,palm);
      gl.uniform1f(this.spot.opacity!, alpha);
      if (holder) {
        gl.enable(gl.STENCIL_TEST); gl.clearStencil(0); gl.clear(gl.STENCIL_BUFFER_BIT); gl.colorMask(false, false, false, false);
        gl.stencilFunc(gl.ALWAYS, 1, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE); gl.uniform1i(this.spot.soft!, 0); lay(holder);
        gl.colorMask(true, true, true, true); gl.stencilFunc(gl.EQUAL, 1, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
      }
      gl.uniform1i(this.spot.soft!, 1); lay(d);
      if (holder) gl.disable(gl.STENCIL_TEST);
    }
    gl.disable(gl.BLEND); gl.bindVertexArray(null);
  }

  /** Shows only these layers, or every visible one again. Exports use it to draw one layer at a time. */
  only(ids: ReadonlySet<string> | null) { this.shown = ids; }

  dispose() {
    const { gl } = this;
    for (const d of this.layers) { gl.deleteVertexArray(d.array); gl.deleteBuffer(d.at); gl.deleteBuffer(d.normal); }
    for (const t of this.textures) gl.deleteTexture(t);
    this.hands?.dispose();
    gl.deleteProgram(this.program); gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

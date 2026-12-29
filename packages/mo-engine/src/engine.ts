// The Rust module (crates/mo-wasm) and the TypeScript code behind one interface. They give the same results, so a caller
// only notices the speed. The module is fetched when something first asks for it, never with the page.
import { OutlineCanvas, type OutlineCamera, type OutlineRenderer, type OutlineShape } from './outline.js';
import { createTissueSolver, DEFAULT_PARAMS, SIDE_VALUES, type SideInput, type TissueParams, type TissueSolver } from './tissue.js';

export interface Engine {
  readonly kind: 'wasm' | 'script';
  /** Sides in order: the character's right, then left. */
  createTissueSolver(sides: readonly [SideInput, SideInput], params?: TissueParams): TissueSolver;
  createOutline(size: number): OutlineRenderer;
}

export const scriptEngine: Engine = { kind: 'script', createTissueSolver, createOutline: (size) => new OutlineCanvas(size) };

/** Must equal VERSION in crates/mo-wasm/src/lib.rs. */
export const ENGINE_VERSION = 1;

interface Module {
  memory: WebAssembly.Memory;
  version(): number;
  numbers(n: number): number; floats(n: number): number; indices(n: number): number;
  tissue_new(rightPoints: number, rightTriangles: number): number; tissue_free(id: number): void; tissue_params(id: number): void; tissue_reset(id: number): void; tissue_advance(id: number): number;
  outline_new(size: number): number; outline_free(id: number): void; outline_clear(id: number, all: number): void; outline_draw(id: number, front: number): void; outline_read(id: number, front: number, mirror: number): number;
}

/** Compiles the module. Fails when it is blocked, damaged, of another version, or not supported here. */
export async function wasmEngine(source: BufferSource | Response | PromiseLike<Response>): Promise<Engine> {
  let bytes = source as BufferSource;
  if (!(source instanceof ArrayBuffer) && !ArrayBuffer.isView(source)) {
    const response = await (source as Response | PromiseLike<Response>);
    if (!response.ok) throw new Error(`The engine could not be loaded (${response.status}).`);
    bytes = await response.arrayBuffer();
  }
  const m = (await WebAssembly.instantiate(bytes, {})).instance.exports as unknown as Module;
  if (typeof m.version !== 'function' || m.version() !== ENGINE_VERSION) throw new Error('The engine is another version than this page.');
  return {
    kind: 'wasm',
    createTissueSolver: (sides, params = DEFAULT_PARAMS) => new WasmTissue(m, sides, params),
    createOutline: (size) => new WasmOutline(m, size),
  };
}

let loading: Promise<Engine> | null = null;
/** The fast engine if it loads, else the TypeScript one. Asks once a page. */
export function loadEngine(url: string | URL, warn: (reason: unknown) => void = () => {}): Promise<Engine> {
  return (loading ??= (async () => {
    try { return await wasmEngine(fetch(url)); } catch (reason) { warn(reason); return scriptEngine; }
  })());
}

const listOf = ({ frequency, damping, axial, upper, inner, lower, gain }: TissueParams) => [frequency, damping, axial, upper, inner, lower, gain];
// Memory may move whenever the module asks for more, so views are made after the last call that can do that.
const write = (m: Module, values: ArrayLike<number>) => { const at = m.numbers(Math.max(values.length, 2 * SIDE_VALUES)); new Float64Array(m.memory.buffer, at, values.length).set(values); return at; };

class WasmTissue implements TissueSolver {
  readonly output = new Float64Array(2 * SIDE_VALUES);
  private readonly id: number;
  private open = true;

  constructor(private readonly m: Module, sides: readonly [SideInput, SideInput], params: TissueParams) {
    const list = listOf(params), indices: number[] = [];
    for (const { shape } of sides) list.push(...shape.centre, ...shape.radius, shape.depth, shape.volume);
    for (const { skin } of sides) if (skin) { for (let i = 0; i < skin.positions.length; i++) list.push(skin.positions[i]!); for (let i = 0; i < skin.triangles.length; i++) indices.push(skin.triangles[i]!); }
    write(m, list);
    const at = m.indices(indices.length);
    new Uint32Array(m.memory.buffer, at, indices.length).set(indices);
    this.id = m.tissue_new(sides[0].skin?.positions.length ?? 0, sides[0].skin?.triangles.length ?? 0);
    this.reset();
  }
  setParams(params: TissueParams) { if (this.open) { write(this.m, listOf(params)); this.m.tissue_params(this.id); } }
  advance(position: ArrayLike<number>, rotation: ArrayLike<number>, seconds: number): number {
    if (!this.open) return 0;
    const at = write(this.m, [position[0]!, position[1]!, position[2]!, rotation[0]!, rotation[1]!, rotation[2]!, rotation[3]!, seconds]), steps = this.m.tissue_advance(this.id);
    this.output.set(new Float64Array(this.m.memory.buffer, at, this.output.length));
    return steps;
  }
  // A pose that is not a number starts the solver again and gives its rest.
  reset() { this.advance([Number.NaN, 0, 0], [0, 0, 0, 1], 0); }
  dispose() { if (this.open) this.m.tissue_free(this.id); this.open = false; }
}

class WasmOutline implements OutlineRenderer {
  private readonly id: number;
  private open = true;
  constructor(private readonly m: Module, readonly size: number) { this.id = m.outline_new(size); }
  clear() { this.use().outline_clear(this.id, 1); }
  clearFront() { this.use().outline_clear(this.id, 0); }
  drawSolid(shape: OutlineShape, camera: OutlineCamera) { this.draw(shape, camera, 0); }
  drawFront(shape: OutlineShape, camera: OutlineCamera) { this.draw(shape, camera, 1); }
  read(part: 'all' | 'front', mirror = false): Uint8Array {
    const m = this.use(), at = m.outline_read(this.id, part === 'front' ? 1 : 0, mirror ? 1 : 0);
    return new Uint8Array(m.memory.buffer, at, this.size * this.size).slice();
  }
  dispose() { if (this.open) this.m.outline_free(this.id); this.open = false; }

  private use() { if (!this.open) throw new Error('This outline was disposed.'); return this.m; }
  private draw({ positions, triangles }: OutlineShape, { x, y, z, half, distance, yaw, pitch, snap = 0 }: OutlineCamera, front: number) {
    const m = this.use(), floats = m.floats(positions.length), indices = m.indices(triangles.length);
    write(m, [x, y, z, half, distance, Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch), snap]);
    new Float32Array(m.memory.buffer, floats, positions.length).set(positions);
    new Uint32Array(m.memory.buffer, indices, triangles.length).set(triangles);
    m.outline_draw(this.id, front);
  }
}

// The Rust engine must give what the TypeScript one gives. Speed is measured by scripts, not here.
import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { BoxGeometry, SphereGeometry } from 'three';
import {
  controlsToParams, moves, sampleSide, scriptEngine, tissuePresets, wasmEngine, type Engine, type MoveId, type OutlineCamera, type OutlineShape, type TissuePresetId,
} from '@character-studio/mo-engine';

const bytes = () => Uint8Array.from(readFileSync('packages/mo-engine/wasm/mo-engine.wasm'));
let fast: Engine;
beforeAll(async () => { fast = await wasmEngine(bytes()); });

describe('tissue in Rust', () => {
  const sides = [sampleSide(-1), sampleSide(1)] as const;
  it.each(Object.keys(tissuePresets) as TissuePresetId[])('moves like the TypeScript one in every move: %s', (preset) => {
    const params = controlsToParams(tissuePresets[preset].controls);
    for (const move of Object.keys(moves) as MoveId[]) {
      const a = scriptEngine.createTissueSolver([sides[0], sides[1]], params), b = fast.createTissueSolver([sides[0], sides[1]], params);
      let worst = 0, most = 0;
      for (let i = 0; i <= 180; i++) {
        const { position, rotation } = moves[move](i / 60);
        expect(b.advance(position, rotation, i ? 1 / 60 : 0)).toBe(a.advance(position, rotation, i ? 1 / 60 : 0));
        a.output.forEach((v, k) => { worst = Math.max(worst, Math.abs(v - b.output[k]!)); most = Math.max(most, Math.abs(k % 13 < 9 ? v : 0)); });
      }
      if (move !== 'still') expect(most, move).toBeGreaterThan(0.0005);
      // A thousandth of a micrometer.
      expect(worst, move).toBeLessThan(1e-9);
      a.dispose(); b.dispose();
    }
  });

  it('resets, changes settings and keeps characters apart', () => {
    const run = (e: Engine) => {
      const one = e.createTissueSolver([sides[0], sides[1]]), two = e.createTissueSolver([{ shape: sides[0].shape }, sides[1]]), seen: number[] = [];
      for (let i = 0; i < 90; i++) {
        const { position, rotation } = moves.run(i / 60);
        if (i === 30) one.setParams(controlsToParams(tissuePresets.heavy.controls));
        if (i === 60) two.reset();
        seen.push(one.advance(position, rotation, 1 / 60), two.advance(position, rotation, 1 / 45), ...one.output, ...two.output);
      }
      one.dispose(); one.dispose();
      seen.push(...e.createTissueSolver([sides[0], sides[1]]).output, two.advance([Number.NaN, 0, 0], [0, 0, 0, 1], 1 / 60), ...two.output);
      return seen;
    };
    const [a, b] = [run(scriptEngine), run(fast)];
    expect(b).toHaveLength(a.length);
    expect(Math.max(...a.map((v, i) => Math.abs(v - b[i]!)))).toBeLessThan(1e-9);
  });
});

describe('outline in Rust', () => {
  const shape = (g: BoxGeometry | SphereGeometry): OutlineShape => ({ positions: g.getAttribute('position').array, triangles: g.index!.array });
  const body = [shape(new SphereGeometry(0.3, 60, 40)), shape(new BoxGeometry(0.2, 0.9, 0.15).rotateZ(0.3))], hair = [shape(new SphereGeometry(0.31, 40, 30).translate(0.03, 0.05, -0.02)), shape(new SphereGeometry(0.1, 20, 20).translate(-0.3, 0.2, 0.2))];
  const cameras: OutlineCamera[] = [0, 1, 2, 3, 4, 5].map((i) => ({ x: 0.02 * i, y: 0.01, z: 0, half: 0.6 - 0.09 * i, distance: i === 5 ? 0.35 : 7 - i, yaw: 1.1 * i, pitch: 0.15 * i, snap: i % 2 ? 16 : 0 }));

  it.each([64, 200, 384])('draws the same pixels at size %i', (size) => {
    const canvases = [scriptEngine.createOutline(size), fast.createOutline(size)], shown: number[] = [];
    for (const camera of cameras) {
      const seen = canvases.map((c) => {
        c.clear();
        for (const s of body) c.drawSolid(s, camera);
        for (const s of hair) c.drawFront(s, camera);
        const all = [c.read('all'), c.read('front'), c.read('all', true)];
        c.clearFront(); c.drawFront(hair[1]!, camera);
        return [...all, c.read('front')];
      });
      shown.push(seen[0]![1]!.reduce((s, v) => s + v, 0));
      for (const [k, mask] of seen[0]!.entries()) expect(Buffer.compare(mask, seen[1]![k]!), `mask ${k}`).toBe(0);
    }
    // Hair shows in most views, and is hidden in at least one.
    expect(shown.filter((n) => n > size).length).toBeGreaterThanOrEqual(4);
    expect(Math.min(...shown)).toBe(0);
    for (const c of canvases) c.dispose();
  });

  it('gives its memory back', async () => {
    const exports: { memory?: WebAssembly.Memory } = {}, instantiate = WebAssembly.instantiate;
    const spy = vi.spyOn(WebAssembly, 'instantiate').mockImplementation((async (b: BufferSource) => { const made = await instantiate(b, {}); Object.assign(exports, made.instance.exports); return made; }) as never);
    const engine = await wasmEngine(bytes()); spy.mockRestore();
    const round = () => { const c = engine.createOutline(384), t = engine.createTissueSolver([sampleSide(-1), sampleSide(1)]); c.drawSolid(body[0]!, cameras[0]!); c.read('all'); c.dispose(); t.dispose(); };
    for (let i = 0; i < 5; i++) round();
    const before = exports.memory!.buffer.byteLength;
    for (let i = 0; i < 200; i++) round();
    expect(exports.memory!.buffer.byteLength).toBe(before);
  });
});

describe('loading', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });
  const load = async (reply: () => Promise<Response>) => {
    vi.resetModules();
    const fetched = vi.fn(reply), warn = vi.fn(); vi.stubGlobal('fetch', fetched);
    const { loadEngine } = await import('../../packages/mo-engine/src/engine'), [engine] = await Promise.all([loadEngine('/engine.wasm', warn), loadEngine('/engine.wasm', warn)]);
    return { engine, fetched, warn };
  };

  it('uses the module, and fetches it once', async () => {
    const { engine, fetched, warn } = await load(async () => new Response(bytes()));
    expect(engine.kind).toBe('wasm'); expect(fetched).toHaveBeenCalledTimes(1); expect(warn).not.toHaveBeenCalled();
  });
  it.each([
    ['blocked', async () => { throw new TypeError('Failed to fetch'); }], ['missing', async () => new Response('no', { status: 404 })], ['a web page instead', async () => new Response('<!doctype html>')],
    // The smallest module: valid, but not ours.
    ['another module', async () => new Response(Uint8Array.of(0, 97, 115, 109, 1, 0, 0, 0))],
  ] as [string, () => Promise<Response>][])('works without it: %s', async (_, reply) => {
    const { engine, warn } = await load(reply);
    expect(engine.kind).toBe('script'); expect(warn).toHaveBeenCalledTimes(1);
    const solver = engine.createTissueSolver([sampleSide(-1), sampleSide(1)]), canvas = engine.createOutline(64);
    solver.advance([0, 1, 0], [0, 0, 0, 1], 0); solver.advance([0, 1.02, 0], [0, 0, 0, 1], 1 / 60);
    expect(solver.advance([0, 1, 0], [0, 0, 0, 1], 1 / 60)).toBe(16);
    canvas.drawSolid(body(), { x: 0, y: 0, z: 0, half: 0.5, distance: 7, yaw: 0, pitch: 0 });
    expect(canvas.read('all').some(Boolean)).toBe(true);
  });
  it('works without it: no WebAssembly', async () => {
    vi.stubGlobal('WebAssembly', undefined);
    const { engine } = await load(async () => new Response(bytes()));
    expect(engine.kind).toBe('script');
  });
  const body = (): OutlineShape => { const g = new SphereGeometry(0.2); return { positions: g.getAttribute('position').array, triangles: g.index!.array }; };
});

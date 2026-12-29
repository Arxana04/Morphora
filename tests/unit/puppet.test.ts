import { describe, expect, it } from 'vitest';
import {
  blinkAt, bleed, chart, checkPuppet, clampValues, HairSprings, Idle, jointFrames, largestJump, moveLayer, noSway, pack, readPuppet, roomFor, safetyPoses, savePuppet, writePsd, writePuppet, zip, type LayerInput, type PuppetInput,
} from '@character-studio/puppet';
import { loopValues } from '../../apps/creator/src/puppet/exports';

const PNG = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);
/** An egg-shaped head with two eyes and a curtain of hair. */
function ball(centre: [number, number, number], r: [number, number, number], rows = 8): Pick<LayerInput, 'points' | 'normals' | 'uvs' | 'triangles' | 'weights'> {
  const points: number[] = [], normals: number[] = [], uvs: number[] = [], triangles: number[] = [], wide = 2 * rows;
  for (let y = 0; y <= rows; y++) for (let x = 0; x <= wide; x++) {
    const a = (y / rows) * Math.PI, b = (x / wide) * 2 * Math.PI, n = [Math.sin(a) * Math.sin(b), Math.cos(a), Math.sin(a) * Math.cos(b)] as const;
    points.push(centre[0] + r[0] * n[0], centre[1] + r[1] * n[1], centre[2] + r[2] * n[2]); normals.push(...n.map((v) => Math.round(127 * v))); uvs.push(x / wide, y / rows);
    if (x < wide && y < rows) { const i = y * (wide + 1) + x; triangles.push(i, i + wide + 1, i + 1, i + 1, i + wide + 1, i + wide + 2); }
  }
  const n = points.length / 3;
  return { points: Float32Array.from(points), normals: Int8Array.from(normals), uvs: Float32Array.from(uvs), triangles: Uint32Array.from(triangles), weights: Uint8Array.from({ length: 3 * n }, (_, i) => (i % 3 === 2 ? 255 : 0)) };
}
function input(): PuppetInput {
  const face = ball([0, 1.6, 0], [0.08, 0.11, 0.09]), hair = ball([0, 1.6, -0.01], [0.1, 0.14, 0.1]), eye = (x: number) => ball([x, 1.61, 0.07], [0.014, 0.014, 0.014], 4);
  return {
    name: 'Egg', canvas: { left: -0.5, right: 0.5, bottom: 1, top: 1.9 }, joints: [[0, 1, 0], [0, 1.42, 0], [0, 1.5, 0]], eyes: [[0.03, 1.61, 0.07], [-0.03, 1.61, 0.07]], limits: { yaw: 30, pitch: 20 },
    layers: [
      { id: 'Face', role: 'face', texture: 0, ...face, shapes: [{ id: 'mouth.smile', points: Uint32Array.of(3, 4), offsets: Float32Array.of(0, 0.01, 0, 0, 0.01, 0) }], ink: { color: '#572f3c', width: 1.4 } },
      { id: 'Left eye', role: 'eyes', texture: 0, eye: 0, ...eye(0.03), shapes: [] }, { id: 'Right eye', role: 'eyes', texture: 0, eye: 1, ...eye(-0.03), shapes: [] },
      { id: 'Hair', role: 'hair', texture: 0, ...hair, sway: new Uint8Array(hair.points.length / 3).fill(120), shapes: [] },
    ],
    pictures: [{ type: 'image/png', bytes: PNG, size: 8 }],
  };
}
const puppet = () => readPuppet(writePuppet(input()));

describe('puppet file', () => {
  it('comes back unchanged, also after a second save', () => {
    const a = puppet(), b = readPuppet(savePuppet(a)), first = input().layers;
    expect(b.header).toEqual(a.header);
    a.layers.forEach((l, i) => { expect(l.points).toEqual(first[i]!.points); expect(l.triangles).toEqual(first[i]!.triangles); expect(b.layers[i]).toEqual(l); });
    expect(b.pictures[0]!.bytes).toEqual(PNG);
  });
  it('keeps a changed setting', () => {
    const a = puppet();
    expect(readPuppet(savePuppet({ ...a, header: { ...a.header, hair: { frequency: 3, damping: 0.9 } } })).header.hair).toEqual({ frequency: 3, damping: 0.9 });
  });
  it('refuses damaged and strange files with a reason', () => {
    const file = writePuppet(input());
    expect(() => readPuppet(new Uint8Array(40))).toThrow('not a Morphora puppet');
    expect(() => readPuppet(file.slice(0, -8))).toThrow('incomplete');
    const newer = file.slice(); newer[4] = 9;
    expect(() => readPuppet(newer)).toThrow('newer');
    const odd = file.slice(); odd[17] = 0;
    expect(() => readPuppet(odd)).toThrow('damaged');
    const missing = input(); missing.layers[0]!.triangles[0] = 99_999;
    expect(() => readPuppet(writePuppet(missing))).toThrow('missing point');
    const broken = input(); broken.layers[0]!.points[0] = NaN;
    expect(() => readPuppet(writePuppet(broken))).toThrow('not a number');
  });
});

describe('puppet movement', () => {
  it('rests exactly on the art', () => {
    const p = puppet();
    for (const l of p.layers) moveLayer(p, l, clampValues({}), noSway(), roomFor(l)).points.forEach((v, i) => expect(v).toBeCloseTo(l.points[i]!, 6));
  });
  it('turns the whole head as one solid shape, to the promised angle', () => {
    const p = puppet(), [, , head] = jointFrames(p, clampValues({ 'head.yaw': 30 }));
    // The nose direction, (0, 0, 1), turned by 30 degrees to the viewer's right.
    expect(head[2]).toBeCloseTo(Math.sin(Math.PI / 6), 6); expect(head[10]).toBeCloseTo(Math.cos(Math.PI / 6), 6);
    const up = jointFrames(p, clampValues({ 'head.pitch': 20 }))[2];
    expect(up[6]).toBeGreaterThan(0.3);
    const l = p.layers[0]!, a = moveLayer(p, l, clampValues({ 'head.yaw': -30, 'head.pitch': 20, 'head.roll': 15 }), noSway(), roomFor(l)).points, far = (q: Float32Array, i: number, j: number) => Math.hypot(q[3 * i]! - q[3 * j]!, q[3 * i + 1]! - q[3 * j + 1]!, q[3 * i + 2]! - q[3 * j + 2]!);
    for (const [i, j] of [[0, 60], [20, 90], [33, 101]] as const) expect(far(a, i, j)).toBeCloseTo(far(l.points, i, j), 5);
  });
  it('never passes its limits and ignores bad numbers', () => {
    expect(clampValues({ 'head.yaw': 90, 'head.pitch': -90, 'mouth.open': 7, 'gaze.x': NaN }, { yaw: 18, pitch: 12 })).toMatchObject({ 'head.yaw': 18, 'head.pitch': -12, 'mouth.open': 1, 'gaze.x': 0 });
  });
  it('holds all 13 safety poses and moves without jumps', () => {
    expect(Object.keys(safetyPoses)).toHaveLength(13);
    expect(checkPuppet(puppet())).toEqual([]);
    // 200 steps over the whole range: a head of 20 cm moves at most a few millimetres a step.
    expect(largestJump(puppet(), 200)).toBeLessThan(0.004);
  });
  it('reports a torn layer and hair that has left the head', () => {
    const torn = input(); torn.layers[0]!.shapes = [{ id: 'mouth.open', points: Uint32Array.of(30), offsets: Float32Array.of(0.4, 0, 0) }];
    expect(checkPuppet(readPuppet(writePuppet(torn))).some((f) => f.problem.includes('torn'))).toBe(true);
    const loose = input(), hair = loose.layers[3]!; hair.points = hair.points.map((v, i) => (i % 3 === 0 ? v + 0.6 : v)); delete hair.sway;
    expect(checkPuppet(readPuppet(writePuppet(loose))).some((f) => f.problem.includes('left the head'))).toBe(true);
  });
});

describe('puppet life', () => {
  it('repeats exactly for the same seed and differs for another', () => {
    const run = (seed: number) => { const idle = new Idle(seed); return Array.from({ length: 300 }, (_, i) => idle.at(i / 30)); };
    expect(run(4)).toEqual(run(4)); expect(run(4)).not.toEqual(run(5));
    // Asking out of order changes nothing.
    const a = new Idle(4), late = a.at(9.5); a.at(1); expect(a.at(9.5)).toEqual(late);
  });
  it('blinks fully shut and open again', () => {
    expect(Math.max(...Array.from({ length: 240 }, (_, i) => blinkAt(i / 1000)))).toBe(1);
    expect(blinkAt(0)).toBe(0); expect(blinkAt(0.3)).toBe(0);
  });
  it('loops: the last frame leads into the first', () => {
    const v = loopValues(3, 4, 120, { 'mouth.smile': 0.5 }), gap = (a: (typeof v)[0], b: (typeof v)[0]) => Math.abs(a['head.yaw']! - b['head.yaw']!);
    expect(gap(v.at(-1)!, v[0]!)).toBeLessThan(1); expect(v.every((x) => x['mouth.smile'] === 0.5)).toBe(true);
  });
  it('swings hair the same at 30, 60 and 120 frames a second, within 5%', () => {
    const run = (fps: number) => {
      const springs = new HairSprings(puppet()), seen: number[] = [];
      for (let i = 0; i <= 2 * fps; i++) { const t = i / fps; springs.update({ 'head.yaw': 25 * Math.sin(3 * t) ** 3 }, i ? 1 / fps : 0); if (i % (fps / 30) === 0) seen.push(springs.sway[2]!); }
      return seen;
    };
    const [a, b, c] = [run(30), run(60), run(120)], most = Math.max(...c.map(Math.abs));
    expect(most).toBeGreaterThan(0.002);
    c.forEach((v, i) => { expect(Math.abs(b[i]! - v)).toBeLessThan(0.05 * most); expect(Math.abs(a[i]! - v)).toBeLessThan(0.05 * most); });
  });
  it('comes to rest', () => {
    const springs = new HairSprings(puppet());
    springs.update({}, 0); springs.update({ 'head.yaw': 20 }, 1 / 60);
    expect(springs.sway.some((v) => Math.abs(v) > 1e-4)).toBe(true);
    for (let i = 0; i < 600; i++) springs.update({ 'head.yaw': 20 }, 1 / 60);
    for (const v of springs.sway) expect(Math.abs(v)).toBeLessThan(1e-4);
  });
});

describe('puppet pictures', () => {
  it('gives every triangle its own place, the right way round', () => {
    const { points, triangles } = ball([0, 0, 0], [0.1, 0.1, 0.1]), size = 256, { parts: [part] } = chart([{ points, triangles }], size), owner = new Int32Array(size * size).fill(-1), t = part!.triangles;
    let clashes = 0;
    for (let i = 0; i < t.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => [part!.uvs[2 * t[i + k]!]! * size, part!.uvs[2 * t[i + k]! + 1]! * size]) as [number[], number[], number[]];
      const area = (p: number[], q: number[], r: number[]) => (q[0]! - p[0]!) * (r[1]! - p[1]!) - (q[1]! - p[1]!) * (r[0]! - p[0]!);
      expect(area(a, b, c)).toBeGreaterThanOrEqual(-1e-6);
      for (const p of [a, b, c]) for (const v of p) { expect(v).toBeGreaterThanOrEqual(2); expect(v).toBeLessThanOrEqual(size - 2); }
      for (let y = Math.floor(Math.min(a[1]!, b[1]!, c[1]!)); y <= Math.max(a[1]!, b[1]!, c[1]!); y++) for (let x = Math.floor(Math.min(a[0]!, b[0]!, c[0]!)); x <= Math.max(a[0]!, b[0]!, c[0]!); x++) {
        const p = [x + 0.5, y + 0.5];
        if (area(a, b, p) > 0.01 && area(b, c, p) > 0.01 && area(c, a, p) > 0.01) { if (owner[y * size + x]! >= 0) clashes++; owner[y * size + x] = i; }
      }
    }
    expect(clashes).toBe(0);
  });
  it('packs boxes without overlap, or says they do not fit', () => {
    const boxes = Array.from({ length: 60 }, (_, i) => ({ w: 5 + (i * 7) % 23, h: 4 + (i * 11) % 19, x: 0, y: 0 }));
    expect(pack(boxes, 160)).toBe(true);
    for (const [i, a] of boxes.entries()) { expect(a.x + a.w).toBeLessThanOrEqual(160); for (const b of boxes.slice(i + 1)) expect(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).toBe(false); }
    expect(pack(boxes, 40)).toBe(false);
  });
  it('spreads edge colour without touching the art', () => {
    const size = 9, pixels = new Uint8Array(4 * 81), covered = new Uint8Array(81); covered[40] = 1; pixels.set([10, 20, 30, 255], 160);
    bleed(pixels, covered, size, 2);
    expect([...pixels.subarray(4 * 42, 4 * 43)]).toEqual([10, 20, 30, 255]); expect(pixels[4 * 43 + 3]).toBe(0); expect([...pixels.subarray(160, 164)]).toEqual([10, 20, 30, 255]);
  });
  it('writes a ZIP and a layered PSD that other programs can read', async () => {
    const bytes = (b: Blob) => new Promise<DataView>((done) => { const r = new FileReader(); r.onload = () => done(new DataView(r.result as ArrayBuffer)); r.readAsArrayBuffer(b); });
    const z = await bytes(zip([{ name: 'a.txt', data: new TextEncoder().encode('123456789') }]));
    expect(z.getUint32(0, true)).toBe(0x04034b50); expect(z.getUint32(14, true)).toBe(0xcbf43926); expect(z.getUint32(z.byteLength - 22, true)).toBe(0x06054b50);
    const pixels = Uint8ClampedArray.from({ length: 4 * 6 }, (_, i) => (i % 4 === 3 ? 255 : 7 * i)), whole = new Uint8ClampedArray(4 * 40), d = await bytes(writePsd(8, 5, [{ name: 'Hair back', left: 1, top: 2, width: 3, height: 2, pixels }], whole));
    expect(d.getUint32(0)).toBe(0x38425053); expect([d.getUint16(4), d.getUint16(12), d.getUint32(14), d.getUint32(18)]).toEqual([1, 4, 5, 8]);
    const layers = d.getUint32(34), info = d.getUint32(38);
    expect(info % 4).toBe(0); expect(d.getInt16(42)).toBe(-1); expect([44, 48, 52, 56].map((o) => d.getUint32(o))).toEqual([2, 1, 4, 4]);
    // The finished picture starts right after the layers and is run-packed.
    expect(d.getUint16(38 + layers)).toBe(1);
  });
});

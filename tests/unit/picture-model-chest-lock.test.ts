import * as T from 'three';
import { describe, expect, it, vi } from 'vitest';
import { rgbToLab } from '../../apps/creator/src/photo/color';
import { couldBeSkin } from '../../apps/creator/src/photo/regions';
import { buildPictureModel, type Piece } from '../../apps/creator/src/pictureModel/build';
import { assemble } from '../../apps/creator/src/pictureModel/toGlb';
import { label } from '../../apps/creator/src/pictureModel/views';
import { CX, drawnFigure, U, type HairStyle } from '../fixtures/drawn-figure';

// The picture reader pulls in the face model, which needs a browser. Nothing here uses it.
vi.mock('../../apps/creator/src/photo/models', () => ({}));

// Building a figure takes most of the time, so each is built once.
const built = new Map<HairStyle, ReturnType<typeof make>>(), modelOf = (style: HairStyle) => built.get(style) ?? built.set(style, make(style)).get(style)!;
function make(style: HairStyle) { const { split, views } = drawnFigure(style); return { model: buildPictureModel(split, views), views }; }
type Point = [number, number, number];
const pointsOf = (p: Piece) => Array.from({ length: p.positions.length / 3 }, (_, i) => [...p.positions.subarray(3 * i, 3 * i + 3)] as Point);
const lockOf = (pieces: Piece[], side: 'left' | 'right') => pieces.find((p) => p.name === `Hair chest ${side}`)!;
/** The hair of the head as it is seen from the front, left and right. The lock begins at its lower end. */
const ringOf = (pieces: Piece[]) => pieces.filter((p) => /^Hair (front|left|right)$/.test(p.name));
/** The drawn figure goes from 1.35 units above the eyes to 12.4 below them. */
const unitOf = (height: number) => height / 13.75;
/** How far forward some pieces reach at one place. */
function frontAt(pieces: Piece[], x: number, y: number): number | null {
  let best: number | null = null;
  for (const p of pieces) { const at = p.positions; for (let k = 0; k < p.indices.length; k += 3) {
    const [a, b, c] = [3 * p.indices[k]!, 3 * p.indices[k + 1]!, 3 * p.indices[k + 2]!], [ax, ay, bx, by, cx, cy] = [at[a]!, at[a + 1]!, at[b]!, at[b + 1]!, at[c]!, at[c + 1]!], area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay); if (Math.abs(area) < 1e-12) continue;
    const v = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / area, w = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area; if (v < -1e-6 || w < -1e-6 || v + w > 1 + 1e-6) continue;
    const z = at[a + 2]! + v * (at[b + 2]! - at[a + 2]!) + w * (at[c + 2]! - at[a + 2]!); if (best === null || z > best) best = z;
  } }
  return best;
}

describe.each(['left', 'right'] as const)('the lock on the %s of the chest', (side) => {
  it('hangs as far forward as the side picture shows it', () => {
    const { model: { pieces, height }, views } = modelOf('loose over the shoulders'), u = unitOf(height), points = pointsOf(lockOf(pieces, side)), top = Math.max(...points.map((p) => p[1])), { hair, width: w } = views[side];
    // Down to where the drawn strand gets thin.
    for (let d = 0.1; d < 0.9; d += 0.1) {
      const y = top - d * u, row = Math.round(80 + (11.05 + 1.35 - y / u) * U); let edge = 0; for (let x = 0; x < w; x++) if (hair[row * w + x]) edge = x;
      const own = points.filter((p) => Math.abs(p[1] - y) < 0.06 * u); expect(own.length).toBeGreaterThan(5);
      expect(Math.abs(Math.max(...own.map((p) => p[2])) / u - (edge + 1 - CX) / U), `${d.toFixed(1)} below its top`).toBeLessThan(0.1);
    }
  }, 30_000);
  it('has the outline of the hair above it where they meet', () => {
    const { model: { pieces, height } } = modelOf('loose over the shoulders'), u = unitOf(height), lock = lockOf(pieces, side), points = pointsOf(lock), top = Math.max(...points.map((p) => p[1])), xs = points.map((p) => p[0]), x0 = Math.min(...xs), x1 = Math.max(...xs), cloth = pieces.filter((p) => /^Body (front|left|right)$/.test(p.name)); let met = 0;
    for (let k = 1; k < 10; k++) { const x = x0 + ((x1 - x0) * k) / 10, y = top - 0.03 * u, ring = frontAt(ringOf(pieces), x, y), own = frontAt([lock], x, y); if (ring === null || own === null) continue;
      // Where the ring runs into the shirt, the lock lies on the shirt.
      const shirt = frontAt(cloth, x, y); if (shirt !== null && ring < shirt + 0.06 * u) continue; met++; expect(Math.abs(own - ring) / u, `${k} tenths across`).toBeLessThan(0.05); }
    expect(met).toBeGreaterThan(4);
  }, 30_000);
  it('never sinks into the shirt', () => {
    for (const style of ['loose', 'loose over the shoulders'] as const) { const { model: { pieces, height } } = modelOf(style), u = unitOf(height), cloth = pieces.filter((p) => /^Body front$/.test(p.name)); let over = 0;
      for (const [x, y, z] of pointsOf(lockOf(pieces, side))) { const shirt = frontAt(cloth, x, y); if (shirt === null) continue; over++; expect(z / u).toBeGreaterThan(shirt / u); }
      expect(over).toBeGreaterThan(50); }
  }, 30_000);
});

it('the locks stay with the hair above them in every step', () => {
  // Assembling adds the bones to the pieces, so this one gets its own.
  const { model } = make('loose over the shoulders'), u = unitOf(model.height), { root, clips } = assemble(model, [], () => new T.Texture()), meshes = new Map<string, T.SkinnedMesh>(); root.traverse((o) => { if (o instanceof T.SkinnedMesh) meshes.set(o.name, o); });
  root.updateMatrixWorld(true); const place = (m: T.SkinnedMesh, i: number) => m.localToWorld(m.getVertexPosition(i, new T.Vector3())), pairs: { at: () => T.Vector3; rest: T.Vector3 }[] = [];
  const ring = ['Hair_front', 'Hair_left', 'Hair_right'].flatMap((n) => { const m = meshes.get(n)!; return Array.from({ length: m.geometry.attributes.position!.count }, (_, i) => ({ m, i, p: place(m, i) })); });
  for (const side of ['left', 'right']) { const m = meshes.get(`Hair_chest_${side}`)!, all = Array.from({ length: m.geometry.attributes.position!.count }, (_, i) => place(m, i)), top = Math.max(...all.map((p) => p.y));
    all.forEach((p, i) => { if (p.y < top - 1e-5) return; const near = ring.reduce((a, b) => (b.p.distanceTo(p) < a.p.distanceTo(p) ? b : a)); if (near.p.distanceTo(p) > 0.1 * u) return; const at = () => place(m, i).sub(place(near.m, near.i)); pairs.push({ at, rest: at() }); }); }
  expect(pairs.length).toBeGreaterThan(10);
  for (const name of ['Walk', 'Run']) { const clip = clips.find((c) => c.name === name)!, mixer = new T.AnimationMixer(root); mixer.clipAction(clip).play(); let far = 0;
    for (let f = 0; f < 24; f++) { mixer.setTime((clip.duration * f) / 24); root.updateMatrixWorld(true); for (const p of pairs) far = Math.max(far, p.at().distanceTo(p.rest)); }
    mixer.stopAllAction(); expect(far / u, name).toBeLessThan(0.05); }
}, 30_000);

describe('skin beside the hair in the side picture', () => {
  it.each(['loose over the shoulders', 'loose and parted at the jaw'] as const)('is not painted on the hair: %s', (style) => {
    const { model: { pieces, textures, height } } = modelOf(style), u = unitOf(height), spots: string[] = [];
    for (const p of pieces.filter((q) => /^Hair (left|right)$/.test(q.name))) { const t = textures[p.texture]!; for (let k = 0; k < p.indices.length; k += 3) {
      const own = [0, 1, 2].map((j) => p.indices[k + j]!), mid = (list: Float32Array, size: number, j: number) => own.reduce((s, i) => s + list[size * i + j]!, 0) / 3, i = 4 * (Math.floor(mid(p.uvs, 2, 1) * t.height) * t.width + Math.floor(mid(p.uvs, 2, 0) * t.width));
      if (t.data[i + 3]! > 127 && couldBeSkin(rgbToLab(t.data[i]!, t.data[i + 1]!, t.data[i + 2]!))) spots.push(`${p.name} ${(12.4 - mid(p.positions, 3, 1) / u).toFixed(1)} below the eyes`); } }
    expect([...new Set(spots)]).toEqual([]);
  }, 30_000);
  it('leaves blond hair whole, though its color could be skin', () => {
    const W = 200, H = 200, lab = (c: number[]) => rgbToLab(c[0]!, c[1]!, c[2]!), BLOND = [226, 178, 104], SHADE = [196, 140, 72], SKIN = [232, 185, 154], data = new Uint8ClampedArray(4 * W * H), hair = (x: number, y: number) => x >= 40 && x < 130 && y >= 20 && y < 180;
    expect(couldBeSkin(lab(BLOND))).toBe(true);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (hair(x, y) || (x >= 130 && x < 160 && y >= 40 && y < 120)) data.set([...(hair(x, y) ? (x % 12 < 2 ? SHADE : BLOND) : SKIN), 255], 4 * (y * W + x));
    const view = label({ width: W, height: H, data }, { hair: [lab(BLOND), lab(SHADE)], other: [lab(SKIN)], skin: lab(SKIN) }, U, 110); let lost = 0, skin = 0;
    for (let y = 23; y < 177; y++) for (let x = 0; x < W; x++) if (x >= 43 && x < 127) lost += 1 - view.hair[y * W + x]!; else if (x >= 134) skin += view.hair[y * W + x]!;
    expect(lost).toBe(0); expect(skin).toBe(0);
  });
  it('leaves the light shine on ginger hair, but not a thin line of skin', () => {
    const W = 200, H = 200, lab = (c: number[]) => rgbToLab(c[0]!, c[1]!, c[2]!), BASE = [214, 120, 50], SHADE = [180, 90, 35], SHINE = [225, 160, 110], SKIN = [232, 185, 154], data = new Uint8ClampedArray(4 * W * H);
    expect(couldBeSkin(lab(SHINE))).toBe(true);
    // Every 24 columns a line of shine, 2 wide. One line further on is a parting that shows the skin.
    const parting = (x: number) => x >= 108 && x < 110, shine = (x: number) => x % 24 < 2;
    for (let y = 20; y < 180; y++) for (let x = 40; x < 160; x++) data.set([...(parting(x) ? SKIN : shine(x) ? SHINE : x % 24 > 17 ? SHADE : BASE), 255], 4 * (y * W + x));
    const view = label({ width: W, height: H, data }, { hair: [lab(BASE), lab(SHADE)], other: [lab(SKIN)], skin: lab(SKIN) }, U, 110); let lines = 0, lost = 0, skin = 0;
    for (let y = 23; y < 177; y++) for (let x = 43; x < 157; x++) if (parting(x)) skin += view.hair[y * W + x]!; else { lines += Number(shine(x)); lost += 1 - view.hair[y * W + x]!; }
    expect(lines).toBeGreaterThan(1000); expect(lost, 'hair lost').toBe(0); expect(skin, 'skin taken for hair').toBe(0);
  });
});

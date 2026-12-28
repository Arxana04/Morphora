import * as T from 'three';
import { describe, expect, it, vi } from 'vitest';
import { buildPictureModel, JOINTS } from '../../apps/creator/src/pictureModel/build';
import { addSwing } from '../../apps/creator/src/pictureModel/swing';
import { takeSideTails, type Head } from '../../apps/creator/src/pictureModel/tail';
import { makeRig } from '../../apps/creator/src/pictureModel/toGlb';
import type { View } from '../../apps/creator/src/pictureModel/views';
import { CX, drawnFigure, EYES, U, type HairStyle } from '../fixtures/drawn-figure';

// The picture reader pulls in the face model, which needs a browser. Nothing here uses it.
vi.mock('../../apps/creator/src/photo/models', () => ({}));

// Drawing a figure takes most of the time, so each is drawn once.
const drawn = new Map<HairStyle, ReturnType<typeof drawnFigure>>(), figureOf = (style: HairStyle) => drawn.get(style) ?? drawn.set(style, drawnFigure(style)).get(style)!;
const HEAD: Head = { x: CX, eyes: EYES, chin: EYES + 1.02 * U, half: 0.74 * U };
function viewsOf(style: HairStyle) {
  const { front, views } = figureOf(style), view = (p: typeof front): View => ({ ...p, data: p.data.slice(), hair: p.hair.slice(), extra: new Uint8Array(p.hair.length) });
  return { front: view(front), back: view(views.back), left: view(views.left), right: view(views.right) };
}
const take = (v: ReturnType<typeof viewsOf>) => takeSideTails(v.front, v.back, v.left, v.right, U, HEAD);
const xs = (p: { positions: Float32Array }) => Array.from({ length: p.positions.length / 3 }, (_, i) => p.positions[3 * i]!);

describe('two side tails', () => {
  it('are found on both sides and taken out of every picture', () => {
    const v = viewsOf('two tails'), tails = take(v)!;
    expect(tails).not.toBeNull(); expect(tails.map((t) => t.sign)).toEqual([1, -1]);
    // Drawn from 0.35 above the eyes to 3.4 below them.
    for (const t of tails) { expect(t.rows[0]!.y).toBeLessThan(EYES + 0.3 * U); expect(t.rows.at(-1)!.y).toBeGreaterThan(EYES + 3.2 * U); }
    // The head between them stays whole.
    for (let y = EYES - 40; y < EYES + 0.5 * U; y++) expect(v.back.hair[y * v.back.width + CX]).toBe(1);
    const low = Math.round(EYES + 1.4 * U); for (const p of Object.values(v)) expect(p.hair.subarray(low * p.width).some(Boolean)).toBe(false);
  });
  it('are found on white paper that the back picture still shows between tail and neck', () => {
    const v = viewsOf('two tails'), { data, hair, width: w } = v.back, paper: number[] = [];
    for (let y = EYES; y < EYES + 1.6 * U; y++) for (let x = CX - Math.round(1.4 * U); x < CX + 1.4 * U; x++) { const i = y * w + x; if (!hair[i] && data[4 * i + 3] === 0) { data.set([255, 255, 255, 255], 4 * i); paper.push(i); } }
    expect(paper.length).toBeGreaterThan(U * U); expect(take(v)).toHaveLength(2);
    // Without the tails it is open ground again, wherever the front picture shows open ground too.
    const open = paper.filter((i) => v.front.data[4 * i + 3] === 0); expect(open.length).toBeGreaterThan(0.8 * paper.length); expect(open.every((i) => data[4 * i + 3] === 0)).toBe(true);
  });
  it('become a piece and a chain of five joints each, and the hair of the head is no wider than the head', () => {
    const { split, views } = figureOf('two tails'), model = buildPictureModel(split, views), names = model.pieces.map((p) => p.name), of = (start: string) => model.pieces.filter((p) => p.name.startsWith(start));
    for (const side of ['left', 'right']) expect(of(`Hair ${side} tail `).map((p) => p.name.split(' ').at(-1)).sort()).toEqual(['back', 'front', 'left', 'right']);
    expect(names.some((n) => /^Hair (tail|chest|lock)/.test(n))).toBe(false);
    expect(Math.min(...of('Hair left tail ').flatMap(xs))).toBeGreaterThan(0); expect(Math.max(...of('Hair right tail ').flatMap(xs))).toBeLessThan(0);
    const wide = (list: typeof model.pieces) => { const all = list.flatMap(xs); return Math.max(...all) - Math.min(...all); }, face = wide(of('Face'));
    expect(wide(model.pieces.filter((p) => /^Hair (front|back|left|right)$/.test(p.name)))).toBeLessThan(1.5 * face);

    const rig = makeRig(model); rig.bones.Hips.updateWorldMatrix(true, true); const swing = addSwing(model.pieces, rig, model.height), first = JOINTS.length;
    for (const side of ['left', 'right']) {
      const chain = swing.chains.filter((c) => c.bones[0]!.name === `Hair_${side}_tail_1`); expect(chain).toHaveLength(1); expect(chain[0]!.bones).toHaveLength(6); expect(chain[0]!.parent.name).toBe('Head');
      // Every point hangs on its own chain only, and that chain runs down inside the tail.
      const own = chain[0]!.bones.map((b) => first + swing.bones.indexOf(b)), s = side === 'left' ? 1 : -1;
      for (const p of of(`Hair ${side} tail `)) for (let i = 0; i < p.joints.length; i++) if (p.weights[i]) expect(own).toContain(p.joints[i]);
      for (const b of chain[0]!.bones) expect(s * b.getWorldPosition(new T.Vector3()).x).toBeGreaterThan(0.3 * face);
    }
  }, 30_000);
  it('are found with a picture of one side only, and left alone without one', () => {
    const one = viewsOf('two tails'); expect(takeSideTails(one.front, one.back, one.left, null, U, HEAD)).toHaveLength(2);
    const none = viewsOf('two tails'); expect(takeSideTails(none.front, none.back, null, null, U, HEAD)).toBeNull(); expect(takeSideTails(none.front, null, none.left, null, U, HEAD)).toBeNull();
  });
});

describe('hair that is not two side tails', () => {
  for (const style of ['short', 'loose', 'loose over the shoulders', 'short with face strands', 'short with wide face strands', 'short with strands at the ears', 'one side tail', 'braid'] as const) it(`is left as it is: ${style}`, () => {
    const v = viewsOf(style), bytes = () => Object.values(v).flatMap((p) => [p.data, p.hair, p.extra]).map((a) => Buffer.from(a).toString('base64')), before = bytes(); expect(take(v)).toBeNull(); expect(bytes()).toEqual(before);
    const { split, views } = figureOf(style); expect(buildPictureModel(split, views).pieces.some((p) => /^Hair (left|right) tail /.test(p.name))).toBe(false);
  }, 30_000);
});

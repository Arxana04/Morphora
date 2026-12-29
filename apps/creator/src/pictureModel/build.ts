// One character from pictures of its front, back and sides. The outline of each picture gives the shape and the picture
// itself is the paint, so the model shows the pictures again when it is seen from where they were drawn.
import { couldBeSkin } from '../photo/regions';
import { distance, rgbToLab, typicalColor, type Lab } from '../photo/color';
import { lidMove, rigPicture } from '../puppet/picture/rigPicture';
import { clamp, distanceTo, extend, grow, parts as chunksOf, smooth, touching, type Art, type Mask } from '../puppet/picture/pixels';
import type { PictureSplit } from '../puppet/picture/split';
import { drawnHand, modelHand, modelHandMarkings } from './hands';
import { across, closeGaps, findArm, findHem, findLegs, trimHem, type Limb } from './limbs';
import { bestShift, extent, label, palette, shift, spans, type Span, type View } from './views';
import { soleColor, soleSurface } from './sole';
import { peeking, takeSideTails, takeTail, type Cut, type TailRow } from './tail';
import { steady, tube, type Chart, type Look, type Ring, type Surface } from './tube';

export interface Texture { width: number; height: number; data: Uint8ClampedArray }
export interface Shape { name: string; /** Moved points and by how much. */ points: number[]; offsets: number[] }
/** A piece of surface in metres, y up from the soles, facing +z. */
export interface Piece { name: string; texture: number; positions: Float32Array; uvs: Float32Array; indices: number[]; joints: Uint16Array; weights: Float32Array; shapes: Shape[]; /** How many of the indices get a drawn line around them. */ outline: number }
export type Vec = [number, number, number];
export const JOINTS = ['Hips', 'Spine', 'Chest', 'UpperChest', 'Neck', 'Head', 'LeftShoulder', 'LeftUpperArm', 'LeftLowerArm', 'LeftHand', 'RightShoulder', 'RightUpperArm', 'RightLowerArm', 'RightHand', 'LeftUpperLeg', 'LeftLowerLeg', 'LeftFoot', 'LeftToes', 'RightUpperLeg', 'RightLowerLeg', 'RightFoot', 'RightToes'] as const;
export type Joint = (typeof JOINTS)[number];
export interface PictureModel { pieces: Piece[]; textures: Texture[]; joints: Record<Joint, Vec>; /** Ends of the hands, for the direction of the wrist. */ hands: { left: Vec; right: Vec }; height: number; notes: string[]; /** Colour of the drawn lines and their width in metres. */ ink: { color: [number, number, number]; width: number } }
export interface OtherViews { /** The arms were held out, so the side pictures show the whole body. */ openSides?: boolean; back?: Art; left?: Art; right?: Art }

interface ShoeView { id: number; look: Look; left: boolean; sole: number[] | undefined }
type Bind = [Joint, number][];
const labOf = (a: Art, i: number): Lab => rgbToLab(a.data[4 * i]!, a.data[4 * i + 1]!, a.data[4 * i + 2]!);

/** Reads one kind of layer back onto the full picture. */
function layerArt(split: PictureSplit, kinds: string[]): Art {
  const { width: w, height: h } = split, data = new Uint8ClampedArray(4 * w * h);
  for (const l of split.layers) if (kinds.includes(l.kind)) for (let y = 0; y < l.height; y++) for (let x = 0; x < l.width; x++) { const o = 4 * (y * l.width + x); if (l.data[o + 3]! > 8) data.set(l.data.subarray(o, o + 4), 4 * ((y + l.y) * w + x + l.x)); }
  return { width: w, height: h, data };
}
const maskOf = (a: Art, limit = 127): Mask => { const m = new Uint8Array(a.width * a.height); for (let i = 0; i < m.length; i++) m[i] = Number(a.data[4 * i + 3]! > limit); return m; };

export function buildPictureModel(split: PictureSplit, others: OtherViews = {}): PictureModel {
  const { width: w, height: h, frame, half, chin, neck } = split, n = w * h, u = frame.unit, notes = split.notes.filter((t) => !t.startsWith('The arms')), front: Art = { ...split.cutout, data: split.cutout.data.slice() }, figure = maskOf(front), ground = extent(figure, w, h), soles = ground.bottom + 1, axis = Math.round(neck.x);
  const textures: Texture[] = [], pieces: Piece[] = [], tall = soles - ground.top, heads = tall / Math.max(1, chin - ground.top), height = clamp(1.05 + (heads - 3) * 0.19, 0.95, 1.8), m = height / tall;
  const world = (x: number, y: number, z: number): Vec => [(x - axis) * m, (soles - y) * m, z * m];

  /** Cuts a texture out of a picture on the common grid. Colours run on past the edge, so no fringe shows. */
  const paint = (art: Art, keep: Mask, soft = true): { id: number; at: (x: number, y: number) => [number, number] } => {
    let x0 = w, y0 = h, x1 = 0, y1 = 0; for (let i = 0; i < n; i++) if (keep[i]) { const x = i % w, y = Math.floor(i / w); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    x0 = Math.max(0, x0 - 5); y0 = Math.max(0, y0 - 5); x1 = Math.min(w - 1, x1 + 5); y1 = Math.min(h - 1, y1 + 5);
    const W = Math.max(1, x1 - x0 + 1), H = Math.max(1, y1 - y0 + 1), rgb = new Float32Array(3 * W * H), known = new Uint8Array(W * H), all = new Uint8Array(W * H).fill(1), data = new Uint8ClampedArray(4 * W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y + y0) * w + x + x0, o = y * W + x; if (keep[i]) { known[o] = Number(art.data[4 * i + 3]! > (soft ? 249 : 100)); for (let k = 0; k < 3; k++) rgb[3 * o + k] = art.data[4 * i + k]!; } }
    if (known.some(Boolean)) extend(rgb, known, all, W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y + y0) * w + x + x0, o = y * W + x; for (let k = 0; k < 3; k++) data[4 * o + k] = rgb[3 * o + k]!; data[4 * o + 3] = keep[i] ? (soft ? art.data[4 * i + 3]! : 255) : 0; }
    textures.push({ width: W, height: H, data });
    return { id: textures.length - 1, at: (x, y) => [(x - x0 + 0.5) / W, (y - y0 + 0.5) / H] };
  };
  const add = (name: string, texture: number, s: Surface, bind: (p: Vec, ring: number, side: number) => Bind, shapes: Shape[] = []) => {
    const count = s.positions.length / 3, positions = new Float32Array(3 * count), joints = new Uint16Array(4 * count), weights = new Float32Array(4 * count);
    for (let i = 0; i < count; i++) {
      const p = world(s.positions[3 * i]!, s.positions[3 * i + 1]!, s.positions[3 * i + 2]!); positions.set(p, 3 * i);
      const b = bind([s.positions[3 * i]!, s.positions[3 * i + 1]!, s.positions[3 * i + 2]!], s.along[2 * i]!, s.along[2 * i + 1]!).filter((v) => v[1] > 0.002).sort((a, c) => c[1] - a[1]).slice(0, 4), sum = b.reduce((t, v) => t + v[1], 0);
      b.forEach(([joint, v], k) => { joints[4 * i + k] = JOINTS.indexOf(joint); weights[4 * i + k] = v / sum; });
    }
    pieces.push({ name, texture, positions, uvs: Float32Array.from(s.uvs), indices: s.indices, joints, weights, shapes, outline: !/^(Hair (tail |left tail |right tail |lock left |lock right |)(front|back|left|right)|Body|Neck|Ornament|(Left|Right) (arm|leg|hand)|Head back|Face$)/.test(name) ? 0 : s.flat ?? s.indices.length });
  };

  // What is hair, and what is worn in it.
  const hairArt = layerArt(split, ['hair']), hairAll = maskOf(hairArt, 60), faceArt = layerArt(split, ['face']), faceMask = maskOf(faceArt), bodyArt = layerArt(split, ['body']);
  const sample = (mask: Mask, art: Art, inset = -2) => { const inner = grow(mask, w, h, inset), out: Lab[] = []; for (let i = 0; i < n; i += 7) if (inner[i]) out.push(labOf(art, i)); return out; };
  const sizes = (set: Lab[], colors: Lab[]) => set.map((p) => colors.filter((c) => set.every((q) => distance(c, p, 1) <= distance(c, q, 1))).length / Math.max(1, colors.length));
  // Hair around the face shows the main colours. Ornaments sit further out and are told apart by them.
  const crownBox = Uint8Array.from(hairAll, (v, i) => Number(v && Math.abs((i % w) - frame.x) < 0.75 * split.hairHalf && Math.floor(i / w) < frame.y)), hairColors = sample(crownBox, hairArt), allHair = palette(hairColors, 6), share = sizes(allHair, hairColors), mainHair = allHair.filter((_, k) => share[k]! > 0.04);
  const typical = allHair[share.indexOf(Math.max(...share))], near = mainHair.filter((p) => distance(p, typical!, 0.6) < 26), main = near.length ? near : allHair;
  const farOff = Uint8Array.from(hairAll, (v, i) => { if (!v || Math.floor(i / w) > chin) return 0; const c = labOf(hairArt, i); return Number(main.every((p) => distance(c, p, 0.6) > 20) && (!typical || distance(c, typical, 0.6) > 24)); });
  const extraFront = new Uint8Array(n);
  // A pale flat streak is the shine on the hair, not something worn in it.
  const shine = (part: number[]) => { const pale = part.filter((i) => { const c = labOf(hairArt, i); return typical && c[0] > typical[0] + 6 && Math.hypot(c[1], c[2]) < 0.7 * Math.hypot(typical[1], typical[2]); }).length; return pale > 0.6 * part.length && part.length / Math.max(1, new Set(part.map((i) => i % w)).size) < 0.16 * u; };
  for (const part of chunksOf(grow(farOff, w, h, -0.03 * u), w)) if (part.length > 0.03 * u * u && !shine(part)) { const seed = new Uint8Array(n); for (const i of part) seed[i] = 1; const strong = grow(Uint8Array.from(farOff), w, h, -0.016 * u), joined = touching(Uint8Array.from(strong, (v, i) => Number(v || seed[i])), seed, w), near = grow(joined, w, h, 0.03 * u + 2); for (let i = 0; i < n; i++) if (near[i] && hairAll[i] && (farOff[i] || near[i] && distance(labOf(hairArt, i), typical ?? main[0]!, 0.6) > 14)) extraFront[i] = 1; }
  const hairFront = Uint8Array.from(hairAll, (v, i) => Number(v && !extraFront[i]));
  // Skin and white between lashes or below the chin belong to what lies under the hair.
  { const color = (c: Lab) => Math.hypot(c[1], c[2]), plain = Uint8Array.from(hairFront, (v, i) => { if (!v || !typical) return 0; const x = i % w, y = Math.floor(i / w); if (y < frame.y - 0.75 * u || Math.abs(x - frame.x) > half * 1.05) return 0; const c = labOf(hairArt, i); return Number(main.every((p) => distance(c, p, 0.5) > 12) && ((c[0] > typical[0] + 5 && color(c) < 0.7 * color(typical)) || (y > chin && Math.abs(x - axis) < 0.8 * half && color(c) < 0.75 * color(typical) && c[0] > 50))); });
    // The shine high on the hair is pale too. It is flat and wide.
    const shiny = (part: number[]) => part.every((i) => Math.floor(i / w) < frame.y - 0.3 * u) && part.length / new Set(part.map((i) => i % w)).size < 0.16 * u;
    for (const part of chunksOf(plain, w)) if (part.length > 6 && !shiny(part)) for (const i of part) hairFront[i] = 0;
    const main2 = chunksOf(hairFront, w); for (const part of main2.slice(1)) if (part.length < 0.004 * u * u || part.every((i) => Math.floor(i / w) > chin - 0.02 * u && Math.abs((i % w) - axis) < 0.7 * half)) for (const i of part) hairFront[i] = 0; }
  // A dark line at a collar is no hair, however much it looks like it.
  { const firm = grow(grow(hairFront, w, h, -0.022 * u), w, h, 0.05 * u); for (let i = 0; i < n; i++) if (hairFront[i] && !firm[i] && Math.floor(i / w) > chin) { hairFront[i] = 0; hairAll[i] = 0; } }
  // Hair in its own shadow next to the neck hangs behind it.
  const behind = new Uint8Array(n), lightHair = typical ? typical[0] : 60;
  for (let i = 0; i < n; i++) { const y = Math.floor(i / w), x = i % w; if (hairFront[i] && y > chin - 0.05 * u && Math.abs(x - axis) < 0.95 * half && labOf(hairArt, i)[0] < lightHair - 14) behind[i] = 1; }
  for (const part of chunksOf(behind, w)) if (part.length < 0.02 * u * u) for (const i of part) behind[i] = 0;

  const skinColors = sample(faceMask, faceArt).sort((a, b) => a[0] - b[0]), skin = skinColors[Math.floor(0.6 * skinColors.length)] ?? ([80, 14, 18] as unknown as Lab);
  const restColors = [...sample(maskOf(bodyArt), bodyArt), ...sample(extraFront, hairArt), ...sample(faceMask, faceArt)], hairSet = [...main, ...palette(sample(hairFront, hairArt, -1), 5)], otherSet = palette(restColors, 9), colors = { hair: hairSet, crown: [...main, ...palette(sample(Uint8Array.from(hairFront, (v, i) => Number(v && Math.floor(i / w) < chin)), hairArt, -1), 5)], other: otherSet, skin };
  const back: View | null = others.back ? label(shift(others.back, bestShift(front, others.back)), colors, u, chin) : null;
  const calf = (a: Art) => { const s = spans(maskOf(a), w, h); let sum = 0, k = 0; for (let y = Math.round(soles - 0.16 * tall); y < soles - 0.07 * tall; y++) if (s[y]) { sum += (s[y]![0] + s[y]![1]) / 2; k++; } return k ? sum / k : w / 2; };
  const sideView = (a?: Art) => (a ? label(shift(a, w / 2 - calf(a)), colors, u, chin) : null), left = sideView(others.left), right = sideView(others.right), side = left ?? right, zero = w / 2;
  // Two tails at the sides go first. Seen from the side, one of them could pass for a braid.
  const twins = takeSideTails({ ...front, hair: hairFront, extra: extraFront }, back, left, right, u, { x: frame.x, eyes: frame.y, chin, half }) ?? [], tail = twins.length ? null : takeTail(back, left, right, u, frame.y);
  for (const { cut: m } of twins) { const rim = grow(m, w, h, 0.03 * u); for (let i = 0; i < n; i++) if (rim[i] && hairAll[i]) { hairAll[i] = 0; behind[i] = 0; const bare = bodyArt.data[4 * i + 3]! < 128; if (bare) figure[i] = 0; front.data.set(bare ? [0, 0, 0, 0] : bodyArt.data.subarray(4 * i, 4 * i + 4), 4 * i); } }
  // Long locks in front of the shoulders lie on the clothes as a layer of their own.
  const chestFrom = Math.round(neck.y + 0.12 * u), chest = Uint8Array.from(hairFront, (v, i) => Number(v && !behind[i] && !split.far?.[i] && Math.floor(i / w) >= chestFrom));
  for (const part of chunksOf(chest, w)) if (part.length < 0.01 * u * u) for (const i of part) chest[i] = 0;
  const overChest = [1, -1].some((s) => { let c = 0; for (let i = 0; i < n; i++) if (chest[i] && s * ((i % w) - axis) > 0) c++; return c > 0.15 * u * u; });
  if (tail) { const out = peeking(tail, bodyArt.data, w, h, u, chin, hairSet, otherSet); for (let i = 0; i < n; i++) if (out[i] && bodyArt.data[4 * i + 3]) { bodyArt.data[4 * i + 3] = 0; front.data[4 * i + 3] = 0; figure[i] = 0; } }
  if (!back) notes.push('There is no picture of the back, so the back repeats the colours of the front.');
  if (!side) notes.push('There is no picture from the side, so the depth is estimated.');
  const sideMask = side && maskOf(side), rowSpan = (s: Span | undefined): [number, number] | null => (s ? [s[0] - zero, s[1] - zero] : null);

  // The head.
  const hairSpans = spans(Uint8Array.from(hairFront, (v, i) => Number(v || (faceMask[i] && Math.floor(i / w) < chin))), w, h), backHair = back && spans(back.hair, w, h), sideHair = side && spans(side.hair, w, h);
  const hasHair = hairFront.some(Boolean); let hairTop = h, hairEnd = 0;
  hairSpans.forEach((s, y) => { if (s && hasHair) { hairTop = Math.min(hairTop, y); if (y >= chin ? true : hairFront.subarray(y * w, (y + 1) * w).some(Boolean)) hairEnd = Math.max(hairEnd, y); } });
  backHair?.forEach((s, y) => { if (s && y < chin + 6 * u) hairEnd = Math.max(hairEnd, y); }); sideHair?.forEach((s, y) => { if (s && y < chin + 6 * u) hairEnd = Math.max(hairEnd, y); });
  const locks = tail && side ? freeLocks() : []; if (locks.length === 2) hairEnd = Math.min(hairEnd, Math.max(...locks.map((l) => l.rows[0]!.y)) + Math.round(0.12 * u)); else locks.length = 0;
  function freeLocks(): { sign: 1 | -1; rows: { y: number; x0: number; x1: number; z0: number; z1: number }[] }[] {
    const from = Math.round(Math.max(chin - 0.3 * u, tail!.rows[0]!.y - 0.05 * u)), out: ReturnType<typeof freeLocks> = [];
    for (const sign of [1, -1] as const) {
      const view = sign > 0 ? left ?? right! : right ?? left!, xs: ([number, number] | null)[] = [], zs: ([number, number] | null)[] = []; let miss = 0, y = from;
      for (; y < h && miss < 0.08 * u; y++) {
        // The outermost strand of the row, and the hair the side shows in front of the neck.
        let a = -1, b = -1, gap = 0; for (let d = Math.round(1.6 * split.hairHalf); d > 0.2 * half; d--) { const x = Math.round(frame.x) + sign * d; if (x < 0 || x >= w) continue; if (hairFront[y * w + x]) { if (a < 0) a = d; b = d; gap = 0; } else if (a >= 0 && ++gap > 0.04 * u) break; }
        let p = -1, q = -1; for (let x = 0; x < w; x++) if (view.hair[y * w + x]) { if (p < 0) p = x; q = x; }
        if (a < 0 || a - b < 0.01 * u) { miss++; xs.push(null); zs.push(null); continue; } miss = 0; xs.push(sign > 0 ? [frame.x + b, frame.x + a + 1] : [frame.x - a, frame.x - b + 1]); zs.push(p < 0 ? null : [p, q + 1]);
      }
      while (xs.length && !xs.at(-1)) { xs.pop(); zs.pop(); }
      if (xs.length < 0.5 * u || zs.filter(Boolean).length < 0.3 * u) return [];
      const usual = (v: ([number, number] | null)[]) => { const s = v.filter((r) => !!r).map((r) => r![1] - r![0]).sort((a, b) => a - b); return s[s.length >> 1]!; }, wide = usual(xs), deep = usual(zs); if (wide > 0.6 * u) return [];
      // Other hair behind it can run into a row. The strand keeps its outer edge and its usual width.
      const r = Math.round(0.04 * u), x0 = steady(xs.map((v) => (v ? (sign < 0 ? v[0] : Math.max(v[0], v[1] - 1.35 * wide)) : null)), r), x1 = steady(xs.map((v) => (v ? (sign > 0 ? v[1] : Math.min(v[1], v[0] + 1.35 * wide)) : null)), r), far = Math.round(0.28 * u), z1 = steady(steady(zs.map((v) => v?.[1] ?? null), far), far), thick = Math.min(deep, 3.2 * wide), z0 = z1.map((v, i) => v - thick * (1 - 0.75 * smooth(0.55, 1, i / z1.length)));
      out.push({ sign, rows: x0.map((_, i) => ({ y: from + i, x0: x0[i]!, x1: x1[i]!, z0: z0[i]!, z1: z1[i]! })) });
    }
    return out;
  }
  const headRows = spans(side ? side.hair : new Uint8Array(n), w, h).slice(Math.max(0, Math.round(ground.top + 0.3 * u)), Math.round(chin - 0.2 * u)).filter((s): s is [number, number] => !!s);
  const headBack = headRows.length ? Math.min(...headRows.map((s) => s[0])) - zero : -1.05 * split.hairHalf, headFront = headRows.length ? Math.max(...headRows.map((s) => s[1])) - zero : 1.0 * split.hairHalf, headZ = 0.5 * (headBack + headFront);
  const guess = (y: number): [number, number] => { const s = hairSpans[y], r = s ? (s[1] - s[0]) / 2 : split.hairHalf; return [headZ - r, headZ + r]; };
  const deep = (y: number) => (side ? rowSpan(sideHair![y]) : guess(y));
  const rounded = (k: 0 | 1) => { const v = steady(Array.from({ length: h }, (_, y) => deep(y)?.[k] ?? null), 0), e = steady(v, Math.round(0.16 * u)); return v.map((a, y) => { const t = smooth(ground.top + 0.1 * u, ground.top + 0.5 * u, y); return a + t * (e[y]! - a); }); }, hairZ0 = rounded(0), hairZ1 = rounded(1);
  const hx0 = steady(hairSpans.map((s) => s?.[0] ?? null), 0), hx1 = steady(hairSpans.map((s) => s?.[1] ?? null), 0);

  // The skin of the face as seen from the side, where hair leaves it free.
  const profile: (number | null)[] = new Array<number | null>(h).fill(null);
  if (side && sideMask) for (let y = Math.round(frame.y); y < chin; y++) { let x = w - 1; while (x > 0 && !sideMask[y * w + x]) x--; const i = y * w + Math.max(0, x - Math.round(0.05 * u)); if (x > 0 && !side.hair[i] && couldBeSkin(labOf(side, i))) profile[y] = x - zero; }
  const seenProfile = profile.filter((v) => v !== null).length > 0.25 * u, faceSpans = spans(faceMask, w, h);
  const faceFront = steady(Array.from({ length: h }, (_, y) => { if (seenProfile && profile[y] !== null) return profile[y]!; if (y > frame.y && seenProfile) return null; const s = Math.min(hairZ1[y]!, headFront); return y < frame.y + 0.2 * u && y > frame.y - 0.9 * u ? s - 0.09 * u : null; }), Math.round(0.2 * u));
  let faceTop = h, faceEnd = 0; faceSpans.forEach((s, y) => { if (s) { faceTop = Math.min(faceTop, y); faceEnd = Math.max(faceEnd, y); } }); faceTop = Math.max(faceTop, Math.round(ground.top + 0.22 * u));
  const fx0 = steady(faceSpans.map((s, y) => (s ? (hasHair && y < chin - 0.6 * u ? Math.max(s[0], hx0[y]! + 0.05 * u) : s[0]) : null)), 1), fx1 = steady(faceSpans.map((s, y) => (s ? (hasHair && y < chin - 0.6 * u ? Math.min(s[1], hx1[y]! - 0.05 * u) : s[1]) : null)), 1);
  // Only the part of the face that can be seen needs its full width. The rest keeps well inside the hair.
  const shown = Uint8Array.from(faceMask, (v, i) => Number(v && !hairAll[i])), broad = new Uint8Array(n); for (const i of chunksOf(grow(shown, w, h, -0.05 * u), w)[0] ?? []) broad[i] = 1;
  const open = spans(grow(broad, w, h, 0.05 * u), w, h);
  if (hasHair) for (let y = 0; y < chin; y++) { const mid = (hx0[y]! + hx1[y]!) / 2, r = 0.6 * (hx1[y]! - hx0[y]!) / 2; fx0[y] = Math.max(fx0[y]!, Math.min(mid - r, open[y] ? open[y]![0] - 2 : w)); fx1[y] = Math.min(fx1[y]!, Math.max(mid + r, open[y] ? open[y]![1] + 2 : 0)); }
  { const r = Math.round(0.03 * u), a = steady(fx0, r), b = steady(fx1, r); for (let y = 0; y < h; y++) { fx0[y] = Math.min(a[y]!, fx0[y]!); fx1[y] = Math.max(b[y]!, fx1[y]!); } }
  // How far from the middle the hair beside the face begins. The side picture tells how far forward it lies there, and the
  // cheeks curve back behind it.
  const HAIR = 2.35, solidHair = grow(grow(Uint8Array.from(hairFront, (v, i) => Number(v && !behind[i])), w, h, -0.03 * u), w, h, 0.03 * u), firstHair: (number | null)[] = Array.from({ length: h }, (_, y) => { let d = w; for (let x = 0; x < w; x++) if (solidHair[y * w + x]) d = Math.min(d, Math.abs(x - frame.x)); return d < w ? d : null; });
  const beside = steady(firstHair, Math.round(0.18 * u)), FACE = 2.9, bulge = (s: number, p: number) => Math.max(0, 1 - Math.min(1, s) ** p) ** (1 / p);
  const cheek = steady(Array.from({ length: h }, (_, y) => {
    if (!sideHair || !hasHair || firstHair[y] == null || y < frame.y - 0.5 * u || y > chin) return FACE;
    const s = beside[y]! / Math.max(1, (fx1[y]! - fx0[y]!) / 2), f = faceFront[y]! - headZ, want = hairZ1[y]! - headZ - 0.05 * u; let p = FACE; while (p > 1.75 && f * bulge(s, p) > want) p -= 0.05; return p;
  }), Math.round(0.2 * u));
  const faceRing = (y: number): Ring => { const k = clamp(Math.round(y), 0, h - 1), low = smooth(chin - 0.25 * u, faceEnd, y); const x = (fx0[k]! + fx1[k]!) / 2, half = (fx1[k]! - fx0[k]!) / 2, front = Math.max(0.3 * u, (faceFront[k]! - headZ) * (1 - 0.14 * low ** 2)), back = Math.max(0.2 * u, 0.75 * (headZ - headBack) * (1 - 0.35 * low) * (1 - 0.55 * smooth(frame.y + 0.1 * u, chin - 0.05 * u, y)));
    // Under the hair the skull keeps clear of its outline.
    const up = hasHair ? smooth(frame.y, faceTop, y) : 0, room = (now: number, max: number) => now + up * (Math.min(now, Math.max(0.05 * u, max)) - now);
    return { x, y, z: headZ, power: cheek[k]!, half: room(half, 0.82 * (hx1[k]! - hx0[k]!) / 2), front: room(front, hairZ1[k]! - headZ - 0.16 * u), back: room(back, headZ - hairZ0[k]! - 0.16 * u) }; };
  const faceZ = (x: number, y: number) => { const r = faceRing(clamp(y, faceTop, faceEnd)), t = clamp(Math.abs(x - r.x) / r.half); return r.z + r.front * bulge(t, r.power!); };
  const rowsOf = (a: number, b: number, step: number) => { const c = Math.max(2, Math.ceil(Math.abs(b - a) / step)); return Array.from({ length: c + 1 }, (_, i) => a + ((b - a) * i) / c); };
  const upright = (id: ReturnType<typeof paint>): Look => (p) => id.at(p[0], p[1]);
  const head = (): Bind => [['Head', 1]];

  const skinArt: Art = { width: w, height: h, data: faceArt.data.slice() };
  // Seen from the side the edge of the cheek is stretched. There the solid shape ends the face, not the uneven edge of the drawing.
  const cheeks = grow(faceMask, w, h, 0.05 * u); for (let i = 0; i < n; i++) if (Math.floor(i / w) < frame.y + 0.3 * u) cheeks[i] = faceMask[i]!;
  { const tex = paint(fillArt(skinArt, faceMask, cheeks), cheeks, false), mid = [0, 0, 0]; let c = 0; for (let i = 0; i < n; i += 11) if (faceMask[i]) { c++; for (let k = 0; k < 3; k++) mid[k]! += faceArt.data[4 * i + k]!; }
    const plain = textures.push({ width: 4, height: 4, data: Uint8ClampedArray.from({ length: 64 }, (_, i) => (i % 4 === 3 ? 255 : mid[i % 4]! / Math.max(1, c))) }) - 1;
    const rings = rowsOf(faceTop, faceEnd + 0.5, 0.035 * u).map(faceRing), t = tube(rings, { steps: 40, power: FACE, charts: { front: (p) => { const [a, b] = tex.at(p[0], p[1]); return [a, b]; }, back: () => [0.5, 0.5] } });
    add('Face', tex.id, t.front!, head); add('Head back', plain, t.back!, head); capEnd(add, plain, rings.at(-1)!, head, rings.at(-1)!.power!); }

  // Eyes, brows and mouth lie on the face and keep the moves worked out for the flat puppet.
  { const { input, atlas } = rigPicture({ ...split, layers: split.layers.filter((l) => ['eye white', 'iris', 'lashes', 'brow', 'lower lip', 'upper lip'].includes(l.kind)) }, 'Face'), M = 0.1 / u;
    textures.push({ width: atlas.size, height: atlas.size, data: atlas.art.data }); const id = textures.length - 1;
    input.layers.forEach((l, order) => {
      const count = l.points.length / 3, s: Surface = { positions: [], uvs: [...l.uvs], along: [], indices: [...l.triangles] }, lift = (0.006 + 0.004 * order) * u, px = (x: number) => frame.x + x / M, py = (y: number) => split.bottom - y / M;
      for (let i = 0; i < count; i++) { const x = px(l.points[3 * i]!), y = py(l.points[3 * i + 1]!); s.positions.push(x, y, faceZ(x, y) + lift); s.along.push(0, 0); }
      const names: Record<string, string> = { 'eye.left': 'blinkRight', 'eye.right': 'blinkLeft', 'mouth.open': 'mouthOpen', 'mouth.smile': 'mouthSmile', 'mouth.frown': 'mouthFrown', 'mouth.o': 'mouthO', 'mouth.press': 'mouthPress', 'brow.up': 'browUp', 'brow.down': 'browDown' };
      const shapes = (l.shapes ?? []).filter((v) => names[v.id]).map((v): Shape => { const offsets: number[] = []; v.points.forEach((p, k) => { const x = s.positions[3 * p]!, y = s.positions[3 * p + 1]!, dx = v.offsets[3 * k]! / M, dy = -v.offsets[3 * k + 1]! / M; offsets.push(dx * m, -dy * m, (faceZ(x + dx, y + dy) - faceZ(x, y)) * m); }); return { name: names[v.id]!, points: [...v.points], offsets }; });
      // The iris closes with its eye. The flat puppet cuts it off there instead.
      if (l.clip) { const side = l.eye!, eye = lidMove(split.eyes[side]!), points: number[] = [], offsets: number[] = []; for (let i = 0; i < count; i++) { const x = s.positions[3 * i]!, y = s.positions[3 * i + 1]!, dy = eye(x, y)[1]; points.push(i); offsets.push(0, -dy * m, (faceZ(x, y + dy) - faceZ(x, y)) * m); } shapes.push({ name: side ? 'blinkLeft' : 'blinkRight', points, offsets }); }
      add(l.id, id, s, head, shapes);
    }); }

  if (hasHair) {
    const rows = rowsOf(hairTop, hairEnd, 0.03 * u), at = (v: number[], y: number) => v[clamp(Math.round(y), 0, h - 1)]!;
    const frontRows = hairSpans.reduce((e, s, y) => (s ? y : e), 0);
    const lowEnd = rows.at(-1)!, outerOf = (k: 0 | 1) => Array.from({ length: h }, (_, y) => { if (y < hairTop || y > lowEnd) return null; const f = y <= frontRows ? hairSpans[y]?.[k] : undefined, b = backHair?.[y]?.[k]; return f === undefined && b === undefined ? null : (k ? Math.max : Math.min)(f ?? b!, b ?? f!); }), ox0 = steady(outerOf(0), 0), ox1 = steady(outerOf(1), 0);
    // How far the hair of the front goes on without a gap, from the face outwards. A curl beyond the gap is a loose strand.
    const reach = (sign: 1 | -1) => Array.from({ length: h }, (_, y) => { const s = hairSpans[y]; if (!s || y > frontRows) return null; const stop = sign > 0 ? s[1] : s[0]; let x = Math.round(frame.x + sign * at(beside, y)), last = x, gap = 0, met = false; while (sign * (stop - x) > 0) { x += sign; if (hairFront[y * w + x]) { last = x; gap = 0; met ||= Math.abs(x - frame.x) > half; } else if (met && ++gap > 0.03 * u) break; } return met ? last : null; });
    // An ear or an earring can open such a gap for a few rows. The hair is as wide there as right above and below.
    const closed = (v: (number | null)[], sign: 1 | -1) => closeGaps(v, sign, figure, w, 0.2 * u, 0.02 * u), in0 = closed(reach(-1), -1), in1 = closed(reach(1), 1);
    // The solid part follows the calm outline. Single strands that leave it lie flat beside it.
    const calm = (v: number[], sign: 1 | -1) => { const r = Math.round(0.22 * u), mid = v.map((_, y) => { const part = v.slice(Math.max(hairTop, y - r), Math.min(Math.round(lowEnd), y + r) + 1).sort((p, q) => p - q); return part.length ? part[part.length >> 1]! : v[y]!; }), even = steady(mid, Math.round(0.16 * u)); return even.map((e, y) => sign * Math.min(sign * e, sign * v[y]! + 0.02 * u)); }, cx0 = calm(ox0.map((v, y) => Math.max(v, in0[y] ?? v)), -1), cx1 = calm(ox1.map((v, y) => Math.min(v, in1[y] ?? v)), 1);
    // Above the crown there are only tufts, much narrower than the head.
    const crown = (() => { for (let y = Math.round(hairTop); y < ground.top + 0.1 * u; y++) if (at(ox1, y) - at(ox0, y) > 0.55 * u) return y - hairTop < 0.08 * u ? hairTop + 0.01 * u : y; return ground.top + 0.02 * u; })();
    const hairRing = (y: number): Ring => {
      const loose = y < crown, calmer = smooth(crown + 0.2 * u, crown + 0.5 * u, y), a = at(ox0, y) + calmer * (at(cx0, y) - at(ox0, y)), b = at(ox1, y) + calmer * (at(cx1, y) - at(ox1, y)), z0 = at(hairZ0, y), z1 = Math.max(at(hairZ1, y), z0 + 4), z = clamp(headZ, z0 + 0.25 * (z1 - z0), z1 - 0.25 * (z1 - z0));
      const dome = 0.75 * u, lift = clamp((y - crown + 0.01 * u) / dome), round = Math.sqrt(Math.max(0.03, 1 - (1 - lift) ** 2));
      // Where the middle of the ring is open, the strands beside the opening reach as far forward as the side picture shows.
      const half = Math.max(2, (b - a) / 2), t = Math.min(0.85, at(beside, y) / half), open = y > frame.y - 0.85 * u && y < chin, over = sideHair ? Math.max(z1 - z, open ? faceZ(frame.x + at(beside, y), y) + 0.04 * u - z : 0) / (y > frame.y - 0.85 * u ? bulge(t, HAIR) : 1) : open ? at(faceFront, y) + 0.05 * u - z : 0; return { x: (a + b) / 2, y, z, half, front: Math.min(Math.max(z1 - z, over), loose || lift >= 1 ? 1e9 : round * (headFront - z)), back: Math.min(z - z0, loose ? 1e9 : round * (z - headBack)), ...(y > crown + 0.2 * u && (hairSpans[Math.round(y)] || backHair?.[Math.round(y)]) && { wing: [at(ox0, y) - 1, at(ox1, y) + 1] as [number, number] }), rim: 27 - 11 * smooth(frame.y, chin - 0.1 * u, y) };
    };
    const L = sideLook(left), R = sideLook(right), mirror = L ?? R, power = HAIR, raw = rows.map(hairRing); { const z = steady(raw.map((r) => r.z), 8), even = steady(raw.map((r) => r.half), 9); raw.forEach((r, i) => { if (r.y >= crown + 0.35 * u) { r.front += r.z - z[i]!; r.back += z[i]! - r.z; r.z = z[i]!; const t = smooth(frame.y - 0.95 * u, frame.y - 0.5 * u, r.y); r.round = mirror ? r.half + t * (Math.max(r.half, even[i]!) - r.half) : r.half; } }); }
    const evenFront = steady(raw.map((r) => r.z + r.front), 8), evenBack = steady(raw.map((r) => r.z - r.back), 3);
    const rings = raw.map((r, i): Ring => {
      if (r.y >= crown + 0.35 * u) { const front = evenFront[i]! - r.z, seen = Math.max(0, 0.75 * (at(hairZ1, r.y) - r.z)); return { ...r, front, back: r.z - evenBack[i]!, rim: Math.min(r.rim!, (Math.asin(clamp(seen / Math.max(1, front)) ** (HAIR / 2)) * 180) / Math.PI) }; }
      if (r.y >= crown) return r;
      // A tuft on top is about as deep as it is wide.
      const s = rowSpan(sideHair?.[Math.round(r.y)]), z = s ? (s[0] + s[1]) / 2 : r.z, d = Math.min(r.half, 0.13 * u, s ? (s[1] - s[0]) / 2 + 1 : r.half); return { ...r, z, front: d, back: d };
    });
    const frontMask = Uint8Array.from(hairFront, (v, i) => Number(v && !behind[i] && !(overChest && Math.floor(i / w) >= chestFrom + 0.06 * u))), tf = paint(plainRim(hairArt, frontMask, figure), frontMask), tb = back ? (([a, k]) => paint(plainRim(a, k, maskOf(back)), k))(covered(back)) : tf;
    // The line drawn along the outline would run across the side of the head, so there the colour next to it goes on.
    function plainRim(a: Art, own: Mask, whole: Mask): Art {
      const far = distanceTo(whole, w, h, 0), rgb = new Float32Array(3 * n), keep = new Uint8Array(n), need = new Uint8Array(n), data = a.data.slice();
      for (let i = 0; i < n; i++) if (own[i]) { for (let k = 0; k < 3; k++) rgb[3 * i + k] = a.data[4 * i + k]!; const y = Math.floor(i / w), x = i % w, rim = y > crown && Math.min(Math.abs(x - at(cx0, y)), Math.abs(x - at(cx1, y))) < 0.12 * u && far[i]! < 0.055 * u; (rim ? need : keep)[i] = 1; }
      extend(rgb, keep, need, w, h); for (let i = 0; i < n; i++) if (need[i]) for (let k = 0; k < 3; k++) data[4 * i + k] = rgb[3 * i + k]!; return { width: w, height: h, data };
    }
    // Hair goes on below what is worn in it.
    function covered(v: View): [Art, Mask] { const rgb = new Float32Array(3 * n), full = Uint8Array.from(v.hair, (q, i) => Number(q || v.extra[i])), inner = grow(v.hair, w, h, -0.035 * u), data = v.data.slice(); if (!inner.some(Boolean)) return [v, v.hair]; const closed = grow(grow(full, w, h, 0.07 * u), w, h, -0.07 * u), need = new Uint8Array(n); for (let i = 0; i < n; i++) { if (closed[i] && !full[i] && v.data[4 * i + 3]! > 250) full[i] = 1; for (let k = 0; k < 3; k++) rgb[3 * i + k] = v.data[4 * i + k]!; need[i] = Number(full[i] && !v.hair[i]); } const wide = grow(need, w, h, 0.035 * u); for (let i = 0; i < n; i++) if (wide[i] && full[i]) { inner[i] = 0; need[i] = 1; } extend(rgb, inner, need, w, h); for (let i = 0; i < n; i++) if (need[i]) { for (let k = 0; k < 3; k++) data[4 * i + k] = rgb[3 * i + k]!; data[4 * i + 3] = 255; } return [{ width: w, height: h, data }, full]; }
    // An ear and the cheek beside it, left free by the hair, are shown as the side picture shows them.
    function earOf([, m]: [Art, Mask], v: View): Mask | null { const ear = new Uint8Array(n); const add2 = new Uint8Array(n), to = zero + headZ + 0.5 * (headFront - headZ); for (let y = Math.round(frame.y - 0.4 * u); y < chin - 0.12 * u; y++) for (let x = Math.round(zero + headBack); x < to; x++) { const i = y * w + x; if (!m[i] && v.data[4 * i + 3]! > 250) add2[i] = 1; } for (const part of chunksOf(add2, w)) { if (part.length < 0.01 * u * u || part.filter((i) => couldBeSkin(labOf(v, i))).length < 0.4 * part.length) continue;
      // Only where hair hangs on below it. With the hair tied up, the ear is on the head itself.
      const framed = part.filter((i) => { for (let j = i + w, e = Math.min(n, i + Math.round(1.1 * u) * w); j < e; j += w) if (m[j]) return true; return false; }).length; if (framed < 0.7 * part.length) continue; for (const i of part) ear[i] = 1; } return ear.some(Boolean) ? ear : null; }
    function sideLook(v: View | null) { if (!v) return null; const [a, k] = covered(v), ear = earOf([a, k], v), k2 = overChest ? Uint8Array.from(k, (q, i) => Number(q && !(Math.floor(i / w) > chestFrom + 0.1 * u && (i % w) - zero > headZ + 0.05 * u))) : k, tex = paint(a, k2), te = ear && paint(v, grow(ear, w, h, 0.02 * u)); return { id: tex.id, look: ((p) => tex.at(p[2] + zero, p[1])) as Look, ear, earId: te?.id, earLook: te && (((p) => te.at(p[2] + zero, p[1])) as Look) }; }
    // The rim changes slowly from row to row.
    { const rim = steady(rings.map((r) => r.rim ?? 27), 6); rings.forEach((r, i) => { r.rim = Math.min(r.rim ?? 27, rim[i]!); }); }
    // Among the tips the front picture would be drawn out into slivers where the hair turns away. There the side picture
    // reaches further round, and the drawn tips stand beside it as flat strands.
    if (mirror) {
      const open = rings.map((r) => { if (r.y < chin - 0.6 * u) return 0; const y = Math.round(r.y); let c = 0, all = 0; for (let t = 0.72; t < 0.98; t += 0.02) for (const s of [1, -1]) { all++; const x = Math.round(r.x + s * t * r.half); if (!frontMask[y * w + x]) c++; } return c / all; }), first = open.findIndex((v) => v > 0.12);
      if (first >= 0) { const top = rings[first]!.y; const held = { ...rings[Math.max(0, rings.findIndex((r) => r.y > top - 0.12 * u))]! };
        // Where the side picture has no hair in front of the ear, the front picture keeps its own locks.
        const has = [left, right].filter((v) => !!v).map((v) => v!.hair), filled = steady(rings.map((r) => { let c = 0, all = 0; for (let a = 28; a < 46; a += 3) { const x = Math.round(zero + r.z + r.front * Math.sin((a * Math.PI) / 180) ** (2 / HAIR)); for (const m of has) { all++; if (m[Math.round(r.y) * w + x]) c++; } } return c / Math.max(1, all); }), 5);
        for (const [i, r] of rings.entries()) { const t = overChest ? 0 : smooth(top - 0.25 * u, top, r.y) * smooth(0.25, 0.6, filled[i]!); if (smooth(top - 0.25 * u, top, r.y) <= 0) continue;
          // The shape stays as wide and deep as above the tips. The drawing alone cuts them out.
          if (r.y > held.y) { r.wing ??= [r.x - r.half, r.x + r.half]; for (const k of ['x', 'z', 'half', 'front', 'back', 'round'] as const) if (held[k] !== undefined) r[k] = held[k]; } r.rim = r.rim! + t * (Math.max(46, r.rim!) - r.rim!); r.flatFrom = Math.cos((r.rim * Math.PI) / 180) ** (2 / HAIR); r.wing ??= [r.x - r.half, r.x + r.half]; } }
    }
    // Hair that is tied back leaves the back picture empty beside it. There the side picture reaches further round.
    if (back && mirror) { const far = rings.map((r) => { const s = backHair?.[Math.round(r.y)]; if (!s || r.y < crown + 0.3 * u) return r.rim!; const t = clamp(Math.min(s[1] - r.x, r.x - s[0]) / Math.max(1, r.half)); return t > 0.86 ? r.rim! : Math.max(r.rim!, Math.min(80, (Math.acos(t ** (HAIR / 2)) * 180) / Math.PI + 4)); }), even = steady(far, 3); rings.forEach((r, i) => { r.rimBack = Math.max(r.rim!, even[i]!); }); }
    // The ear lies under the hair: from the front the strands beside it hide it, from the side it shows through the gap.
    const ears = ([['left', L ?? R], ['right', R ?? L]] as const).filter(([, v]) => v?.ear);
    if (ears.length) {
      const rows3 = new Uint8Array(h); for (const [, v] of ears) for (let i = 0; i < n; i++) if (v!.ear![i]) rows3[Math.floor(i / w)] = 1;
      const near = rings.filter((r) => { for (let d = -Math.round(0.05 * u); d <= 0.05 * u; d++) if (rows3[Math.round(r.y) + d]) return true; return false; });
      const deep3 = near.map((r): Ring => ({ x: r.x, y: r.y, z: r.z, half: 0.965 * r.half, front: 0.985 * r.front, back: 0.985 * r.back }));
      if (deep3.length > 2) for (const [side3, v] of ears) add(`Ear ${side3}`, v!.earId!, tube(deep3, { steps: 8, power: HAIR, rim: 60, charts: { [side3]: v!.earLook! } })[side3]!, head);
      for (const r of near) { r.wing ??= [r.x - r.half, r.x + r.half]; r.flatFrom = Math.min(r.flatFrom ?? 1, 0.94); }
    }
    // A tuft stands on the head by itself and begins a little inside it.
    const dome = rings.filter((r) => r.y >= crown), tuft = rings.filter((r) => r.y < crown), first = dome[0]!;
    if (tuft.length > 2) { const own = tuft, end = own.at(-1); if (end && own.length > 2) { own.push({ ...end, y: crown + 0.12 * u }); const cx = steady(own.map((r) => r.x), 1), cz = steady(own.map((r) => r.z), 3), cr = steady(own.map((r) => r.front), 2); own.forEach((r, i) => { r.x = cx[i]!; r.z = cz[i]!; r.front = r.back = cr[i]!; r.wing = undefined; }); const t = tube(own, { steps: 10, power: 2, charts: { front: upright(tf), back: upright(tb) } }); add('Tuft front', tf.id, t.front!, head); add('Tuft back', tb.id, t.back!, head); } }
    for (const [up, size] of [[0.01, 0.6], [0.014, 0.05]] as const) dome.unshift({ ...first, y: first.y - up * u, half: size * first.half, front: size * first.front, back: size * first.back, wing: undefined, round: undefined });
    // The very top is seen edge on in every picture, so it takes the colour just below its line.
    const capped = (id: ReturnType<typeof paint>): Look => (p) => id.at(first.x + (p[0] - first.x) * (p[1] <= first.y ? 0.8 : 1), Math.max(p[1], crown + 0.07 * u));
    const t = tube(dome, { steps: 56, power, rim: mirror ? 27 : 0, charts: { front: capped(tf), back: capped(tb), ...(mirror && { left: (L ?? R)!.look, right: (R ?? L)!.look }) } });
    add('Hair front', tf.id, t.front!, head); add('Hair back', tb.id, t.back!, head); if (mirror) { add('Hair left', (L ?? R)!.id, t.left!, head); add('Hair right', (R ?? L)!.id, t.right!, head); }
    // The inside of the hair, seen past the neck.
    const shades = sample(behind, hairArt, 0), dark = shades.length ? null : typical, inner: Art = { width: w, height: h, data: new Uint8ClampedArray(4 * n) }, fill = [0, 0, 0]; let c = 0;
    for (let i = 0; i < (chin + 0.5 * u) * w; i++) if (shades.length ? behind[i] : hairFront[i]) { c++; for (let k = 0; k < 3; k++) fill[k]! += hairArt.data[4 * i + k]!; }
    for (let k = 0; k < 3; k++) fill[k] = (fill[k]! / Math.max(1, c)) * (dark ? 0.68 : 1);
    const innerMask = new Uint8Array(n), underside = (() => {
      // Over the neck the side picture shows where the hair ends.
      if (!side) return h; const lows: number[] = []; for (let z = headBack + 0.35 * (headFront - headBack); z < headBack + 0.65 * (headFront - headBack); z += 2) { const x = Math.round(z + zero); let y = Math.min(h - 1, Math.round(hairEnd)); while (y > frame.y && !side.hair[y * w + x]) y--; lows.push(y); } lows.sort((p, q) => p - q); return Math.max(chin + 0.05 * u, lows[lows.length >> 1] ?? h) + 0.04 * u; })(), endIn = Math.min(hairEnd, chin + 1.2 * u, underside, tail ? tail.rows[0]!.y - 0.05 * u : h), topIn = crown + 0.35 * u; for (let y = Math.round(topIn); y < endIn; y++) for (let x = Math.max(0, Math.round(at(ox0, y) - 2)); x < Math.min(w, at(ox1, y) + 2); x++) { const i = y * w + x; if (!hairFront[i] && !(faceMask[i] && !tail) && !back?.hair[i]) continue; innerMask[i] = 1; inner.data.set(behind[i] ? hairArt.data.subarray(4 * i, 4 * i + 3) : fill, 4 * i); inner.data[4 * i + 3] = 255; }
    // The shade drawn beside the neck stays where it is drawn. The rest goes on like the hair in front of it, a little darker.
    if (shades.length) { const rgb = new Float32Array(3 * n), known = new Uint8Array(n), need = new Uint8Array(n), firm = grow(frontMask, w, h, -0.03 * u); for (let i = 0; i < n; i++) if (innerMask[i]) { if (firm[i]) { known[i] = 1; for (let k = 0; k < 3; k++) rgb[3 * i + k] = hairArt.data[4 * i + k]! * 0.94; } else need[i] = 1; } if (known.some(Boolean)) { extend(rgb, known, need, w, h); soften(rgb, need, innerMask); for (let i = 0; i < n; i++) if (innerMask[i] && !behind[i]) for (let k = 0; k < 3; k++) inner.data[4 * i + k] = rgb[3 * i + k]!; } }
    const ti = paint(inner, innerMask, false), inside = rings.filter((r) => r.y > topIn && r.y < endIn).map((r): Ring => { const a = Math.max(r.x - r.half, at(ox0, r.y)), b = Math.min(r.x + r.half, at(ox1, r.y)); return { x: (a + b) / 2, y: r.y, z: r.z, half: 0.94 * (b - a) / 2, front: Math.min(0.93 * r.front, 0.45 * (headFront - r.z)), back: 0.9 * r.back }; });
    if (inside.length > 2) add('Hair inside', ti.id, tube(inside, { steps: 52, power, wrap: 42, charts: { back: upright(ti) } }).back!, head);
  }

  // With the hair tied back, strands in front of the ears hang free. The front gives their width, the side picture their depth.
  for (const l of locks) {
    const step = Math.max(1, Math.round(0.03 * u)), own = l.rows.filter((_, i) => i % step === 0 || i === l.rows.length - 1), top = own[0]!.y, view = l.sign > 0 ? left ?? right! : right ?? left!;
    const rings = own.map((q, i): Ring => { const end = i === own.length - 1 ? 0.25 : 1; return { x: (q.x0 + q.x1) / 2, y: q.y, z: (q.z0 + q.z1) / 2 - zero, half: Math.max(1.5, (end * (q.x1 - q.x0)) / 2), front: Math.max(1.5, (end * (q.z1 - q.z0)) / 2), back: Math.max(1.5, (end * (q.z1 - q.z0)) / 2) }; });
    const face = new Uint8Array(n), flank = new Uint8Array(n); for (const q of l.rows) { for (let x = Math.round(q.x0); x < q.x1; x++) face[q.y * w + x] = 1; for (let x = Math.round(q.z0); x < q.z1; x++) flank[q.y * w + x] = 1; }
    const full = (a: Art, k: Mask, hair: Mask) => { const wide = grow(k, w, h, 0.05 * u), own = Uint8Array.from(k, (v, i) => Number(v && hair[i])), firm = grow(own, w, h, -0.02 * u); return paint(fillArt(a, firm.some(Boolean) ? firm : own, wide), wide, false); }, tf = full(hairArt, face, hairFront), ts = full(view, flank, view.hair), S = l.sign > 0 ? 'left' : 'right';
    const t = tube(rings, { steps: 10, power: 2, rim: 40, charts: { front: (p) => tf.at(p[0], Math.max(p[1], top)), back: (p) => tf.at(p[0], Math.max(p[1], top)), left: (p) => ts.at(p[2] + zero, p[1]), right: (p) => ts.at(p[2] + zero, p[1]) } });
    for (const [chart, s] of Object.entries(t)) add(`Hair lock ${S} ${chart}`, chart === 'front' || chart === 'back' ? tf.id : ts.id, s, head);
  }
  // A braid or ponytail hangs by itself. Its upper end lies inside the hair.
  const hangTail = (name: string, rows: TailRow[], faces: Cut[], flanks: Cut[], inward = 0) => {
    const step = Math.max(1, Math.round(0.03 * u)), own = rows.filter((_, i) => i % step === 0 || i === rows.length - 1), top = own[0]!, rings = own.map((q, i): Ring => { const last = i === own.length - 1 ? 0.3 : 1, d = (last * (q.z1 - q.z0)) / 2; return { x: (q.x0 + q.x1) / 2, y: q.y, z: (q.z0 + q.z1) / 2 - zero, half: Math.max(2, (last * (q.x1 - q.x0)) / 2), front: Math.max(2, d), back: Math.max(2, d) }; });
    rings.unshift({ ...rings[0]!, x: rings[0]!.x + inward, y: top.y - 0.12 * u, half: 0.8 * rings[0]!.half, front: 0.8 * rings[0]!.front, back: 0.8 * rings[0]!.back });
    const full = ({ art: a, mask: k, from = 0 }: Cut) => { const wide = grow(k, w, h, 0.05 * u); return { ...paint(fillArt(a, grow(k, w, h, -0.05 * u), wide), wide, false), top: Math.max(top.y, from) }; }, looks = faces.map(full), sides = flanks.map(full), f = looks[0]!, b = looks.at(-1)!, l = sides[0]!, r = sides.at(-1)!;
    const seen = (id: typeof f): Look => (p) => id.at(p[0], Math.max(p[1], id.top)), turned = (id: typeof f): Look => (p) => id.at(p[2] + zero, Math.max(p[1], id.top));
    const t = tube(rings, { steps: 16, power: 2, rim: 42, charts: { front: seen(f), back: seen(b), left: turned(l), right: turned(r) } });
    add(`${name} front`, f.id, t.front!, head); add(`${name} back`, b.id, t.back!, head); add(`${name} left`, l.id, t.left!, head); add(`${name} right`, r.id, t.right!, head);
  };
  if (tail) hangTail('Hair tail', tail.rows, [tail.back], [tail.left ?? tail.right!, tail.right ?? tail.left!]);
  for (const t of twins) hangTail(`Hair ${t.sign > 0 ? 'left' : 'right'} tail`, t.rows, [{ art: hairArt, mask: t.front }, t.back], [t.side], -0.2 * u * t.sign);

  // Things worn in the hair stand out to the sides. Their front outline gives the length, the side picture the round.
  for (const sign of [1, -1] as const) {
    const own = Uint8Array.from(extraFront, (v, i) => Number(v && sign * ((i % w) - frame.x) > 0)); let x0 = w, x1 = 0; for (let i = 0; i < n; i++) if (own[i]) { x0 = Math.min(x0, i % w); x1 = Math.max(x1, i % w); }
    if (x1 - x0 < 0.08 * u) continue;
    const view = sign > 0 ? left ?? right : right ?? left, disc = view && chunksOf(view.extra, w)[0], column = (x: number) => { let a = -1, b = -1; for (let y = 0; y < h; y++) if (own[y * w + x]) { if (a < 0) a = y; b = y; } return a < 0 ? null : ([a, b + 1] as const); };
    const cz = disc && disc.length ? disc.reduce((s, i) => s + (i % w), 0) / disc.length - zero : headZ, xs = rowsOf(sign > 0 ? x0 : x1, sign > 0 ? x1 : x0, 0.02 * u), cols = xs.map((x) => column(Math.round(x))), a = steady(cols.map((v) => v?.[0] ?? null), 1), b = steady(cols.map((v) => v?.[1] ?? null), 1);
    const deepest = Math.max(...a.map((v, i) => b[i]! - v)) / 2, dz = disc?.length ? Math.min(1.45 * deepest, (Math.max(...disc.map((i) => i % w)) - Math.min(...disc.map((i) => i % w))) / 2) : deepest;
    const rings = xs.map((x, i): Ring => { const r = (b[i]! - a[i]!) / 2; return { x, y: (a[i]! + b[i]!) / 2, z: cz, half: r, front: Math.max(2, (r / deepest) * dz), back: Math.max(2, (r / deepest) * dz) }; });
    // It goes on into the hair, where nothing shows.
    rings.unshift({ ...rings[0]!, x: rings[0]!.x - sign * 0.3 * u, half: 0.8 * rings[0]!.half, front: 0.8 * rings[0]!.front, back: 0.8 * rings[0]!.back });
    const tf = paint(hairArt, own, false), tb = back && back.extra.some(Boolean) ? paint(back, back.extra, false) : tf;
    const t = tube(rings, { steps: 16, power: 2, across: () => [0, 1], charts: { front: upright(tf), back: upright(tb) } }); add(sign > 0 ? 'Ornament left' : 'Ornament right', tf.id, t.front!, head); add(sign > 0 ? 'Ornament left back' : 'Ornament right back', tb.id, t.back!, head);
    if (disc?.length && view) { const own2 = new Uint8Array(n); for (const i of disc) own2[i] = 1; const ts = paint(view, own2), zx = disc.map((i) => i % w), yx = disc.map((i) => Math.floor(i / w)), [zl, zr, yt, yb] = [Math.min(...zx), Math.max(...zx) + 1, Math.min(...yx), Math.max(...yx) + 1];
      // The outer face leans the way its edge is drawn.
      const wide = rings.reduce((q, r, i) => (r.half > rings[q]!.half ? i : q), 0), edge = (y: number) => { for (let x = sign > 0 ? x1 : x0; x !== (sign > 0 ? x0 : x1); x -= sign) if (own[Math.round(y) * w + x]) return x; return rings[wide]!.x; }, top = rings[wide]!.y - rings[wide]!.half, low = rings[wide]!.y + rings[wide]!.half;
      const s: Surface = { positions: [], uvs: [], along: [], indices: [] }, N = 20, reach = Array.from({ length: N + 1 }, (_, j) => edge(top + ((low - top) * (0.03 + 0.94 * j)) / N));
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const y = top + ((low - top) * j) / N, z = cz + dz * ((2 * i) / N - 1); s.positions.push(reach[j]! + sign * 1.5, y, z); const q = ts.at(zl + ((zr - zl) * i) / N, yt + ((yb - yt) * j) / N); s.uvs.push(...q); s.along.push(0, 0); if (i && j) { const d = j * (N + 1) + i; s.indices.push(d - N - 2, d - 1, d - N - 1, d - N - 1, d - 1, d); } }
      add(sign > 0 ? 'Ornament left end' : 'Ornament right end', ts.id, s, head); }
  }

  // The body, without what the arms cover.
  const bodySeen = maskOf(bodyArt, 60), core = new Uint8Array(n); for (const i of chunksOf(grow(bodySeen, w, h, -0.02 * u), w)[0] ?? []) core[i] = 1; const trunk0 = grow(core, w, h, 0.02 * u + 1.5), trunk = Uint8Array.from(bodySeen, (v, i) => Number(v && trunk0[i]));
  const bare = Uint8Array.from(trunk, (v, i) => { if (!v) return 0; const c = labOf(bodyArt, i); return Number(couldBeSkin(c) && distance(c, skin, 0.4) < 14); });
  const armL = findArm(trunk, bare, w, h, axis, neck.y, neck.half, u, 1), armR = findArm(trunk, bare, w, h, axis, neck.y, neck.half, u, -1), legs = findLegs(trunk, w, h, axis, u, soles, neck.y);
  if (!armL || !armR) notes.push('An arm lies against the body in the front picture, so it stays part of the body. Arms move when some ground shows between arm and body.');
  if (!legs) notes.push('The legs could not be told apart, so they move together.');
  const torso = Uint8Array.from(trunk, (v, i) => { if (!v || armL?.mask[i] || armR?.mask[i]) return 0; const x = i % w, y = Math.floor(i / w); return Number(!legs || y <= legs.hem[x]!); });
  // A fingertip that stands apart from the body is not part of it.
  chunksOf(torso, w).forEach((part, k, all) => { if (k && part.length < 0.1 * all[0]!.length) for (const i of part) torso[i] = 0; });
  const torsoSpans = spans(torso, w, h), start = Math.round(neck.y - 0.12 * u);
  for (const [arm, sign] of [[armL, 1], [armR, -1]] as const) arm?.edge.forEach((e, y) => { const s = torsoSpans[y]; if (s) s[sign > 0 ? 1 : 0] = axis + sign * e; });
  // Long hair can lie over the edge of the clothes. Its outline is not theirs, so the edge goes on from the rows without it.
  const veiled = (y: number, x: number, sign: 1 | -1) => { for (let d = -0.02 * u; d < 0.07 * u; d++) { const q = Math.round(x - sign * d); if (q >= 0 && q < w && hairAll[y * w + q]) return true; } return false; }, low0 = Math.round(neck.y + 0.5 * u);
  const edges = ([-1, 1] as const).map((sign) => { const k = sign < 0 ? 0 : 1, free = torsoSpans.map((s, y) => (s && y >= start && (y < low0 || !veiled(y, s[k], sign)) ? s[k] : null)), even = steady(free, 0); return { free, even, sign, k }; });
  for (const { free, even, sign, k } of edges) if (free.some((v, y) => v !== null && y > low0)) torsoSpans.forEach((s, y) => { if (s && y >= low0 && free[y] === null && sign * (even[y]! - axis) > 0.5 * neck.half) s[k] = sign > 0 ? Math.min(s[k]!, even[y]!) : Math.max(s[k]!, even[y]!); });
  let torsoEnd = start + 1; torsoSpans.forEach((s, y) => { if (s) torsoEnd = Math.max(torsoEnd, y); });
  const calmRows = Math.max(2, Math.round(0.07 * u)), tx0 = steady(torsoSpans.map((s, y) => (y >= start ? s?.[0] ?? null : null)), calmRows), tx1 = steady(torsoSpans.map((s, y) => (y >= start ? s?.[1] ?? null : null)), calmRows);
  // Rows whose ends are free of hair give the depth of the body.
  const bodyDepth: ([number, number] | null)[] = new Array<[number, number] | null>(h).fill(null);
  const clearOfHair = sideHair ? sideHair.reduce((q, s, y) => (s && y < neck.y + 1.6 * u ? y : q), 0) + 0.03 * u : 0;
  if (side && sideMask) for (let y = Math.round(Math.max(chin, clearOfHair)); y <= torsoEnd; y++) { let a = -1, b = -1; for (let x = 0; x < w; x++) if (sideMask[y * w + x]) { if (a < 0) a = x; b = x; } if (a >= 0 && !side.hair[y * w + a + 2] && !side.hair[y * w + b - 2] && !side.hair[y * w + a] && !side.hair[y * w + b]) bodyDepth[y] = [a - zero, b + 1 - zero]; }
  const known = bodyDepth.findIndex(Boolean), neckZ = known > 0 ? 0.5 * (bodyDepth[known]![0] + bodyDepth[known]![1]) : 0;
  if (known < 0) for (let y = start; y <= torsoEnd; y += 4) { const r = 0.62 * Math.min(1.6 * u, (tx1[y]! - tx0[y]!) / 2); bodyDepth[y] = [-r, r]; }
  // A tail or a hood hangs beside the shoulders. The body is no deeper there than it is at the chest.
  { const low = bodyDepth.slice(Math.round(neck.y + u), Math.round(neck.y + 1.5 * u)).filter((v): v is [number, number] => !!v).sort((a, b) => a[1] - a[0] - (b[1] - b[0])), usual = low[low.length >> 1]; if (usual) for (let y = 0; y < neck.y + u; y++) { const v = bodyDepth[y]; if (v) bodyDepth[y] = [Math.max(v[0], usual[0] - 0.06 * u), Math.min(v[1], usual[1] + 0.06 * u)]; } }
  bodyDepth[start] = [neckZ - neck.half, neckZ + neck.half];
  const bz0 = steady(bodyDepth.map((v) => v?.[0] ?? null), 4), bz1 = steady(bodyDepth.map((v) => v?.[1] ?? null), 4);
  function fillArt(art: Art, keep: Mask, area: Mask): Art { const rgb = new Float32Array(3 * n), data = new Uint8ClampedArray(4 * n); for (let i = 0; i < n; i++) if (keep[i]) for (let k = 0; k < 3; k++) rgb[3 * i + k] = art.data[4 * i + k]!; const need = Uint8Array.from(area, (v, i) => Number(v && !keep[i])); if (keep.some(Boolean)) { extend(rgb, keep, need, w, h); soften(rgb, need, area); } for (let i = 0; i < n; i++) if (area[i]) { for (let k = 0; k < 3; k++) data[4 * i + k] = rgb[3 * i + k]!; data[4 * i + 3] = 255; } return { width: w, height: h, data }; }
  /** Colours that were only carried on leave streaks. A few rounds of averaging, away from what was really seen, melt them. */
  function soften(rgb: Float32Array, need: Mask, area: Mask): void {
    const R = Math.max(1, Math.round(0.05 * u)), list: number[] = []; for (let i = 0; i < n; i++) if (need[i]) list.push(i);
    if (!list.length) return;
    for (let round = 0; round < 3; round++) for (const step of [1, w]) {
      const next = new Float32Array(3 * list.length);
      list.forEach((i, q) => { let c = 0; const x = i % w; for (let d = -R; d <= R; d += Math.max(1, R >> 2)) { const j = i + d * step; if (j < 0 || j >= n || (step === 1 && (x + d < 0 || x + d >= w)) || !area[j]) continue; c++; for (let k = 0; k < 3; k++) next[3 * q + k]! += rgb[3 * j + k]!; } for (let k = 0; k < 3; k++) next[3 * q + k]! /= Math.max(1, c); });
      list.forEach((i, q) => { for (let k = 0; k < 3; k++) rgb[3 * i + k] = next[3 * q + k]!; });
    }
  }
  let backLine: Float32Array | null = null;
  // The lowest edge of the clothes, with what shows of the inside, before the front is trimmed to its own hem.
  const outerHem = legs ? steady([...legs.hem], Math.round(0.07 * u)) : null;
  if (legs) legs.hem.set(trimHem(Float32Array.from(legs.hem), trunk, w, h, u, (i) => labOf(bodyArt, i), skin));
  if (legs) legs.hem.set(steady([...legs.hem], Math.round(0.14 * u)));
  // A slanted hem ends one side of the clothes before the other. Each side keeps its width down to the last row, and the
  // hem line cuts it off where it was drawn.
  const hemRow = legs ? [...legs.hem].sort((a, b) => a - b)[w >> 1] : undefined;
  const hold = (edge: number[], sign: 1 | -1, ends: (at: number) => number) => {
    let best = -1; for (let y = Math.max(start, Math.round(torsoEnd - 1.3 * u)); y <= torsoEnd; y++) if (best < 0 || sign * edge[y]! >= sign * edge[best]! - 0.5) best = y;
    if (best > 0 && Math.abs(ends(edge[best]! - sign * 0.06 * u) - best) < 0.3 * u) for (let y = best + 1; y < edge.length; y++) edge[y] = edge[best]!;
  };
  if (legs) { const at = (x: number) => legs.hem[clamp(Math.round(x), 0, w - 1)]!; hold(tx0, -1, at); hold(tx1, 1, at); }
  if (legs && side && sideMask) { const low = findHem(Uint8Array.from(sideMask, (v, i) => Number(v && !side.hair[i] && !side.extra[i])), w, h, soles, u, (i) => labOf(side, i), skin, hemRow); if (low) { const at = (z: number) => low[clamp(Math.round(z + zero), 0, w - 1)]!; hold(bz0, -1, at); hold(bz1, 1, at); } }
  const hem = (x: number) => (legs ? legs.hem[clamp(Math.round(x), 0, w - 1)]! : soles), area = new Uint8Array(n); for (let y = start; y <= torsoEnd; y++) for (let x = Math.max(0, Math.floor(tx0[y]!)); x < Math.min(w, tx1[y]!); x++) if (y <= hem(x)) area[y * w + x] = 1;
  // A skirt or a long coat hides where the legs begin. The taller the figure for its head, the higher the hips.
  let hidden = 0; if (legs) { const wide = (y: number) => { let a = w, b = -1; for (let x = 0; x < w; x++) if (trunk[clamp(Math.round(y), 0, h - 1) * w + x]) { a = Math.min(a, x); b = Math.max(b, x); } return b - a; }; if (tx1[Math.round(torsoEnd - 0.1 * u)]! - tx0[Math.round(torsoEnd - 0.1 * u)]! > 1.2 * wide(torsoEnd + 0.25 * u)) hidden = 0.2 * smooth(6, 13, (soles - neck.y) / u); }
  // Only what the front really shows is copied. Under hair and hands the clothes go on.
  const nearArm = grow(Uint8Array.from(trunk, (v, i) => Number(!!v && Math.floor(i / w) > neck.y + 1.2 * u && !!(armL?.mask[i] || armR?.mask[i]))), w, h, 0.1 * u), lowHands = (m: Mask) => grow(Uint8Array.from(grow(m, w, h, -0.02 * u), (v, i) => Number(v && Math.floor(i / w) > neck.y + 1.2 * u)), w, h, 0.09 * u), hands = lowHands(bare), nearHair = grow(hairAll, w, h, 0.045 * u), inset = (all: Mask) => { const far = grow(all, w, h, -0.055 * u); return (m: Mask) => Uint8Array.from(m, (v, i) => Number(v && far[i])); }, seenBody = inset(figure)(Uint8Array.from(torso, (v, i) => Number(v && !nearHair[i] && !hands[i] && !nearArm[i] && front.data[4 * i + 3]! > 200))), chestY = neck.y + 0.35 * u, hipsY = legs ? Math.min(legs.crotch - 0.1 * u, soles - (0.36 + hidden) * (soles - neck.y)) : soles - 0.5 * (soles - neck.y);
  const spine = (y: number): Bind => { const at: [Joint, number][] = [['Hips', hipsY], ['Spine', hipsY - 0.28 * (hipsY - neck.y)], ['Chest', hipsY - 0.58 * (hipsY - neck.y)], ['UpperChest', chestY], ['Neck', neck.y - 0.05 * u]]; for (let k = 0; k < at.length - 1; k++) { const [a, ya] = at[k]!, [b, yb] = at[k + 1]!; if (y >= ya) return [[a, 1]]; if (y > yb) { const t = smooth(ya, yb, y); return [[a, 1 - t], [b, t]]; } } return [['Neck', 1]]; };
  const clothBind = ([x, y]: Vec): Bind => { if (!legs || y <= hipsY) return spine(y); const t = 0.6 * smooth(hipsY, Math.max(hipsY + 1, torsoEnd), y), wide = Math.max(1, (tx1[Math.round(Math.min(y, torsoEnd))]! - tx0[Math.round(Math.min(y, torsoEnd))]!) / 2), L = smooth(-0.5 * wide, 0.5 * wide, x - axis); return [['Hips', 1 - t], ['LeftUpperLeg', t * L], ['RightUpperLeg', t * (1 - L)]]; };
  let outside: ((x: number, y: number, behind: boolean) => number | null) | null = null;
  { const rings = rowsOf(start, torsoEnd, 0.04 * u).map((y): Ring => { const k = clamp(Math.round(y), 0, h - 1), z = (bz0[k]! + bz1[k]!) / 2, r = Math.max(2, (bz1[k]! - bz0[k]!) / 2); return { x: (tx0[k]! + tx1[k]!) / 2, y, z, half: Math.max(2, (tx1[k]! - tx0[k]!) / 2), front: r, back: r }; });
    const tf = paint(fillArt(front, seenBody, area), area, false); let tb = tf, look = upright(tf), backHem: ((x: number) => number) | null = null, backAt = (x: number, y: number) => tf.at(x, y);
    if (back) {
      // The same row on the back may be a little wider or narrower, so its own outline is laid on the ring.
      const backBody = Uint8Array.from(maskOf(back), (v, i) => Number(v && !back.hair[i] && !back.extra[i])), backLegs = findLegs(backBody, w, h, axis, u, soles, neck.y), bareB = new Uint8Array(n); for (let i = 0; i < n; i++) if (backBody[i]) { const c = labOf(back, i); bareB[i] = Number(couldBeSkin(c) && distance(c, skin, 0.4) < 14); }
      if (backLegs) backLegs.hem.set(trimHem(Float32Array.from(backLegs.hem), backBody, w, h, u, (i) => labOf(back, i), skin));
      const backHands = lowHands(bareB), bl = findArm(backBody, bareB, w, h, axis, neck.y, neck.half, u, 1), br = findArm(backBody, bareB, w, h, axis, neck.y, neck.half, u, -1), 
        // An arm that cannot be told from the clothes on the back hangs where the front shows it.
        past = (i: number) => { const x = (i % w) - axis, own = x > 0 ? bl : br, e = own ? undefined : (x > 0 ? armL : armR)?.edge.get(Math.floor(i / w)); return e !== undefined && Math.abs(x) > e; }, only = Uint8Array.from(backBody, (v, i) => Number(v && !past(i) && !bl?.mask[i] && !br?.mask[i] && (!backLegs || Math.floor(i / w) <= backLegs.hem[i % w]!)));
      // A fingertip beside the body is not part of it, as in the front.
      chunksOf(only, w).forEach((part, k, all) => { if (k && part.length < 0.1 * all[0]!.length) for (const i of part) only[i] = 0; });
      const own = spans(only, w, h);
      for (const [arm, sign] of [[bl ?? armL, 1], [br ?? armR, -1]] as const) arm?.edge.forEach((e, y) => { const s = own[y]; if (s) s[sign > 0 ? 1 : 0] = axis + sign * e; });
      // Hair beside the body can hide where it ends. Both pictures show the same outline.
      own.forEach((s, y) => { const f = torsoSpans[y]; if (s && f && f[1] > f[0] && y < neck.y + 2.6 * u) { s[0] = Math.max(s[0], f[0] - 0.08 * u); s[1] = Math.min(s[1], f[1] + 0.08 * u); } });
      const from = Math.round(chestY), b0 = steady(own.map((s, y) => (y >= from ? s?.[0] ?? null : null)), 2), b1 = steady(own.map((s, y) => (y >= from ? s?.[1] ?? null : null)), 2), cover = new Uint8Array(n), end = Math.max(torsoEnd, own.reduce((e, s, y) => (s ? y : e), 0));
      const backHair2 = grow(back.hair, w, h, 0.045 * u), drop = (x: number) => (backLegs ? backLegs.hem[clamp(Math.round(x), 0, w - 1)]! : soles);
      for (let y = start; y <= Math.min(h - 1, end); y++) for (let x = Math.max(0, Math.floor(b0[y]!) - 1); x < Math.min(w, b1[y]! + 1); x++) if (y <= drop(x)) cover[y * w + x] = 1;
      tb = paint(fillArt(back, inset(maskOf(back))(Uint8Array.from(only, (v, i) => Number(v && !backHands[i] && !backHair2[i] && back.data[4 * i + 3]! > 200))), cover), cover, false);
      // Both hems end at the same height at each side, so the lowest row of the back is stretched to that of the front.
      const across2 = (x: number, y0: number) => { const y = clamp(Math.round(y0), 0, h - 1), t = clamp((x - tx0[y]!) / Math.max(1, tx1[y]! - tx0[y]!)); return b0[y]! + t * (b1[y]! - b0[y]!); };
      if (backLegs) backLine = backLegs.hem;
      if (backLegs) backLegs.hem.set(steady([...backLegs.hem], Math.round(0.07 * u)));
      backHem = backLegs ? (x) => drop(across2(x, torsoEnd)) : null; backAt = (x, y) => tb.at(across2(x, y), y); look = (p) => backAt(p[0], p[1]);
    }
    // The side pictures show the clothes below the hand. Above it an arm covers them, so the cloth goes on from below.
    const sideCloth = (v: View | null) => {
      if (!v) return null; const mask = maskOf(v), own = Uint8Array.from(mask, (q, i) => Number(q && !v.hair[i] && !v.extra[i])), low = findHem(own, w, h, soles, u, (i) => labOf(v, i), skin, hemRow) ?? (others.openSides && legs ? new Float32Array(w).fill([...legs.hem].sort((a, b) => a - b)[w >> 1]!) : null); if (!low) return null;
      let hand = 0; for (let y = Math.round(neck.y + 0.5 * u); y < Math.min(...low.filter((q) => q > 0)) - 0.3 * u; y++) { let c = 0; for (let x = 0; x < w; x++) if (own[y * w + x] && couldBeSkin(labOf(v, y * w + x)) && distance(labOf(v, y * w + x), skin, 0.4) < 16) c++; if (c > 0.05 * u) hand = y; }
      const arms = [armL, armR].map((a) => (a ? a.line.at(-1)!.y : 0)), from = others.openSides ? neck.y + 0.1 * u : Math.max(hand, ...arms) + 0.12 * u, far = grow(mask, w, h, -0.05 * u), drop = (x: number) => low[clamp(Math.round(x), 0, w - 1)]!, shown = Uint8Array.from(own, (q, i) => Number(q && far[i] && Math.floor(i / w) > from && Math.floor(i / w) < drop(i % w) - 1)), cover = new Uint8Array(n);
      if (shown.reduce((s, q) => s + q, 0) < 0.3 * u * u || Math.min(...low.filter((q) => q > 0)) - from < 0.35 * u) return null;
      // A shirt over a skirt has another colour than what hangs below the hand. It is seen in front of the arm and behind it.
      const under: Lab[] = [], over: Lab[] = []; for (let i = 0; i < n; i += 5) { if (shown[i]) under.push(labOf(v, i)); const y = Math.floor(i / w); if (seenBody[i] && y > neck.y + 0.5 * u && y < from - 0.6 * u) over.push(labOf(front, i)); }
      let split2 = false, besideArm = (_i: number, _y: number) => false; const worn = palette(over, 6), likeWorn = (c: Lab) => worn.some((q) => distance(c, q, 0.6) < 12); if (!others.openSides && under.length > 20 && over.length > 20 && distance(typicalColor(under), typicalColor(over), 0.6) > 14) {
        const reach = [armL, armR].filter((a) => !!a), wide = reach.length ? Math.max(...reach.map((a) => Math.max(...a!.half))) : 0.25 * u, tips: number[] = []; for (let i = 0; i < n; i++) { const y = Math.floor(i / w); if (y > hand - 0.35 * u && y <= hand && own[i] && couldBeSkin(labOf(v, i)) && distance(labOf(v, i), skin, 0.4) < 16) tips.push(i % w); }
        tips.sort((a, b) => a - b); const low2 = tips.length ? tips[tips.length >> 1]! : zero + neckZ, high = zero + neckZ, y0 = neck.y + 0.2 * u;
        besideArm = (i, y) => Math.abs((i % w) - high - clamp((y - y0) / Math.max(1, hand - y0)) * (low2 - high)) < 1.25 * wide + 0.14 * u;
        for (let y = Math.round(neck.y + 0.35 * u); y < from; y++) { const t = clamp((y - y0) / Math.max(1, hand - y0)), c = high + t * (low2 - high); for (let x = 0; x < w; x++) { const i = y * w + x; if (own[i] && far[i] && Math.abs(x - c) > 1.25 * wide && likeWorn(labOf(v, i)) && !(couldBeSkin(labOf(v, i)) && distance(labOf(v, i), skin, 0.4) < 14)) { shown[i] = 1; split2 = true; } } }
      }
      for (let y = start; y < h; y++) for (let x = Math.max(0, Math.floor(bz0[y]! + zero)); x < Math.min(w, bz1[y]! + zero); x++) if (y <= drop(x) + 0.4 * u) cover[y * w + x] = 1;
      // What the arm hides is filled from the edge of what shows. A fold line or a stripe there would be drawn out into a patch, so the fill starts from the plain colour.
      const calm = v.data.slice(), accents: number[] = []; if (!others.openSides && under.length > 20) {
        const upper: Lab[] = []; for (let i = 0; i < Math.round(from) * w; i += 3) if (shown[i]) upper.push(labOf(v, i));
        const plain = (set: Lab[], inside: (y: number) => boolean) => { const c = typicalColor(set), rgb: number[][] = []; for (let i = 0; i < n; i += 3) if (shown[i] && inside(Math.floor(i / w)) && distance(labOf(v, i), c, 0.6) < 6) rgb.push([v.data[4 * i]!, v.data[4 * i + 1]!, v.data[4 * i + 2]!]); return rgb.length ? { c, rgb: [0, 1, 2].map((k) => rgb.reduce((t, q) => t + q[k]!, 0) / rgb.length) } : null; };
        const lower = plain(under, (y) => y > from), higher = upper.length > 20 ? plain(upper, (y) => y <= from) : null;
        for (let i = 0; i < (from + 0.12 * u) * w; i++) if (shown[i]) { const y = Math.floor(i / w), to = y > from ? lower : besideArm(i, y) && !(higher && lower && distance(labOf(v, i), lower.c, 0.6) < distance(labOf(v, i), higher.c, 0.6)) ? higher : null; if (to && distance(labOf(v, i), to.c, 0.6) > 9) { accents.push(i); for (let k = 0; k < 3; k++) calm[4 * i + k] = to.rgb[k]!; } }
      }
      const filled = fillArt({ width: w, height: h, data: calm }, shown, cover); for (const i of accents) if (cover[i]) for (let k = 0; k < 3; k++) filled.data[4 * i + k] = v.data[4 * i + k]!;
      const tex = paint(filled, cover, false), end = Math.max(...low);
      return { id: tex.id, look: ((p) => tex.at(p[2] + zero, p[1])) as Look, hem: (z: number) => drop(z + zero), end, from, split: split2 };
    };
    const RIM = 22, cl = sideCloth(left), cr = sideCloth(right), any = cl ?? cr, sideL = cl ?? cr, sideR = cr ?? cl;
    // Rows close to the hem follow its drawn line, which is not level.
    // Above the hands the side cloth goes on from below. That is right for one long piece, not for a shirt over a skirt.
    // The collar and the top of the shoulder are seen edge on from the side.
    if (any && others.openSides) for (const r of rings) r.rim = RIM * smooth(neck.y + 0.5 * u, neck.y + 1.1 * u, r.y);
    if (any && !others.openSides && !any.split) {
      const from = Math.max(sideL!.from, sideR!.from), top: Lab[] = [], low: Lab[] = []; for (let y = Math.round(chestY + 0.3 * u); y < torsoEnd; y += 3) for (let x = Math.round(axis - 0.35 * u); x < axis + 0.35 * u; x += 3) { const i = y * w + x; if (seenBody[i]) (y < from - 0.3 * u ? top : y > Math.min(from, torsoEnd - 0.4 * u) && y < from + 0.4 * u ? low : []).push(labOf(front, i)); }
      if (top.length > 20 && low.length > 20 && distance(typicalColor(top), typicalColor(low), 0.6) > 14) for (const r of rings) r.rim = RIM * smooth(from, from + 0.1 * u, r.y);
    }
    const t = tube(rings, { steps: 48, power: 2.25, rim: any ? RIM : 0, charts: { front: upright(tf), back: look, ...(any && { left: sideL!.look, right: sideR!.look }) } });
    const start2 = Math.max(start + 0.5 * u, torsoEnd - 1.9 * u), last = rings.at(-1)!;
    // Front and back each end where their own picture shows it. At the sides one runs into the other.
    const lineAt = (x: number, z: number) => { const d = clamp((z - last.z) / (0.7 * last.front), -1, 1), f = hem(x), low = outerHem ? outerHem[clamp(Math.round(x), 0, w - 1)]! : f, b = backHem ? Math.min(low + 0.1 * u, Math.max(low - 0.1 * u, backHem(x))) : low; return f + (b - f) * smooth(1, -1, d) - 0.5; };
    // The pictures do not agree to the pixel, so the side is stretched up or down from the hem until it goes on from its neighbours.
    const colorAt = (id: number, [a, b]: [number, number]): Lab => { const q = textures[id]!, i = Math.min(q.height - 1, Math.max(0, Math.floor(b * q.height))) * q.width + Math.min(q.width - 1, Math.max(0, Math.floor(a * q.width))); return labOf(q, i); };
    const seam = { across: Math.cos((RIM * Math.PI) / 180) ** (2 / 2.25) * last.half, deep: Math.sin((RIM * Math.PI) / 180) ** (2 / 2.25) * last.front }, STEP = 0.01 * u, tallest = 1.3 * u;
    // All pictures share one grid, so the side lies where it was drawn. A small shift along each seam makes the drawing go on.
    const match = (side: NonNullable<typeof sideL>, sign: 1 | -1, chart: 'front' | 'back'): [number, number] => {
      const x = last.x + sign * seam.across, z = last.z + (chart === 'front' ? 1 : -1) * seam.deep, own = (chart === 'front' ? hem : backHem ?? hem)(x), N = Math.round(tallest / STEP), mid = (list: Lab[]): Lab => [0, 1, 2].map((k) => list.reduce((s, c) => s + c[k]!, 0) / list.length) as unknown as Lab;
      const at2 = (y: number) => mid([-2, 0, 2].map((d) => (chart === 'front' ? colorAt(tf.id, tf.at(x - sign * 2 + d, y)) : colorAt(tb.id, backAt(x - sign * 2 + d, y))))), beside2 = (y: number) => mid([-2, 0, 2].map((d) => colorAt(side.id, side.look([x, y, z + d], 0, 0, 0))));
      // Measured up from the hem of this picture: how far along the other picture goes on, and how much taller it is drawn.
      const A = Array.from({ length: N }, (_, i) => at2(own - 2 - i * STEP)), low = Math.round(0.6 * u / STEP), B = Array.from({ length: 2 * N + low }, (_, j) => beside2(own - 2 - (j - low) * STEP));
      let best: [number, number] = [0, 1], least = Infinity; for (let shift = -0.5 * u; shift <= 0.6 * u; shift += STEP) for (let k = 0.6; k < 1.6; k += 0.04) { let miss = 0.1 * Math.abs(shift / u) + 0.1 * Math.abs(k - 1); for (let i = 0; i < N; i++) miss += Math.min(1.6, distance(A[i]!, B[clamp(low + Math.round(shift / STEP + k * i), 0, B.length - 1)]!, 0.6) / 25) / N; if (miss < least) { least = miss; best = [shift, k]; } }
      return best;
    };
    const fit = legs && any ? { left: [match(sideL!, 1, 'front'), match(sideL!, 1, 'back')], right: [match(sideR!, -1, 'front'), match(sideR!, -1, 'back')] } as const : null;
    if (legs) for (const [chart, s] of Object.entries(t) as [Chart, Surface][]) for (let i = 0; i < s.positions.length / 3; i++) {
      const y = s.positions[3 * i + 1]!, x = s.positions[3 * i]!, z = s.positions[3 * i + 2]!; if (y <= start2) continue;
      const line = lineAt(x, z), share = (y - start2) / (torsoEnd - start2), y2 = start2 + share * (line - start2); s.positions[3 * i + 1] = y2;
      // The band along the hem is laid on by its distance from the hem.
      const own = chart === 'back' && backHem ? backHem(x) : hem(x), lean = clamp(0.5 + (z - last.z) / (2 * seam.deep));
      let y3 = own - 1 - (1 - share) * (own - 1 - start2);
      if (fit && (chart === 'left' || chart === 'right')) { const move = ([shift, k]: [number, number], to: number) => { const up = to - 1 - y2; return to - 1 - (shift + k * up) - y2; }, sx = last.x + (chart === 'left' ? 1 : -1) * seam.across; y3 = y2 + (move(fit[chart][1]!, (backHem ?? hem)(sx)) * (1 - lean) + move(fit[chart][0]!, hem(sx)) * lean) * smooth(0, 0.35, share); }
      const q = chart === 'front' ? tf.at(x, y3) : chart === 'back' ? backAt(x, y3) : (chart === 'left' ? sideL : sideR)!.look([x, y3, z], 0, 0, 0); s.uvs[2 * i] = q[0]; s.uvs[2 * i + 1] = q[1];
    }
    outside = (x, y, behindIt) => { const r = rings[clamp(Math.round(((y - rings[0]!.y) / Math.max(1, rings.at(-1)!.y - rings[0]!.y)) * (rings.length - 1)), 0, rings.length - 1)]!, q = bulge(Math.abs(x - r.x) / r.half, 2.25); return y < rings[0]!.y ? null : behindIt ? r.z - r.back * q : r.z + r.front * q; };
    if (any) { add('Body left', sideL!.id, t.left!, clothBind); add('Body right', sideR!.id, t.right!, clothBind); }
    add('Body front', tf.id, t.front!, clothBind); add('Body back', tb.id, t.back!, clothBind);
    // The inside of a skirt, so that nothing shows through it from below.
    const dark = [0, 0, 0]; let c = 0; for (let i = 0; i < n; i += 9) if (seenBody[i]) { c++; for (let k = 0; k < 3; k++) dark[k]! += front.data[4 * i + k]!; } const plain = textures.push({ width: 4, height: 4, data: Uint8ClampedArray.from({ length: 64 }, (_, i) => (i % 4 === 3 ? 255 : (0.5 * dark[i % 4]!) / Math.max(1, c))) }) - 1, wideRow = Math.max(start, Math.round(torsoEnd - 0.8 * u)), least = Math.min(...rowsOf(tx0[wideRow]!, tx1[wideRow]!, 4).map(hem)), low = rings.filter((r) => r.y > hipsY && r.y < least - 0.3 * u).at(-1); if (low && legs) capEnd(add, plain, { ...low, half: 0.95 * low.half, front: 0.93 * low.front, back: 0.93 * low.back }, () => clothBind([axis, low.y, 0]), 2.25); }

  // The neck: what can be seen of it, and its colour where the chin or hair hides it.
  { const seenNeck = new Uint8Array(n), cover = new Uint8Array(n), y0 = Math.round(chin - 0.45 * u), y1 = Math.round(neck.y + 0.25 * u), r = Math.max(0.16 * u, Math.min(neck.half, 0.6 * half)), around: Lab[] = [];
    for (let y = Math.round(chin + 0.02 * u); y < y1; y++) for (let x = Math.round(axis - r); x < axis + r; x++) { const i = y * w + x; const c = labOf(front, i); if (y < neck.y && c[0] < 32 && c[0] < lightHair - 25) { seenNeck[i] = 1; continue; } if (behind[i] || (hairFront[i] && !couldBeSkin(c))) continue; if (couldBeSkin(c) && distance(c, skin, 0.3) < 17 && c[0] > 30) { seenNeck[i] = 1; around.push(c); } }
    // Beside a band or a drawn line the neck is plain skin. Only the band itself goes on around it.
    const plain = around.length < 30 ? null : typicalColor(around), neckArt: Art = { width: w, height: h, data: front.data.slice() };
    if (plain) { const mean = [0, 0, 0]; let c = 0; for (let i = y0 * w; i < y1 * w; i++) if (seenNeck[i] && distance(labOf(front, i), plain, 0.6) < 6) { c++; for (let k = 0; k < 3; k++) mean[k]! += front.data[4 * i + k]!; } if (c) for (let y = y0; y <= y1; y++) { let band = 0; for (let x = Math.round(axis - r); x < axis + r; x++) if (seenNeck[y * w + x] && labOf(front, y * w + x)[0] < 40) band++; if (band > 0.5 * r) continue; for (let x = Math.round(axis - r) - 1; x <= axis + r + 1; x++) { const i = y * w + x; if (seenNeck[i] && labOf(front, i)[0] >= 40) continue; seenNeck[i] = 1; for (let k = 0; k < 3; k++) neckArt.data[4 * i + k] = mean[k]! / c; } } }
    if (around.length < 30) { const i0 = Math.round(chin - 0.2 * u) * w + Math.round(axis); seenNeck[i0] = 1; }
    for (let y = y0; y <= y1; y++) for (let x = Math.round(axis - r) - 1; x <= axis + r + 1; x++) cover[y * w + x] = 1;
    const tex = paint(fillArt(around.length < 30 ? faceArt : neckArt, seenNeck, cover), cover, false), rings = rowsOf(y0, y1, 0.05 * u).map((y): Ring => ({ x: axis, y, z: neckZ + (headZ - neckZ) * 0.5 * smooth(y1, y0, y), half: r, front: 0.95 * r, back: 0.95 * r })), t = tube(rings, { steps: 16, power: 2, charts: { front: upright(tex), back: upright(tex) } }), bind = ([, y]: Vec): Bind => { const v = smooth(neck.y + 0.1 * u, chin - 0.2 * u, y); return [['Neck', 1 - v], ['Head', v]]; };
    add('Neck', tex.id, t.front!, bind); add('Neck back', tex.id, t.back!, bind);
    // A collar stands up beside the neck, above the edge of the clothes, and has their colour.
    const cloth: Lab[] = [], collar = new Uint8Array(n), end = Math.round(start + 0.08 * u); for (let y = start; y < start + 0.45 * u; y++) for (let x = Math.round(axis - 0.9 * u); x < axis + 0.9 * u; x += 2) if (seenBody[y * w + x] && !couldBeSkin(labOf(front, y * w + x))) cloth.push(labOf(front, y * w + x));
    const worn = cloth.length > 30 ? palette(cloth, 4) : [];
    for (let y = Math.round(chin - 0.15 * u); y < end; y++) for (let x = Math.max(0, Math.round(axis - 0.9 * u)); x < Math.min(w, axis + 0.9 * u); x++) { const i = y * w + x, c = labOf(front, i); if (!figure[i] || hairAll[i] || behind[i] || faceMask[i] || (couldBeSkin(c) && distance(c, skin, 0.4) < 14)) continue; if (worn.some((q) => distance(c, q, 0.5) < 12)) collar[i] = 1; }
    // Ground that shows between the neck and a lock of hair can look like a white collar.
    { const far: Lab[] = []; for (let i = 0; i < n; i += 97) if (!front.data[4 * i + 3]) far.push(labOf(front, i)); const plainGround = far.length > 30 ? typicalColor(far) : null, open = Uint8Array.from(collar, (v, i) => Number(v && plainGround && distance(labOf(front, i), plainGround) < 4)); for (const part of chunksOf(open, w)) if (part.length > 0.004 * u * u) { const gone = new Uint8Array(n); for (const i of part) gone[i] = 1; const wide = grow(gone, w, h, 0.02 * u); for (let i = 0; i < n; i++) if (wide[i]) collar[i] = 0; } }
    for (const part of chunksOf(collar, w)) if (part.length < 0.012 * u * u || !part.some((i) => i >= (end - 2) * w)) for (const i of part) collar[i] = 0;
    let x0 = w, x1 = -1, top = h; for (let i = 0; i < n; i++) if (collar[i]) { x0 = Math.min(x0, i % w); x1 = Math.max(x1, i % w); top = Math.min(top, Math.floor(i / w)); }
    if (start - top > 0.08 * u) {
      const wide = grow(collar, w, h, 2), look = paint(fillArt(front, collar, wide), Uint8Array.from(collar)), s: Surface = { positions: [], uvs: [], along: [], indices: [] }, cols = Math.max(4, Math.ceil((x1 - x0 + 4) / (0.05 * u))), rows2 = 8, R = 1.2 * r;
      for (let c = 0; c <= cols; c++) for (let q = 0; q <= rows2; q++) { const x = x0 - 2 + ((x1 - x0 + 4) * c) / cols, y = top - 2 + ((end - top + 2) * q) / rows2, low = outside(x, end, false) ?? neckZ, high = neckZ + Math.sqrt(Math.max(0, R * R - (x - axis) ** 2)), t = smooth(end, top, y); s.positions.push(x, y, low + 0.015 * u + t * (Math.min(high, low) - low)); s.uvs.push(...look.at(x, y)); s.along.push(0, 0); if (c && q) { const d = c * (rows2 + 1) + q, e = d - rows2 - 1; s.indices.push(e - 1, e, d - 1, d - 1, e, d); } }
      add('Collar', look.id, s, ([, y]) => spine(y));
    } }

  // Arms and legs, each along its own middle line.
  const limb = (name: string, l: Limb, chain: [Joint, Joint, Joint, Joint], depth: (k: number) => { z: number; front: number; back: number }, straight: boolean, sideTex: ShoeView | null, /** Last ring before a modeled hand. */ cut = l.line.length - 1) => {
    const last = l.line.length - 1, rings = l.line.map((p, k): Ring => ({ ...p, half: l.half[k]!, ...depth(k) }));
    // A sleeve is as smooth as its rings. The hand keeps its drawn outline.
    const wrist = l.line[Math.round(l.end * last)]!, tip = l.line[last]!, own = grow(l.mask, w, h, 1), sleeve = straight ? Uint8Array.from(legArea(rings), (v, i) => Number(v && (own[i] || Math.floor(i / w) < wrist.y - 0.05 * u))) : Uint8Array.from(grow(l.mask, w, h, 0.09 * u), (v, i) => Number(l.mask[i] || (v && ((i % w) - wrist.x) * (tip.x - wrist.x) + (Math.floor(i / w) - wrist.y) * (tip.y - wrist.y) < 0)));
    // The line drawn along the inside of a leg would show as a streak where the front and the back meet.
    const lineless = (art: Art, keep: Mask): Mask => { if (!straight) return keep; for (const r of rings) { const y = Math.round(r.y); if (y < 0 || y >= wrist.y) continue; const step = Math.ceil(Math.abs(rings.at(-1)!.y - rings[0]!.y) / Math.max(1, last) / 2) + 1; for (let q = Math.max(0, y - step); q < Math.min(h, y + step); q++) { const xs: number[] = []; for (let x = Math.max(0, Math.floor(r.x - r.half)); x <= Math.min(w - 1, r.x + r.half); x++) if (keep[q * w + x]) xs.push(x); if (xs.length < 8) continue; const mid = typicalColor(xs.filter((_, k) => k > 0.25 * xs.length && k < 0.75 * xs.length).map((x) => labOf(art, q * w + x))), rim = 0.2 * (xs.at(-1)! - xs[0]!); let lo = -1, hi = w; for (const x of xs) if (distance(labOf(art, q * w + x), mid, 0.6) > 4) { if (x < xs[0]! + rim) lo = Math.max(lo, x + 2); else if (x > xs.at(-1)! - rim) hi = Math.min(hi, x - 2); } for (const x of xs) if (x <= lo || x >= hi) keep[q * w + x] = 0; } } return keep; };
    const tf = paint(fillArt(front, lineless(front, inset(figure)(Uint8Array.from(l.mask, (v, i) => Number(v && !nearHair[i])))), sleeve), sleeve, false);
    const backMask = back && Uint8Array.from(maskOf(back), (v, i) => Number(v && !back.hair[i])), inside = straight ? legArea(rings) : Uint8Array.from(grow(l.mask, w, h, 0.14 * u), (v, i) => Number(sleeve[i] || (v && ((i % w) - wrist.x) * (tip.x - wrist.x) + (Math.floor(i / w) - wrist.y) * (tip.y - wrist.y) < 0))), farBack = back && grow(maskOf(back), w, h, -0.05 * u), backOwn = backMask && back ? Uint8Array.from(backMask, (v, i) => Number(v && inside[i] && farBack![i] && (!straight || !legs || Math.floor(i / w) > Math.max(legs.hem[i % w]!, backLine?.[i % w] ?? 0) + 0.07 * u))) : null;
    const tb = back && backOwn && backOwn.reduce((s, v) => s + v, 0) > 0.3 * inside.reduce((s, v) => s + v, 0) ? paint(fillArt(back, lineless(back, backOwn), inside), inside, false) : tf;
    const t = tube(rings.slice(0, cut + 1), { steps: 18, power: 2.1, rim: sideTex ? 26 : 0, across: straight ? () => [1, 0] : (k) => { const a = across(l.line, k); return a[0] < 0 || (a[0] === 0 && a[1] < 0) ? [-a[0], -a[1]] : a; }, charts: { front: upright(tf), back: upright(tb), ...(sideTex && { [sideTex.left ? 'left' : 'right']: sideTex.look }) } });
    const bind = (_: Vec, k: number): Bind => { const v = k / last, a = smooth(0, straight ? 0.02 : 0.1, v), b = smooth(l.bend - 0.1, l.bend + 0.1, v), c = smooth(l.end - 0.05, l.end + 0.03, v); return [[chain[0], 1 - a], [chain[1], a * (1 - b)], [chain[2], a * b * (1 - c)], [chain[3], c]]; };
    (Object.entries(t) as [Chart, Surface][]).forEach(([chart, s]) => add(`${name} ${chart}`, chart === 'front' ? tf.id : chart === 'back' ? tb.id : sideTex!.id, s, bind));
    if (straight) {
      const color = sideTex?.sole ?? soleColor(front, l.mask, soles, u);
      const id = color ? textures.push({ width: 1, height: 1, data: new Uint8ClampedArray(color) }) - 1 : tf.id;
      const sole = soleSurface(t, rings[last]!, last, color ? [0.5, 0.5] : tf.at(tip.x, tip.y - 1));
      add(`${chain[3]} sole`, id, sole, bind);
    }
  };
  function legArea(rings: Ring[]): Mask { const out = new Uint8Array(n), step = Math.max(0.08 * u, 0.7 * Math.max(...rings.slice(1).map((r, i) => r.y - rings[i]!.y))); for (const r of rings) for (let d = -step; d < step; d++) for (let x = Math.max(0, Math.floor(r.x - r.half - 2)); x < Math.min(w, r.x + r.half + 3); x++) { const y = Math.round(r.y + d); if (y >= 0 && y < h) out[y * w + x] = 1; } return out; }
  const joints = {} as Record<Joint, Vec>, ends = { left: [0, 0, 0] as Vec, right: [0, 0, 0] as Vec };
  for (const [arm, sign] of [[armL, 1], [armR, -1]] as const) {
    const S = sign > 0 ? 'Left' : 'Right', chest = clamp(Math.round(chestY), 0, h - 1);
    if (!arm) { const sx = axis + sign * 0.42 * (tx1[chest]! - tx0[chest]!), L = 0.36 * (soles - neck.y); joints[`${S}Shoulder`] = world(axis + sign * 0.3 * Math.abs(sx - axis), chestY, neckZ); joints[`${S}UpperArm`] = world(sx, chestY, neckZ); joints[`${S}LowerArm`] = world(sx + sign * 0.1 * L, chestY + 0.5 * L, neckZ); joints[`${S}Hand`] = world(sx + sign * 0.2 * L, chestY + 0.95 * L, neckZ); ends[sign > 0 ? 'left' : 'right'] = world(sx + sign * 0.22 * L, chestY + 1.1 * L, neckZ); continue; }
    const drawn = drawnHand(arm, front, figure, skin, u); if (drawn) { arm.end = drawn.at / (arm.line.length - 1); for (let k = 0; k < 7; k++) { const q = drawn.at - k; if (q > 0) arm.half[q] = arm.half[q]! * (1 - 0.12 * (1 - k / 7)); } }
    const last = arm.line.length - 1, at = (t: number) => arm.line[Math.round(t * last)]!, bent = arm.bend !== 0.5, hipZ = bz1[clamp(Math.round(at(1).y), 0, h - 1)]! - neckZ, z = (k: number) => neckZ + (bent ? 0.45 * hipZ * smooth(0.35, 1, k / last) : 0);
    limb(`${S} arm`, arm, ['UpperChest', `${S}UpperArm`, `${S}LowerArm`, `${S}Hand`], (k) => { const r = Math.max(4, 0.92 * arm.half[k]! * (k > arm.end * last ? 0.75 : 1)) * Math.sqrt(clamp((last - k) / (0.1 * last), 0.02, 1)); return { z: z(k), front: r, back: r }; }, false, null, drawn?.at);
    if (drawn) {
      const o = arm.line[drawn.at]!, tip = arm.line[last]!, long = Math.hypot(tip.x - o.x, tip.y - o.y), total = arm.line.reduce((t, q, k) => (k ? t + Math.hypot(q.x - arm.line[k - 1]!.x, q.y - arm.line[k - 1]!.y) : 0), 0);
      const { skin: hand, nails } = modelHand({ wrist: [o.x, o.y, z(drawn.at)], along: [(tip.x - o.x) / long, (tip.y - o.y) / long], side: sign, long: 1.04 * long, round: arm.half[drawn.at]!, pose: drawn.pose });
      const strip = (rgb: number[], low: number[]) => { const W = 64, data = new Uint8ClampedArray(4 * W * 4); for (let i = 0; i < 4 * W; i++) { const t = smooth(0.42, 0.5, (i % W) / (W - 1)); data.set([0, 1, 2].map((k) => low[k]! + t * (rgb[k]! - low[k]!)), 4 * i); data[4 * i + 3] = 255; } return textures.push({ width: W, height: 4, data }) - 1; };
      const bindHand = (_: Vec, f: number): Bind => { const c = smooth(arm.end - 0.05, arm.end + 0.03, arm.end + (f * long) / Math.max(1, total)); return [[`${S}LowerArm`, 1 - c], [`${S}Hand`, c]]; };
      add(`${S} hand`, strip(drawn.skin, [0.93, 0.82, 0.79].map((q, k) => q * drawn.skin[k]!)), hand, bindHand);
      if (drawn.markings) { const marks = modelHandMarkings(hand, drawn.markings, long); if (marks.indices.length) add(`${S} markings`, textures.push(drawn.markings) - 1, marks, bindHand); }
      if (drawn.nail) add(`${S} nails`, strip(drawn.nail, drawn.nail), nails, bindHand);
    }
    const j = (t: number) => { const p = at(t); return world(p.x, p.y, z(Math.round(t * last))); }; joints[`${S}UpperArm`] = j(0); joints[`${S}LowerArm`] = j(arm.bend); joints[`${S}Hand`] = j(arm.end); ends[sign > 0 ? 'left' : 'right'] = j(1); joints[`${S}Shoulder`] = world(axis + 0.4 * (at(0).x - axis), at(0).y - 0.05 * u, neckZ);
  }
  for (const [leg, sign] of [[legs?.left, 1], [legs?.right, -1]] as const) {
    const S = sign > 0 ? 'Left' : 'Right';
    if (!leg) { const x = axis + sign * 0.35 * u; joints[`${S}UpperLeg`] = world(x, hipsY, 0); joints[`${S}LowerLeg`] = world(x, (hipsY + soles) / 2, 0); joints[`${S}Foot`] = world(x, soles - 0.08 * (soles - hipsY), 0); joints[`${S}Toes`] = world(x, soles - 0.02 * u, 0.4 * u); continue; }
    // Follows the nearer leg of the side picture up from its foot.
    const view = sign > 0 ? left ?? right : right ?? left, near: [number, number][] = []; let prev: [number, number] | null = null; const ankle = soles - 0.09 * (soles - hipsY);
    if (view) { const mask = maskOf(view); for (let y = Math.round(soles) - 1; y > (legs?.crotch ?? 0); y--) { const runs: [number, number][] = []; let a = -1; for (let x = 0; x <= w; x++) { const on = x < w && !!mask[y * w + x]; if (on && a < 0) a = x; if (!on && a >= 0) { if (x - a > 2) runs.push([a, x]); a = -1; } } if (!runs.length) continue; const pick: [number, number] = prev ? runs.reduce((b, r) => (Math.min(r[1], prev![1]) - Math.max(r[0], prev![0]) > Math.min(b[1], prev![1]) - Math.max(b[0], prev![0]) ? r : b)) : runs.reduce((b, r) => (r[1] - r[0] > b[1] - b[0] ? r : b)); near[y] = pick; prev = pick; }
      // Under a raised arch the heel and the sole of one shoe stand apart. Both lie within its widest row.
      let wide: [number, number] | null = null; for (let y = Math.round(ankle); y < soles; y++) if (near[y] && (!wide || near[y]![1] - near[y]![0] > wide[1] - wide[0])) wide = near[y]!;
      if (wide) for (let y = Math.round(ankle); y < soles; y++) if (near[y]) { let [p, q] = near[y]!; for (let x = wide[0]; x < wide[1]; x++) if (mask[y * w + x]) { p = Math.min(p, x); q = Math.max(q, x + 1); } near[y] = [p, q]; } }
    const z0 = steady(Array.from({ length: h }, (_, y) => (near[y] ? near[y]![0] - zero : null)), 2), z1 = steady(Array.from({ length: h }, (_, y) => (near[y] ? near[y]![1] - zero : null)), 2), has = near.some(Boolean); let mid = 0, c = 0; for (let y = Math.round(ankle - 0.5 * u); y < ankle; y++) if (near[y]) { mid += (z0[y]! + z1[y]!) / 2; c++; } mid /= Math.max(1, c);
    const depth = (k: number) => { const y = leg.line[k]!.y, r = leg.half[k]!, q = clamp(Math.round(y), 0, h - 1); if (!has) { const f = smooth(ankle - 0.05 * u, soles, y); return { z: 0, front: r * (1.05 + 0.9 * f), back: r * 1.05 }; } const foot = smooth(ankle - 0.12 * u, ankle + 0.05 * u, y), a = z0[q]! - mid, b = z1[q]! - mid; return { z: 0, front: (1 - foot) * Math.min(1.12 * r, Math.max(0.85 * r, b)) + foot * Math.max(0.5 * r, b), back: (1 - foot) * Math.min(1.12 * r, Math.max(0.85 * r, -a)) + foot * Math.max(0.5 * r, -a) }; };
    let sideTex: ShoeView | null = null;
    if (view && has) { const m2 = maskOf(view), own = new Uint8Array(n); near.forEach((r, y) => { if (r) for (let x = r[0]; x < r[1]; x++) if (m2[y * w + x]) own[y * w + x] = 1; }); const top = near.findIndex(Boolean), tex = paint(withoutHand(view, own, leg.mask), own, false), ds = leg.line.map((_, k) => depth(k)); sideTex = { id: tex.id, sole: soleColor(view, own, soles, u), left: sign > 0, look: (p, k) => { const y = clamp(Math.max(p[1], (legs?.crotch ?? 0) + 0.35 * u, top), 0, soles - 2), q = Math.round(y), d = ds[k]!, t = clamp((p[2] - d.z + d.back) / (d.front + d.back)); return tex.at(z0[q]! + zero + 1 + t * (z1[q]! - z0[q]! - 3), y); } }; }
    leg.bend = clamp(((hipsY + ankle) / 2 - leg.line[0]!.y) / (soles - leg.line[0]!.y)); leg.end = clamp((ankle - leg.line[0]!.y) / (soles - leg.line[0]!.y));
    limb(`${S} leg`, leg, ['Hips', `${S}UpperLeg`, `${S}LowerLeg`, `${S}Foot`], depth, true, sideTex);
    const on = (y: number) => { const p = leg.line.reduce((b, q) => (Math.abs(q.y - y) < Math.abs(b.y - y) ? q : b)); return p.x; }, knee = (hipsY + ankle) / 2, l0 = leg.line[0]!; const hipX = axis + sign * clamp(sign * (on(Math.max(hipsY, l0.y)) - axis), 0.1 * u, 0.6 * u);
    joints[`${S}UpperLeg`] = world(hipX, hipsY, 0); joints[`${S}LowerLeg`] = world((hipX + on(ankle)) / 2, knee, 0); joints[`${S}Foot`] = world(on(ankle), ankle, 0); joints[`${S}Toes`] = world(on(soles), soles - 0.03 * u, Math.max(0.2 * u, 0.6 * z1[clamp(Math.round(soles - 4), 0, h - 1)]!));
  }
  /** From the side a hanging hand covers the leg. There the cloth goes on from where it can be seen. */
  function withoutHand(v: View, own: Mask, legMask: Mask): Art {
    const isSkin = (c: Lab) => couldBeSkin(c) && distance(c, skin, 0.4) < 16, reach = Math.round(hipsY + 0.45 * (soles - hipsY)), cloth: Lab[] = [], below: Lab[] = [], held = new Uint8Array(n); let low = 0;
    for (let y = 0; y < reach; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (own[i] && isSkin(labOf(v, i))) held[i] = 1; }
    for (const part of chunksOf(held, w)) { const big = part.length > 0.03 * u * u; for (const i of part) { if (big) low = Math.max(low, Math.floor(i / w)); else held[i] = 0; } }
    if (!low) return v;
    const from = low + 0.06 * u; for (let i = 0; i < n; i += 5) if (legMask[i]) { const y = Math.floor(i / w); (y < from ? cloth : y < from + 0.8 * u ? below : []).push(labOf(front, i)); }
    // Bare legs show the same colour as a hand.
    if (cloth.length < 20 || isSkin(typicalColor(cloth))) return v;
    const same = below.length > 20 && distance(typicalColor(cloth), typicalColor(below), 0.6) < 14, wide = grow(held, w, h, 0.07 * u), keep = Uint8Array.from(own, (q, i) => Number(q && !wide[i] && (!same || Math.floor(i / w) > from)));
    return keep.some(Boolean) ? fillArt(v, keep, own) : v;
  }
  joints.Hips = world(axis, hipsY, 0.5 * neckZ); joints.Spine = world(axis, hipsY - 0.28 * (hipsY - neck.y), 0.6 * neckZ); joints.Chest = world(axis, hipsY - 0.58 * (hipsY - neck.y), 0.8 * neckZ); joints.UpperChest = world(axis, chestY, neckZ); joints.Neck = world(axis, neck.y, neckZ); joints.Head = world(axis, chin - 0.1 * u, neckZ + 0.4 * (headZ - neckZ));
  // Strands that reach down over the clothes lie on them, in front and behind.
  for (const p of pieces) if (/^Hair (front|back|left|right)$/.test(p.name)) for (let i = 0; i < p.positions.length / 3; i++) {
    const x = p.positions[3 * i]! / m + axis, y = soles - p.positions[3 * i + 1]! / m, z = p.positions[3 * i + 2]! / m, rear = p.name === 'Hair back' || (p.name !== 'Hair front' && z < neckZ), cloth = outside!(x, y, rear); if (cloth === null || y < start) continue;
    const arm = x > axis ? armL : armR, near = arm?.line.reduce((b, q) => (Math.hypot(q.x - x, q.y - y) < Math.hypot(b.x - x, b.y - y) ? q : b)), wide = near && arm ? arm.half[arm.line.indexOf(near)]! : 0, off = near ? Math.hypot(near.x - x, near.y - y) / Math.max(1, wide) : 2, sleeve = off < 1 ? 0.92 * wide * Math.sqrt(1 - off * off) : -1e9;
    const need = rear ? Math.min(cloth, neckZ - sleeve) - 0.03 * u : Math.max(cloth, neckZ + sleeve) + 0.03 * u, eased = z + (need - z) * smooth(start - 0.05 * u, start + 0.12 * u, y);
    if (rear ? eased < z : eased > z) p.positions[3 * i + 2] = eased * m;
  }
  if (overChest) {
    // Tips beside the body belong to the hair behind it.
    for (let i = 0; i < n; i++) if (chest[i]) { const y = Math.floor(i / w), x = i % w; if (y > neck.y + 0.8 * u && (x > tx1[y]! + 0.03 * u || x < tx0[y]! - 0.03 * u)) chest[i] = 0; } for (const part of chunksOf(chest, w)) if (part.length < 0.006 * u * u) for (const i of part) chest[i] = 0;
    const wide = grow(chest, w, h, 0.03 * u), tex = paint(fillArt(hairArt, chest, wide), Uint8Array.from(chest)), step = Math.max(2, Math.round(0.05 * u));
    // The front of the hair above, where the lock begins. The lock takes on its curve, so the two show one outline.
    const shell = (x: number) => { let best = -1e9; const px = (x - axis) * m, py = (soles - chestFrom) * m; for (const p of pieces) if (p.name === 'Hair front' || p.name === 'Hair left' || p.name === 'Hair right') for (let k = 0; k < p.indices.length; k += 3) {
      const at = p.positions, [a, b, c] = [3 * p.indices[k]!, 3 * p.indices[k + 1]!, 3 * p.indices[k + 2]!], ax = at[a]!, ay = at[a + 1]!, bx = at[b]! - ax, by = at[b + 1]! - ay, cx = at[c]! - ax, cy = at[c + 1]! - ay, area = bx * cy - cx * by; if (Math.abs(area) < 1e-12) continue;
      const v = ((px - ax) * cy - cx * (py - ay)) / area, q = (bx * (py - ay) - (px - ax) * by) / area; if (v >= -1e-6 && q >= -1e-6 && v + q <= 1 + 1e-6) best = Math.max(best, (at[a + 2]! + v * (at[b + 2]! - at[a + 2]!) + q * (at[c + 2]! - at[a + 2]!)) / m); } return best > -1e8 ? best : null; };
    for (const sign of [1, -1] as const) {
      let x0 = w, x1 = -1, y1 = 0; for (let i = 0; i < n; i++) if (wide[i] && sign * ((i % w) - axis) > 0) { x0 = Math.min(x0, i % w); x1 = Math.max(x1, i % w); y1 = Math.max(y1, Math.floor(i / w)); } if (x1 < x0) continue;
      const s: Surface = { positions: [], uvs: [], along: [], indices: [] }, cols = Math.max(2, Math.ceil((x1 - x0) / step)), rows2 = Math.max(2, Math.ceil((y1 - chestFrom) / step));
      for (let c = 0; c <= cols; c++) {
        const x = x0 + ((x1 - x0) * c) / cols, tops = shell(x), line = Array.from({ length: rows2 + 1 }, (_, r) => { const y = chestFrom + ((y1 - chestFrom) * r) / rows2, k = clamp(Math.round(y), 0, h - 1), mid = (tx0[k]! + tx1[k]!) / 2, half2 = (tx1[k]! - tx0[k]!) / 2, cloth = outside!(mid + clamp(x - mid, -0.9 * half2, 0.9 * half2), y, false) ?? neckZ; return cloth + 0.05 * u; });
        // Hair hangs. It does not follow the cloth back in below the chest.
        for (let r = 1; r < line.length; r++) line[r] = Math.max(line[r]!, line[r - 1]! - 0.12 * step);
        // It goes on from the hair above, as far forward as the side picture shows. Without one it eases onto the cloth.
        line.forEach((z, r) => { const y = chestFrom + ((y1 - chestFrom) * r) / rows2, zz = tops === null ? z : Math.max(z, side ? tops + Math.min(0, hairZ1[clamp(Math.round(y), 0, h - 1)]! - hairZ1[chestFrom]!) : tops + smooth(0, 0.45 * u, y - chestFrom) * (z - tops)); s.positions.push(x, y, zz); s.uvs.push(...tex.at(x, y)); s.along.push(0, 0); if (c && r) { const d = c * (rows2 + 1) + r, e = d - rows2 - 1; s.indices.push(e - 1, e, d - 1, d - 1, e, d); } });
      }
      // It starts at the head and lies on the chest further down, so it moves with both. Where it hangs clear of the shirt it
      // follows the hair for longer. Lying on the shirt it would soon swing into it.
      add(`Hair chest ${sign > 0 ? 'left' : 'right'}`, tex.id, s, ([x, y, z]) => { const free = smooth(0.05 * u, 0.3 * u, z - (outside!(x, y, false) ?? neckZ)), t = smooth(chestFrom, chestFrom + (0.2 + 0.8 * free) * u, y); return t < 1e-3 ? head() : [['Head', 1 - t], ...spine(y).map(([j, v]): [Joint, number] => [j, v * t])]; });
    }
  }
  // A free strand keeps its round shape, so each of its rings moves as a whole. A thick tail sinks into the shoulder a little,
  // or it would hang far in front of where the side picture shows it.
  for (const l of [...locks.map((l) => ({ ...l, name: `Hair lock ${l.sign > 0 ? 'left' : 'right'}`, stand: (q: TailRow) => 0.02 * u - (q.z0 - zero) })), ...twins.map((t) => ({ ...t, name: `Hair ${t.sign > 0 ? 'left' : 'right'} tail `, stand: (q: TailRow) => 0.45 * u - (q.z1 - zero) }))]) { const move = steady(steady(l.rows.map((q) => { const cloth = outside!((q.x0 + q.x1) / 2, q.y, false); return cloth === null ? 0 : smooth(start - 0.3 * u, start + 0.2 * u, q.y) * Math.max(0, cloth + l.stand(q)); }), Math.round(0.2 * u)), Math.round(0.2 * u)); for (const p of pieces) if (p.name.startsWith(l.name)) for (let i = 0; i < p.positions.length / 3; i++) {
    p.positions[3 * i + 2]! += m * move[clamp(Math.round(soles - p.positions[3 * i + 1]! / m - l.rows[0]!.y), 0, l.rows.length - 1)]!;
  } }
  // The drawn line is what is darkest along the edge of the figure.
  const edge = distanceTo(figure, w, h, 0), lines: number[] = []; for (let i = 0; i < n; i += 3) if (figure[i] && edge[i]! < 0.05 * u && hairAll[i] && front.data[4 * i + 3]! > 250) lines.push(i);
  const dark = lines.map((i) => [labOf(front, i)[0], i] as const).sort((a, b) => a[0] - b[0]).slice(0, Math.max(1, Math.floor(0.25 * lines.length))), color = [0, 1, 2].map((k) => (lines.length ? dark.reduce((t, v) => t + front.data[4 * v[1] + k]!, 0) / dark.length : 40)) as [number, number, number];
  return { pieces, textures, joints, hands: ends, height, notes, ink: { color, width: 0.011 * u * m } };
}

/** Closes the end of a tube with a flat face. */
function capEnd(add: (name: string, texture: number, s: Surface, bind: (p: Vec, ring: number, side: number) => Bind) => void, texture: number, r: Ring, bind: () => Bind, power: number, uv: [number, number] = [0.5, 0.5]): void {
  const s: Surface = { positions: [r.x, r.y, r.z], uvs: [...uv], along: [0, 0], indices: [] }, N = 28;
  for (let i = 0; i <= N; i++) { const a = (2 * Math.PI * i) / N, c = Math.cos(a), d = Math.sin(a); s.positions.push(r.x + Math.sign(c) * Math.abs(c) ** (2 / power) * r.half, r.y, r.z + Math.sign(d) * Math.abs(d) ** (2 / power) * (d > 0 ? r.front : r.back)); s.uvs.push(...uv); s.along.push(0, 0); if (i) s.indices.push(0, i, i + 1); }
  add('End', texture, s, bind);
}

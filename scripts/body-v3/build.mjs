#!/usr/bin/env node
// Builds the V3 adult bodies: one quad topology and UV layout, on the humanoid_v1 skeleton the studio already uses.
//   node scripts/body-v3/build.mjs <folder with the source files> [female|male]
// The source files are listed in manifest.json. Only adult ("young", 25 years) shapes are used.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { Glb } from './glb.mjs';
import { eyeTexture, lashTexture, mouthTexture, skinTexture } from './paint.mjs';
import { openSource } from './source.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const [dir, only] = process.argv.slice(2);
if (!dir) throw Error('Give the folder with the MakeHuman source files.');
const src = openSource(dir);

/** Hip height every humanoid_v1 clip is written for. The studio scales the finished body to the chosen height. */
const HIPS = 0.82;
const SEXES = {
  female: { id: 'body_female_adult_v3', node: 'AdultFemale', name: 'Adult woman', muscle: 0.42, weight: 0.36, ideal: 0.75, brow: 0.85, lip: [214, 112, 108], eyes: 1.36, tall: 1.28, nose: 0.78, jaw: 0.15, lips: 0.86, mouth: 0.0602 },
  male: { id: 'body_male_adult_v3', node: 'AdultMale', name: 'Adult man', muscle: 0.5, weight: 0.42, ideal: 0.7, brow: 1.3, lip: [222, 146, 126], eyes: 1.24, tall: 1.08, nose: 0.84, jaw: 0.06, lips: 0.94, mouth: 0.0625 },
};
export const MORPHS = ['bodyMass', 'muscularity', 'shoulderWidth', 'chestWidth', 'waistWidth', 'hipWidth', 'neckThickness', 'waistDefinition', 'shoulderSlope', 'torsoDepth', 'chestContour'];

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const bell = (x, c, r) => Math.exp(-(((x - c) / r) ** 2));

// ---- Skeleton ---------------------------------------------------------------------------------------------------
const SIDES = [['Left', 'L', 'L'], ['Right', 'R', 'R']];
const FINGERS = [['Thumb', 1], ['Index', 2], ['Middle', 3], ['Ring', 4], ['Little', 5]];
/** Bone, parent, source bone that gives its place. Order follows the V2 bodies. */
const BONES = [['Root', null, null], ['Hips', 'Root', 'spine05'], ['Spine', 'Hips', 'spine04'], ['Chest', 'Spine', 'spine02'], ['UpperChest', 'Chest', 'spine01'],
  ['Neck', 'UpperChest', 'neck01'], ['Head', 'Neck', 'head'], ['Jaw', 'Head', 'jaw'], ['LeftEye', 'Head', 'eye.L'], ['RightEye', 'Head', 'eye.R']];
for (const [side, letter, s] of SIDES) {
  BONES.push([side + 'UpperLeg', 'Hips', 'upperleg01.' + s], [side + 'LowerLeg', side + 'UpperLeg', 'lowerleg01.' + s], [side + 'Foot', side + 'LowerLeg', 'foot.' + s], [side + 'Toes', side + 'Foot', 'toe2-1.' + s],
    [side + 'Shoulder', 'UpperChest', 'clavicle.' + s], [side + 'UpperArm', side + 'Shoulder', 'upperarm01.' + s], [side + 'LowerArm', side + 'UpperArm', 'lowerarm01.' + s], [side + 'Hand', side + 'LowerArm', 'wrist.' + s]);
  for (const [finger, n] of FINGERS) for (let i = 0; i < 3; i++) BONES.push([`${letter}${finger}${i}`, i ? `${letter}${finger}${i - 1}` : side + 'Hand', `finger${n}-${i + 1}.${s}`]);
}
const boneIndex = new Map(BONES.map(([name], i) => [name, i]));

/** Which of our bones carries the skin of a source bone. Anything unlisted follows its parent. */
const CARRIES = { root: 'Hips', spine05: 'Hips', spine04: 'Spine', spine03: 'Spine', spine02: 'Chest', spine01: 'UpperChest', neck01: 'Neck', head: 'Head', jaw: 'Jaw' };
for (const [side, letter, s] of SIDES) {
  Object.assign(CARRIES, { ['pelvis.' + s]: 'Hips', ['eye.' + s]: side + 'Eye', ['clavicle.' + s]: side + 'Shoulder', ['upperarm01.' + s]: side + 'UpperArm', ['lowerarm01.' + s]: side + 'LowerArm', ['wrist.' + s]: side + 'Hand',
    ['upperleg01.' + s]: side + 'UpperLeg', ['lowerleg01.' + s]: side + 'LowerLeg', ['foot.' + s]: side + 'Foot', ['breast.' + s]: 'Chest' });
  for (let toe = 1; toe <= 5; toe++) CARRIES[`toe${toe}-1.${s}`] = side + 'Toes';
  for (const [finger, n] of FINGERS) for (let i = 0; i < 3; i++) CARRIES[`finger${n}-${i + 1}.${s}`] = `${letter}${finger}${i}`;
}
const carrier = (name) => { for (let n = name; n; n = src.rig[n].parent) if (CARRIES[n]) return boneIndex.get(CARRIES[n]); return boneIndex.get('Hips'); };

/** Four strongest influences per source vertex. */
const skin = (() => {
  const sums = Array.from({ length: src.count }, () => new Map());
  for (const [name, list] of Object.entries(src.weights)) {
    const bone = carrier(name);
    for (const [v, w] of list) sums[v].set(bone, (sums[v].get(bone) ?? 0) + w);
  }
  return sums.map((m) => {
    const top = [...m].sort((a, b) => b[1] - a[1]).slice(0, 4).filter(([, w]) => w > 1e-4), total = top.reduce((s, [, w]) => s + w, 0);
    return total ? top.map(([b, w]) => [b, w / total]) : [[boneIndex.get('Head'), 1]];
  });
})();
const weightOf = (v, ...names) => skin[v].reduce((s, [b, w]) => s + (names.includes(BONES[b][0]) ? w : 0), 0);

// ---- Shape ------------------------------------------------------------------------------------------------------
const add = (out, delta, k = 1) => { for (let i = 0; i < out.length; i++) out[i] += delta[i] * k; return out; };
const less = (a, b) => { const out = Float64Array.from(a); for (let i = 0; i < out.length; i++) out[i] -= b[i]; return out; };
const face = (...names) => names.reduce((sum, n) => add(sum, src.target(`faceunits01/targets/faceunits/${n}.target`)), new Float64Array(src.count * 3));

/** Muscle and weight each run min, average, max. */
function build(sex, muscle, weight) {
  const out = new Float64Array(src.count * 3);
  const parts = (v) => (v < 0.5 ? [['min', 1 - 2 * v], ['average', 2 * v]] : [['average', 2 - 2 * v], ['max', 2 * v - 1]]);
  for (const [m, a] of parts(muscle)) for (const [w, b] of parts(weight)) if (a * b > 0) add(out, src.target(`mpfb2/targets/macrodetails/universal-${sex}-young-${m}muscle-${w}weight.target.gz`), a * b);
  return out;
}

const neighbours = (() => {
  const near = Array.from({ length: src.count }, () => new Set());
  for (const f of src.groups.body) f.forEach(([v], i) => { const w = f[(i + 1) % f.length][0]; near[v].add(w); near[w].add(v); });
  return near.map((s) => [...s]);
})();

/** Plain mannequin chest: small surface detail is relaxed away, its rim stays. */
function plainPatch(shape, centres, radius) {
  const at = (v) => new Vector3(shape[v * 3], shape[v * 3 + 1], shape[v * 3 + 2]);
  const patch = new Set();
  for (const c of centres) { const p = at(c); for (let v = 0; v < 13380; v++) if (at(v).distanceTo(p) < radius) patch.add(v); }
  return [...patch];
}
function relax(field, patch) {
  for (let round = 0; round < 300; round++) for (const v of patch) for (let k = 0; k < 3; k++) {
    let sum = 0;
    for (const n of neighbours[v]) sum += field[n * 3 + k];
    field[v * 3 + k] = sum / neighbours[v].length;
  }
}

function make(sex) {
  const spec = SEXES[sex];
  const shape = Float64Array.from(src.base);
  for (const people of ['african', 'asian', 'caucasian']) add(shape, src.target(`mpfb2/targets/macrodetails/${people}-${sex}-young.target.gz`), 1 / 3);
  add(shape, src.target(`mpfb2/targets/macrodetails/proportions/${sex}-young-averagemuscle-averageweight-idealproportions.target.gz`), spec.ideal);
  const own = build(sex, spec.muscle, spec.weight);
  add(shape, own);

  const joint = (name, from = shape) => {
    const head = src.rig[name].head, ids = head.strategy === 'CUBE' ? cube(head.cube_name) : head.vertex_indices ?? [head.vertex_index];
    return ids.reduce((p, v) => p.add(new Vector3(from[v * 3], from[v * 3 + 1], from[v * 3 + 2])), new Vector3()).divideScalar(ids.length);
  };

  // Source units are decimetres, centred on the body. Stand it on the floor, hips at the height the clips expect.
  let floor = Infinity, top = -Infinity;
  for (let v = 0; v < 13380; v++) { floor = Math.min(floor, shape[v * 3 + 1]); top = Math.max(top, shape[v * 3 + 1]); }
  const hips = joint('spine05'), scale = HIPS / (hips.y - floor), realHeight = (top - floor) / 10;
  const toBody = (p) => new Vector3(p.x * scale, (p.y - floor) * scale, (p.z - hips.z) * scale);
  const scaled = (d) => Float64Array.from(d, (x) => x * scale);

  const world = Object.fromEntries(BONES.map(([name, , from]) => [name, from ? toBody(joint(from)) : new Vector3()]));
  world.Hips.setX(0);

  // Named shapes, in body space.
  const at = new Float64Array(src.count * 3);
  for (let v = 0; v < src.count; v++) toBody(new Vector3(shape[v * 3], shape[v * 3 + 1], shape[v * 3 + 2])).toArray(at, v * 3);
  const patch = plainPatch(at, [8451, mirrored(8451)], 0.025);
  relax(at, patch);

  // Drawn-style face on adult proportions: larger eyes, a smaller nose, a finer jaw. Head size stays as measured.
  const warp = (out, from) => {
    const eyes = [world.LeftEye, world.RightEye], eyeY = eyes[0].y, nose = new Vector3(0, eyeY - 0.036, eyes[0].z + 0.022), lips = new Vector3(0, eyeY - spec.mouth, eyes[0].z + 0.02);
    const pull = (p, c, k, near, far, tall = 1) => { const d = p.distanceTo(c), w = 1 - smooth(near, far, d); if (w > 0) { p.sub(c).multiplyScalar(1 + (k - 1) * w); p.y *= 1 + (tall - 1) * w; p.add(c); } return p; };
    for (let v = 0; v < src.count; v++) {
      const p = new Vector3(from[v * 3], from[v * 3 + 1], from[v * 3 + 2]);
      if (p.y > world.Neck.y && p.y < eyeY + 0.07) {
        p.x *= 1 - spec.jaw * smooth(eyeY - 0.03, eyeY - 0.085, p.y) * smooth(world.Neck.z + 0.01, world.Neck.z + 0.05, p.z);
        pull(p, nose, spec.nose, 0.008, 0.03);
        pull(p, lips, spec.lips, 0.018, 0.034);
        // Eyes grow across the face only. Growing them forward too would leave a ridge around each one.
        for (const c of eyes) {
          const dx = p.x - c.x, dy = p.y - c.y, w = (1 - smooth(0.0165, 0.046, Math.hypot(dx, dy))) * smooth(c.z - 0.045, c.z - 0.02, p.z) * smooth(0.003, 0.017, Math.abs(p.x));
          p.x = c.x + dx * (1 + (spec.eyes - 1) * w); p.y = c.y + dy * (1 + (spec.eyes * spec.tall - 1) * w);
        }
      }
      p.toArray(out, v * 3);
    }
    return out;
  };
  const before = Float64Array.from(at);
  warp(at, before);
  const warped = Float64Array.from(at), onFace = (delta) => less(warp(new Float64Array(at.length), add(scaled(delta), before)), warped);
  // Growing the eyes crowds the cheekbone and the brow bone. Ease both, and leave the lids and the nose alone.
  const ease = [];
  for (let v = 0; v < 13380; v++) {
    const d = Math.min(...[world.LeftEye, world.RightEye].map((c) => Math.hypot(at[v * 3] - c.x, at[v * 3 + 1] - c.y)));
    const w = smooth(0.021, 0.03, d) * (1 - smooth(0.05, 0.066, d)) * Math.max(smooth(0.013, 0.021, Math.abs(at[v * 3])), smooth(world.LeftEye.y + 0.004, world.LeftEye.y + 0.018, at[v * 3 + 1])) * smooth(world.LeftEye.z - 0.05, world.LeftEye.z - 0.02, at[v * 3 + 2]) * smooth(world.LeftEye.y - spec.mouth + 0.004, world.LeftEye.y - spec.mouth + 0.02, at[v * 3 + 1]);
    if (w > 0.001) ease.push([v, w]);
  }
  for (let round = 0; round < 14; round++) {
    const next = ease.map(([v, w]) => [0, 1, 2].map((k) => at[v * 3 + k] + 0.6 * w * (neighbours[v].reduce((sum, n) => sum + at[n * 3 + k], 0) / neighbours[v].length - at[v * 3 + k])));
    ease.forEach(([v], i) => at.set(next[i], v * 3));
  }

  const shapes = {};
  const field = (move) => {
    const out = new Float64Array(src.count * 3);
    for (let v = 0; v < src.count; v++) { const d = move(at[v * 3], at[v * 3 + 1], at[v * 3 + 2], v); if (d) out.set(d, v * 3); }
    return out;
  };
  // Heavier and stronger builds come from the source's own adult shapes. Limbs keep their joints, so the skeleton still fits.
  const centred = (delta) => {
    const moved = scaled(delta), shift = BONES.map(([, , from]) => (from ? joint(from, add(Float64Array.from(shape), delta)).sub(joint(from)).multiplyScalar(scale) : new Vector3()));
    for (let v = 0; v < src.count; v++) for (const [b, w] of skin[v]) { moved[v * 3] -= shift[b].x * w; moved[v * 3 + 1] -= shift[b].y * w; moved[v * 3 + 2] -= shift[b].z * w; }
    return moved;
  };
  shapes.bodyMass = centred(less(build(sex, spec.muscle, 0.92), own));
  shapes.muscularity = centred(less(build(sex, 0.92, spec.weight), own));

  const y = (name) => world[name].y, shoulder = y('LeftUpperArm'), waist = (y('Spine') + y('Chest')) / 2 + 0.01, hip = y('LeftUpperLeg');
  const chest = (y('Chest') + y('UpperChest')) / 2;
  const trunk = (v) => weightOf(v, 'Hips', 'Spine', 'Chest', 'UpperChest', 'LeftShoulder', 'RightShoulder');
  const arm = (v) => 1 - weightOf(v, ...BONES.map(([n]) => n).filter((n) => !/^(Left|Right)(UpperArm|LowerArm|Hand)$|^[LR](Thumb|Index|Middle|Ring|Little)/.test(n)));
  const deep = world.Chest.z;
  shapes.shoulderWidth = field((x, h, z, v) => { const w = Math.max(arm(v), trunk(v) * smooth(0.04, 0.15, Math.abs(x)) * smooth(chest - 0.02, shoulder, h)); return w > 0 && [Math.sign(x) * 0.014 * w, 0, 0]; });
  shapes.shoulderSlope = field((x, h, z, v) => { const w = Math.max(arm(v), weightOf(v, 'LeftShoulder', 'RightShoulder', 'UpperChest') * smooth(0.04, 0.15, Math.abs(x)) * smooth(chest + 0.03, shoulder, h)); return w > 0 && [0, -0.012 * w, 0]; });
  shapes.chestWidth = field((x, h, z, v) => { const w = trunk(v) * (1 - arm(v)) * bell(h, chest, 0.1); return w > 0.001 && [x * 0.11 * w, 0, 0]; });
  shapes.torsoDepth = field((x, h, z, v) => { const w = trunk(v) * smooth(hip - 0.02, waist, h) * (1 - smooth(shoulder - 0.02, shoulder + 0.06, h)); return w > 0.001 && [0, 0, (z - deep) * 0.14 * w]; });
  shapes.waistWidth = field((x, h, z, v) => { const w = trunk(v) * bell(h, waist, 0.09); return w > 0.001 && [x * 0.2 * w, 0, (z - deep) * 0.12 * w]; });
  shapes.waistDefinition = field((x, h, z, v) => { const w = trunk(v) * bell(h, waist, 0.055); return w > 0.001 && [-x * 0.13 * w, 0, 0]; });
  shapes.hipWidth = field((x, h, z, v) => {
    const w = weightOf(v, 'Hips', 'Spine', 'LeftUpperLeg', 'RightUpperLeg') * (h > hip ? bell(h, hip, 0.1) : bell(h, hip, 0.2));
    return w > 0.001 && [Math.sign(x) * smooth(0, 0.09, Math.abs(x)) * 0.02 * w, 0, 0];
  });
  // Front of the ribcage as one curve, for fitting clothes.
  shapes.chestContour = field((x, h, z, v) => { const w = trunk(v) * bell(h, chest - 0.01, 0.075) * smooth(0, 0.06, z - deep) * bell(x, 0, 0.13); return w > 0.001 && [0, 0, 0.012 * w]; });
  const neck = (h) => world.Neck.z + (world.Head.z - world.Neck.z) * smooth(y('Neck'), y('Head'), h);
  shapes.neckThickness = field((x, h, z, v) => { const w = weightOf(v, 'Neck', 'Head', 'UpperChest') * smooth(y('Neck') - 0.05, y('Neck') + 0.01, h) * (1 - smooth(y('Head') - 0.02, y('Head') + 0.02, h)); return w > 0.001 && [x * 0.16 * w, 0, (z - neck(h)) * 0.12 * w]; });

  shapes.blinkLeft = onFace(face('eyeBlinkLeft'));
  shapes.blinkRight = onFace(face('eyeBlinkRight'));
  const expressions = {
    smile: ['mouthSmileLeft', 'mouthSmileRight'], frown: ['mouthFrownLeft', 'mouthFrownRight'],
    // The jaw bone opens the mouth. This only parts the lips.
    jawOpen: ['mouthLowerDownLeft', 'mouthLowerDownRight', 'mouthUpperUpLeft', 'mouthUpperUpRight'],
    mouthClose: ['mouthClose'], browUp: ['browInnerUp', 'browOuterUpLeft', 'browOuterUpRight'], browDown: ['browDownLeft', 'browDownRight'],
    visemeO: ['mouthFunnel'], visemeM: ['mouthPressLeft', 'mouthPressRight'], noseSneer: ['noseSneerLeft', 'noseSneerRight'], cheekPuff: ['cheekPuff'],
  };
  for (const [name, units] of Object.entries(expressions)) shapes[name] = onFace(face(...units));
  for (const d of Object.values(shapes)) relax(d, patch);
  // An open jaw shows the lower teeth, so the tongue lies down behind them.
  const tongue = [...new Set(src.groups['helper-tongue'].flat().map(([v]) => v))], front = Math.max(...tongue.map((v) => at[v * 3 + 2])), back = Math.min(...tongue.map((v) => at[v * 3 + 2]));
  for (const v of tongue) { const w = smooth(back, front, at[v * 3 + 2]); shapes.jawOpen[v * 3 + 1] -= 0.011 * w; shapes.jawOpen[v * 3 + 2] -= 0.012 * w; }

  // The mouth lining: skin with the face well in front of it, and everything hidden that it connects to.
  const line = world.LeftEye.y - spec.mouth, head = [], inner = new Float64Array(src.count);
  for (let v = 0; v < 13380; v++) if (Math.abs(at[v * 3 + 1] - line) < 0.06 && Math.abs(at[v * 3]) < 0.06 && at[v * 3 + 2] > world.Jaw.z - 0.04) head.push(v);
  const cover = new Map(head.map((v) => [v, Math.max(...head.map((w) => (Math.hypot(at[w * 3] - at[v * 3], at[w * 3 + 1] - at[v * 3 + 1]) < 0.0045 ? at[w * 3 + 2] - at[v * 3 + 2] : 0)))]));
  const queue = head.filter((v) => cover.get(v) > 0.012 && Math.abs(at[v * 3 + 1] - line) < 0.012 && Math.abs(at[v * 3]) < 0.02);
  for (const v of queue) inner[v] = 1;
  for (const v of queue) for (const n of neighbours[v]) if (!inner[n] && cover.get(n) > 0.007) { inner[n] = 1; queue.push(n); }
  return { spec, sex, at, shapes, world, scale, realHeight, inner };
}

const cube = (() => {
  const groups = {};
  for (const [name, faces] of Object.entries(src.groups)) if (name.startsWith('joint-')) groups[name] = [...new Set(faces.flat().map(([v]) => v))];
  return (name) => groups[name] ?? (() => { throw Error('No joint ' + name); })();
})();
function mirrored(v) {
  let best = -1, near = Infinity;
  for (let i = 0; i < 13380; i++) {
    const d = Math.hypot(src.base[i * 3] + src.base[v * 3], src.base[i * 3 + 1] - src.base[v * 3 + 1], src.base[i * 3 + 2] - src.base[v * 3 + 2]);
    if (d < near) { near = d; best = i; }
  }
  return best;
}

// ---- Meshes -----------------------------------------------------------------------------------------------------
/** Splits vertices where the UV layout is cut, and splits each quad along its shorter diagonal. */
function surface(at, names) {
  const ids = new Map(), verts = [], uv = [], tris = [];
  for (const name of names) for (const f of src.groups[name]) {
    const c = f.map(([v, t]) => {
      const key = v + '/' + t;
      if (!ids.has(key)) { ids.set(key, verts.length); verts.push(v); uv.push(src.uvs[t][0], 1 - src.uvs[t][1]); }
      return ids.get(key);
    });
    const d = (a, b) => Math.hypot(...[0, 1, 2].map((k) => at[verts[a] * 3 + k] - at[verts[b] * 3 + k]));
    if (c.length === 3) tris.push(...c);
    else if (d(c[0], c[2]) <= d(c[1], c[3])) tris.push(c[0], c[1], c[2], c[0], c[2], c[3]);
    else tris.push(c[0], c[1], c[3], c[1], c[2], c[3]);
  }
  return { verts, uv, tris };
}

/** Smooth normals per source vertex, so UV cuts stay invisible. */
function normals(at, names) {
  const out = new Float64Array(src.count * 3), p = (v) => new Vector3(at[v * 3], at[v * 3 + 1], at[v * 3 + 2]);
  for (const name of names) for (const f of src.groups[name]) {
    const c = f.map(([v]) => p(v)), n = c[2].clone().sub(c[0]).cross((c[3] ?? c[0]).clone().sub(c[1]));
    if (c.length === 3) n.copy(c[1].clone().sub(c[0]).cross(c[2].clone().sub(c[0])));
    for (const [v] of f) { out[v * 3] += n.x; out[v * 3 + 1] += n.y; out[v * 3 + 2] += n.z; }
  }
  for (let v = 0; v < src.count; v++) { const l = Math.hypot(out[v * 3], out[v * 3 + 1], out[v * 3 + 2]) || 1; for (let k = 0; k < 3; k++) out[v * 3 + k] /= l; }
  return out;
}

const pick = (data, verts, width = 3) => { const out = new Float32Array(verts.length * width); verts.forEach((v, i) => { for (let k = 0; k < width; k++) out[i * width + k] = data[v * width + k]; }); return out; };

function plain(body, names, bone) {
  const { verts, uv, tris } = surface(body.at, names), n = normals(body.at, names);
  return { verts, uv, tris, position: pick(body.at, verts), normal: pick(n, verts), skin: verts.map((v) => (bone ? [[boneIndex.get(bone), 1]] : skin[v])), shape: (name) => pick(body.shapes[name], verts) };
}

/**
 * Fitted base layer: the body's own surface, lifted a little and cut along smooth lines. It is part of the body file, so no
 * version of this body is ever shown without it.
 */
function baseLayer(body, inside, lift) {
  const s = plain(body, ['body']), { verts, tris } = s;
  const value = verts.map((v) => inside(body.at[v * 3], body.at[v * 3 + 1], body.at[v * 3 + 2], v));
  const out = { position: [], normal: [], uv: [], skin: [], from: [] }, made = new Map(), index = [];
  const corner = (a, b = a, t = 0) => {
    const key = a < b ? `${a}/${b}` : `${b}/${a}`;
    if (made.has(key)) return made.get(key);
    const mix = (data, w, k) => data[a * w + k] * (1 - t) + data[b * w + k] * t;
    const n = new Vector3(...[0, 1, 2].map((k) => mix(s.normal, 3, k))).normalize();
    for (let k = 0; k < 3; k++) out.position.push(mix(s.position, 3, k) + n.getComponent(k) * lift);
    out.normal.push(...n.toArray());
    out.uv.push(mix(s.uv, 2, 0), mix(s.uv, 2, 1));
    const w = new Map();
    for (const [v, share] of [[a, 1 - t], [b, t]]) for (const [bone, x] of s.skin[v]) w.set(bone, (w.get(bone) ?? 0) + x * share);
    const top = [...w].sort((p, q) => q[1] - p[1]).slice(0, 4), total = top.reduce((q, [, x]) => q + x, 0);
    out.skin.push(top.map(([bone, x]) => [bone, x / total]));
    out.from.push([a, b, t]);
    made.set(key, out.from.length - 1);
    return out.from.length - 1;
  };
  for (let i = 0; i < tris.length; i += 3) {
    const poly = [];
    for (let k = 0; k < 3; k++) {
      const a = tris[i + k], b = tris[i + ((k + 1) % 3)];
      if (value[a] >= 0) poly.push(corner(a));
      if (value[a] >= 0 !== value[b] >= 0) {
        // Same end of the edge first from both sides, so neighbours share the cut point.
        const [p, q] = a < b ? [a, b] : [b, a];
        poly.push(corner(p, q, value[p] / (value[p] - value[q])));
      }
    }
    for (let k = 1; k + 1 < poly.length; k++) if (new Set([poly[0], poly[k], poly[k + 1]]).size === 3) index.push(poly[0], poly[k], poly[k + 1]);
  }
  return {
    tris: index, uv: out.uv, position: Float32Array.from(out.position), normal: Float32Array.from(out.normal), skin: out.skin,
    shape: (name) => { const d = s.shape(name), r = new Float32Array(out.from.length * 3); out.from.forEach(([a, b, t], i) => { for (let k = 0; k < 3; k++) r[i * 3 + k] = d[a * 3 + k] * (1 - t) + d[b * 3 + k] * t; }); return r; },
  };
}

// ---- File -------------------------------------------------------------------------------------------------------
function write(body) {
  const { spec, sex, world } = body, glb = new Glb(), { json } = glb;
  // Limb bones point down their own -Y, as in the shared clips: with no rotation the arm hangs straight.
  const down = new Vector3(0, -1, 0), turn = Object.fromEntries(BONES.map(([n]) => [n, new Quaternion()]));
  for (const [side, letter] of SIDES) {
    let last = down;
    for (const [bone, next] of [['UpperArm', side + 'LowerArm'], ['LowerArm', side + 'Hand'], ['Hand', letter + 'Middle0']]) {
      const dir = world[next].clone().sub(world[side + bone]).normalize();
      const before = bone === 'UpperArm' ? new Quaternion() : turn[side + (bone === 'Hand' ? 'LowerArm' : 'UpperArm')];
      turn[side + bone] = new Quaternion().setFromUnitVectors(last, dir).multiply(before);
      last = dir;
    }
    for (const [name] of BONES) if (new RegExp(`^${letter}(Thumb|Index|Middle|Ring|Little)`).test(name)) turn[name] = turn[side + 'Hand'];
  }
  const matrix = Object.fromEntries(BONES.map(([n]) => [n, new Matrix4().compose(world[n], turn[n], new Vector3(1, 1, 1))]));
  BONES.forEach(([name, parent], i) => {
    const local = parent ? matrix[parent].clone().invert().multiply(matrix[name]) : matrix[name], p = new Vector3(), q = new Quaternion();
    local.decompose(p, q, new Vector3());
    json.nodes.push({ name, translation: p.toArray(), ...(1 - Math.abs(q.w) > 1e-9 && { rotation: q.toArray() }) });
    if (parent) (json.nodes[boneIndex.get(parent)].children ??= []).push(i);
  });
  const inverse = new Float32Array(BONES.length * 16);
  BONES.forEach(([n], i) => matrix[n].clone().invert().toArray(inverse, i * 16));
  json.skins.push({ inverseBindMatrices: glb.accessor(inverse, 'MAT4'), joints: BONES.map((_, i) => i), skeleton: 0 });
  json.scenes[0].nodes.push(0);

  const material = (name, texture, extra = {}, factor) => json.materials.push({ name, ...extra, pbrMetallicRoughness: { ...(texture !== undefined && { baseColorTexture: { index: texture } }), ...(factor && { baseColorFactor: factor }), roughnessFactor: 0.8, metallicFactor: 0, ...extra.pbr }, pbr: undefined }) - 1;
  const mesh = (name, part, mat, names, extras = {}) => {
    const joints = new Uint16Array(part.skin.length * 4), weights = new Float32Array(part.skin.length * 4);
    part.skin.forEach((list, i) => list.forEach(([b, w], k) => { joints[i * 4 + k] = b; weights[i * 4 + k] = w; }));
    const kept = names.map((n) => [n, part.shape(n)]).filter(([, d]) => d.some((x) => Math.abs(x) > 1e-5));
    const primitive = {
      attributes: { POSITION: glb.accessor(part.position, 'VEC3', { bounds: true }), NORMAL: glb.accessor(part.normal, 'VEC3'), TEXCOORD_0: glb.accessor(Float32Array.from(part.uv), 'VEC2'), JOINTS_0: glb.accessor(joints, 'VEC4'), WEIGHTS_0: glb.accessor(weights, 'VEC4'), ...(part.zone && { _FACEZONE: glb.accessor(part.zone, 'SCALAR') }) },
      indices: glb.accessor(Uint16Array.from(part.tris), 'SCALAR', { index: true }), material: mat, ...(kept.length && { targets: kept.map(([, d]) => ({ POSITION: glb.shape(d) })) }),
    };
    json.meshes.push({ name: name + 'Mesh', primitives: [primitive], ...(kept.length && { weights: kept.map(() => 0) }), extras: { ...(kept.length && { targetNames: kept.map(([n]) => n) }), ...extras } });
    json.nodes.push({ name, mesh: json.meshes.length - 1, skin: 0, ...(extras.node && { extras: extras.node }) });
    json.scenes[0].nodes.push(json.nodes.length - 1);
    delete json.meshes.at(-1).extras.node;
    return { vertices: part.skin.length, triangles: part.tris.length / 3, shapes: kept.map(([n]) => n) };
  };

  const all = [...MORPHS, 'blinkLeft', 'blinkRight', 'smile', 'frown', 'jawOpen', 'mouthClose', 'browUp', 'browDown', 'visemeO', 'visemeM', 'noseSneer', 'cheekPuff'];
  const adult = { ageGroup: 'adult', years: src.manifest.age.years, record: src.manifest.age.record };
  const parts = {};
  const skinPart = plain(body, ['body']);
  // How much of the drawn face light a point gets: all of it on the front of the face, none behind the ears.
  const eyeAt = world.LeftEye;
  skinPart.zone = Float32Array.from(skinPart.verts, (_, i) => { const [x, h, z] = skinPart.position.slice(i * 3); return smooth(eyeAt.z - 0.075, eyeAt.z - 0.02, z) * smooth(eyeAt.y - 0.13, eyeAt.y - 0.095, h) * (1 - smooth(0.062, 0.076, Math.abs(x))); });
  parts.skin = mesh(spec.node, skinPart, material('mat_body_skin', glb.image('skin', skinTexture(skinPart, body, spec))), all, { bodyVersion: spec.id + '@3.0.0', design: adult, node: { morphoraBody: 'v3', expressions: true } });

  // Eyes take a flat map across the iris, centred on the pupil.
  for (const [side, group] of [['Left', 'helper-l-eye'], ['Right', 'helper-r-eye']]) {
    const eye = plain(body, [group], side + 'Eye'), box = [Infinity, -Infinity, Infinity, -Infinity];
    for (let i = 0; i < eye.position.length; i += 3) { box[0] = Math.min(box[0], eye.position[i]); box[1] = Math.max(box[1], eye.position[i]); box[2] = Math.min(box[2], eye.position[i + 1]); box[3] = Math.max(box[3], eye.position[i + 1]); }
    const cx = (box[0] + box[1]) / 2, cy = (box[2] + box[3]) / 2, r = (box[3] - box[2]) / 2;
    const back = world[side + 'Eye'].z;
    eye.uv = eye.uv.map((_, i) => { const v = i >> 1, front = eye.position[v * 3 + 2] > back; return i % 2 ? 0.5 - ((front ? eye.position[v * 3 + 1] - cy : r) / r) * 0.5 : 0.5 + ((front ? eye.position[v * 3] - cx : r) / r) * 0.5; });
    parts[side.toLowerCase() + 'Eye'] = mesh(spec.node + '_' + side + 'Eye', eye, (json.eyeMaterial ??= material('mat_eyes', glb.image('eyes', eyeTexture()), { pbr: { roughnessFactor: 0.35 } })), []);
  }
  delete json.eyeMaterial;
  parts.lashes = mesh(spec.node + '_Lashes', plain(body, ['helper-l-eyelashes-2', 'helper-r-eyelashes-2']), material('mat_lashes', glb.image('lashes', lashTexture()), { alphaMode: 'MASK', alphaCutoff: 0.4, doubleSided: true }), all, { node: { expressions: true } });
  parts.mouth = mesh(spec.node + '_Mouth', plain(body, ['helper-upper-teeth', 'helper-lower-teeth', 'helper-tongue']), material('mat_mouth', glb.image('mouth', mouthTexture(src))), all, { node: { expressions: true } });

  const y = (n) => world[n].y, sh = world.LeftUpperArm;
  const hip = y('LeftUpperLeg'), under = y('Chest') - 0.01, neckline = y('LeftShoulder') - 0.012;
  const ribs = [y('Chest') - 0.02, y('UpperChest')];
  let side = 0;
  for (let v = 0; v < 13380; v++) if (body.at[v * 3 + 1] > ribs[0] && body.at[v * 3 + 1] < ribs[1] && weightOf(v, 'Chest', 'UpperChest') > 0.75) side = Math.max(side, Math.abs(body.at[v * 3]));
  const pit = sh.y - 0.075, strapOuter = sh.x - 0.03, strapInner = sex === 'female' ? 0.058 : 0.05;
  const top = (x, h, z) => {
    const ax = Math.abs(x), behind = z < world.UpperChest.z;
    const arm = side + 0.004 + (strapOuter - side - 0.004) * smooth(pit - 0.02, pit + 0.045, h) - ax;
    // A round neckline, open straight up between the straps.
    const rim = neckline + 0.035, drop = Math.max(0, rim - h) / (behind ? 0.03 : 0.085);
    const neck = (Math.hypot(ax / strapInner, drop) - 1) * 0.05;
    return Math.min(h - (under - (sex === 'female' ? 0.055 : 0.085)), arm, neck, sh.y + 0.07 - h);
  };
  const legEnd = hip - 0.13;
  const shorts = (x, h, z, v) => Math.min(h - legEnd, y('Spine') + 0.035 - h, weightOf(v, 'Hips', 'Spine', 'Chest', 'LeftUpperLeg', 'RightUpperLeg') - 0.5);
  const cloth = material('mat_outfit_base', undefined, { doubleSided: true, pbr: { roughnessFactor: 0.9 } }, [0.105, 0.115, 0.135, 1]);
  parts.baseTop = mesh(spec.node + '_BaseTop', baseLayer(body, top, 0.0032), cloth, MORPHS);
  parts.baseShorts = mesh(spec.node + '_BaseShorts', baseLayer(body, shorts, 0.0032), cloth, MORPHS);
  json.asset.copyright = 'CC0-1.0 base mesh and shapes by the MakeHuman community';
  json.asset.extras = { morphora: { body: spec.id + '@3.0.0', design: adult } };

  const bytes = glb.write(), file = `assets/bodies/${sex}/${sex}_adult_v3.glb`;
  fs.writeFileSync(path.join(root, file), bytes);
  const record = {
    schemaVersion: 1, id: spec.id, name: `${spec.name} — V3 body`, category: 'body', version: '3.0.0', skeleton: 'humanoid_v1', bodyRevision: '3.0.0',
    design: adult, source: { url: src.manifest.source, commit: src.manifest.commit, origin: src.manifest.origin }, license: src.manifest.license,
    build: { muscle: spec.muscle, weight: spec.weight, idealProportions: spec.ideal, sourceHeight: +body.realHeight.toFixed(3), scale: body.scale },
    review: 'unverified', sha256: createHash('sha256').update(bytes).digest('hex'), parts,
  };
  fs.writeFileSync(path.join(root, file.replace('.glb', '.json')), JSON.stringify(record, null, 2) + '\n');
  console.log(file, (bytes.length / 1e6).toFixed(2) + ' MB', 'source height', record.build.sourceHeight, JSON.stringify(Object.fromEntries(Object.entries(parts).map(([k, p]) => [k, [p.vertices, p.triangles, p.shapes.length]]))));
}

for (const sex of only ? [only] : Object.keys(SEXES)) write(make(sex));

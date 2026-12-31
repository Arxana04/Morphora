import { existsSync, readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as T from 'three';
import { AssetLoader } from '@character-studio/asset-loader';
import { AssetRegistry } from '@character-studio/asset-registry';
import { ModularCharacterAssembler, paintFace, planFace } from '@character-studio/character-assembler';
import { exportCharacterConfigJson, exportCharacterGlb, importCharacterConfigJson } from '@character-studio/character-exporter';
import {
  CharacterConfigSchema, createDefaultCharacterConfig, defaultUpperClothing, editFaceDesign, faceControlKeys, faceDesignSchema, hairPreset, neutralFace,
  type CharacterConfig, type FaceDesign,
} from '@character-studio/shared-types';
import { DisplacementFairing, hinges } from '../../packages/character-assembler/src/fairing';
import packs from '../../packages/character-assembler/src/heads.json';
import { withAlexPreview } from '../../apps/creator/src/runtime/runtimeBridge';
import manifest from '../../assets/registry.json';

// Whole characters load here. The default 5 s is too short on a busy machine.
vi.setConfig({ testTimeout: 60_000 });

const registry = withAlexPreview(new AssetRegistry(manifest));
const loader = new AssetLoader({
  fetchImpl: async (input) => new Response(new Uint8Array(readFileSync(locate(String(input))))),
});
/** Some wardrobe entries of the catalog have no model file in the repository. */
function locate(url: string) {
  const file = url.replace('/assets/alex-preview/', 'review/alex-v2/creator-dev/').replace('creator-dev/upper-r1/', 'upper-r1/models/').replace(/^\//, '');
  const places = [file, ...['review/wardrobe-v2/', 'submissions/wardrobe-v2/', 'submissions/alex-v2/'].map((folder) => file.replace('assets/wardrobe-v2/', folder))];
  return places.find(existsSync) ?? file;
}
type Gender = 'male' | 'female';
const bodies = { male: 'body_male_alex_v2', female: 'body_female_anya_v2' } as const;
const face = (patch: Partial<FaceDesign> = {}): FaceDesign => ({ ...neutralFace(), ...patch });
function config(gender: Gender, faceDesign?: FaceDesign, edit?: (c: CharacterConfig) => void) {
  const c = createDefaultCharacterConfig(gender, gender === 'male' ? 'male_lean' : 'female_slim');
  c.body.assetId = bodies[gender];
  c.body.assetVersion = '2.0.0';
  c.slots.upperClothing = defaultUpperClothing(c.body.assetId);
  if (faceDesign) c.appearance.faceDesign = faceDesign;
  edit?.(c);
  return c;
}
async function load(c: CharacterConfig) {
  const assembler = new ModularCharacterAssembler(registry, loader);
  const instance = await assembler.loadCharacter(c);
  const [skin] = instance.bodyReference!.sources.keys();
  return { assembler, instance, skin: skin as T.SkinnedMesh };
}
const copy = (mesh: T.Mesh, key = 'position') => (mesh.geometry.getAttribute(key).array as Float32Array).slice();
const extremes: [string, FaceDesign][] = faceControlKeys.flatMap((key) =>
  [-1, 1].map((v): [string, FaceDesign] => [`${key} ${v}`, face({ [key]: v })]));
const shaping = ['jawWidth', 'chinLength', 'cheekWidth', 'noseLength', 'noseWidth', 'lipFullness', 'earSize', 'neckWidth', 'chinWidth', 'chinFlatness', 'chinTaper'] as const;
const every = (keys: readonly (typeof shaping)[number][]) => Array.from({ length: 2 ** keys.length }, (_, n) =>
  Object.fromEntries(keys.map((key, k) => [key, (n >> k) & 1 ? 1 : -1])) as Partial<FaceDesign>);
/** Every combination of sliders that move the same part of the head. */
const combinations = [
  ...every(['jawWidth', 'chinLength', 'cheekWidth', 'noseLength', 'noseWidth', 'lipFullness']),
  ...every(['jawWidth', 'chinLength', 'chinWidth', 'chinFlatness', 'chinTaper']),
  ...every(['jawWidth', 'chinLength', 'cheekWidth', 'earSize', 'neckWidth', 'chinWidth']),
].map((patch) => face(patch));

/** Decodes the 8-bit PNG portrait inside a body file. */
function atlas(file: string) {
  const glb = readFileSync(file), size = glb.readUInt32LE(12), json = JSON.parse(glb.toString('utf8', 20, 20 + size));
  const view = json.bufferViews[json.images[0].bufferView], at = 28 + size + (view.byteOffset ?? 0);
  const png = glb.subarray(at, at + view.byteLength), data: Buffer[] = [];
  let channels = 4;
  for (let i = 8; i < png.length;) {
    const n = png.readUInt32BE(i), type = png.toString('latin1', i + 4, i + 8), chunk = png.subarray(i + 8, i + 8 + n);
    if (type === 'IHDR') channels = chunk[9] === 6 ? 4 : 3;
    if (type === 'IDAT') data.push(chunk);
    i += 12 + n;
  }
  const raw = inflateSync(Buffer.concat(data)), stride = 1024 * channels;
  const out = new Uint8ClampedArray(1024 * 1024 * 4).fill(255);
  let above = new Uint8Array(stride);
  for (let y = 0; y < 1024; y++) {
    const start = y * (stride + 1), filter = raw[start]!, row = new Uint8Array(raw.subarray(start + 1, start + 1 + stride));
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? row[x - channels]! : 0, b = above[x]!, c = x >= channels ? above[x - channels]! : 0;
      const e = a + b - c, da = Math.abs(e - a), db = Math.abs(e - b), dc = Math.abs(e - c);
      row[x]! += [0, a, b, (a + b) >> 1, da <= db && da <= dc ? a : db <= dc ? b : c][filter]!;
    }
    for (let x = 0; x < 1024; x++) for (let k = 0; k < channels; k++) out[(y * 1024 + x) * 4 + k] = row[x * channels + k]!;
    above = row;
  }
  return out;
}

describe('face settings', () => {
  it('validates, clamps and reports unknown keys', () => {
    const { design, warnings } = editFaceDesign(undefined, { eyeSize: 4, jawWidth: -0.5, freckles: 1, irisColor: '#3366CC' });
    expect(design).toEqual(face({ eyeSize: 1, jawWidth: -0.5, irisColor: '#3366CC' }));
    expect(warnings).toHaveLength(2);
    expect(editFaceDesign(design, { irisColor: null }).design.irisColor).toBeUndefined();
    expect(() => editFaceDesign(design, { irisColor: 'blue' })).toThrow('irisColor');
    expect(() => editFaceDesign(design, { eyeTilt: 'up' })).toThrow('eyeTilt');
    expect(faceDesignSchema.safeParse(face({ noseWidth: 1.01 })).success).toBe(false);
  });
  it('keeps designs without the newer fields valid and edits colors and marks', () => {
    expect(faceDesignSchema.parse(neutralFace())).toEqual(neutralFace());
    const marks = [{ kind: 'underEye', side: 'both', color: '#5A2E24' }];
    const { design, warnings } = editFaceDesign(undefined, { browAngle: 2, mouthCurve: -0.5, browColor: '#ffffff', marks });
    expect(design).toMatchObject({ browAngle: 1, mouthCurve: -0.5, browColor: '#ffffff', marks });
    expect(warnings).toEqual(['browAngle adjusted to 1']);
    const cleared = editFaceDesign(design, { browColor: null, marks: [] }).design;
    expect(cleared.browColor).toBeUndefined();
    expect(cleared.marks).toBeUndefined();
    expect(() => editFaceDesign(design, { marks: [{ kind: 'tattoo', side: 'left', color: '#000000' }] })).toThrow('marks');
    expect(() => editFaceDesign(design, { marks: Array(9).fill(marks[0]) })).toThrow('marks');
  });
  it('survives a JSON save and still opens older saves', () => {
    const saved = config('female', face({ chinLength: 0.4, irisColor: '#22AA66', irisSize: -1, eyeHeight: 0.3, lashWeight: -0.6, marks: [{ kind: 'nostrils', side: 'both', color: '#7A4032' }, { kind: 'mole', side: 'left', color: '#3A2018' }] }));
    expect(importCharacterConfigJson(exportCharacterConfigJson(saved)).appearance.faceDesign).toEqual(saved.appearance.faceDesign);
    expect(CharacterConfigSchema.parse(config('male')).appearance.faceDesign).toBeUndefined();
  });
});

describe.each(['male', 'female'] as const)('shaped %s head', (gender) => {
  const pack = packs[bodies[gender]];
  let mesh: T.SkinnedMesh, assembler: ModularCharacterAssembler, basePosition: Float32Array, baseNormal: Float32Array;
  let headTriangles: number[][], upperTriangles: number[][];
  beforeAll(async () => {
    ({ assembler, skin: mesh } = await load(config(gender)));
    basePosition = copy(mesh);
    baseNormal = copy(mesh, 'normal');
    const head = new Set(pack.vertices), index = mesh.geometry.index!;
    headTriangles = []; upperTriangles = [];
    for (let t = 0; t < index.count; t += 3) {
      const tri = [index.getX(t), index.getX(t + 1), index.getX(t + 2)];
      if (tri.some((v) => head.has(v))) headTriangles.push(tri);
      if (tri.some((v) => basePosition[v * 3 + 1]! > pack.eye - 0.15)) upperTriangles.push(tri);
    }
  });
  const area = (p: Float32Array, [a, b, c]: number[], out: T.Vector3) => {
    const at = (v: number) => new T.Vector3().fromArray(p, v * 3);
    const origin = at(a!);
    return out.crossVectors(at(b!).sub(origin), at(c!).sub(origin));
  };

  it('is byte-identical at zero, on load and after editing back', async () => {
    const zero = await load(config(gender, face()));
    expect(copy(zero.skin)).toEqual(basePosition);
    expect(copy(zero.skin, 'normal')).toEqual(baseNormal);
    zero.assembler.setFaceDesign(face({ jawWidth: 1, chinLength: -1, noseWidth: 1 }));
    expect(copy(zero.skin)).not.toEqual(basePosition);
    zero.assembler.setFaceDesign(face());
    expect(copy(zero.skin)).toEqual(basePosition);
    zero.assembler.setFaceDesign(face({ cheekWidth: 1 }));
    zero.assembler.setFaceDesign(undefined);
    expect(copy(zero.skin)).toEqual(basePosition);
    expect(copy(zero.skin, 'normal')).toEqual(baseNormal);
    expect(zero.instance.config.appearance.faceDesign).toBeUndefined();
    zero.assembler.dispose();
  });

  it('gives the same head live and from a save', async () => {
    const design = face({ jawWidth: 0.7, chinLength: 0.5, noseLength: -0.6 });
    const loaded = await load(config(gender, design));
    assembler.setFaceDesign(design);
    expect(copy(loaded.skin)).toEqual(copy(mesh));
    expect(copy(loaded.skin, 'normal')).toEqual(copy(mesh, 'normal'));
    loaded.assembler.dispose();
  });

  it('keeps the neck seam closed, touches only head and neck and never inverts a triangle', () => {
    const head = new Set(pack.vertices), before = new T.Vector3(), after = new T.Vector3();
    const twins = new Map<string, number[]>();
    for (let v = 0; v < basePosition.length / 3; v++) {
      const key = basePosition.subarray(v * 3, v * 3 + 3).join();
      twins.set(key, [...(twins.get(key) ?? []), v]);
    }
    const split = [...twins.values()].filter((list) => list.length > 1);
    for (const [name, design] of [...extremes, ...combinations.map((d, i): [string, FaceDesign] => ['combination ' + i, d])]) {
      assembler.setFaceDesign(design);
      const p = copy(mesh), n = copy(mesh, 'normal');
      let moved = 0, flipped = 0;
      for (let i = 0; i < p.length; i++) if (p[i] !== basePosition[i] && !head.has(Math.floor(i / 3))) {
        // Below 126 mm under the eyes the body belongs to the collars.
        const v = Math.floor(i / 3), x = basePosition[v * 3]!, y = basePosition[v * 3 + 1]! - pack.eye;
        if (!design.neckWidth || y < -0.126 || Math.abs(x) > 0.072) moved++;
      }
      if (!design.neckWidth) for (const v of pack.boundary) for (let k = 0; k < 3; k++) if (p[v * 3 + k] !== basePosition[v * 3 + k]) moved++;
      for (const tri of design.neckWidth ? upperTriangles : headTriangles) {
        area(basePosition, tri, before); area(p, tri, after);
        if (before.length() > 1e-10 && before.dot(after) <= 0) flipped++;
      }
      expect({ name, moved, flipped }).toEqual({ name, moved: 0, flipped: 0 });
      for (const [first, ...rest] of split) for (const other of rest)
        expect(p.subarray(other * 3, other * 3 + 3)).toEqual(p.subarray(first! * 3, first! * 3 + 3));
      const loose = pack.vertices.filter((v) => !(Math.abs(Math.hypot(n[v * 3]!, n[v * 3 + 1]!, n[v * 3 + 2]!) - 1) < 1e-3));
      expect(loose, name).toEqual([]);
    }
  });

  it('moves each shape slider visibly, both ways, with normals to match', () => {
    for (const key of shaping) for (const v of [-1, 1]) {
      assembler.setFaceDesign(face({ [key]: v }));
      const p = copy(mesh), n = copy(mesh, 'normal');
      const most = Math.max(...pack.vertices.map((i) => Math.hypot(...[0, 1, 2].map((k) => p[i * 3 + k]! - basePosition[i * 3 + k]!))));
      expect(most, key).toBeGreaterThan(0.001);
      expect(most, key).toBeLessThan(key === 'earSize' ? 0.022 : 0.014);
      expect(pack.vertices.some((i) => [0, 1, 2].some((k) => Math.abs(n[i * 3 + k]! - baseNormal[i * 3 + k]!) > 0.02)), key).toBe(true);
    }
  });

  it('is symmetric: mirrored points move by mirrored amounts', () => {
    assembler.setFaceDesign(face({ jawWidth: 1, chinLength: 1, cheekWidth: 1, noseLength: 1, noseWidth: 1, lipFullness: 1 }));
    const p = copy(mesh);
    // The authored meshes are not vertex-symmetric, so compare true mirror pairs only.
    const find = new Map(pack.vertices.map((v) => [[0, 1, 2].map((k) => Math.round(basePosition[v * 3 + k]! * 1e5)).join(), v]));
    let pairs = 0, uneven = 0;
    for (const v of pack.vertices) {
      const [x, y, z] = [0, 1, 2].map((k) => Math.round(basePosition[v * 3 + k]! * 1e5)) as [number, number, number];
      const twin = x > 100 ? find.get([-x, y, z].join()) : undefined;
      if (twin === undefined) continue;
      pairs++;
      const error = Math.max(Math.abs(p[v * 3]! + p[twin * 3]!), ...[1, 2].map((k) => Math.abs(p[v * 3 + k]! - p[twin * 3 + k]!)));
      // The few needle triangles are not mirrored in the authored mesh, so stiffening them is not either.
      expect(error).toBeLessThan(2e-3);
      if (error > 5e-5) uneven++;
    }
    expect(pairs).toBeGreaterThan(20);
    expect(uneven / pairs).toBeLessThan(0.05);
  });

  it('does not leak into the next character from the same cached body', async () => {
    assembler.setFaceDesign(face({ jawWidth: 1 }));
    const other = await load(config(gender));
    expect(copy(other.skin)).toEqual(basePosition);
    other.assembler.dispose();
  });

  it('works on top of a face cut and keeps expression morphs', async () => {
    const cut = (c: CharacterConfig) => { c.slots.head = { assetId: 'square', assetVersion: '1.0.0', sculpt: {} }; };
    const plain = await load(config(gender, undefined, cut));
    const shaped = await load(config(gender, face({ chinLength: 1 }), cut));
    expect(copy(shaped.skin)).not.toEqual(copy(plain.skin));
    shaped.instance.face.express('smile', 0.5);
    expect(shaped.skin.morphTargetInfluences![shaped.skin.morphTargetDictionary!.smile!]).toBe(0.5);
    plain.assembler.dispose();
    shaped.assembler.dispose();
  });

  it('regrows designed hair on the new surface, also in the middle of a motion', async () => {
    const hair = (c: CharacterConfig) => { c.appearance.hairDesign = hairPreset('bob'); };
    const design = face({ cheekWidth: 1, jawWidth: 1 });
    const live = await load(config(gender, undefined, hair));
    const mesh = live.instance.object3D.getObjectByName('DesignedHair') as T.Mesh;
    const before = copy(mesh);
    for (const [name, i] of Object.entries(live.skin.morphTargetDictionary!)) if (/^(raise|elbow)/.test(name)) live.skin.morphTargetInfluences![i] = 1;
    const pose = live.skin.morphTargetInfluences!.slice();
    live.assembler.setFaceDesign(design);
    expect(live.skin.morphTargetInfluences).toEqual(pose);
    expect(live.instance.object3D.getObjectByName('DesignedHair')).toBe(mesh);
    expect(copy(mesh)).not.toEqual(before);
    const saved = await load(config(gender, design, hair));
    expect(copy(mesh)).toEqual(copy(saved.instance.object3D.getObjectByName('DesignedHair') as T.Mesh));
    for (let i = 0; i < 30; i++) live.instance.hair.update(1 / 60, 2);
    expect(copy(mesh).every(Number.isFinite)).toBe(true);
    live.assembler.dispose();
    saved.assembler.dispose();
  });

  it('makes room for wide cheeks under asset hair and gives it back', async () => {
    const own = await load(config(gender));
    const hair = own.instance.object3D.getObjectByName(gender === 'male' ? 'AlexBody_Hair' : 'AnyaBody_Hair') as T.Mesh;
    const parent = hair.parent, before = copy(hair);
    own.assembler.setFaceDesign(face({ cheekWidth: 1, jawWidth: 1 }));
    const wide = copy(hair);
    expect(hair.parent).toBe(parent);
    expect(wide).not.toEqual(before);
    expect(Math.max(...wide.map((v, i) => Math.abs(v - before[i]!)))).toBeLessThan(0.02);
    for (let i = 0; i < 30; i++) own.instance.hair.update(1 / 60, 2);
    own.assembler.setFaceDesign(undefined);
    expect(copy(hair)).toEqual(before);
    const other = await load(config(gender));
    expect(copy(other.instance.object3D.getObjectByName(hair.name) as T.Mesh)).toEqual(before);
    own.assembler.dispose();
    other.assembler.dispose();
  });

  it('writes the shaped head into the exported GLB', async () => {
    assembler.setFaceDesign(face({ jawWidth: 1, chinLength: 1 }));
    const { buffer } = await exportCharacterGlb(assembler.getInstance()!, { mode: 'review' });
    const size = new DataView(buffer).getUint32(12, true);
    const gltf = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, size)));
    const target = copy(mesh), found = gltf.meshes.some((m: { primitives: { attributes: { POSITION: number } }[] }) => {
      const accessor = gltf.accessors[m.primitives[0]!.attributes.POSITION], view = gltf.bufferViews[accessor.bufferView];
      if (accessor.count * 3 !== target.length) return false;
      const data = new Float32Array(buffer.slice(28 + size + (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0)), 0, target.length);
      return target.every((v, i) => v === data[i]);
    });
    expect(found).toBe(true);
  });

  it('keeps a thick neck inside every collar', async () => {
    const collars = registry.listByCategory('upperClothing', gender).filter((a) => a.version === '2.0.0' || a.compatibleBodies?.includes(`${bodies[gender]}@2.0.0`))
      .filter((a) => existsSync(locate(a.modelUrl)));
    expect(collars.length).toBeGreaterThan(4);
    const wide = await load(config(gender, face({ neckWidth: 1 })));
    const thick = copy(wide.skin);
    wide.assembler.dispose();
    // Angle and distance from the neck axis, height from the eyes, in millimetres and degrees.
    const place = (p: ArrayLike<number>, v: number) => [Math.atan2(p[v * 3]!, p[v * 3 + 2]! + 0.008) * T.MathUtils.RAD2DEG, Math.hypot(p[v * 3]!, p[v * 3 + 2]! + 0.008) * 1000, (p[v * 3 + 1]! - pack.eye) * 1000] as const;
    const grown = Array.from({ length: thick.length / 3 }, (_, v) => v).filter((v) => [0, 2].some((k) => thick[v * 3 + k] !== basePosition[v * 3 + k]));
    expect(grown.length).toBeGreaterThan(20);
    for (const asset of collars) {
      const worn = await load(config(gender, undefined, (c) => { c.slots.upperClothing = { assetId: asset.id, assetVersion: asset.version }; }));
      let gap = Infinity;
      worn.instance.object3D.traverse((o) => {
        if (!(o instanceof T.SkinnedMesh) || o === worn.skin || /hair/i.test(o.name) || o.geometry === worn.skin.geometry) return;
        const p = o.geometry.getAttribute('position').array;
        for (let i = 0; i < p.length / 3; i++) {
          const [angle, radius, height] = place(p, i);
          if (height < -126 || radius > 95) continue;
          for (const v of grown) {
            const [a, r, h] = place(thick, v);
            if (Math.abs(h - height) < 8 && Math.abs(((a - angle + 540) % 360) - 180) < 20) gap = Math.min(gap, radius - r);
          }
        }
      });
      expect(gap, asset.id).toBeGreaterThan(1.5);
      worn.assembler.dispose();
    }
  });

  it('releases its geometry with the character', async () => {
    const own = await load(config(gender, face({ jawWidth: 1 })));
    let disposed = 0;
    own.skin.geometry.addEventListener('dispose', () => disposed++);
    own.assembler.dispose();
    expect(disposed).toBe(1);
  });
});

describe('displacement fairing', () => {
  // A flat strip of squares, one unit apart, with a spike in the displacement.
  const wide = 9, high = 5;
  const p = Array.from({ length: wide * high }, (_, i) => [i % wide, Math.floor(i / wide), 0]).flat();
  const triangles = Array.from({ length: wide * high }, (_, i) => i).filter((i) => i % wide < wide - 1 && i < wide * (high - 1))
    .flatMap((i) => [i, i + 1, i + wide, i + 1, i + wide + 1, i + wide]);
  const inner = p.filter((_, k) => k % 3 === 0).map((x, i) => (x > 0 && x < wide - 1 && i >= wide && i < wide * (high - 1) ? 1 : 0));
  const spike = (at: number) => { const o = new Float64Array(p.length); o[at * 3 + 2] = 1; return o; };
  it('lists every inner edge once', () => {
    // Euler: edges shared by two triangles = (3 * triangles - outline) / 2.
    expect(hinges(triangles).length / 4).toBe((triangles.length - 2 * (wide - 1 + high - 1)) / 2);
  });
  it('spreads a spike, holds fixed points and leaves even slopes alone', () => {
    const fairing = new DisplacementFairing(p, triangles, inner, inner.map(() => -1));
    const o = spike(2 * wide + 4);
    fairing.fair(o, 1);
    expect(o[(2 * wide + 4) * 3 + 2]).toBeLessThan(0.8);
    inner.forEach((free, i) => { if (!free) expect(o[i * 3 + 2]).toBe(0); });
    const slope = Float64Array.from(p, (_, k) => 0.1 * p[k - (k % 3)]! + 0.05 * p[k - (k % 3) + 1]!), before = slope.slice();
    fairing.fair(slope, 1);
    slope.forEach((v, k) => expect(v).toBeCloseTo(before[k]!, 6));
  });
  it('keeps mirror pairs equal although the squares are split one way', () => {
    const mirror = inner.map((_, i) => { const x = i % wide; return inner[i] && x !== (wide - 1) / 2 ? i - x + wide - 1 - x : -1; });
    const o = spike(2 * wide + 4);
    new DisplacementFairing(p, triangles, inner, mirror).fair(o, 1);
    mirror.forEach((m, i) => { if (m >= 0) expect(o[i * 3 + 2]).toBeCloseTo(o[m * 3 + 2]!, 9); });
  });
});

describe.each([
  ['male', 'review/alex-v2/creator-dev/male_base_v2.glb'],
  ['female', 'assets/bodies/female/female_base_v2.glb'],
] as const)('painted %s portrait', (gender, file) => {
  let source: Uint8ClampedArray;
  beforeAll(() => { source = atlas(file); });
  const isInk = (data: Uint8ClampedArray, x: number, y: number) => data[(y * 1024 + x) * 4 + 2]! < 90;
  function box(data: Uint8ClampedArray, [x0, y0, x1, y1]: number[]) {
    const b = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
    for (let y = y0!; y < y1!; y++) for (let x = x0!; x < x1!; x++) if (isInk(data, x, y)) {
      b.left = Math.min(b.left, x); b.right = Math.max(b.right, x); b.top = Math.min(b.top, y); b.bottom = Math.max(b.bottom, y);
    }
    return b;
  }
  const MOUTH = [420, 640, 604, 712];
  it('leaves the original atlas in place at zero', () => {
    expect(paintFace(source, undefined)).toBeNull();
    expect(paintFace(source, face())).toBeNull();
    expect(paintFace(source, face({ jawWidth: 1, chinLength: 1, cheekWidth: 1, noseLength: 1 }))).toBeNull();
  });
  it('changes only the portrait area and stays mirrored around the nose', () => {
    for (const [name, design] of extremes) {
      const out = paintFace(source, design);
      if (!out) continue;
      let outside = 0, uneven = 0;
      for (let y = 0; y < 1024; y++) for (let x = 0; x < 1024; x++) {
        const i = (y * 1024 + x) * 4;
        if ((y < 140 || y > 790 || x < 90 || x > 933) && out[i] !== source[i]) outside++;
        // The nose mark is drawn on one side only.
        // Alex's fold under one inner brow end is painted out on that side.
        const folded = gender === 'male' && x > 385 && y > 225 && y < 340;
        if (x < 460 && y < 640 && !folded) {
          const j = (y * 1024 + 1023 - x) * 4;
          if (Math.abs((out[i]! - source[i]!) - (out[j]! - source[j]!)) > 60) uneven++;
        }
      }
      expect({ name, outside, even: uneven < 400 }).toEqual({ name, outside: 0, even: true });
    }
  });
  it('resizes the mouth and never lets the eyes meet or reach the ears', () => {
    const extended=face({mouthWidth:1,mouthWidthGain:1.25});
    expect(planFace(extended).mouth.inverse[0]).toBeCloseTo(1/2.25);
    expect(planFace({...extended,mouthWidth:0}).mouth).toEqual(planFace(face()).mouth);
    const wide = box(paintFace(source, face({ mouthWidth: 1 }))!, MOUTH), small = box(paintFace(source, face({ mouthWidth: -1 }))!, MOUTH);
    const authored = box(source, MOUTH);
    expect(wide.right - wide.left).toBeGreaterThan((authored.right - authored.left) * 1.3);
    expect(small.right - small.left).toBeLessThan((authored.right - authored.left) * 0.75);
    const near = paintFace(source, face({ eyeSize: 1, eyeSpacing: -1, eyeTilt: 1 }))!;
    const far = paintFace(source, face({ eyeSize: 1, eyeSpacing: 1, eyeTilt: -1 }))!;
    for (let y = 250; y < 470; y++) {
      expect(isInk(near, 511, y) || isInk(near, 505, y)).toBe(false);
      for (let x = 0; x < 105; x++) expect(isInk(far, x, y)).toBe(false);
    }
  });
  it('recolors only the iris', () => {
    const out = paintFace(source, face({ irisColor: '#2050E0' }))!;
    let blue = 0, stray = 0;
    for (let y = 0; y < 1024; y++) for (let x = 0; x < 1024; x++) {
      const i = (y * 1024 + x) * 4;
      if (out[i] === source[i] && out[i + 2] === source[i + 2]) continue;
      const m = Math.min(x, 1023 - x);
      if (m < 230 || m > 402 || y < 254 || y > 456) stray++;
      if (out[i + 2]! > out[i]! + 60) blue++;
    }
    expect(stray).toBe(0);
    expect(blue).toBeGreaterThan(6000);
  });
  const changed = (out: Uint8ClampedArray, [x0, y0, x1, y1]: number[]) => {
    let n = 0;
    for (let y = y0!; y < y1!; y++) for (let x = x0!; x < x1!; x++) {
      const i = (y * 1024 + x) * 4;
      if ([0, 1, 2].some((k) => Math.abs(out[i + k]! - source[i + k]!) > 24)) n++;
    }
    return n;
  };
  it('shrinks the iris into the white without touching lash or skin', () => {
    const amber = (d: Uint8ClampedArray) => {
      let n = 0;
      for (let y = 280; y < 450; y++) for (let x = 230; x < 402; x++) { const i = (y * 1024 + x) * 4; if (d[i]! - d[i + 2]! > 100) n++; }
      return n;
    };
    const small = paintFace(source, face({ irisSize: -1 }))!, large = paintFace(source, face({ irisSize: 1 }))!;
    expect(amber(small)).toBeLessThan(amber(source) * 0.4);
    expect(amber(large)).toBeGreaterThan(amber(source) * 1.1);
    for (const out of [small, large]) {
      expect(changed(out, [0, 0, 1024, 280])).toBe(0);
      expect(changed(out, [0, 450, 1024, 1024])).toBe(0);
    }
    // No visible jump when the slider leaves zero: only edge pixels of the two irises, 3% of their area.
    expect(changed(paintFace(source, face({ irisSize: 0.01 }))!, [0, 0, 1024, 1024])).toBeLessThan(2000);
  });
  it('angles, thickens and colors the brows', () => {
    const inner = (d: Uint8ClampedArray) => box(d, [425, 190, 470, 325]);
    expect(inner(paintFace(source, face({ browAngle: 1 }))!).top).toBeGreaterThan(inner(source).top + 15);
    const count = (d: Uint8ClampedArray) => { let n = 0; for (let y = 170; y < 255; y++) for (let x = 200; x < 440; x++) if (isInk(d, x, y)) n++; return n; };
    expect(count(paintFace(source, face({ browThickness: 1 }))!)).toBeGreaterThan(count(source) * 1.4);
    expect(count(paintFace(source, face({ browThickness: -1 }))!)).toBeLessThan(count(source) * 0.7);
    const white = paintFace(source, face({ browColor: '#F0F0FF' }))!, i = (210 * 1024 + 316) * 4;
    expect(white[i + 2]).toBeGreaterThan(235);
    expect(changed(white, [0, 300, 1024, 1024])).toBe(0);
  });
  it('weighs the upper lash and draws in its wing, keeping the eye open', () => {
    // Lash ink left of the eye and above the middle of the iris.
    const wing = (d: Uint8ClampedArray) => box(d, [150, 256, 260, 340]).left;
    const ink = (d: Uint8ClampedArray) => { let n = 0; for (let y = 256; y < 330; y++) for (let x = 200; x < 300; x++) if (isInk(d, x, y)) n++; return n; };
    const light = paintFace(source, face({ lashWeight: -1 }))!, heavy = paintFace(source, face({ lashWeight: 1 }))!;
    expect(wing(light)).toBeGreaterThan(wing(source) + 15);
    expect(ink(light)).toBeLessThan(ink(source) * 0.75);
    expect(ink(heavy)).toBeGreaterThan(ink(source) * 1.05);
    for (const out of [light, heavy]) {
      expect(changed(out, [0, 380, 1024, 1024])).toBe(0);
      expect(changed(out, [0, 0, 1024, 240])).toBe(0);
    }
    expect(changed(paintFace(source, face({ lashWeight: 0.01 }))!, [0, 0, 1024, 1024])).toBeLessThan(600);
    expect(planFace(face())).toMatchObject({ lash: 1, wing: 1 });
  });
  it('opens the eye tall and round while the iris keeps its shape', () => {
    const plan = planFace(face({ eyeOpen: 1 }));
    const [a, b, c, d] = plan.eye.inverse, det = a * d - b * c;
    const put = (x: number, y: number) => { const u = x - 305, v = y - 354; return [plan.eye.target[0] + (d * u - b * v) / det, plan.eye.target[1] + (a * v - c * u) / det] as const; };
    // The corners hold their height, the lids part.
    expect(Math.abs(put(200, 316)[1] - 316)).toBeLessThan(3);
    expect(Math.abs(put(450, 376)[1] - 376)).toBeLessThan(3);
    expect(put(316, 430)[1] - put(316, 321)[1]).toBeGreaterThan(155);
    const amber = (o: Uint8ClampedArray) => {
      let left = 1e4, right = 0, top = 1e4, bottom = 0;
      for (let y = 250; y < 560; y++) for (let x = 200; x < 450; x++) {
        const i = (y * 1024 + x) * 4;
        if (o[i]! - o[i + 2]! > 130 && o[i + 1]! < 190) { left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y); }
      }
      return (bottom - top) / (right - left);
    };
    const open = paintFace(source, face({ eyeOpen: 1, irisSize: -1 }))!, rest = paintFace(source, face({ irisSize: -1 }))!;
    expect(Math.abs(amber(open) - amber(rest))).toBeLessThan(0.12);
    // The slider starts without a jump: a first touch only redraws edge pixels.
    const whole = [0, 0, 1024, 1024];
    expect(changed(paintFace(source, face({ eyeOpen: 0.001 }))!, whole)).toBeLessThan(0.05 * changed(paintFace(source, face({ eyeOpen: 1 }))!, whole));
    expect(planFace(face({ eyeOpen: 0 }))).toEqual(planFace(face()));
  });
  it('lifts and lowers the eyes with their brows', () => {
    const lid = (d: Uint8ClampedArray) => box(d, [300, 245, 330, 330]).top;
    const high = paintFace(source, face({ eyeHeight: 0.5 }))!, low = paintFace(source, face({ eyeHeight: -0.5 }))!;
    expect(lid(source) - lid(high)).toBeCloseTo(14, -0.5);
    expect(lid(low) - lid(source)).toBeCloseTo(14, -0.5);
    const brow = (d: Uint8ClampedArray) => { let y = 150; while (d[(y * 1024 + 316) * 4 + 1]! > 120) y++; return y; };
    expect(brow(source) - brow(high)).toBeCloseTo(14, -0.5);
  });
  it('outlines pale brows only, and draws both nostrils under the nose', () => {
    // Skin just above the brow, clear of the authored edge.
    const rim = (color: string) => changed(paintFace(source, face({ browColor: color }))!, [230, 150, 420, 240]);
    const darkest = (d: Uint8ClampedArray) => { let m = 255; for (let y = 180; y < 260; y++) m = Math.min(m, d[(y * 1024 + 316) * 4 + 1]!); return m; };
    expect(rim('#F0F0FF')).toBeGreaterThan(500);
    expect(darkest(paintFace(source, face({ browColor: '#F0F0FF' }))!)).toBeLessThan(170);
    expect(darkest(paintFace(source, face({ browColor: '#F0F0FF' }))!)).toBeGreaterThan(80);
    const nose = paintFace(source, face({ marks: [{ kind: 'nostrils', side: 'both', color: '#7A4032' }] }))!;
    expect(changed(nose, [460, 550, 505, 590])).toBeGreaterThan(30);
    expect(changed(nose, [519, 550, 564, 590])).toBeGreaterThan(30);
    expect(changed(nose, [0, 0, 1024, 545])).toBe(0);
  });
  it('bends the corners of the mouth both ways', () => {
    const corner = (d: Uint8ClampedArray) => { const b = box(d, MOUTH), c = box(d, [b.left, 640, b.left + 8, 712]); return (c.top + c.bottom) / 2; };
    expect(corner(paintFace(source, face({ mouthCurve: 1 }))!)).toBeLessThan(corner(source) - 8);
    expect(corner(paintFace(source, face({ mouthCurve: -1 }))!)).toBeGreaterThan(corner(source) + 6);
  });
  it('puts marks on the side of the character that was asked for', () => {
    const scar = (side: 'left' | 'right' | 'both') => paintFace(source, face({ marks: [{ kind: 'scar', side, color: '#A04038' }] }))!;
    const [viewerLeft, viewerRight] = [[150, 500, 400, 640], [624, 500, 874, 640]];
    expect(changed(scar('left'), viewerLeft)).toBe(0);
    expect(changed(scar('left'), viewerRight)).toBeGreaterThan(200);
    expect(changed(scar('right'), viewerRight)).toBe(0);
    expect(changed(scar('both'), viewerLeft)).toBe(changed(scar('both'), viewerRight));
  });
  it('keeps lids and gaze on the moved eye', () => {
    const { eye } = planFace(face({ eyeSize: 1, eyeSpacing: 1, eyeTilt: 1 }));
    const [a, b, c, d] = eye.inverse;
    // The target of the eye centre maps back to where the eye was drawn.
    expect([a * 0 + b * 0 + eye.source[0], c * 0 + d * 0 + eye.source[1]]).toEqual([305, 354]);
    expect(eye.target[0]).toBeLessThan(305);
    const rest = planFace(face()).eye;
    expect(rest.inverse.map(Math.abs)).toEqual([1, 0, 0, 1]);
    expect(rest.target).toEqual(rest.source);
  });
});

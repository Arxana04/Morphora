import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import * as T from 'three';
import { AssetLoader } from '@character-studio/asset-loader';
import { AssetRegistry } from '@character-studio/asset-registry';
import { ModularCharacterAssembler } from '@character-studio/character-assembler';
import { exportCharacterGlb } from '@character-studio/character-exporter';
import { buildHair, HairField } from '@character-studio/hair-design';
import {
  CharacterConfigSchema, createDefaultCharacterConfig, defaultUpperClothing, editHairDesign, hairControls, hairFringes, hairPreset, hairPresets, hairStyles, restyleHair,
  type HairControl, type HairDesign,
} from '@character-studio/shared-types';
import { withAlexPreview } from '../../apps/creator/src/runtime/runtimeBridge';
import manifest from '../../assets/registry.json';

const registry = withAlexPreview(new AssetRegistry(manifest));
const loader = new AssetLoader({
  fetchImpl: async (input) => new Response(new Uint8Array(readFileSync(String(input)
    .replace('/assets/alex-preview/', 'review/alex-v2/creator-dev/').replace('creator-dev/upper-r1/', 'upper-r1/models/').replace(/^\//, '')))),
});
function config(gender: 'male' | 'female', hairDesign?: HairDesign) {
  const c = createDefaultCharacterConfig(gender, gender === 'male' ? 'male_lean' : 'female_slim');
  c.body.assetId = gender === 'male' ? 'body_male_alex_v2' : 'body_female_anya_v2';
  c.body.assetVersion = '2.0.0';
  c.slots.upperClothing = defaultUpperClothing(c.body.assetId);
  if (hairDesign) c.appearance.hairDesign = hairDesign;
  return c;
}
async function load(gender: 'male' | 'female', design: HairDesign) {
  const assembler = new ModularCharacterAssembler(registry, loader);
  const instance = await assembler.loadCharacter(config(gender, design));
  const field = (assembler as unknown as { designedHair: { field: HairField } }).designedHair.field;
  return { assembler, instance, field, mesh: instance.object3D.getObjectByName('DesignedHair') as T.Mesh };
}

describe('hair settings', () => {
  it('validates presets, clamps sliders and reports unknown keys', () => {
    for (const style of hairStyles) expect(CharacterConfigSchema.safeParse(config('male', hairPreset(style))).success).toBe(true);
    const { design, warnings } = editHairDesign(hairPreset('bob'), { volume: 9, ahoge: 1.6, glitter: 1, baseColor: '#ff0000' });
    expect(design).toMatchObject({ volume: 1, ahoge: 2, baseColor: '#ff0000', style: 'bob' });
    expect(warnings).toHaveLength(3);
    expect(() => editHairDesign(design, { baseColor: 'red' })).toThrow('baseColor');
    expect(() => editHairDesign(design, { locks: [{ points: [[0, 0, 0]] }] })).toThrow('locks');
  });
  it('keeps colors and placed locks when the cut changes, and never shares preset state', () => {
    const own = editHairDesign(hairPreset('bob'), { tipColor: '#123456', locks: [{ points: [[0, 19, 0], [0, 25, 0]] }] }).design;
    expect(restyleHair('long', own)).toMatchObject({ style: 'long', tipColor: '#123456', locks: own.locks });
    hairPreset('long').locks.push({ points: [[0, 0, 0], [1, 1, 1]], width: 1 });
    expect(hairPresets.long.design.locks).toEqual([]);
  });
  it('loads saves made before hair designs existed', () => {
    expect(CharacterConfigSchema.parse(config('female')).appearance.hairDesign).toBeUndefined();
  });
});

describe.each(['male', 'female'] as const)('generated hair on the %s head', (gender) => {
  let field: HairField;
  beforeAll(async () => { ({ field } = await load(gender, hairPreset('layered'))); });

  function check(design: HairDesign) {
    const { geometry: g, triangles, locks } = buildHair(design, field);
    const p = g.attributes.position!, n = g.attributes.normal!;
    expect(p.array.every(Number.isFinite) && n.array.every(Number.isFinite)).toBe(true);
    expect(triangles).toBeLessThan(60_000);
    expect(Array.from(g.index!.array).reduce((a, b) => Math.max(a, b), 0)).toBeLessThan(p.count);
    const flex = g.attributes._hairflex!.array;
    expect(flex.every((v) => v >= 0 && v <= 1)).toBe(true);
    // Faces and shading normals must agree, or the cel outline swallows the lock.
    const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), u = new T.Vector3(), v = new T.Vector3(), m = new T.Vector3();
    let flipped = 0, area = 0;
    for (let i = 0; i < g.index!.count; i += 3) {
      const x = g.index!.getX(i), y = g.index!.getX(i + 1), z = g.index!.getX(i + 2);
      a.fromBufferAttribute(p, x); b.fromBufferAttribute(p, y); c.fromBufferAttribute(p, z);
      u.subVectors(b, a).cross(v.subVectors(c, a));
      m.fromBufferAttribute(n, x).add(v.fromBufferAttribute(n, y)).add(v.fromBufferAttribute(n, z));
      const size = u.length();
      area += size;
      if (u.dot(m) < 0) flipped += size;
    }
    expect(flipped / area).toBeLessThan(0.06);
    g.dispose();
    return { locks, triangles };
  }
  it.each(hairStyles.filter((s) => s !== 'custom'))('builds a sound %s cut', (style) => {
    expect(check(hairPreset(style)).locks).toBeGreaterThan(40);
  });
  it('stays sound at both ends of every slider and with every fringe', () => {
    for (const key of Object.keys(hairControls) as HairControl[]) for (const end of ['min', 'max'] as const) {
      for (const style of ['spiky', 'twinTails'] as const) check({ ...hairPreset(style), ...(key.startsWith('curl') ? { curlRadius: 12 } : {}), [key]: hairControls[key][end] });
    }
    for (const fringe of hairFringes) check({ ...hairPreset('wolf'), fringe });
  });
  it('is deterministic, and a new seed changes it', () => {
    const make = (seed: number) => Array.from(buildHair({ ...hairPreset('wolf'), seed }, field).geometry.attributes.position!.array);
    expect(make(3)).toEqual(make(3));
    expect(make(3)).not.toEqual(make(4));
  });
  it('covers the crown and the nape but leaves the eyes clear', () => {
    const { geometry } = buildHair(hairPreset('layered'), field);
    const mesh = new T.Mesh(geometry, new T.MeshBasicMaterial({ side: T.DoubleSide }));
    // Stop at the target, or the ray would leave through hair on the far side.
    const hit = (from: T.Vector3, to: T.Vector3) => new T.Raycaster(from, to.clone().sub(from).normalize(), 0, from.distanceTo(to)).intersectObject(mesh).length > 0;
    const c = field.center;
    expect(hit(new T.Vector3(c.x, c.y + 0.5, c.z), c)).toBe(true);
    expect(hit(new T.Vector3(c.x, c.y, c.z - 0.5), c)).toBe(true);
    for (const x of [-0.03, 0.03]) expect(hit(new T.Vector3(x, 0.055, 0.5), new T.Vector3(x, 0.055, 0))).toBe(false);
  });
  it('grows, edits in place, exports and cleans up', async () => {
    const { assembler, instance, mesh } = await load(gender, hairPreset('ponytail'));
    const original = instance.object3D.getObjectByName(gender === 'male' ? 'AlexBody_Hair' : 'AnyaBody_Hair');
    expect(original?.visible).toBe(false);
    expect(mesh.parent?.name).toBe('Head');
    for (let i = 0; i < 40; i++) instance.hair.update(1 / 60, 2);
    const before = mesh.geometry.attributes.position!.count;
    assembler.setHairDesign({ ...hairPreset('long'), baseColor: '#ffffff' });
    expect(instance.object3D.getObjectByName('DesignedHair')).toBe(mesh);
    expect(mesh.geometry.attributes.position!.count).not.toBe(before);
    for (let i = 0; i < 40; i++) instance.hair.update(1 / 60, 2);
    expect(Array.from(mesh.geometry.attributes.position!.array).every(Number.isFinite)).toBe(true);
    let disposed = 0;
    mesh.geometry.addEventListener('dispose', () => disposed++);
    await assembler.loadCharacter(config(gender));
    expect(disposed).toBeGreaterThan(0);
    expect(assembler.getInstance()!.object3D.getObjectByName('DesignedHair')).toBeUndefined();
    assembler.dispose();
  });
  it('places a mirrored custom lock with its root on the scalp', () => {
    const design = editHairDesign(hairPreset('custom'), { locks: [{ points: [[4, 18, 0], [8, 26, 0], [12, 34, -4]], width: 3, mirror: true }] }).design;
    const { locks, geometry } = buildHair(design, field);
    expect(locks).toBe(2);
    const box = geometry.boundingBox!;
    expect(box.max.x).toBeGreaterThan(0.1);
    expect(box.min.x).toBeCloseTo(-box.max.x, 1);
    expect(box.max.y).toBeGreaterThan(0.3);
  });
});

describe('saved designs', () => {
  // [vertices, sum of |position|, sum of |color|] measured before painted shading and undercuts existed.
  const before: Partial<Record<HairDesign['style'], [number, number, number]>> = {
    spiky: [6050, 1516.82, 2564.1],
    layered: [6050, 1378.61, 2577.1],
    wolf: [7090, 1688.47, 3221.6],
    bob: [6586, 1421.64, 2556.5],
    hime: [8642, 2393.88, 3267],
    long: [9242, 2434.17, 4265.7],
    ponytail: [8974, 2325.08, 2575.7],
    twinTails: [9834, 2856.36, 3079],
  };
  const ball = () => {
    const s = new T.SphereGeometry(0.1, 32, 24).translate(0, 0.09, 0);
    return new HairField({ positions: [...s.attributes.position!.array], indices: [...s.index!.array], head: new Array<number>(s.index!.count / 3).fill(1) });
  };
  const sum = (g: T.BufferGeometry, name: string) => Array.from(g.attributes[name]!.array).reduce((a, b) => a + Math.abs(b), 0);
  it.each(Object.entries(before))('%s renders as it did when it was saved', (style, [count, position, color]) => {
    const { shade: _, ...saved } = { ...hairPreset(style as HairDesign['style']), tipBlend: 0.4, accentAmount: 0.2 };
    const g = buildHair(saved, ball()).geometry;
    expect(g.attributes.position!.count).toBe(count);
    expect(sum(g, 'position')).toBeCloseTo(position, 1);
    expect(Math.abs(sum(g, 'color') - color)).toBeLessThan(0.2);
  });
  it('adds an undercut in its own color, and removes it again', () => {
    const field = ball(), plain = hairPreset('tousled');
    const { design, warnings } = editHairDesign(plain, { undercutColor: '#00ff00' });
    expect(warnings).toEqual([]);
    const g = buildHair({ ...design, shade: undefined }, field).geometry, p = g.attributes.position!, c = g.attributes.color!;
    let green = 0, top = -Infinity, out = 0;
    for (let i = 0; i < p.count; i++) if (c.getY(i) > 0.3 && c.getX(i) < 0.01) {
      green++;
      top = Math.max(top, p.getY(i));
      out = Math.max(out, Math.hypot(p.getX(i), p.getY(i) - 0.09, p.getZ(i)));
    }
    expect(green).toBeGreaterThan(500);
    // The crown is at 0.19. The clipped part stays near the temples and below.
    expect(top).toBeLessThan(0.16);
    expect(out).toBeLessThan(0.112);
    expect(restyleHair('wolf', design).undercutColor).toBe('#00ff00');
    expect(editHairDesign(design, { undercutColor: null }).design).toEqual(plain);
    expect(() => editHairDesign(plain, { undercutColor: 'black' })).toThrow('undercutColor');
  });
  it('keeps pale hair below the level where the cel shader clips to white', () => {
    const design = { ...hairPreset('tousled'), baseColor: '#ffffff', tipColor: '#ffffff' };
    const brightest = (shade?: number) => Math.max(...buildHair({ ...design, shade }, ball()).geometry.attributes.color!.array);
    expect(brightest(1) * 1.23).toBeLessThan(0.9);
    expect(brightest() * 1.23).toBeGreaterThan(1);
  });
});

describe('hair on a changed body', () => {
  const eyes = (root: T.Object3D) => { root.updateMatrixWorld(true); return root.getObjectByName('Head')!.getWorldPosition(new T.Vector3()).y; };
  it('never shrinks the character, however tall the hair is', async () => {
    const plain = await new ModularCharacterAssembler(registry, loader).loadCharacter(config('male'));
    const tall = editHairDesign(hairPreset('custom'), { locks: [{ points: [[0, 19, 0], [0, 55, 0]] }] }).design;
    for (const design of [{ ...hairPreset('spiky'), ahoge: 4 }, tall]) expect(eyes((await load('male', design)).instance.object3D)).toBeCloseTo(eyes(plain.object3D), 5);
  });
  it('fits hair to the current neck, on load and after an edit', async () => {
    const design = hairPreset('long');
    const short = { ...config('male').body.proportions, neckProportion: 0.8 };
    const points = (mesh: T.Mesh) => Array.from(mesh.geometry.attributes.position!.array);
    const edited = await load('male', design);
    const before = points(edited.mesh);
    edited.assembler.setProportions(short);
    edited.assembler.refitHair();
    const loaded = new ModularCharacterAssembler(registry, loader);
    const c = config('male', design);
    c.body.proportions = short;
    const fresh = points((await loaded.loadCharacter(c)).object3D.getObjectByName('DesignedHair') as T.Mesh);
    const now = points(edited.mesh);
    expect(now).not.toEqual(before);
    expect(now.length).toBe(fresh.length);
    expect(now.reduce((m, v, i) => Math.max(m, Math.abs(v - fresh[i]!)), 0)).toBeLessThan(1e-4);
  });
  it('leaves an animated pose alone when an edit does not change the shape', async () => {
    const { assembler, instance } = await load('male', hairPreset('bob'));
    const arm = instance.object3D.getObjectByName('LeftUpperArm')!;
    arm.rotation.z += 0.7;
    const posed = arm.quaternion.clone();
    const { proportions, height } = config('male').body;
    assembler.setProportions(proportions);
    assembler.setHeight(height);
    expect(arm.quaternion.angleTo(posed)).toBeLessThan(1e-6);
  });
});

it('writes designed hair into the exported GLB', async () => {
  const { instance } = await load('female', hairPreset('twinTails'));
  const { buffer } = await exportCharacterGlb(instance, { mode: 'review' });
  const view = new DataView(buffer);
  const gltf = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, view.getUint32(12, true))));
  const node = gltf.nodes.find((n: { name?: string }) => n.name === 'DesignedHair');
  expect(node).toBeDefined();
  expect(gltf.nodes.find((n: { name?: string }) => n.name === 'Head').children).toContain(gltf.nodes.indexOf(node));
  expect(gltf.meshes[node.mesh].primitives[0].attributes).toHaveProperty('COLOR_0');
});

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

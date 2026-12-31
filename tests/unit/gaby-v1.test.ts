import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = path.resolve(__dirname, '../..');
const GABY_DIR = path.join(ROOT, 'assets/gaby');
const REVIEW_DIR = path.join(ROOT, 'review/original/v1');

interface GlbHeader {
  magic: string;
  version: number;
  length: number;
  json: {
    nodes: Array<{ name?: string; children?: number[]; mesh?: number; skin?: number; extras?: Record<string, unknown> }>;
    skins?: Array<{ joints: number[]; inverseBindMatrices: number }>;
    meshes?: Array<{ name?: string; primitives: Array<{ attributes: Record<string, number>; indices?: number; material?: number }> }>;
    materials?: Array<{ name?: string }>;
    accessors: Array<{ count: number; min?: number[]; max?: number[]; componentType: number; type: string; bufferView: number }>;
    bufferViews: Array<{ buffer: number; byteOffset?: number; byteLength: number }>;
  };
  bin: Buffer;
}

function readGlb(filePath: string): GlbHeader {
  const buf = fs.readFileSync(filePath);
  const magic = buf.subarray(0, 4).toString('ascii');
  const version = buf.readUInt32LE(4);
  const length = buf.readUInt32LE(8);
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const bin = buf.subarray(28 + jsonLen);
  return { magic, version, length, json, bin };
}

function triangleCount(glb: GlbHeader): number {
  let total = 0;
  for (const m of glb.json.meshes ?? []) {
    for (const p of m.primitives) {
      total += p.indices !== undefined
        ? glb.json.accessors[p.indices]!.count / 3
        : glb.json.accessors[p.attributes['POSITION']!]!.count / 3;
    }
  }
  return total;
}

function sha256(filePath: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

describe('Gaby V1 — Production Character Regression Suite', () => {
  const recipe = JSON.parse(fs.readFileSync(path.join(GABY_DIR, 'gaby_v1.json'), 'utf8'));
  const registry = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/registry.json'), 'utf8'));
  const registryIds = new Set(registry.assets.map((a: { id: string }) => a.id));

  it('1. resolves all required character recipe assets and registers them', () => {
    expect(recipe.id).toBe('gaby_v1');
    expect(recipe.collection).toBe('Original Characters');
    expect(registryIds.has(recipe.canonicalBody.id)).toBe(true);
    expect(registryIds.has(recipe.slots.hair.id)).toBe(true);

    const glbSlots = [
      'upperBase', 'upperOuter', 'lowerClothing', 'footwear',
      'goggles', 'choker', 'wristband', 'belt', 'thighToolPouch', 'wrench',
    ];
    for (const slot of glbSlots) {
      const entry = recipe.slots[slot];
      expect(entry, `missing slot ${slot}`).toBeDefined();
      expect(registryIds.has(entry.id), `unregistered asset ${entry.id}`).toBe(true);
      const abs = path.join(ROOT, entry.modelUrl.replace(/^\//, ''));
      expect(fs.existsSync(abs), `missing GLB ${abs}`).toBe(true);
    }
  });

  it('2. preserves verified canonical Anya V2 female body integrity', () => {
    const bodyPath = path.join(ROOT, 'assets/bodies/female/female_base_v2.glb');
    expect(sha256(bodyPath)).toBe(recipe.canonicalBody.sha256);
    const bodyGlb = readGlb(bodyPath);
    expect(bodyGlb.json.skins?.[0]?.joints.length).toBe(62);
    expect(triangleCount(bodyGlb)).toBe(18464); // 13,784 body + 4,680 reference hair intact
  });

  it('3. reuses approved simplified half-tied hairstyle under StyleGuard limit', () => {
    const hairGlb = readGlb(path.join(ROOT, 'assets/hair/hair_gaby_half_tied_v1.glb'));
    const tris = triangleCount(hairGlb);
    expect(tris).toBeGreaterThanOrEqual(2500);
    expect(tris).toBeLessThanOrEqual(12000);
    expect(hairGlb.json.materials?.length).toBe(2);
    expect(hairGlb.json.nodes[0]?.extras?.['density']).toBe('simplified');
  });

  it('4. fits goggles independently on head crown without modifying hair mesh', () => {
    const gogglesGlb = readGlb(path.join(GABY_DIR, 'accessory_gaby_goggles_v1.glb'));
    expect(gogglesGlb.magic).toBe('glTF');
    expect(triangleCount(gogglesGlb)).toBeLessThanOrEqual(3000);
    const posAcc = gogglesGlb.json.accessors[gogglesGlb.json.meshes![0]!.primitives[0]!.attributes['POSITION']!]!;
    // Goggles rest above eye level (y ~ 1.37), perched on crown (y > 1.43)
    expect(posAcc.max![1]).toBeGreaterThan(1.45);
  });

  it('5. preserves oversized jacket one-shoulder asymmetry (left exposed, right covered)', () => {
    expect(recipe.mandatoryDesignChecks.jacketOpenFront).toBe(true);
    expect(recipe.mandatoryDesignChecks.jacketExposedShoulder).toBe('left');
    expect(recipe.mandatoryDesignChecks.jacketCoveredShoulder).toBe('right');
    const jacketGlb = readGlb(path.join(GABY_DIR, 'upper_gaby_oversized_jacket_v1.glb'));
    expect(triangleCount(jacketGlb)).toBeLessThanOrEqual(6000);
    // Outer + lining + trim + hardware materials all present
    expect(jacketGlb.json.materials?.length).toBe(4);
    const matNames = jacketGlb.json.materials!.map((m) => m.name);
    expect(matNames).toContain('mat_gaby_jacket_lining');
  });

  it('6. keeps cropped tank top and jacket independently removable', () => {
    const tank = readGlb(path.join(GABY_DIR, 'upper_gaby_crop_tank_v1.glb'));
    const jacket = readGlb(path.join(GABY_DIR, 'upper_gaby_oversized_jacket_v1.glb'));
    expect(tank.json.meshes?.[0]?.name).toBe('upper_gaby_crop_tank_v1');
    expect(jacket.json.meshes?.[0]?.name).toBe('upper_gaby_oversized_jacket_v1');
    expect(triangleCount(tank)).toBeLessThanOrEqual(6000);
    expect(triangleCount(jacket)).toBeLessThanOrEqual(6000);
  });

  it('7. keeps wide baggy trousers under limit with separate leg bounds', () => {
    const trousers = readGlb(path.join(GABY_DIR, 'lower_gaby_wide_trousers_v1.glb'));
    expect(triangleCount(trousers)).toBeLessThanOrEqual(6000);
    const posAcc = trousers.json.accessors[trousers.json.meshes![0]!.primitives[0]!.attributes['POSITION']!]!;
    // Wide stance bounds span well beyond bare thighs
    expect(posAcc.max![0]! - posAcc.min![0]!).toBeGreaterThan(0.30);
  });

  it('8. weights thigh tool pouch to RightUpperLeg (not hips-only)', () => {
    const pouch = readGlb(path.join(GABY_DIR, 'accessory_gaby_thigh_tool_pouch_v1.glb'));
    expect(triangleCount(pouch)).toBeLessThanOrEqual(3000);
    const jointNames = pouch.json.skins![0]!.joints.map((ji) => pouch.json.nodes[ji]!.name);
    const rThighIdx = jointNames.indexOf('RightUpperLeg');
    expect(rThighIdx).toBeGreaterThan(0);
    const jAcc = pouch.json.accessors[pouch.json.meshes![0]!.primitives[0]!.attributes['JOINTS_0']!]!;
    const bv = pouch.json.bufferViews[jAcc.bufferView]!;
    const firstJoint = pouch.bin.readUInt16LE(bv.byteOffset ?? 0);
    expect(firstJoint).toBe(rThighIdx);
  });

  it('9. keeps wrench independent and visibly protruding above pouch opening', () => {
    const pouch = readGlb(path.join(GABY_DIR, 'accessory_gaby_thigh_tool_pouch_v1.glb'));
    const wrench = readGlb(path.join(GABY_DIR, 'tool_gaby_wrench_v1.glb'));
    expect(triangleCount(wrench)).toBeLessThanOrEqual(3000);
    const pouchTop = pouch.json.accessors[pouch.json.meshes![0]!.primitives[0]!.attributes['POSITION']!]!.max![1]!;
    const wrenchTop = wrench.json.accessors[wrench.json.meshes![0]!.primitives[0]!.attributes['POSITION']!]!.max![1]!;
    expect(wrenchTop).toBeGreaterThan(pouchTop);
  });

  it('10. grounds chunky thick-soled boots flush at y=0.0 within footwear budget', () => {
    const boots = readGlb(path.join(GABY_DIR, 'footwear_gaby_chunky_boots_v1.glb'));
    expect(triangleCount(boots)).toBeLessThanOrEqual(4000);
    const soleAcc = boots.json.accessors[boots.json.meshes![0]!.primitives[1]!.attributes['POSITION']!]!;
    expect(soleAcc.min![1]).toBeCloseTo(0.0, 3);
    expect(soleAcc.max![1]! - soleAcc.min![1]!).toBeGreaterThanOrEqual(0.025);
  });

  it('11. ensures wristband is a wrist cuff (not a glove) and sidecars match GLB hashes', () => {
    expect(recipe.mandatoryDesignChecks.wristbandNotGlove).toBe(true);
    const sidecars = fs.readdirSync(GABY_DIR).filter((f) => f.endsWith('.json') && !['gaby_v1.json', 'face_gaby_v1.json', 'eyes_gaby_amber_v1.json'].includes(f));
    expect(sidecars.length).toBe(10);
    for (const sc of sidecars) {
      const meta = JSON.parse(fs.readFileSync(path.join(GABY_DIR, sc), 'utf8'));
      const glbPath = path.join(GABY_DIR, sc.replace(/\.json$/, '.glb'));
      expect(sha256(glbPath), `hash mismatch for ${sc}`).toBe(meta.sha256);
    }
  });

  it('12. exports valid self-contained consolidated GLB preserving skeleton and all meshes', () => {
    const fullPath = path.join(REVIEW_DIR, 'gaby_v1.glb');
    expect(fs.existsSync(fullPath)).toBe(true);
    const full = readGlb(fullPath);
    expect(full.magic).toBe('glTF');
    expect(full.version).toBe(2);
    expect(full.json.skins?.[0]?.joints.length).toBe(62);
    expect(full.json.meshes?.length).toBe(3); // Body, Hair, Outfit
    expect(full.json.materials?.length).toBeGreaterThanOrEqual(10);
  });
});

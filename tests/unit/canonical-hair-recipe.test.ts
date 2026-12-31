import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as T from 'three';
import {
  CANONICAL_HAIR_RECIPE_V1,
  extractCanonicalLockTemplates,
  reconstructFromCanonicalRecipe,
} from '../../packages/hair-design/src/index.js';

function loadMeshGeometryFromGlb(glbPath: string, targetNodeName?: string): T.BufferGeometry {
  const buf = fs.readFileSync(glbPath);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.slice(20, 20 + jsonLen).toString('utf8'));
  const binStart = 20 + jsonLen + 8;

  const compSize: Record<number, number> = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 };
  const typeLen: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

  const readAcc = (idx: number) => {
    const acc = gltf.accessors[idx];
    const bv = gltf.bufferViews[acc.bufferView];
    const offset = binStart + (bv.byteOffset || 0) + (acc.byteOffset || 0);
    const tl = typeLen[acc.type]!;
    const cs = compSize[acc.componentType]!;
    const stride = bv.byteStride || tl * cs;
    const out = new Float32Array(acc.count * tl);
    for (let i = 0; i < acc.count; i++) {
      for (let k = 0; k < tl; k++) {
        const bo = offset + i * stride + k * cs;
        out[i * tl + k] = acc.componentType === 5126
          ? buf.readFloatLE(bo)
          : acc.componentType === 5125
            ? buf.readUInt32LE(bo)
            : acc.componentType === 5123
              ? buf.readUInt16LE(bo)
              : buf.readUInt8(bo);
      }
    }
    return { data: out, tl, count: acc.count };
  };

  const nodeIdx = targetNodeName
    ? gltf.nodes.findIndex((n: { name?: string }) => n.name === targetNodeName)
    : gltf.nodes.findIndex((n: { mesh?: number }) => n.mesh !== undefined);
  const prim = gltf.meshes[gltf.nodes[nodeIdx].mesh].primitives[0];

  const geo = new T.BufferGeometry();
  const attrMap: Record<string, string> = {
    POSITION: 'position',
    NORMAL: 'normal',
    TEXCOORD_0: 'uv',
    COLOR_0: 'color',
    _HAIRFLEX: '_hairflex',
    _HAIRLAYER: '_hairlayer',
    _HAIRREGION: '_hairregion',
    _HAIRGLINT: '_hairglint',
  };
  for (const [k, name] of Object.entries(attrMap)) {
    if (prim.attributes[k] === undefined) continue;
    const a = readAcc(prim.attributes[k]);
    geo.setAttribute(name, new T.Float32BufferAttribute(a.data, a.tl));
  }
  if (prim.indices !== undefined) {
    const ix = readAcc(prim.indices);
    geo.setIndex(new T.BufferAttribute(Uint32Array.from(ix.data), 1));
  }
  return geo;
}

describe('Canonical Hair Recipe V1', () => {
  it('encodes exact decoded canonical source metrics without Alex V1', () => {
    expect(CANONICAL_HAIR_RECIPE_V1.sources.structure).toContain('male_base_v2.glb');
    expect(CANONICAL_HAIR_RECIPE_V1.sources.artistic).toContain('hair_iris_v1.glb');
    expect(CANONICAL_HAIR_RECIPE_V1.attributes.layer).toEqual({ 0: 'scalp', 1: 'primary', 2: 'secondary' });
    expect(CANONICAL_HAIR_RECIPE_V1.attributes.region).toEqual({ 0: 'scalp', 1: 'front', 2: 'side', 3: 'back', 4: 'accent' });
    expect(CANONICAL_HAIR_RECIPE_V1.attributes.flexExponent).toBeCloseTo(2.15, 2);
    expect(CANONICAL_HAIR_RECIPE_V1.distributions.alexV2.vertices).toBe(2892);
    expect(CANONICAL_HAIR_RECIPE_V1.distributions.irisV1.vertices).toBe(32990);
  });

  it('round-trips Alex V2 original hair with zero error and emits all canonical streams', () => {
    const orig = loadMeshGeometryFromGlb('review/alex-v2/creator-dev/male_base_v2.glb', 'AlexBody_Hair');
    const templates = extractCanonicalLockTemplates(orig, { headCenter: new T.Vector3(0, 0.12, -0.01) });
    expect(templates.length).toBeGreaterThanOrEqual(80);

    const regen = reconstructFromCanonicalRecipe(templates);
    expect(regen.getAttribute('position').count).toBe(orig.getAttribute('position').count);
    expect(regen.getIndex()!.count).toBe(orig.getIndex()!.count);
    expect(regen.getAttribute('_hairflex')).toBeDefined();
    expect(regen.getAttribute('_hairlayer')).toBeDefined();
    expect(regen.getAttribute('_hairregion')).toBeDefined();
    expect(regen.getAttribute('_hairglint')).toBeDefined();

    // Neutral reconstruction preserves exact bounding box to sub-micron accuracy
    orig.computeBoundingBox();
    regen.computeBoundingBox();
    expect(regen.boundingBox!.min.distanceTo(orig.boundingBox!.min)).toBeLessThan(1e-5);
    expect(regen.boundingBox!.max.distanceTo(orig.boundingBox!.max)).toBeLessThan(1e-5);
  });

  it('round-trips Anya Iris Violet Wolfcut preserving exact topology and artistic streams', () => {
    const orig = loadMeshGeometryFromGlb('submissions/anya-v2/hair_iris_v1.glb');
    const templates = extractCanonicalLockTemplates(orig, { headCenter: new T.Vector3(0, 1.38, -0.01) });
    // Indexed-topology segmentation preserves all 103 independent Iris strands (vs 70 when position-welded).
    expect(templates.length).toBe(103);

    const regen = reconstructFromCanonicalRecipe(templates);
    expect(regen.getAttribute('position').count).toBe(32990);
    expect(regen.getIndex()!.count / 3).toBe(65568);
    expect(regen.getAttribute('_hairglint')).toBeDefined();
    expect(regen.getAttribute('color')).toBeDefined();

    orig.computeBoundingBox();
    regen.computeBoundingBox();
    expect(regen.boundingBox!.min.distanceTo(orig.boundingBox!.min)).toBeLessThan(1e-5);
    expect(regen.boundingBox!.max.distanceTo(orig.boundingBox!.max)).toBeLessThan(1e-5);
  });

  it('supports non-destructive geometry-preserving deformation on Alex V2 & Iris', () => {
    const orig = loadMeshGeometryFromGlb('review/alex-v2/creator-dev/male_base_v2.glb', 'AlexBody_Hair');
    const templates = extractCanonicalLockTemplates(orig, { headCenter: new T.Vector3(0, 0.12, -0.01) });

    const neutral = reconstructFromCanonicalRecipe(templates);
    const customized = reconstructFromCanonicalRecipe(templates, {
      length: 1.45,
      width: 1.15,
      thickness: 0.85,
      gravity: 0.55,
      curvature: 0.25,
      rootColor: '#1f162a',
      baseColor: '#483444',
      tipColor: '#75665d',
      gradientStrength: 0.8,
      glintIntensity: 1.2,
    });

    neutral.computeBoundingBox();
    customized.computeBoundingBox();
    const nSpanY = neutral.boundingBox!.max.y - neutral.boundingBox!.min.y;
    const cSpanY = customized.boundingBox!.max.y - customized.boundingBox!.min.y;
    expect(cSpanY).toBeGreaterThan(nSpanY * 1.1);

    // Every vertex stays finite
    const arr = customized.getAttribute('position').array as Float32Array;
    for (let i = 0; i < arr.length; i++) expect(Number.isFinite(arr[i])).toBe(true);
  });

  it('transports normals analytically under bend, twist, and non-uniform scaling (Phase 2A)', () => {
    const orig = loadMeshGeometryFromGlb('review/alex-v2/creator-dev/male_base_v2.glb', 'AlexBody_Hair');
    const templates = extractCanonicalLockTemplates(orig, { headCenter: new T.Vector3(0, 0.12, -0.01) });

    // 1. Identity preserves exact authored normals
    const id = reconstructFromCanonicalRecipe(templates);
    const idN = id.getAttribute('normal').array as Float32Array;
    const lock0 = templates[0]!;
    for (let i = 0; i < 12; i++) {
      expect(idN[i]).toBeCloseTo(lock0.normals[i]!, 5);
    }

    // 2. Strong bend, large twist, and non-uniform width/thickness scaling rotate normals & keep unit length
    const deformed = reconstructFromCanonicalRecipe(templates, {
      length: 1.35,
      width: 0.55,
      thickness: 1.45,
      curvature: 0.85,
      gravity: 0.6,
      twist: Math.PI,
    });
    const defN = deformed.getAttribute('normal').array as Float32Array;
    let changedCount = 0;
    const vCount = deformed.getAttribute('normal').count;
    for (let i = 0; i < vCount; i++) {
      const nx = defN[i * 3]!, ny = defN[i * 3 + 1]!, nz = defN[i * 3 + 2]!;
      expect(Number.isFinite(nx) && Number.isFinite(ny) && Number.isFinite(nz)).toBe(true);
      const len = Math.hypot(nx, ny, nz);
      expect(len).toBeCloseTo(1, 3);
      if (Math.hypot(nx - idN[i * 3]!, ny - idN[i * 3 + 1]!, nz - idN[i * 3 + 2]!) > 0.05) {
        changedCount++;
      }
    }
    expect(changedCount).toBeGreaterThan(vCount * 0.4);
  });
});

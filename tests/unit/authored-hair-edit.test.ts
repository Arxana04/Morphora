import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as T from 'three';
import { AssetLoader } from '@character-studio/asset-loader';
import { AssetRegistry } from '@character-studio/asset-registry';
import { ModularCharacterAssembler } from '@character-studio/character-assembler';
import { applyAuthoredHairEdit, restoreAuthoredHair } from '@character-studio/hair-design';
import {
  createDefaultCharacterConfig,
  defaultUpperClothing,
  isNeutralAuthoredHairEdit,
  neutralAuthoredHairEdit,
} from '@character-studio/shared-types';
import { withAlexPreview } from '../../apps/creator/src/runtime/runtimeBridge';
import manifest from '../../assets/registry.json';

function makeAuthoredLockMesh(): T.Mesh {
  const geo = new T.CylinderGeometry(0.008, 0.014, 0.16, 8, 8);
  geo.translate(0, 0.04, -0.09); // Hanging behind skull center [0, 0.09, 0]
  return new T.Mesh(geo, new T.MeshStandardMaterial({ color: '#2b2438' }));
}

describe('non-destructive authored hair customization', () => {
  it('detects neutral edits accurately', () => {
    expect(isNeutralAuthoredHairEdit(undefined)).toBe(true);
    expect(isNeutralAuthoredHairEdit(neutralAuthoredHairEdit)).toBe(true);
    expect(isNeutralAuthoredHairEdit({ ...neutralAuthoredHairEdit, backLength: 0.4 })).toBe(false);
    expect(isNeutralAuthoredHairEdit({ ...neutralAuthoredHairEdit, tintColor: '#ff0000' })).toBe(false);
  });

  it('preserves exact original geometry and material at neutral settings and on restore', () => {
    const mesh = makeAuthoredLockMesh();
    const origPos = new Float32Array(mesh.geometry.attributes.position!.array as Float32Array);
    const origNorm = new Float32Array(mesh.geometry.attributes.normal!.array as Float32Array);
    const origColor = (mesh.material as T.MeshStandardMaterial).color.getHex();

    applyAuthoredHairEdit(mesh, neutralAuthoredHairEdit);
    expect(Array.from(mesh.geometry.attributes.position!.array)).toEqual(Array.from(origPos));
    expect(Array.from(mesh.geometry.attributes.normal!.array)).toEqual(Array.from(origNorm));

    // Apply dramatic non-destructive edit
    applyAuthoredHairEdit(mesh, {
      ...neutralAuthoredHairEdit,
      backLength: 1.2,
      volume: 0.6,
      thickness: 1.4,
      stiffness: 0.2,
      gravity: 0.9,
      tintColor: '#7b4b8a',
    });
    expect(Array.from(mesh.geometry.attributes.position!.array)).not.toEqual(Array.from(origPos));
    expect((mesh.material as T.MeshStandardMaterial).color.getHex()).not.toBe(origColor);

    // Restore original byte-for-byte
    expect(restoreAuthoredHair(mesh)).toBe(true);
    expect(Array.from(mesh.geometry.attributes.position!.array)).toEqual(Array.from(origPos));
    expect(Array.from(mesh.geometry.attributes.normal!.array)).toEqual(Array.from(origNorm));
    expect((mesh.material as T.MeshStandardMaterial).color.getHex()).toBe(origColor);
  });

  it('bends extended hair more downward when soft & heavy than when stiff', () => {
    const soft = makeAuthoredLockMesh();
    const stiff = makeAuthoredLockMesh();
    applyAuthoredHairEdit(soft, { ...neutralAuthoredHairEdit, backLength: 1.4, stiffness: 0.1, gravity: 0.95 });
    applyAuthoredHairEdit(stiff, { ...neutralAuthoredHairEdit, backLength: 1.4, stiffness: 0.95, gravity: 0.2 });

    const minYSoft = soft.geometry.boundingBox!.min.y;
    const minYStiff = stiff.geometry.boundingBox!.min.y;
    expect(minYSoft).toBeLessThan(minYStiff);
  });

  it('keeps root pinned near original position while extending tips', () => {
    const mesh = makeAuthoredLockMesh();
    const pos = mesh.geometry.attributes.position!;
    let rootIdx = 0, bestDist = Infinity;
    const center = new T.Vector3(0, 0.09, 0);
    for (let i = 0; i < pos.count; i++) {
      const d = new T.Vector3().fromBufferAttribute(pos, i).distanceToSquared(center);
      if (d < bestDist) { bestDist = d; rootIdx = i; }
    }
    const rootBefore = new T.Vector3().fromBufferAttribute(pos, rootIdx);
    applyAuthoredHairEdit(mesh, { ...neutralAuthoredHairEdit, backLength: 1.2, gravity: 0.85, stiffness: 0.2 });
    const rootAfter = new T.Vector3().fromBufferAttribute(pos, rootIdx);
    expect(rootAfter.distanceTo(rootBefore)).toBeLessThan(1e-4);
  });

  it('persists live edits on real Alex V2 hair across HairAnimation.rebind() and restores exactly', async () => {
    const registry = withAlexPreview(new AssetRegistry(manifest));
    const loader = new AssetLoader({
      fetchImpl: async (input) => new Response(new Uint8Array(readFileSync(String(input)
        .replace('/assets/alex-preview/', 'review/alex-v2/creator-dev/')
        .replace('creator-dev/upper-r1/', 'upper-r1/models/')
        .replace(/^\//, '')))),
    });
    const config = createDefaultCharacterConfig('male', 'male_lean');
    config.body.assetId = 'body_male_alex_v2';
    config.body.assetVersion = '2.0.0';
    config.slots.upperClothing = defaultUpperClothing(config.body.assetId);

    const assembler = new ModularCharacterAssembler(registry, loader);
    const instance = await assembler.loadCharacter(config);
    const hair = instance.object3D.getObjectByName('AlexBody_Hair') as T.Mesh;
    expect(hair).toBeDefined();

    const origPos = new Float32Array(hair.geometry.attributes.position!.array as Float32Array);
    const origNorm = new Float32Array(hair.geometry.attributes.normal!.array as Float32Array);

    // Apply live length + volume + gravity edit through assembler (triggers HairAnimation.rebind())
    assembler.setAuthoredHairEdit({
      ...neutralAuthoredHairEdit,
      backLength: 1.0,
      sideLength: 0.6,
      volume: 0.4,
      gravity: 0.85,
      stiffness: 0.25,
    });
    const afterPos = new Float32Array(hair.geometry.attributes.position!.array as Float32Array);
    expect(Array.from(afterPos)).not.toEqual(Array.from(origPos));

    // Animation update runs cleanly on the edited geometry
    for (let i = 0; i < 10; i++) instance.hair.update(1 / 60, 2);
    expect(Array.from(hair.geometry.attributes.position!.array).every(Number.isFinite)).toBe(true);

    // Restore original byte-for-byte through assembler
    assembler.setAuthoredHairEdit(null);
    expect(Array.from(hair.geometry.attributes.position!.array)).toEqual(Array.from(origPos));
    expect(Array.from(hair.geometry.attributes.normal!.array)).toEqual(Array.from(origNorm));

    assembler.dispose();
  });
});

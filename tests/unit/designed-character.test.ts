// Generated hair, face and clothes on one character. Each is tested alone elsewhere.
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import type * as T from 'three';
import { AssetLoader } from '@character-studio/asset-loader';
import { AssetRegistry } from '@character-studio/asset-registry';
import { ModularCharacterAssembler } from '@character-studio/character-assembler';
import { createDefaultCharacterConfig, hairPreset, neutralFace } from '@character-studio/shared-types';
import { withAlexPreview } from '../../apps/creator/src/runtime/runtimeBridge';
import manifest from '../../assets/registry.json';

const loader = new AssetLoader({
  fetchImpl: async (input) => new Response(new Uint8Array(readFileSync(String(input)
    .replace('/assets/alex-preview/', 'review/alex-v2/creator-dev/').replace('creator-dev/upper-r1/', 'upper-r1/models/').replace(/^\//, '')))),
});

/** The skin that is really drawn. */
const drawn = (mesh: T.SkinnedMesh) => Float32Array.from(mesh.geometry.getAttribute('position').array);
const farthest = (a: Float32Array, b: Float32Array) => a.reduce((most, v, i) => Math.max(most, Math.abs(v - b[i]!)), 0);

it('shapes the face, hair and clothes of one character together', async () => {
  const c = createDefaultCharacterConfig('male', 'male_lean');
  Object.assign(c.body, { assetId: 'body_male_alex_v2', assetVersion: '2.0.0' });
  c.appearance.hairDesign = hairPreset('tousled');
  c.appearance.outfitDesign = {
    version: 1,
    top: { kind: 'jacket', color: '#191824', accentColor: '#353156', collar: 'cowl', collarHeight: 1, sleeve: 1, length: 0.35, fit: 0.5, closure: 'side' },
    bottom: { kind: 'trousers', color: '#1A1825', length: 0.3, fit: 0.5, flare: 0.2 },
  };
  const assembler = new ModularCharacterAssembler(withAlexPreview(new AssetRegistry(manifest)), loader);
  const { object3D } = await assembler.loadCharacter(c);
  const find = (name: string) => object3D.getObjectByName(name) as T.SkinnedMesh;
  const body = find('AlexBody'), hair = () => Array.from(find('DesignedHair').geometry.getAttribute('position').array);
  const before = drawn(body), rest = hair();

  // Clothes hide part of the skin, which is then drawn from a copy. The copy has to follow.
  assembler.setFaceDesign({ ...neutralFace(), chinLength: 1, cheekWidth: 1 }, { refit: false });
  expect(farthest(before, drawn(body))).toBeGreaterThan(0.004);
  expect(hair()).toEqual(rest);
  assembler.refitHair();
  expect(hair()).not.toEqual(rest);

  // The widest neck once left the shoulder line of a jacket without a point.
  assembler.setFaceDesign({ ...neutralFace(), neckWidth: 1 });
  const cloth: number[] = [];
  object3D.traverse((node) => {
    const mesh = node as T.SkinnedMesh;
    if (mesh.isSkinnedMesh && mesh !== body) for (const v of mesh.geometry.getAttribute('position').array) cloth.push(v);
  });
  expect(cloth.length).toBeGreaterThan(1000);
  expect(cloth.every(Number.isFinite)).toBe(true);
  // Clothes tailored again after an edit are the clothes a fresh load would make.
  const again = new ModularCharacterAssembler(withAlexPreview(new AssetRegistry(manifest)), loader);
  const loaded = await again.loadCharacter({ ...structuredClone(c), appearance: { ...structuredClone(c.appearance), faceDesign: { ...neutralFace(), neckWidth: 1 } } });
  const fresh = loaded.object3D.getObjectByName('DesignedTop') as T.SkinnedMesh, edited = find('DesignedTop');
  expect(edited.geometry.getAttribute('position').count).toBe(fresh.geometry.getAttribute('position').count);
  expect(farthest(drawn(fresh), drawn(edited))).toBeLessThan(1e-6);

  assembler.setFaceDesign(undefined);
  expect(farthest(before, drawn(body))).toBe(0);
}, 60_000);

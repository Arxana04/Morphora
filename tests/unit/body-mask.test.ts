import { it, expect } from 'vitest';
import {
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Float32BufferAttribute,
} from 'three';
import { BodyVisibility } from '../../packages/character-assembler/src/visibility';

it('unions covered faces, restores layers and preserves the shared animated source', () => {
  const original = new PlaneGeometry(1, 1);
  original.setAttribute(
    'skinWeight',
    new Float32BufferAttribute(new Float32Array(16), 4),
  );
  original.morphAttributes.position = [original.attributes.position!.clone()];
  const skin = new Mesh(original, new MeshBasicMaterial());
  skin.material.name = 'mat_body_skin';
  const visibility = new BodyVisibility();
  const mask = {
    asset: 'shirt',
    version: '1.0.0',
    preset: 'male_lean',
    assetHash: 'a'.repeat(64),
    bodyHash: 'b'.repeat(64),
    counts: [2],
    faces: [[0]],
  };
  visibility.apply(skin, 'inner', mask);
  expect(skin.geometry.index!.count).toBe(3);
  expect(skin.geometry.attributes.skinWeight!.array).toEqual(
    original.attributes.skinWeight!.array,
  );
  expect(skin.geometry.morphAttributes.position![0]!.array).toEqual(
    original.attributes.position!.array,
  );
  expect(original.index!.count).toBe(6);
  visibility.apply(skin, 'outer', { ...mask, faces: [[1]] });
  expect(skin.geometry.index!.count).toBe(0);
  visibility.remove('inner');
  expect(skin.geometry.index!.count).toBe(3);
  visibility.remove('outer');
  expect(skin.geometry).toBe(original);
  expect(() =>
    visibility.apply(skin, 'shirt', { ...mask, faces: [[2]] }),
  ).toThrow();
  visibility.apply(skin, 'shirt', mask);
  visibility.clear();
  expect(skin.geometry).toBe(original);
});

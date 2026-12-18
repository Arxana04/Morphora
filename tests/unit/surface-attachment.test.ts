import { expect, it } from 'vitest';
import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { attachSurface, surfaceDelta } from '@character-studio/cloth-engine';

it('interpolates a sculpt at the garment contact and restores without drift', () => {
  const rest = new Float32Array([0,0,0, 1,0,0, 0,1,0]);
  const body = new BufferGeometry().setIndex([2,0,1])
    .setAttribute('position', new Float32BufferAttribute(rest,3));
  const cloth = new BufferGeometry().setAttribute('position',
    new Float32BufferAttribute([.25,.5,.01],3));
  const link = attachSurface(body,cloth);
  const live = rest.slice();
  live[5] = .08;
  live[8] = .04;
  const delta = new Vector3();
  expect(surfaceDelta(link,0,rest,live,delta).z).toBeCloseTo(.04,6);
  expect(surfaceDelta(link,0,rest,rest,delta).length()).toBe(0);
  expect(Array.from(body.index!.array)).toEqual([2,0,1]);
  expect(cloth.getAttribute('position').getZ(0)).toBeCloseTo(.01);
});

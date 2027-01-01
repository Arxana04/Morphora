import { it, expect } from 'vitest';
import {
  Bone,
  Float32BufferAttribute,
  Group,
  PlaneGeometry,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  Vector3,
} from 'three';
import { posedClothing, checkClearance } from '../../apps/creator/src/aniguard/clearance';

it('corrects moving skin without accumulating displacement or modifying source indices', () => {
  const root = new Group();
  const skin = new Bone(),
    cloth = new Bone();
  skin.name = 'skin';
  cloth.name = 'cloth';
  root.add(skin, cloth);
  const rig = new Skeleton([skin, cloth]);
  function make(slot: string, bone: number, z: number) {
    const g = new PlaneGeometry(1, 1, 2, 2).translate(0, 0, z);
    g.setAttribute('skinIndex', new Uint16BufferAttribute(Array(9).fill([bone, 0, 0, 0]).flat(), 4));
    g.setAttribute('skinWeight', new Float32BufferAttribute(Array(9).fill([1, 0, 0, 0]).flat(), 4));
    const m = new SkinnedMesh(g);
    root.add(m);
    m.bind(rig);
    m.userData.morphoraSlot = slot;
    return m;
  }
  const body = make('body', 0, 0),
    coat = make('upperClothing', 1, 0.008);
  const source = coat.geometry,
    base = body.geometry;
  const indices = base.index!.array.slice();
  const fit = posedClothing(root);
  skin.position.z = 0.025;
  expect(fit.update()[0]!.beforeMm).toBeCloseTo(17);
  expect(checkClearance(fit.measure(), ['upperClothing'])).toEqual([]);
  expect(coat.getVertexPosition(4, new Vector3()).z).toBeGreaterThan(0.025);
  expect(body.geometry.drawRange.count).toBe(0);
  coat.visible = false;
  fit.update();
  expect(body.geometry).toBe(base);
  coat.visible = true;
  skin.position.z = 0;
  fit.update();
  expect(coat.getVertexPosition(4, new Vector3()).z).toBeCloseTo(0.008);
  fit.dispose();
  expect(coat.geometry).toBe(source);
  expect(body.geometry).toBe(base);
  expect(base.index!.array).toEqual(indices);
});

it('applies the bones of a garment once when it moves together with the skin', () => {
  const root = new Group();
  const bone = new Bone();
  bone.name = 'chest';
  root.add(bone);
  const rig = new Skeleton([bone]);
  for (const [slot, z] of [['body', 0], ['upperClothing', 0.008]] as const) {
    const g = new PlaneGeometry(1, 1, 2, 2).translate(0, 0, z);
    g.setAttribute('skinIndex', new Uint16BufferAttribute(new Array(36).fill(0), 4));
    g.setAttribute('skinWeight', new Float32BufferAttribute(Array(9).fill([1, 0, 0, 0]).flat(), 4));
    const m = new SkinnedMesh(g);
    root.add(m);
    m.bind(rig);
    m.userData.morphoraSlot = slot;
  }
  const fit = posedClothing(root);
  bone.position.z = 0.1;
  expect(fit.update()[0]).toMatchObject({ samples: 9, corrected: 0, beforeMm: 0, penetrations: 0 });
  fit.dispose();
});

it('AniGuard rejects missing, degenerate and penetrating samples', () => {
  const row = {
    slot: 'upperClothing',
    samples: 8,
    corrected: 3,
    beforeMm: 12,
    residualMm: 0,
    penetrations: 0,
    singular: 0,
  };
  expect(checkClearance([], ['lowerClothing'])).toHaveLength(1);
  for (const fields of [
    { samples: 0 },
    { residualMm: NaN },
    { singular: 1 },
    { penetrations: 1 },
    { residualMm: 1.2 },
  ]) {
    expect(checkClearance([{ ...row, ...fields }], [row.slot])).toHaveLength(1);
  }
});

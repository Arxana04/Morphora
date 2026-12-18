import { Bone, Group, Skeleton, SkinnedMesh } from 'three';
import { expect, it } from 'vitest';
import { upperFitDrivers } from '../../apps/creator/src/runtime/upperFit';

it('drives only the moving side and resets pose corrections without changing body morphs', () => {
  const root = new Group();
  const shirt = new SkinnedMesh();
  const bones = ['LeftUpperArm', 'RightUpperArm', 'LeftLowerArm', 'RightUpperLeg'].map((name) => {
    const bone = new Bone();
    bone.name = name;
    return bone;
  });
  shirt.skeleton = new Skeleton(bones);
  shirt.morphTargetDictionary = {
    bodyMass: 0, armholeLeft: 1, armholeRight: 2, sleeveFoldLeft: 3, hipBreakRight: 4,
  };
  shirt.morphTargetInfluences = [0.6, 0, 0, 0, 0];
  root.add(shirt, new SkinnedMesh());
  const update = upperFitDrivers(root);
  bones[0]!.rotation.z = 2.2;
  bones[2]!.rotation.x = -1.9;
  bones[3]!.rotation.x = -1.2;
  update();
  expect(shirt.morphTargetInfluences).toEqual([0.6, 1, 0, 1, 1]);
  for (const bone of bones) bone.rotation.set(0, 0, 0);
  update();
  expect(shirt.morphTargetInfluences).toEqual([0.6, 0, 0, 0, 0]);
});

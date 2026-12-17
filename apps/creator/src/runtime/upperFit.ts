import { MathUtils, type SkinnedMesh, type Object3D } from 'three';

// The targets are optional so legacy assets and unrelated characters stay untouched.
export function upperFitDrivers(root: Object3D) {
  const updates: (() => void)[] = [];
  root.traverse((object) => {
    const garment = object as SkinnedMesh;
    const dictionary = garment.morphTargetDictionary;
    const values = garment.morphTargetInfluences;
    if (!garment.isSkinnedMesh || !dictionary || !values || garment.name.startsWith('AcademyShirt')) return;
    for (const side of ['Left', 'Right']) {
      for (const [target, joint, start, end] of [
        ['sleeveFold', 'LowerArm', 0.4, 1.85],
        ['armhole', 'UpperArm', 0.65, 2.1],
        ['hipBreak', 'UpperLeg', 0.25, 1.14],
      ] as const) {
        const index = dictionary[target + side];
        const bone = garment.skeleton.bones.find((b) => b.name === side + joint);
        if (index === undefined || !bone) continue;
        updates.push(() => {
          const q = bone.quaternion;
          const angle =
            joint === 'UpperLeg'
              ? Math.max(0, -2 * Math.atan2(q.x, q.w))
              : joint === 'UpperArm'
                ? Math.abs(bone.rotation.z)
                : 2 * Math.acos(Math.min(1, Math.abs(q.w)));
          values[index] = MathUtils.smoothstep(angle, start, end);
        });
      }
    }
  });
  return () => {
    for (const update of updates) update();
  };
}

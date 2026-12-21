import { Vector3, MathUtils, type SkinnedMesh, type Object3D } from 'three';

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

// Shared by assembled and imported skins. These are authored corrective
// channels, separate from the cloth engine's fitting service.
const poseUpdates = new WeakMap<SkinnedMesh, () => void>();

// Offline animation sampling has no renderer to trigger onBeforeRender.
export function applyPoseCorrectives(mesh: SkinnedMesh) {
  poseUpdates.get(mesh)?.();
}

export function elbowWeights(radians: number) {
  const bend = MathUtils.radToDeg(radians);
  const high = MathUtils.clamp((bend - 90) / 30, 0, 1);
  return [Math.min(1, (bend / 90) ** 2) * (1 - high), high] as const;
}

export function bindPoseCorrectives(root: Object3D) {
  root.traverse((o) => {
    const mesh = o as SkinnedMesh;
    if (!mesh.isSkinnedMesh || !mesh.morphTargetInfluences) return;
    const weights = mesh.morphTargetInfluences;
    const updates: (() => void)[] = [];
    for (const side of ['Left', 'Right']) {
      const find = (joint: string) => mesh.skeleton.bones.find((b) => b.name === side + joint);
      const elbow = find('LowerArm');
      const mid = mesh.morphTargetDictionary?.['elbow' + side + '90'];
      const deep = mesh.morphTargetDictionary?.['elbow' + side + '120'];
      if (elbow && mid !== undefined && deep !== undefined) {
        const rest = elbow.quaternion.clone();
        updates.push(() => {
          [weights[mid], weights[deep]] = elbowWeights(elbow.quaternion.angleTo(rest));
        });
      }
      const knee = find('LowerLeg'),
        bend = mesh.morphTargetDictionary?.['bend' + side];
      if (knee && bend !== undefined) {
        const rest = knee.quaternion.clone();
        updates.push(() => {
          weights[bend] = MathUtils.smoothstep(knee.quaternion.angleTo(rest), 0.15, 1.65);
        });
      }
      const arm = find('UpperArm'),
        shoulder = find('Shoulder'),
        raise = mesh.morphTargetDictionary?.['raise' + side];
      if (arm && shoulder && raise !== undefined) {
        const axis = new Vector3();
        updates.push(() => {
          axis.set(0, -1, 0).applyQuaternion(arm.quaternion).applyQuaternion(shoulder.quaternion);
          weights[raise] = MathUtils.smoothstep(axis.y, -0.56, 0.65);
        });
      }
    }
    if (updates.length) {
      const updatePose = () => {
        for (const update of updates) update();
      };
      mesh.onBeforeRender = updatePose;
      poseUpdates.set(mesh, updatePose);
    }
  });
}

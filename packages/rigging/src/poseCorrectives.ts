import { MathUtils, Vector3, type Object3D, type SkinnedMesh } from 'three';

// Angles are humerus swing relative to the clavicle, in radians. The shoulder
// track is authored separately. Swing is independent of twist and torso lean.
export const lateralSamples = [
  ['abduct', 1.125],
  ['reach', 1.6875],
  ['raise', 2.25],
  ['high', 2.53],
  ['overhead', 2.78],
] as const;

export function bindPoseCorrectives(root: Object3D) {
  const jobs: (() => void)[] = [];
  root.traverse((object) => {
    const mesh = object as SkinnedMesh;
    const targets = mesh.morphTargetDictionary;
    const weights = mesh.morphTargetInfluences;
    if (!mesh.isSkinnedMesh || !targets || !weights || !mesh.skeleton) return;
    const bones = new Map(mesh.skeleton.bones.map((b) => [b.name, b]));
    for (const side of ['Left', 'Right']) {
      const arm = bones.get(side + 'UpperArm');
      const shoulder = bones.get(side + 'Shoulder');
      const elbow = bones.get(side + 'LowerArm');
      const leg = bones.get(side + 'UpperLeg');
      const swing = new Vector3();
      const samples = lateralSamples.map(([key, angle]) => ({ index: targets[key + side], angle }));
      const adaptive = samples.every(({ index }) => index !== undefined);
      const coordinated = [...lateralSamples, ['peak', 3] as const].map(([key, angle]) => ({
        index: targets['girdle' + key.charAt(0).toUpperCase() + key.slice(1) + side],
        angle,
      }));
      const hasGirdle = coordinated.every(({ index }) => index !== undefined);
      function blend(bank: { index: number | undefined; angle: number }[], angle: number, gain: number) {
        for (let k = 0; k < bank.length; k++) {
          const { index, angle: peak } = bank[k]!;
          const low = bank[k - 1]?.angle ?? 0,
            high = bank[k + 1]?.angle ?? Math.PI;
          const weight = angle <= peak ? (angle - low) / (peak - low) : (high - angle) / (high - peak);
          weights![index!] = MathUtils.clamp(weight, 0, 1) * gain;
        }
      }
      const hole = targets['armhole' + side];
      const fold = targets['sleeveFold' + side];
      const hand = bones.get(side + 'Hand');
      const direct = ['forward', 'elbow', 'wrist', 'extend'].map((k) => targets[k + side]);
      const hip = targets['hipBreak' + side];
      if (
        !adaptive &&
        direct.every((i) => i === undefined) &&
        hole === undefined &&
        fold === undefined &&
        hip === undefined
      )
        continue;
      const sign = side === 'Left' ? 1 : -1;
      jobs.push(() => {
        if (arm) {
          swing.set(0, -1, 0).applyQuaternion(arm.quaternion);
          const angle = Math.acos(MathUtils.clamp(-swing.y, -1, 1));
          const lateral = Math.max(0, (sign * swing.x) / Math.max(0.001, Math.hypot(swing.x, swing.z))) ** 2;
          const support=targets['swingSupport'+side];
          if(support!==undefined) weights[support]=MathUtils.smoothstep(Math.hypot(arm.quaternion.x,arm.quaternion.y),.12,.46);
          if (adaptive) {
            const shrug = shoulder && hasGirdle ? Math.max(0, sign * shoulder.rotation.z) : 0;
            const total = Math.min(angle + shrug, 3);
            const share = Math.min(1, shrug / Math.max(0.015, 0.53 * MathUtils.smoothstep(total, 0.45, 2.9)));
            blend(samples, angle, lateral * (1 - share));
            if (hasGirdle) blend(coordinated, total, lateral * share);
          }
          if (hole !== undefined)
            weights[hole] = MathUtils.smoothstep(adaptive ? angle : Math.abs(arm.rotation.z), 0.65, 2.1);
        }
        for (let k = 0; k < direct.length; k++) {
          const index = direct[k],
            bone = k === 0 ? arm : k === 1 ? elbow : hand;
          if (index === undefined || !bone) continue;
          swing.set(0, -1, 0).applyQuaternion(bone.quaternion);
          const angle = Math.acos(MathUtils.clamp(-swing.y, -1, 1));
          const axis = Math.max(
            0,
            (k === 3 ? -swing.z : swing.z) / Math.max(0.001, Math.hypot(swing.x, swing.z)),
          );
          weights[index] =
            axis * axis * MathUtils.smoothstep(angle, 0.05, k === 0 ? 1.57 : k === 1 ? 2.25 : 1.05);
        }
        if (fold !== undefined && elbow) {
          swing.set(0, -1, 0).applyQuaternion(elbow.quaternion);
          weights[fold] = MathUtils.smoothstep(Math.acos(MathUtils.clamp(-swing.y, -1, 1)), 0.4, 1.85);
        }
        if (hip !== undefined && leg) {
          swing.set(0, -1, 0).applyQuaternion(leg.quaternion);
          weights[hip] = MathUtils.smoothstep(Math.atan2(swing.z, -swing.y), 0.25, 1.14);
        }
      });
    }
  });
  return () => {
    for (const update of jobs) update();
  };
}

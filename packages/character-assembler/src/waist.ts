import { MathUtils, Vector3, type SkinnedMesh } from 'three';

// A hard pelvis/spine boundary reverses the order of front panel rows in
// flexion. Blend in bind space so scrubbing, cloth baking and GLB playback
// all see the same continuous panel, independent of the current pose.
export function blendWaist(mesh: SkinnedMesh) {
  const { bones, boneInverses } = mesh.skeleton;
  const hips = bones.findIndex(b => b.name === 'Hips');
  const spine = bones.findIndex(b => b.name === 'Spine');
  if (hips < 0 || spine < 0) return;
  const origin = (i: number) => new Vector3().setFromMatrixPosition(boneInverses[i]!.clone().invert());
  const pelvis = origin(hips);
  const axis = origin(spine).sub(pelvis);
  const span = axis.lengthSq();
  if (span < 1e-10) return;
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
  if (!position || !skinIndex || !skinWeight) return;
  const point = new Vector3();
  let copy: ReturnType<typeof mesh.geometry.clone> | undefined;
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i).applyMatrix4(mesh.bindMatrix).sub(pelvis);
    const height = point.dot(axis) / span;
    if (height <= 0 || height >= 2) continue;
    const other: [number, number][] = [];
    let total = 0, prior = 0;
    for (let k = 0; k < 4; k++) {
      const joint = skinIndex.getComponent(i, k);
      const w = skinWeight.getComponent(i, k);
      if (joint === hips || joint === spine) {
        total += w;
        if (joint === spine) prior += w;
      } else if (w > 0) other.push([joint, w]);
    }
    // Preserve leg, chest and accessory influences, including their slots
    // when there is no room for another joint.
    if (total < 0.6 || other.length > 2) continue;
    const upper = total * MathUtils.smoothstep(height, 0, 1.85);
    if (Math.abs(upper - prior) < 1e-5) continue;
    copy ??= mesh.geometry.clone();
    const influences = [[hips, total - upper], [spine, upper], ...other] as [number, number][];
    influences.sort((a, b) => b[1] - a[1]);
    for (let k = 0; k < 4; k++) {
      copy.attributes.skinIndex!.setComponent(i, k, influences[k]?.[0] ?? 0);
      copy.attributes.skinWeight!.setComponent(i, k, influences[k]?.[1] ?? 0);
    }
  }
  return copy;
}

import { Ray, Vector3, type SkinnedMesh } from 'three';
import type { PoseRig } from './anatomyGuard.js';

const surfaces = new WeakMap<SkinnedMesh, { index: SkinnedMesh['geometry']['index']; faces: number[] }>();
// Do not let the approaching hand, hair or a hidden collision shell become
// its own contact target. Test only triangles attached to the thorax.
function chestFaces(mesh: SkinnedMesh) {
  const geo = mesh.geometry,
    index = geo.index;
  const cached = surfaces.get(mesh);
  if (cached && index === cached.index) return cached.faces;
  const { skinIndex, skinWeight } = geo.attributes;
  if (!index || !skinIndex || !skinWeight) return [];
  const torso = mesh.skeleton.bones.map((b) => /^(Chest|UpperChest|Spine)$/.test(b.name));
  const faces: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i);
    let weight = 0;
    for (let k = 0; k < 4; k++)
      if (torso[skinIndex.getComponent(a, k)]) weight += skinWeight.getComponent(a, k);
    if (weight > 0.62) faces.push(a, index.getX(i + 1), index.getX(i + 2));
  }
  surfaces.set(mesh, { index, faces });
  return faces;
}
export function chestTarget(rig: PoseRig) {
  const neck = rig.pivot('neck'),
    sternum = rig.pivot('chest');
  const span = neck.distanceTo(sternum);
  const basis = rig.root.getWorldQuaternion(rig.root.quaternion.clone());
  const forward = new Vector3(0, 0, 1).applyQuaternion(basis);
  const start = sternum.lerp(neck, 0.14).add(new Vector3(-span * 0.39, 0, 0).applyQuaternion(basis));
  const ray = new Ray(start.clone().addScaledVector(forward, span * 2), forward.clone().negate());
  const hit = new Vector3(),
    a = new Vector3(),
    b = new Vector3(),
    c = new Vector3();
  let depth = 0;
  for (const root of rig.root.parent?.children ?? [rig.root]) {
    const include = root === rig.root || root.userData.morphoraSlot === 'upperClothing';
    root.traverseVisible((node) => {
      const mesh = node as SkinnedMesh;
      if (!mesh.isSkinnedMesh || (!include && mesh.userData.morphoraSlot !== 'designed-top')) return;
      const faces = chestFaces(mesh);
      const at = (i: number, v: Vector3) => mesh.getVertexPosition(faces[i]!, v).applyMatrix4(mesh.matrixWorld);
      for (let k = 0; k < faces.length; k += 3) {
        if (ray.intersectTriangle(at(k, a), at(k + 1, b), at(k + 2, c), false, hit))
          depth = Math.max(depth, hit.sub(start).dot(forward));
      }
    });
  }
  // Wrist centre rides above the contact surface by the palm half thickness.
  return start.addScaledVector(forward, depth > 0 ? depth + 0.095 * span : 0.61 * span);
}

import type { Group, SkinnedMesh } from 'three';

// The fitted trousers transferred most of the upper thigh to the pelvis
// below the hip crease. Blend toward the actual joint, including the wrap
// and pouch. Operate only on the decoded preview, never the pinned GLB.
export function fitNarutoTrousers(root: Group) {
  for (const name of ['Naruto_trousers', 'Naruto_wraps', 'Naruto_pouch']) {
    const mesh = root.getObjectByName(name) as SkinnedMesh | undefined;
    if (!mesh?.isSkinnedMesh) continue;
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
    if (!position || !skinIndex || !skinWeight) continue;
    const joint = (id: string) => mesh.skeleton.bones.findIndex(b => b.name === id);
    const hips = joint('Hips'), left = joint('LeftUpperLeg'), right = joint('RightUpperLeg');
    if (Math.min(hips,left,right) < 0) continue;
    for (let i=0;i<position.count;i++) {
      const y = position.getY(i);
      if (y < .55 || y > .85) continue;
      const x = position.getX(i);
      const t = Math.max(0, Math.min(1, (y - .66) / .19));
      const trouser = name === 'Naruto_trousers';
      const leg = (1 - t*t*(3-2*t)) * (trouser ? Math.min(1, Math.abs(x)/.035) : 1);
      skinIndex.setXYZW(i, trouser && x>0 ? left : right, hips, 0, 0);
      skinWeight.setXYZW(i, leg, 1-leg, 0, 0);
    }
    skinIndex.needsUpdate = skinWeight.needsUpdate = true;
  }
}

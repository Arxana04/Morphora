import * as T from 'three';
import type { FaceDesign } from '@character-studio/shared-types';

/** Lowest point of each ear in bind space. The ears are the widest part of the head. */
function lobe(body: T.SkinnedMesh, head: T.Vector3, side: 1 | -1): T.Vector3 | null {
  const position = body.geometry.getAttribute('position'), p = new T.Vector3(), near: T.Vector3[] = [];
  let wide = 0;
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i).applyMatrix4(body.bindMatrix);
    if (p.y < head.y || p.y > head.y + 0.2 || p.x * side <= 0) continue;
    near.push(p.clone());
    wide = Math.max(wide, p.x * side);
  }
  const ear = near.filter((q) => q.x * side > wide - 0.014);
  return ear.length ? ear.reduce((low, q) => (q.y < low.y ? q : low)) : null;
}

/** Drops or studs on the ears, carried by the head. */
export class Earrings {
  readonly object = new T.Group();
  private readonly geometry = new T.LatheGeometry([[0, -0.021], [0.0024, -0.0195], [0.0031, -0.0165], [0.0022, -0.008], [0.0011, -0.001], [0, 0]].map(([x, y]) => new T.Vector2(x, y)), 12);
  private readonly ball = new T.SphereGeometry(0.0042, 14, 10);
  private readonly material = new T.MeshStandardMaterial({ name: 'mat_earring', roughness: 0.3, metalness: 0.7 });

  constructor() {
    this.object.name = 'DesignedEarrings';
  }

  /** `bind` is the head joint's rest matrix. Call again after the head changed shape. */
  apply(design: NonNullable<FaceDesign['earrings']>, body: T.SkinnedMesh, bone: T.Object3D, bind: T.Matrix4) {
    this.object.clear();
    this.material.color.set(design.color);
    const head = new T.Vector3().setFromMatrixPosition(bind);
    for (const side of [1, -1] as const) {
      if (design.side !== 'both' && design.side !== (side > 0 ? 'left' : 'right')) continue;
      const at = lobe(body, head, side);
      if (!at) continue;
      const count = design.count ?? 1;
      for (let k = 0; k < count; k++) {
        if (design.hidden?.includes(k)) continue;
        const drop = new T.Mesh(design.style === 'stud' ? this.ball : this.geometry, this.material);
        drop.name = `DesignedEarring_${side > 0 ? 'L' : 'R'}${k}`;
        drop.castShadow = true;
        drop.position.set(at.x + side * 0.0015, at.y + (design.style === 'stud' ? 0.005 : 0.003), at.z + (k - (count - 1) / 2) * 0.0075);
        if (count > 1 && design.style !== 'stud') {
          // Fan the row along the rising outer edge of the lobe.
          const offset = k - (count - 1) / 2;
          drop.position.x += side * (offset * .0045 + .0015);
          drop.position.y += offset * .002;
          drop.position.z = at.z + .004 - offset * .006;
          drop.scale.set(.52, 1.18, .52);
        }
        this.object.add(drop);
      }
    }
    bind.clone().invert().decompose(this.object.position, this.object.quaternion, this.object.scale);
    bone.add(this.object);
  }

  dispose() {
    this.object.removeFromParent();
    this.geometry.dispose();
    this.ball.dispose();
    this.material.dispose();
  }
}

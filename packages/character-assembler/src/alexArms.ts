import {
  MathUtils,
  Float32BufferAttribute,
  Vector3,
  type BufferGeometry,
  type Object3D,
  type SkinnedMesh,
} from 'three';

// Longitudinal contour corrections in the posed upper-arm frame. Stations
// are distances from the hinge in forearm lengths. Each pair is (up,
// forward) in mm on Alex's 261 mm forearm, anterior then posterior.
// Keep the inner fold shallow and spread the turn around the olecranon.
const contours = [
  [0.30, [0,0,0,0], [0,0,0,0]],
  [0.176, [10,9,10,2], [15,12,7,1]],
  [0.076, [14,13,14,0], [20,17,3,1]],
  [0.028, [15,14,13,-1], [21,18,2,2]],
  [-0.007, [14,14,8,-1], [21,18,1,3]],
  [-0.045, [12,13,5,-2], [22,18,-1,3]],
  [-0.100, [10,12,4,-3], [21,16,-3,4]],
  [-0.192, [5,8,4,-1], [14,11,-2,2]],
  [-0.30, [0,0,0,0], [0,0,0,0]],
] as const;

// Alex V2's outer elbow switches from humerus to forearm across only a
// few rings. Spread that load in bind space, before masks and morphs.
export function fitAlexArms(root: Object3D, owned: BufferGeometry[] = []) {
  root.traverse((node) => {
    const mesh = node as SkinnedMesh;
    if (!mesh.isSkinnedMesh || mesh.name !== 'AlexBody') return;
    const geometry = mesh.geometry.clone();
    owned.push(geometry);
    const { position, skinIndex, skinWeight } = geometry.attributes;
    if (!position || !skinIndex || !skinWeight) return;
    const p = new Vector3();
    const affected = new Set<number>();
    for (const side of ['Left', 'Right']) {
      const joint = (name: string) =>
        mesh.skeleton.bones.findIndex((b) => b.name === side + name);
      const upper = joint('UpperArm'),
        lower = joint('LowerArm'),
        wrist = joint('Hand');
      if (Math.min(upper, lower, wrist) < 0) continue;
      const local = mesh.skeleton.boneInverses[lower]!;
      const toMesh = local.clone().multiply(mesh.bindMatrix).invert();
      const shapes = [90, 120].map((angle) => {
        const delta = new Float32BufferAttribute(
          new Float32Array(position.count * 3),
          3,
        );
        delta.name = 'elbow' + side + angle;
        return { angle, delta };
      });
      const length = mesh.skeleton.bones[wrist]!.position.length();
      for (let i = 0; i < position.count; i++) {
        let arm = 0;
        for (let j = 0; j < 4; j++) {
          const bone = skinIndex.getComponent(i, j);
          if (bone === upper || bone === lower)
            arm += skinWeight.getComponent(i, j);
        }
        if (arm < 0.8) continue;
        p.fromBufferAttribute(position, i)
          .applyMatrix4(mesh.bindMatrix)
          .applyMatrix4(local);
        if (Math.abs(p.y) > length * 0.36) continue;
        // The neutral mesh already has a deep flexion crease. Restore the
        // front contour before skinning so bending does not double that fold.
        // Preserve the bony tip, wrist, UVs and relative morph offsets.
        const t = p.y / length;
        const envelope = 1 - MathUtils.smoothstep(Math.abs(t), 0.02, 0.3);
        if (envelope > 0) {
          const front = MathUtils.smoothstep(p.z / length, -0.15, 0.085);
          const corrected = p.clone();
          corrected.z += length * envelope * (0.012 + 0.032 * front);
          corrected.applyMatrix4(toMesh);
          position.setXYZ(i, corrected.x, corrected.y, corrected.z);
          affected.add(i);
        }
        // Spread compression across the restored inner elbow as it folds.
        const span =
          length *
          MathUtils.lerp(
            0.33,
            0.34,
            MathUtils.smoothstep(p.z / length, -0.14, 0.1),
          );
        const flex = MathUtils.smoothstep(-p.y, -span, span);
        const blend =
          1 - MathUtils.smoothstep(Math.abs(p.y) / length, 0.2, 0.36);
        const other: [number, number][] = [];
        let original = 0;
        for (let j = 0; j < 4; j++) {
          const bone = skinIndex.getComponent(i, j),
            weight = skinWeight.getComponent(i, j);
          if (bone === lower) original += weight;
          else if (bone !== upper && weight > 0) other.push([bone, weight]);
        }
        if (other.length > 2) continue;
        const forearm = MathUtils.lerp(original, arm * flex, blend);
        skinIndex.setXYZW(
          i,
          upper,
          lower,
          other[0]?.[0] ?? 0,
          other[1]?.[0] ?? 0,
        );
        skinWeight.setXYZW(
          i,
          arm - forearm,
          forearm,
          other[0]?.[1] ?? 0,
          other[1]?.[1] ?? 0,
        );
        if (Math.abs(t) >= 0.3 || arm < 0.97) continue;
        const neutral = new Vector3()
          .fromBufferAttribute(position, i)
          .applyMatrix4(mesh.bindMatrix)
          .applyMatrix4(local);
        const k = contours.findIndex(([station]) => station <= t);
        const from = contours[k-1]!, to = contours[k]!;
        const u = (from[0]-t)/(from[0]-to[0]);
        // Linear skinning flattens the cross section along the bisector
        // of the bend. Restore the elbow tip and the inner fold separately,
        // then invert the local two-bone blend to get pre-skin deltas.
        for (const { angle, delta } of shapes) {
          const half = MathUtils.degToRad(angle / 2);
          const c = Math.cos(half),
            s = Math.sin(half);
          const twist = (1 - 2 * forearm) * s;
          const det = c * c + twist * twist;
          const front = MathUtils.smoothstep(neutral.z / length, -0.12, 0.105);
          const fade = 1 - MathUtils.smoothstep(Math.abs(t), 0, 0.3);
          const depth = (1 - c) * fade * (neutral.z + length * 0.027 * front);
          const along =
            neutral.y * fade * front * (angle === 120 ? 0.52 : 0.14);
          const corrected = neutral.clone();
          corrected.y += (c * along + twist * depth) / det;
          corrected.z += (c * depth - twist * along) / det;
          const key = angle === 90 ? 1 : 2;
          // Apply 35% of the sculpted contour on top of the analytical volume correction.
          const offset = (j: number) => 0.35 * MathUtils.lerp(from[key][j]!,to[key][j]!,u);
          const mix = MathUtils.clamp((neutral.z / length + .15)/.284,0,1);
          const dy = MathUtils.lerp(offset(2),offset(0),mix)*length/261;
          const dz = MathUtils.lerp(offset(3),offset(1),mix)*length/261;
          const a = 1 - 2*forearm*s*s, b = 2*forearm*c*s;
          corrected.y += (a*dy-b*dz)/det;
          corrected.z += (b*dy+a*dz)/det;
          corrected
            .applyMatrix4(toMesh)
            .sub(p.copy(neutral).applyMatrix4(toMesh));
          delta.setXYZ(i, corrected.x, corrected.y, corrected.z);
        }
      }
      if (
        geometry.morphTargetsRelative &&
        geometry.morphAttributes.position &&
        mesh.morphTargetDictionary &&
        mesh.morphTargetInfluences
      ) {
        for (const { delta } of shapes) {
          mesh.morphTargetDictionary[delta.name] =
            geometry.morphAttributes.position.length;
          geometry.morphAttributes.position.push(delta);
          mesh.morphTargetInfluences.push(0);
        }
      }
    }
    // Retain authored normals on the face and all unrelated surfaces.
    const normal = geometry.getAttribute('normal');
    if (normal && affected.size) {
      const authored = normal.clone();
      geometry.computeVertexNormals();
      for (const i of affected)
        authored.setXYZ(i, normal.getX(i), normal.getY(i), normal.getZ(i));
      geometry.setAttribute('normal', authored);
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
    }
    fitFingerWeights(mesh, geometry);
    mesh.geometry = geometry;
  });
}

// Redistribute only phalanx influences in the evaluated skin. Preserve
// webbing, palm weights, seam duplicates and the authored bind skeleton.
function fitFingerWeights(mesh: SkinnedMesh, geometry: BufferGeometry) {
  const { position, skinIndex, skinWeight } = geometry.attributes;
  if (!position || !skinIndex || !skinWeight) return;
  const { bones, boneInverses } = mesh.skeleton;
  const chains = new Map<number, number[]>();
  for (const side of ['L', 'R']) {
    for (const digit of ['Thumb', 'Index', 'Middle', 'Ring', 'Little']) {
      const ids = [0, 1, 2].map((i) =>
        bones.findIndex((b) => b.name === side + digit + i),
      );
      if (ids.every((i) => i >= 0)) for (const id of ids) chains.set(id, ids);
    }
  }
  const p = new Vector3();
  for (let i = 0; i < position.count; i++) {
    const chain = chains.get(skinIndex.getX(i));
    if (!chain) continue;
    let isolated = true;
    for (let j = 1; j < 4; j++) {
      if (
        skinWeight.getComponent(i, j) > 0 &&
        !chain.includes(skinIndex.getComponent(i, j))
      )
        isolated = false;
    }
    if (!isolated) continue;
    p.fromBufferAttribute(position, i)
      .applyMatrix4(mesh.bindMatrix)
      .applyMatrix4(boneInverses[chain[0]!]!);
    const first = bones[chain[1]!]!.position.length();
    const second = bones[chain[2]!]!.position.length();
    const span = Math.min(first, second) * 0.5;
    const middle = MathUtils.smoothstep(-p.y, first - span, first + span);
    const end = MathUtils.smoothstep(
      -p.y,
      first + second - span,
      first + second + span,
    );
    skinIndex.setXYZW(i, chain[0]!, chain[1]!, chain[2]!, 0);
    skinWeight.setXYZW(i, 1 - middle, middle - end, end, 0);
  }
}

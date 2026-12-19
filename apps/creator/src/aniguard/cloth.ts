import {
  AnimationMixer,
  AnimationClip,
  LoopOnce,
  Vector3,
  Matrix3,
  Matrix4,
  SkinnedMesh,
  Object3D,
  NumberKeyframeTrack,
  BufferAttribute,
} from 'three';
import { upperFitDrivers, applyPoseCorrectives } from '@character-studio/character-assembler';

type Capsule = { start: Vector3; axis: Vector3; radius: number };
const delta = new Vector3();
export function projectContact(p: Vector3, { start, axis, radius }: Capsule) {
  delta.subVectors(p, start);
  const t = Math.max(0, Math.min(1, delta.dot(axis) / (axis.lengthSq() || 1)));
  delta.addScaledVector(axis, -t);
  const d = delta.length();
  if (d >= radius) return;
  if (!d) delta.set(0, 0, 1).cross(axis).normalize();
  if (!delta.lengthSq()) delta.set(1, 0, 0);
  p.addScaledVector(delta, (radius - d) / (d || 1));
}

// Estimated inside surfaces, scaled to the posed rig in world space.
function proxies(root: Object3D) {
  const locate = (name: string) =>
    new Vector3().setFromMatrixPosition(root.getObjectByName(name)!.matrixWorld);
  const scale = locate('LeftUpperLeg').distanceTo(locate('LeftLowerLeg')) / 0.418;
  const segment = (a: string, b: string, r: number) => {
    const start = locate(a);
    return { start, axis: locate(b).sub(start), radius: r * scale };
  };
  return [
    segment('Hips', 'Chest', 0.103),
    ...['Left', 'Right'].flatMap((s) => [
      segment(s + 'UpperLeg', s + 'LowerLeg', 0.068),
      segment(s + 'LowerLeg', s + 'Foot', 0.042),
      segment(s + 'UpperArm', s + 'LowerArm', 0.04),
      segment(s + 'LowerArm', s + 'Hand', 0.031),
    ]),
  ];
}

function garment(mesh: SkinnedMesh) {
  const geo = mesh.geometry;
  const count = geo.attributes.position!.count;
  const target = Array.from({ length: count }, () => new Vector3());
  const particles = target.map((p) => p.clone()),
    last = target.map((p) => p.clone());
  const index = geo.index;
  const edges: number[] = [];
  for (let i = 0; i < (index?.count ?? count); i += 3)
    for (let j = 0; j < 3; j++) {
      const a = i + j,
        b = i + ((j + 1) % 3);
      edges.push(index ? index.getX(a) : a, index ? index.getX(b) : b);
    }
  const weights = mesh.morphTargetInfluences ?? [];
  const original = weights.slice();
  const rows: number[][] = [],
    offsets: BufferAttribute[] = [];
  const blend = new Matrix4(),
    inverse = new Matrix3(),
    direction = new Vector3();
  const joints = geo.attributes.skinIndex!,
    influence = geo.attributes.skinWeight!;
  function sample(dt: number, caps: Capsule[]) {
    applyPoseCorrectives(mesh);
    rows.push(weights.slice());
    for (let i = 0; i < count; i++) {
      const goal = mesh.getVertexPosition(i, target[i]!).applyMatrix4(mesh.matrixWorld);
      const p = particles[i]!,
        old = last[i]!;
      if (!dt) {
        p.copy(goal);
        old.copy(goal);
        continue;
      }
      direction.subVectors(p, old);
      old.copy(p);
      p.addScaledVector(direction, 0.78);
      p.y -= 9.81 * dt * dt;
      p.lerp(goal, 0.84);
    }
    // Tethered position-based dynamics. Preserve the authored pose's edge lengths.
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < edges.length; i += 2) {
        const a = edges[i]!,
          b = edges[i + 1]!;
        direction.subVectors(particles[b]!, particles[a]!);
        const length = direction.length();
        if (length < 1e-7) continue;
        direction.multiplyScalar((0.22 * (length - target[a]!.distanceTo(target[b]!))) / length);
        particles[a]!.add(direction);
        particles[b]!.sub(direction);
      }
      particles.forEach((p, i) => {
        for (const cap of caps) projectContact(p, cap);
        direction.subVectors(p, target[i]!).clampLength(0, 0.024);
        p.copy(target[i]!).add(direction);
      });
    }
    // Invert the linear part of the same weighted skin transform used by the GPU.
    const matrices = mesh.skeleton.bones.map((bone, i) =>
      new Matrix4().multiplyMatrices(bone.matrixWorld, mesh.skeleton.boneInverses[i]!),
    );
    const data = new Float32Array(count * 3);
    particles.forEach((p, i) => {
      blend.elements.fill(0);
      for (let k = 0; k < 4; k++) {
        const w = influence.getComponent(i, k);
        if (!w) continue;
        const m = matrices[joints.getComponent(i, k)]!.elements;
        for (let j = 0; j < 16; j++) blend.elements[j]! += w * m[j]!;
      }
      inverse
        .setFromMatrix4(
          blend
            .multiply(mesh.bindMatrix)
            .premultiply(mesh.bindMatrixInverse)
            .premultiply(mesh.matrixWorld),
        )
        .invert();
      direction
        .subVectors(p, target[i]!)
        .applyMatrix3(inverse)
        .clampLength(0, 0.04)
        .toArray(data, 3 * i);
    });
    offsets.push(new BufferAttribute(data, 3));
  }
  function install(times: number[], clip: AnimationClip) {
    const copy = geo.clone(),
      dict = mesh.morphTargetDictionary,
      prior = mesh.morphTargetInfluences;
    const attrs = copy.morphAttributes;
    if (!copy.morphTargetsRelative && original.length)
      throw Error('Unsupported absolute garment morphs');
    copy.morphTargetsRelative = true;
    attrs.position ??= [];
    mesh.morphTargetDictionary = { ...dict };
    mesh.morphTargetInfluences = weights;
    offsets.forEach((attr, i) => {
      attr.name = 'AniGuardFrame' + i;
      mesh.morphTargetDictionary![attr.name] = weights.length;
      weights.push(0);
      attrs.position!.push(attr);
      if (attrs.normal?.length) attrs.normal.push(new BufferAttribute(new Float32Array(count * 3), 3));
    });
    mesh.geometry = copy;
    const values = rows.flatMap((row, i) => row.concat(times.map((_, j) => Number(i === j))));
    clip.tracks.push(new NumberKeyframeTrack(mesh.name + '.morphTargetInfluences', times, values));
    return () => {
      mesh.geometry = geo;
      mesh.morphTargetDictionary = dict;
      mesh.morphTargetInfluences = prior;
      weights.length = original.length;
      copy.dispose();
    };
  }
  return { sample, install, restore: () => original.forEach((v, i) => (weights[i] = v)) };
}

export function bakeCloth(root: Object3D, clip: AnimationClip) {
  const groups: ReturnType<typeof garment>[] = [];
  root.traverseVisible((node) => {
    if (!(node instanceof SkinnedMesh)) return;
    for (let p: Object3D | null = node; p; p = p.parent) {
      if (['upperClothing', 'lowerClothing'].includes(p.userData.morphoraSlot)) {
        if (!node.name || root.getObjectByName(node.name) !== node)
          throw Error('Garment needs a unique name');
        groups.push(garment(node));
        break;
      }
    }
  });
  const mixer = new AnimationMixer(root),
    fit = upperFitDrivers(root);
  const action = mixer.clipAction(clip).setLoop(LoopOnce, 1).play();
  action.clampWhenFinished = true;
  const n = Math.min(48, Math.ceil(clip.duration * 24));
  const times = Array.from({ length: n + 1 }, (_, i) => (i * clip.duration) / n);
  try {
    times.forEach((time, i) => {
      mixer.setTime(time);
      fit();
      root.updateMatrixWorld(true);
      const caps = proxies(root);
      for (const g of groups) g.sample(i ? Math.min(1 / 24, clip.duration / n) : 0, caps);
    });
  } finally {
    mixer.stopAllAction();
    mixer.uncacheRoot(root);
    root.updateMatrixWorld(true);
    groups.forEach((g) => g.restore());
  }
  const undo: (() => void)[] = [];
  const dispose = () => undo.forEach((fn) => fn());
  try {
    for (const g of groups) undo.push(g.install(times, clip));
  } catch (e) {
    dispose();
    throw e;
  }
  return dispose;
}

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

function garment(mesh: SkinnedMesh, tether: number) {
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
  function sample(dt: number, caps: Capsule[], drag: Vector3) {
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
      p.addScaledVector(drag, dt * dt);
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
        direction.subVectors(p, target[i]!).clampLength(0, tether);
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
  function install(times: number[], clips: AnimationClip[]) {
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
      if (attrs.normal?.length)
        attrs.normal.push(new BufferAttribute(new Float32Array(count * 3), 3));
    });
    mesh.geometry = copy;
    // Every clip on a mesh shares one morph layout. Give each stance its
    // own slice and repeat the first sample at its loop boundary.
    const width = times.length;
    clips.forEach((clip, index) => {
      const values = times.flatMap((_, i) => {
        const frame = index * width + (clip.userData.idle && i === width - 1 ? 0 : i);
        return rows[frame]!.concat(offsets.map((_, j) => Number(frame === j)));
      });
      const keys = times.map((t) => (t * clip.duration) / clips[0]!.duration);
      clip.tracks.push(new NumberKeyframeTrack(mesh.name + '.morphTargetInfluences', keys, values));
    });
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

export function bakeCloth(root: Object3D, clip: AnimationClip, siblings: AnimationClip[] = []) {
  const clips = [clip, ...siblings];
  const groups: ReturnType<typeof garment>[] = [];
  root.traverseVisible((node) => {
    if (!(node instanceof SkinnedMesh)) return;
    for (let p: Object3D | null = node; p; p = p.parent) {
      if (['upperClothing', 'lowerClothing'].includes(p.userData.morphoraSlot)) {
        if (!node.name || root.getObjectByName(node.name) !== node)
          throw Error('Garment needs a unique name');
        // The recovering thigh crosses the shorts well before the foot
        // lands. Allow the contact solver room to clear that raised knee.
        const recovery = clip.userData.sprint && p.userData.morphoraSlot === 'lowerClothing';
        groups.push(garment(node, recovery ? 0.034 : 0.024));
        break;
      }
    }
  });
  const sprint = clip.userData.sprint as { speed: number; loop: boolean } | undefined;
  const drag = new Vector3();
  let priorSpeed = 0;
  const mixer = new AnimationMixer(root),
    fit = upperFitDrivers(root);
  const n = clip.userData.idle ? 12 : Math.min(48, Math.ceil(clip.duration * 24));
  const times = Array.from({ length: n + 1 }, (_, i) => (i * clip.duration) / n);
  try {
    for (const motion of clips) {
      const action = mixer.clipAction(motion).setLoop(LoopOnce, 1).play();
      action.clampWhenFinished = true;
      times.forEach((time, i) => {
        mixer.setTime((time * motion.duration) / clip.duration);
        fit();
        root.updateMatrixWorld(true);
        const caps = proxies(root);
        if (sprint) {
          const u = i / n;
          const weight = sprint.loop ? 1 : clip.name.endsWith('_Start') ? u : 1 - u;
          const speed = weight * sprint.speed;
          const acceleration = i ? ((speed - priorSpeed) * n) / clip.duration : 0;
          drag
            .set(0, 0, -1)
            .transformDirection(root.matrixWorld)
            .multiplyScalar(0.38 * speed * speed + 0.25 * acceleration);
          priorSpeed = speed;
        }
        for (const g of groups) g.sample(i ? Math.min(1 / 24, clip.duration / n) : 0, caps, drag);
      });
      action.stop();
    }
  } finally {
    mixer.stopAllAction();
    mixer.uncacheRoot(root);
    root.updateMatrixWorld(true);
    groups.forEach((g) => g.restore());
  }
  const undo: (() => void)[] = [];
  const dispose = () => undo.forEach((fn) => fn());
  try {
    for (const g of groups) undo.push(g.install(times, clips));
  } catch (e) {
    dispose();
    throw e;
  }
  return dispose;
}

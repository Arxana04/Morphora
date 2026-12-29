import {
  AnimationClip,
  Euler,
  MathUtils,
  Object3D,
  Quaternion,
  QuaternionKeyframeTrack,
  Vector3,
  VectorKeyframeTrack,
} from 'three';
import { checkClip } from './motion';

export const idles = [
  'Shinobi_Idle_Relaxed',
  'Shinobi_Idle_Alert',
  'Shinobi_Idle_Combat',
  'Shinobi_Idle_Casual',
] as const;
export type IdleId = (typeof idles)[number];
export function isIdle(id: string): id is IdleId {
  return idles.some((x) => x === id);
}
export const idleLabel = (id: IdleId) => id.slice('Shinobi_Idle_'.length);
const sides = ['Left', 'Right'] as const;
const rad = MathUtils.degToRad;
const q = (pitch: number, yaw = 0, roll = 0) =>
  new Quaternion().setFromEuler(new Euler(rad(pitch), rad(yaw), rad(roll), 'YXZ'));
const down = new Vector3(0, -1, 0);

// Weight is a lateral pelvis target, not a measured ground reaction force.
// Width and stagger are offsets in fractions of the target's leg length.
const poses = {
  Shinobi_Idle_Relaxed: {
    duration: 10,
    cycles: 3,
    width: 0.083,
    stagger: 0.044,
    weight: 0.6,
    knee: 9,
    roll: 3.1,
    lean: 1.5,
    spread: 7,
    bend: 12,
  },
  Shinobi_Idle_Alert: {
    duration: 8,
    cycles: 3,
    width: 0.125,
    stagger: 0.062,
    weight: 0.55,
    knee: 13,
    roll: 0.6,
    lean: 5,
    spread: 13,
    bend: 20,
  },
  Shinobi_Idle_Combat: {
    duration: 5,
    cycles: 2,
    width: 0.221,
    stagger: 0.115,
    weight: 0.5,
    knee: 29,
    roll: 0,
    lean: 15,
    spread: 21,
    bend: 34,
  },
  Shinobi_Idle_Casual: {
    duration: 12,
    cycles: 3,
    width: 0.091,
    stagger: 0.067,
    weight: 0.75,
    knee: 9,
    roll: 8,
    lean: 3,
    spread: 7,
    bend: 12,
  },
};
type Pose = { hip: Vector3; rotations: Map<string, Quaternion> };
function bone(root: Object3D, name: string) {
  const b = root.getObjectByName(name);
  if (!b) throw Error('AniGuard: missing ' + name);
  return b;
}
function legs(root: Object3D) {
  const hips = bone(root, 'Hips');
  return sides.map((side, index) => {
    const upper = bone(root, side + 'UpperLeg'),
      lower = bone(root, side + 'LowerLeg'),
      foot = bone(root, side + 'Foot');
    if (upper.parent !== hips || lower.parent !== upper || foot.parent !== lower)
      throw Error('AniGuard: incompatible leg hierarchy');
    const thigh = lower.position.clone().multiply(upper.scale);
    const shin = foot.position.clone().multiply(lower.scale).multiply(upper.scale);
    const a = thigh.length(),
      b = shin.length();
    if (!(a > 0 && b > 0 && thigh.y < 0 && shin.y < 0))
      throw Error('AniGuard: incompatible leg bind');
    const u = upper.quaternion.clone(),
      l = u.clone().multiply(lower.quaternion);
    const origin = upper.position.clone();
    const ankle = origin
      .clone()
      .add(thigh.clone().applyQuaternion(u))
      .add(shin.clone().applyQuaternion(l));
    const footBind = l.clone().multiply(foot.quaternion);
    return { side, sign: index ? -1 : 1, a, b, origin, ankle, footBind, thigh, shin };
  });
}
type Leg = ReturnType<typeof legs>[number];
function endpoint(p: Pose, leg: Leg) {
  const get = (part: string) => p.rotations.get(part)!;
  const pelvis = get('Hips'),
    u = pelvis.clone().multiply(get(leg.side + 'UpperLeg'));
  const l = u.clone().multiply(get(leg.side + 'LowerLeg'));
  return {
    point: leg.origin
      .clone()
      .applyQuaternion(pelvis)
      .add(p.hip)
      .add(leg.thigh.clone().applyQuaternion(u))
      .add(leg.shin.clone().applyQuaternion(l)),
    rotation: l.multiply(get(leg.side + 'Foot')),
  };
}
function solveLeg(p: Pose, leg: Leg, target: Vector3, rotation: Quaternion) {
  const { origin, a, b, side, thigh, shin } = leg;
  const pelvis = p.rotations.get('Hips')!;
  const delta = target.clone().sub(p.hip).sub(origin.clone().applyQuaternion(pelvis));
  const knee = Math.acos(MathUtils.clamp((delta.lengthSq() - a * a - b * b) / (2 * a * b), -1, 1));
  const lift =
    -Math.atan2(delta.z, Math.hypot(delta.x, delta.y)) -
    Math.atan2(b * Math.sin(knee), a + b * Math.cos(knee));
  const u = new Quaternion().setFromEuler(new Euler(lift, 0, Math.atan2(delta.x, -delta.y), 'ZXY'));
  const l = u.clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), knee));
  u.multiply(new Quaternion().setFromUnitVectors(thigh.clone().normalize(), down));
  l.multiply(new Quaternion().setFromUnitVectors(shin.clone().normalize(), down));
  p.rotations.set(side + 'UpperLeg', pelvis.clone().invert().multiply(u));
  p.rotations.set(side + 'LowerLeg', u.invert().multiply(l));
  p.rotations.set(side + 'Foot', l.invert().multiply(rotation));
}
function clipFrom(root: Object3D, name: string, duration: number, sample: (t: number) => Pose) {
  const n = Math.ceil(duration * 24);
  const times = Array.from({ length: n + 1 }, (_, i) => (duration * i) / n);
  const frames = times.map((_, i) => sample(i / n));
  const clip = new AnimationClip(name, duration, [
    new VectorKeyframeTrack(
      'Hips.position',
      times,
      frames.flatMap((f) => f.hip.toArray()),
    ),
    ...Array.from(
      frames[0]!.rotations.keys(),
      (joint) =>
        new QuaternionKeyframeTrack(
          joint + '.quaternion',
          times,
          frames.flatMap((f) => f.rotations.get(joint)!.toArray()),
        ),
    ),
  ]);
  checkClip(clip, root);
  return clip;
}

// Pocket authoring is opt-in. The marker is the safe wrist position at
// the opening, in garment bind space. Never infer one from a mesh name.
function pocketTarget(root: Object3D, hips: Object3D) {
  let socket: Vector3 | undefined;
  root.traverseVisible((node) => {
    if (node.userData.idlePocketWrist !== 'LeftHand') return;
    for (let parent = node.parent; parent; parent = parent.parent) {
      if (parent.userData.morphoraSlot !== 'lowerClothing') continue;
      socket = hips.worldToLocal(node.getWorldPosition(new Vector3()));
      break;
    }
  });
  return socket;
}

// Two-link reach in pelvis space. Preserve the authored elbow pole and
// use the near-hip pose whenever the anchor is outside a comfortable reach.
function placeWrist(root: Object3D, pose: Pose, target: Vector3) {
  const upper = bone(root, 'LeftUpperArm'),
    lower = bone(root, 'LeftLowerArm'),
    wrist = bone(root, 'LeftHand');
  const chain: Object3D[] = [];
  for (let node = upper.parent; node && node.name !== 'Hips'; node = node.parent)
    chain.unshift(node);
  const frame = new Quaternion(),
    start = new Vector3(),
    scale = new Vector3(1, 1, 1);
  for (const node of chain) {
    start.add(node.position.clone().multiply(scale).applyQuaternion(frame));
    frame.multiply(pose.rotations.get(node.name) ?? node.quaternion);
    scale.multiply(node.scale);
  }
  start.add(upper.position.clone().multiply(scale).applyQuaternion(frame));
  const a = lower.position.clone().multiply(scale.multiply(upper.scale));
  const b = wrist.position.clone().multiply(scale.multiply(lower.scale));
  const axis = target.clone().sub(start),
    distance = axis.length(),
    reach = a.length() + b.length();
  if (distance < reach * 0.67 || distance > reach * 0.99 || target.x < reach * 0.23) return;
  axis.normalize();
  const along = (a.lengthSq() - b.lengthSq() + distance * distance) / (2 * distance);
  const arm = frame.clone().multiply(pose.rotations.get(upper.name)!);
  const forearm = arm.clone().multiply(pose.rotations.get(lower.name)!);
  const original = a.clone().applyQuaternion(arm).normalize();
  const pole = original.clone().projectOnPlane(axis);
  if (pole.lengthSq() < 1e-6) return;
  const elbow = axis
    .clone()
    .multiplyScalar(along)
    .addScaledVector(pole.normalize(), Math.sqrt(Math.max(0, a.lengthSq() - along * along)));
  const direction = axis.multiplyScalar(distance).sub(elbow).normalize();
  arm.premultiply(new Quaternion().setFromUnitVectors(original, elbow.normalize()));
  forearm.premultiply(
    new Quaternion().setFromUnitVectors(b.applyQuaternion(forearm).normalize(), direction),
  );
  pose.rotations.set(upper.name, frame.invert().multiply(arm));
  pose.rotations.set(lower.name, arm.invert().multiply(forearm));
}

function idleSampler(root: Object3D, id: IdleId) {
  const style = poses[id],
    hips = bone(root, 'Hips'),
    chains = legs(root);
  const casual = id === idles[3],
    combat = id === idles[2],
    alert = id === idles[1];
  const pocket = casual ? pocketTarget(root, hips) : undefined;
  const bind = new Map<string, Quaternion>();
  const length = chains[0]!.a + chains[0]!.b;
  const feet = chains.map((leg) => {
    const target = leg.ankle.clone().applyQuaternion(hips.quaternion).add(hips.position);
    target.x = hips.position.x + leg.origin.x + leg.sign * length * style.width;
    target.z = hips.position.z - leg.sign * length * style.stagger;
    return target;
  });
  // The clavicle and humerus are a chain. Solve their directions in
  // upper-chest space, preserving each bind frame's axial twist. Adding
  // Euler offsets to both bones double-counts authored arm abduction.
  const shoulders = sides.map((side) => {
    const shoulder = bone(root, side + 'Shoulder');
    const arm = bone(root, side + 'UpperArm');
    const elbow = bone(root, side + 'LowerArm');
    if (
      shoulder.parent !== bone(root, 'UpperChest') ||
      arm.parent !== shoulder ||
      elbow.parent !== arm
    )
      throw Error('AniGuard: incompatible shoulder hierarchy');
    const clavicle = arm.position
      .clone()
      .multiply(shoulder.scale)
      .applyQuaternion(shoulder.quaternion);
    const bindArm = shoulder.quaternion.clone().multiply(arm.quaternion);
    const humerus = elbow.position.clone().multiply(arm.scale).applyQuaternion(bindArm);
    if (!clavicle.lengthSq() || !humerus.lengthSq()) throw Error('AniGuard: degenerate shoulder');
    return { shoulder, clavicle: clavicle.normalize(), bindArm, humerus: humerus.normalize() };
  });
  const digits = new Set<string>();
  root.traverse((o) => {
    if (/^[LR](Index|Middle|Ring|Little)[0-2]$/.test(o.name)) digits.add(o.name);
  });
  return (u: number) => {
    const t = 2 * Math.PI * u;
    const breath = Math.sin(t * style.cycles + 0.16 * Math.sin(t));
    const release = Math.sin(t * style.cycles - 0.48);
    const shift = Math.sin(t + 0.34) + 0.23 * Math.sin(2 * t - 0.5);
    const glance = Math.sin(t - 0.7) ** 5;
    const p: Pose = { hip: hips.position.clone(), rotations: new Map() };
    const set = (name: string, x: number, y = 0, z = 0) => {
      if (!bind.has(name)) bind.set(name, bone(root, name).quaternion.clone());
      p.rotations.set(
        name,
        bind
          .get(name)!
          .clone()
          .multiply(q(x, y, z)),
      );
    };
    const lean = style.lean,
      tilt = style.roll + 0.22 * shift;
    set('Hips', lean * 0.28, combat ? -6 : casual ? 5 : 2, tilt);
    p.hip.x +=
      (feet[0]!.x - feet[1]!.x) * (style.weight - 0.5) + length * shift * (combat ? 0.012 : 0.005);
    p.hip.z -= length * (combat ? 0.052 : casual ? 0.03 : 0.016);
    // Highest common pelvis height that keeps both legs reachable. Leave
    // a flexion margin on the straighter support leg throughout the breath.
    p.hip.y = Math.min(
      ...chains.map((leg, i) => {
        const base = leg.origin.clone().applyQuaternion(p.rotations.get('Hips')!);
        const d = feet[i]!.clone().sub(p.hip).sub(base);
        const reach2 =
          leg.a ** 2 +
          leg.b ** 2 +
          2 * leg.a * leg.b * Math.cos(rad(style.knee + (combat ? 1.2 : 0.45) * release));
        return feet[i]!.y - base.y + Math.sqrt(Math.max(0, reach2 - d.x * d.x - d.z * d.z));
      }),
    );
    chains.forEach((leg, i) =>
      solveLeg(p, leg, feet[i]!, q(0, leg.sign * (combat ? 16 : 9)).multiply(leg.footBind)),
    );
    set('Spine', lean * 0.39 + 0.58 * breath, combat ? 4 : -1, -tilt * 0.75 - 0.4 * shift);
    set('Chest', lean * 0.25 - 1.05 * breath, 0.55 * shift, casual ? -2.7 : -tilt * 0.34);
    set('UpperChest', lean * 0.08 + 0.25 * release, casual ? -4 : 0, 0.15 * shift);
    set(
      'Neck',
      -lean * 0.43 + 0.11 * release,
      glance * (alert ? 2.4 : 0.65),
      casual ? -1.6 : 0.22 * shift,
    );
    set(
      'Head',
      -lean * 0.44 + (combat ? 3 : 0) + 0.48 * Math.sin(2 * t + 0.4),
      glance * (alert ? 4 : combat ? 1.1 : 1.8),
      casual ? -3 + glance : 0.45 * glance,
    );
    chains.forEach(({ side, sign }, i) => {
      const hipHand = casual && i === 0;
      const lag = Math.sin(t * style.cycles - 0.8 - sign * 0.18);
      const bend = hipHand ? 64 : style.bend + sign * 2 + lag * (combat ? 1.8 : 0.85);
      const { shoulder, clavicle, bindArm, humerus } = shoulders[i]!;
      // Follow the ribcage on inhalation. Protract for guard, retract for
      // the hand near the hip, and let the loaded side settle separately.
      const depression =
        (hipHand ? 24 : combat ? 25 : alert ? 25.5 : 26.5) -
        0.9 * release +
        sign * (0.5 + 0.55 * shift);
      const forward = (hipHand ? -3 : combat ? 8 : alert ? 5 : 3) + 0.65 * lag;
      const direction = new Vector3(
        sign,
        -Math.tan(rad(depression)),
        Math.tan(rad(forward)),
      ).normalize();
      const girdle = new Quaternion()
        .setFromUnitVectors(clavicle, direction)
        .multiply(shoulder.quaternion);
      const spread = (hipHand ? 17 : style.spread) + 0.45 * shift;
      const pitch = (hipHand ? 20 : combat ? 5 : alert ? 2.5 : 5) - lean + 0.6 * lag;
      const aim = down.clone().applyQuaternion(q(pitch, 0, sign * spread));
      const swing = new Quaternion().setFromUnitVectors(humerus, aim).multiply(bindArm);
      p.rotations.set(side + 'Shoulder', girdle);
      // Twist about the aimed bone itself so pronation cannot move the elbow.
      swing.premultiply(new Quaternion().setFromAxisAngle(aim, -rad(sign * (hipHand ? 10 : 2))));
      p.rotations.set(side + 'UpperArm', girdle.clone().invert().multiply(swing).normalize());
      set(side + 'LowerArm', -bend, sign * (hipHand ? -16 : -4), -sign * (hipHand ? 11 : 1));
      set(
        side + 'Hand',
        (hipHand ? 26 : 4) + 0.72 * Math.sin(2 * t + sign),
        0,
        -sign * (hipHand ? -6 : 0),
      );
      for (const [digit, finger] of ['Index', 'Middle', 'Ring', 'Little'].entries()) {
        for (let j = 0; j < 3; j++) {
          const name = side.charAt(0) + finger + j;
          if (digits.has(name))
            set(
              name,
              0,
              0,
              -sign * (combat ? 13 : 7 + digit * 1.5) * (j === 2 ? 0.55 : 1) -
                sign * 0.8 * Math.sin(t * 2 + digit * 0.4),
            );
        }
      }
    });
    if (pocket) placeWrist(root, p, pocket);
    return p;
  };
}

/** One fixed sample, with no mixer or playback. Restore the underlying pose
 * before the next frame so the editor never reads a blended pose as its base. */
export function ninjaCardPose(root: Object3D) {
  const still = idleSampler(root, 'Shinobi_Idle_Casual')(0);
  const hips = bone(root, 'Hips');
  const position = hips.position.clone();
  const joints = Array.from(still.rotations, ([name, rotation]) => {
    const joint = bone(root, name);
    return { joint, rotation, previous: joint.quaternion.clone() };
  });
  let applied = false;
  return {
    root,
    restore() {
      if (!applied) return;
      hips.position.copy(position);
      for (const { joint, previous } of joints) joint.quaternion.copy(previous);
      applied = false;
    },
    overlay(seconds: number) {
      const weight = 1 - MathUtils.smoothstep(seconds, 0, 0.55);
      if (!weight) return;
      position.copy(hips.position);
      hips.position.lerp(still.hip, weight);
      for (const { joint, rotation, previous } of joints) {
        previous.copy(joint.quaternion);
        joint.quaternion.slerp(rotation, weight);
      }
      applied = true;
    },
  };
}

export function ninjaIdle(root: Object3D, id: IdleId = idles[0]) {
  const style = poses[id];
  const alert = id === idles[1], combat = id === idles[2];
  const clip = clipFrom(root, id, style.duration, idleSampler(root, id));
  clip.userData.idle = {
    id,
    version: 2,
    duration: style.duration,
    loop: true,
    rig: 'humanoid_v1',
    rootMotion: 'in-place',
    correctives: ['shoulder', 'elbow', 'hip', 'knee'],
    transitions: [
      ...idles.filter((x) => x !== id),
      'Ninja_Sprint_Start',
      'Ninja_Jump_Landing',
      ...(alert || combat ? ['Attack', 'Jutsu'] : []),
    ],
  };
  return clip;
}

export function capturePose(root: Object3D): Pose {
  const rotations = new Map<string, Quaternion>();
  root.traverse((node) => {
    if ((node as import('three').Bone).isBone) rotations.set(node.name, node.quaternion.clone());
  });
  return { hip: bone(root, 'Hips').position.clone(), rotations };
}

// Replant one ankle at a time. The other stays on its original contact
// until the first foot has landed. This also accepts a procedural target.
export function idleTransition(root: Object3D, from: Pose, to: Pose) {
  const chains = legs(root);
  const contacts = chains.map((leg) => [endpoint(from, leg), endpoint(to, leg)] as const);
  return clipFrom(root, 'Shinobi_Reposition', 0.6, (t) => {
    const u = MathUtils.smoothstep(t, 0, 1);
    const p: Pose = { hip: from.hip.clone().lerp(to.hip, u), rotations: new Map() };
    from.rotations.forEach((v, name) => {
      const dest = to.rotations.get(name);
      if (dest && v.angleTo(dest) > 1e-7) p.rotations.set(name, v.clone().slerp(dest, u));
    });
    p.rotations.set(
      'Hips',
      from.rotations.get('Hips')!.clone().slerp(to.rotations.get('Hips')!, u),
    );
    const targets = contacts.map(([a, b], i) => {
      const step = MathUtils.smoothstep(t, i * 0.5, (i + 1) * 0.5);
      const point = a.point.clone().lerp(b.point, step);
      point.y += Math.sin(step * Math.PI) * Math.min(0.043, a.point.distanceTo(b.point) * 0.45);
      return { point, rotation: a.rotation.clone().slerp(b.rotation, step) };
    });
    chains.forEach((leg, i) => {
      const offset = leg.origin.clone().applyQuaternion(p.rotations.get('Hips')!);
      const delta = targets[i]!.point.clone().sub(p.hip).sub(offset);
      const maxY =
        targets[i]!.point.y -
        offset.y +
        Math.sqrt(Math.max(0, (leg.a + leg.b) ** 2 - delta.x ** 2 - delta.z ** 2));
      p.hip.y = Math.min(p.hip.y, maxY);
    });
    chains.forEach((leg, i) => solveLeg(p, leg, targets[i]!.point, targets[i]!.rotation));
    return p;
  });
}

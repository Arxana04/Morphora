import { idles, isIdle, ninjaIdle } from './idle';
export { ninjaIdle } from './idle';
import {
  AnimationMixer,
  Vector3,
  AnimationClip,
  Euler,
  MathUtils,
  Object3D,
  Quaternion,
  QuaternionKeyframeTrack,
  VectorKeyframeTrack,
} from 'three';
import { checkClip } from './motion';

export const NINJA_SPRINT = 'Ninja_Sprint';

// Use Alex's pinned sprint contacts and airborne intervals unchanged. Replace
// the upright counter-swing with a forward drive and trailing arm recovery.
export function ninjaSprintV1(library: AnimationClip[], rig: Object3D) {
  const source = library.find((c) => c.name === 'Sprint_Forward');
  if (!source) throw Error('AniGuard: missing Alex sprint cycle');
  const clip = source.clone();
  clip.name = NINJA_SPRINT;
  const rotation = new Quaternion();
  const angles = new Euler();
  for (const track of clip.tracks) {
    const joint = track.name.split('.')[0]!;
    const side = joint.startsWith('Left') ? 1 : -1;
    const part = joint.replace(/^(Left|Right)/, '');
    if (
      !['Spine', 'Chest', 'Neck', 'Head', 'Shoulder', 'UpperArm', 'LowerArm', 'Hand'].includes(part)
    )
      continue;
    for (let i = 0; i < track.times.length; i++) {
      const phase = (2 * Math.PI * track.times[i]!) / clip.duration;
      const twist = Math.cos(phase - 0.36);
      const drive = Math.sin(phase * 2 - 0.4);
      const trail = side * Math.sin(phase - 0.7);
      let x = 0,
        y = 0,
        z = 0;
      switch (part) {
        case 'Spine':
          x = 27 + drive * 1.6;
          y = 8 * twist;
          z = -2 * twist;
          break;
        case 'Chest':
          x = 16 + drive;
          y = 5 * twist;
          z = -1.5 * twist;
          break;
        case 'Neck':
          x = -17 - drive;
          y = -2 * twist;
          z = 2 * twist;
          break;
        case 'Head':
          x = -20 - drive * 1.3;
          y = -twist;
          z = 1.5 * twist;
          break;
        case 'Shoulder':
          x = 3;
          y = side * 8;
          z = side * (2 + trail);
          break;
        case 'UpperArm':
          x = 39 + 5 * trail;
          y = side * 3;
          z = side * (15 + 2 * drive);
          break;
        case 'LowerArm':
          x = -12 + 3 * trail;
          y = -side * 6;
          z = -side * 4;
          break;
        case 'Hand':
          x = 5 + 4 * side * Math.sin(phase - 1.2);
          z = -side * 5;
          break;
      }
      angles.set(MathUtils.degToRad(x), MathUtils.degToRad(y), MathUtils.degToRad(z), 'XYZ');
      rotation
        .setFromEuler(angles)
        .normalize()
        .toArray(track.values, i * 4);
    }
  }
  checkClip(clip, rig);
  return clip;
}

export const SPRINT_START = 'Ninja_Sprint_Start';
export const SPRINT_STOP = 'Ninja_Sprint_Stop';
export const isSprint = (id: string) => [NINJA_SPRINT, SPRINT_START, SPRINT_STOP].includes(id);

// 511SKLmyFqk, 5.20–5.50 s. solveVideo estimated the occluded arm and
// flagged sliding. Use the visible elbow envelope, never its foot positions.
// The solver caps spine pitch at 0.55 rad; distribute the additional lean.
const referenceElbow = [24, 21, 16, 15, 11, 8, 5, 10, 11, 13];
const rad = MathUtils.degToRad;
const rot = (x: number, y = 0, z = 0) =>
  new Quaternion().setFromEuler(new Euler(rad(x), rad(y), rad(z), 'YXZ'));
const smooth = MathUtils.smoothstep;

export function ninjaSprint(
  library: AnimationClip[],
  rig: Object3D,
  id = NINJA_SPRINT,
  rootMotion = false,
  stopPhase = 0,
) {
  const source = library.find((c) => c.name === 'Sprint_Forward');
  if (!source || !isSprint(id)) throw Error('AniGuard: missing sprint or invalid phase');
  const joint = (name: string) => {
    const b = rig.getObjectByName(name);
    if (!b) throw Error('AniGuard: missing ' + name);
    return b;
  };
  const hips = joint('Hips');
  // The IK effector and forward axis assume the humanoid_v1 Y-up bind.
  // Reject rotated roots instead of reusing Alex tracks in another frame.
  if (hips.quaternion.angleTo(new Quaternion()) > 0.01 || hips.position.y <= 0)
    throw Error('AniGuard: incompatible pelvis bind');
  const binds = new Map<string, Quaternion>();
  for (const name of [
    'Spine',
    'Chest',
    'UpperChest',
    'Neck',
    'Head',
    ...['Left', 'Right'].flatMap((s) =>
      ['Shoulder', 'UpperArm', 'LowerArm', 'Hand'].map((n) => s + n),
    ),
  ])
    binds.set(name, joint(name).quaternion.clone());
  const cycle = 0.72,
    loop = id === NINJA_SPRINT,
    start = id === SPRINT_START;
  const duration = loop ? cycle : start ? 0.46 : 0.54;
  const count = loop ? 96 : 48;
  const times = Array.from({ length: count + 1 }, (_, i) => (duration * i) / count);
  const leg = joint('LeftLowerLeg').position.length() + joint('LeftFoot').position.length();
  const scale = leg / 0.827,
    speed = (3.9 * scale) / cycle;
  // Sample the original FK on disposable nodes. Neither the library nor
  // the live skeleton is posed while authoring the target tracks.
  const proxy = new Object3D();
  const bones = new Map<string, Object3D>();
  for (const track of source.tracks) {
    const name = track.name.split('.')[0]!;
    if (!bones.has(name)) {
      const node = new Object3D();
      node.name = name;
      proxy.add(node);
      bones.set(name, node);
    }
  }
  const mixer = new AnimationMixer(proxy);
  mixer.clipAction(source).play();
  const sides = ['Left', 'Right'] as const;
  const legs = sides.map((side) => {
    const thigh = joint(side + 'LowerLeg').position,
      shin = joint(side + 'Foot').position;
    const toe = joint(side + 'Toes').position;
    const a = thigh.length(),
      b = shin.length();
    if (
      !(a > 0 && b > 0 && toe.z > 0 && thigh.y < 0 && shin.y < 0) ||
      joint(side + 'LowerLeg').parent !== joint(side + 'UpperLeg') ||
      joint(side + 'Foot').parent !== joint(side + 'LowerLeg') ||
      joint(side + 'UpperLeg').parent !== hips
    )
      throw Error('AniGuard: incompatible humanoid_v1 leg chain');
    const down = new Vector3(0, -1, 0);
    return {
      side,
      a,
      b,
      toe,
      upper: joint(side + 'UpperLeg').position,
      thighFrame: new Quaternion().setFromUnitVectors(thigh.clone().normalize(), down),
      shinFrame: new Quaternion().setFromUnitVectors(shin.clone().normalize(), down),
    };
  });
  const values = new Map<string, number[]>(),
    positions: number[] = [];
  const idle = loop ? undefined : ninjaIdle(rig);
  const rest = new Map(idle?.tracks.map((t) => [t.name, t.values]));
  const ankleHeight = hips.position.y - leg;
  const sourceQ = (n: string) => bones.get(n)!.quaternion;
  for (const time of times) {
    const u = time / duration,
      weight = loop ? 1 : start ? smooth(u, 0, 1) : 1 - smooth(u, 0, 1);
    const phase =
      (((loop ? u : (time - (start ? duration : 0)) / cycle + (start ? 0 : stopPhase)) % 1) + 1) %
      1;
    mixer.setTime(phase * source.duration);
    const t = phase * 2 * Math.PI,
      twist = Math.cos(t - 0.25),
      pulse = Math.sin(2 * t - 0.45);
    const put = (name: string, q: Quaternion) => {
      const channel = name + '.quaternion',
        v = values.get(channel) ?? [];
      const base = rest.get(channel);
      if (!loop) q.slerp(base ? new Quaternion().fromArray(base) : new Quaternion(), 1 - weight);
      const bind = binds.get(name);
      if (bind) q.premultiply(bind);
      v.push(...q.normalize().toArray());
      values.set(channel, v);
    };
    const pelvis = rot(18 + 1.3 * pulse, -5 * twist);
    const h = bones.get('Hips')!.position;
    const y = ankleHeight + (h.y - 0.09) * scale + 0.012 * scale * pulse;
    const travel = rootMotion
      ? speed *
        (loop ? time : duration * (start ? u ** 3 - 0.5 * u ** 4 : u - u ** 3 + 0.5 * u ** 4))
      : 0;
    positions.push(
      hips.position.x + weight * h.x * scale,
      MathUtils.lerp(rest.get('Hips.position')?.[1] ?? y, y, weight),
      hips.position.z + travel,
    );
    put('Hips', pelvis.clone());
    put('Spine', rot(18 + 0.7 * pulse, 5 * twist, -1.5 * twist));
    put('Chest', rot(8, 4 * twist));
    put('UpperChest', rot(4, 2 * twist));
    put('Neck', rot(-21 - pulse, -3 * twist, twist));
    put('Head', rot(-20 - pulse, -3 * twist, 0.5 * twist));
    for (const { side, a, b, toe, upper, thighFrame, shinFrame } of legs) {
      const sign = side === 'Left' ? 1 : -1;
      const p = (phase + (sign === 1 ? 0 : 0.5)) % 1;
      const lag = (delay: number) => sign * Math.sin(t - delay);
      put(side + 'Shoulder', rot(3 + lag(0.2), sign * 4, sign * 1.5));
      const offset = joint(side + 'LowerArm').position;
      const spread = 12 - MathUtils.radToDeg(Math.atan2(Math.abs(offset.x), -offset.y));
      put(side + 'UpperArm', rot(43 + 4 * lag(0.45), sign * 2, sign * (spread + lag(0.6))));
      const bend = MathUtils.lerp(
        Math.min(...referenceElbow),
        Math.max(...referenceElbow),
        0.48 + 0.25 * lag(0.8),
      );
      put(side + 'LowerArm', rot(-bend, -sign * 4));
      put(side + 'Hand', rot(5 + 3 * lag(1.1), 0, -sign * 3));
      for (const digit of ['Index', 'Middle', 'Ring', 'Little']) {
        const finger = side.charAt(0) + digit + '0';
        if (rig.getObjectByName(finger)) put(finger, rot(0, 0, -sign * (6 + lag(1.3))));
      }
      const fk = sourceQ('Hips')
        .clone()
        .multiply(sourceQ(side + 'UpperLeg'));
      const ankle = new Vector3(0, -a, 0).applyQuaternion(fk);
      fk.multiply(sourceQ(side + 'LowerLeg'));
      ankle.add(new Vector3(0, -b, 0).applyQuaternion(fk));
      const foot = fk.multiply(sourceQ(side + 'Foot'));
      const flight = smooth(p, 0.15625, 0.32) * (1 - smooth(p, 0.86, 1));
      const recovery = Math.sin(Math.PI * smooth(p, 0.23, 0.88)) ** 2;
      const push = smooth(p, 0.085, 0.2) * (1 - smooth(p, 0.2, 0.35));
      const pitch = rot(35 * push).slerp(foot, flight);
      const toeShift = toe.clone().sub(toe.clone().applyQuaternion(pitch));
      const contactZ = (0.27 - 3.9 * (p > 0.8 ? p - 1 : p)) * scale;
      const approach = 1 - smooth(p, 0.91, 1);
      const strideZ = MathUtils.lerp(
        contactZ + toeShift.z,
        ankle.z + 0.035 * scale * recovery,
        smooth(p, 0.15625, 0.32) * approach,
      );
      // Round off forward recovery before touchdown without forcing the
      // knee past full extension on shorter legs.
      const z = strideZ - 0.038 * scale * Math.sin(Math.PI * smooth(p, 0.875, 1)) ** 2;
      const clearance = Math.max(0.0, (h.y - 0.09) * scale + ankle.y) + 0.105 * scale * recovery;
      const height = ankleHeight + toeShift.y + flight * Math.max(0.0, clearance - toeShift.y);
      // Solve the ankle in the sagittal plane, compensating pelvic yaw
      // and lateral translation. The foot rolls about the planted toe.
      const hip = upper.clone().applyQuaternion(pelvis);
      const dx = upper.x - hip.x - h.x * scale,
        dy = y + hip.y - height,
        dz = z - hip.z;
      const d = Math.hypot(dx, dy, dz);
      const knee = Math.acos(MathUtils.clamp((d * d - a * a - b * b) / (2 * a * b), -1, 1));
      const lift =
        -Math.atan2(dz, Math.hypot(dx, dy)) -
        Math.atan2(b * Math.sin(knee), a + b * Math.cos(knee));
      const thigh = new Quaternion().setFromEuler(new Euler(lift, 0, Math.atan2(dx, dy), 'ZXY'));
      const shin = thigh.clone().multiply(rot(MathUtils.radToDeg(knee)));
      thigh.multiply(thighFrame);
      shin.multiply(shinFrame);
      put(side + 'UpperLeg', pelvis.clone().invert().multiply(thigh));
      put(side + 'LowerLeg', thigh.invert().multiply(shin));
      put(side + 'Foot', shin.invert().multiply(pitch));
      put(side + 'Toes', pitch.clone().invert().slerp(new Quaternion(), flight));
    }
  }
  mixer.uncacheRoot(proxy);
  const clip = new AnimationClip(id, duration, [
    new VectorKeyframeTrack('Hips.position', times, positions),
    ...Array.from(values, ([name, v]) => new QuaternionKeyframeTrack(name, times, v)),
  ]);
  clip.userData.sprint = {
    id,
    revision: 2,
    rig: 'humanoid_v1',
    duration,
    loop,
    speed,
    rootMotion: rootMotion ? 'forward' : 'in-place',
    contacts: loop
      ? sides.map((side, i) => ({ side, start: (i * cycle) / 2, end: (i / 2 + 0.15625) * cycle }))
      : [],
    correctives: ['shoulder', 'elbow', 'hip', 'knee'],
  };
  checkClip(clip, rig);
  return clip;
}

export const NINJA_JUMP = 'Ninja_Jump_Landing';
export const NINJA_IDLE = idles[0];
export const isNinja = (id: string) => isIdle(id) || isSprint(id) || id === NINJA_JUMP;

// Seconds, torso pitch, twist, left/right shoulder swing, elbow bends and arm spread.
// Positive pitch sweeps the upper arm behind Alex. Negative elbow angles flex it.
const beats = [
  [0, 8, 0, 9, 9, -24, -24, 9, 9],
  [0.31, 45, 4, 35, 37, -42, -39, 19, 18],
  [0.5, 14, -6, -68, -12, -70, -54, 18, 23],
  [0.76, 29, -15, -49, 39, -81, -46, 24, 30],
  [0.94, 24, -9, -38, 35, -69, -44, 33, 35],
  [1.04, 26, -5, -28, 28, -56, -41, 35, 32],
  [1.22, 55, -12, -42, 26, -51, -39, 11, 29],
  [1.38, 50, -10, -38, 22, -48, -37, 13, 26],
  [1.85, 8, 0, 9, 9, -24, -24, 9, 9],
  [2, 8, 0, 9, 9, -24, -24, 9, 9],
] as const;

export function ninjaJump(library: AnimationClip[], rig: Object3D) {
  const template = library.find((c) => c.name === 'Jump');
  if (!template) throw Error('AniGuard: missing Alex jump bindings');
  const clip = template.clone();
  clip.name = NINJA_JUMP;
  const length = (bone: string) => rig.getObjectByName(bone)!.position.length();
  const thigh = length('LeftLowerLeg'),
    shin = length('LeftFoot');
  const launch = 0.5,
    touchdown = 1.04,
    speed = (9.81 * (touchdown - launch)) / 2;
  const reach = thigh + shin;
  const smooth = (u: number) => u * u * (3 - 2 * u);
  const mix = MathUtils.lerp;
  const lerpPose = (t: number) => {
    const i = beats.findIndex((row) => row[0] >= t);
    if (i <= 0) return beats[0];
    const a = beats[i - 1]!,
      b = beats[i]!;
    return a.map((v, k) => mix(v, b[k]!, smooth((t - a[0]) / (b[0] - a[0]))));
  };
  const rad = MathUtils.degToRad;
  for (const track of clip.tracks) {
    const joint = track.name.split('.')[0]!;
    const left = joint.startsWith('Left'),
      sign = left ? 1 : -1;
    for (let i = 0; i < track.times.length; i++) {
      const t = track.times[i]!;
      const pose = lerpPose(t),
        pitch = pose[1]!,
        twist = pose[2]!;
      const air = MathUtils.clamp((t - launch) / (touchdown - launch), 0, 1);
      const tuck = Math.sin(Math.PI * air) ** 2;
      // Flexion and hip travel meet the ballistic arc at the same vertical velocity.
      const rest = reach - 0.022,
        extended = reach - 0.006;
      let h = rest;
      if (t < 0.31) h = mix(rest, reach - 0.267, smooth(t / 0.31));
      else if (t < launch) {
        const u = (t - 0.31) / (launch - 0.31);
        h = mix(reach - 0.267, extended, smooth(u)) + speed * (launch - 0.31) * u * u * (u - 1);
      } else if (t <= touchdown) {
        h = extended + speed * (t - launch) - 4.905 * (t - launch) ** 2;
      } else if (t < 1.22) {
        const u = (t - touchdown) / (1.22 - touchdown);
        h = mix(extended, reach - 0.34, smooth(u)) - speed * (1.22 - touchdown) * u * (1 - u) ** 2;
      } else if (t < 1.85) h = mix(reach - 0.34, rest, smooth((t - 1.22) / 0.63));
      if (track.name === 'Hips.position') {
        track.values.set([0, h + 0.09, 0], i * 3);
        continue;
      }
      const rotation = new Quaternion();
      if (/(UpperLeg|LowerLeg|Foot)$/.test(joint)) {
        // Solve the two-link leg against a stationary ankle, then tuck one
        // knee forward and fold the other heel back during flight.
        const d = Math.hypot(Math.min(h, extended), 0.074);
        const knee = Math.acos(
          MathUtils.clamp((d * d - thigh * thigh - shin * shin) / (2 * thigh * shin), -1, 1),
        );
        const hip = -Math.atan2(shin * Math.sin(knee), thigh + shin * Math.cos(knee));
        const bend = mix(knee, rad(left ? 114 : 126), tuck);
        const lift = mix(hip, rad(left ? -87 : -18), tuck);
        const spread = sign * Math.atan2(0.074, Math.min(h, extended));
        if (joint.endsWith('UpperLeg')) rotation.setFromEuler(new Euler(lift, 0, spread, 'ZXY'));
        else if (joint.endsWith('LowerLeg')) rotation.setFromEuler(new Euler(bend, 0, 0));
        else
          rotation.setFromEuler(
            new Euler(-lift - bend + rad(left ? 24 : 60) * tuck, 0, -spread, 'XYZ'),
          );
      } else {
        let x = 0,
          y = 0,
          z = 0;
        switch (joint.replace(/^(Left|Right)/, '')) {
          case 'Spine':
            x = pitch * 0.59;
            y = twist * 0.55;
            break;
          case 'Chest':
            x = pitch * 0.41;
            y = twist * 0.45;
            break;
          case 'Neck':
            x = -pitch * 0.47;
            y = -twist * 0.55;
            break;
          case 'Head':
            x = -pitch * 0.35;
            y = -twist * 0.4;
            break;
          case 'Shoulder':
            y = -sign * pose[left ? 3 : 4]! * 0.1;
            break;
          case 'UpperArm':
            x = pose[left ? 3 : 4]!;
            z = sign * pose[left ? 7 : 8]!;
            break;
          case 'LowerArm':
            x = pose[left ? 5 : 6]!;
            y = -sign * 6;
            break;
          case 'Hand':
            x = -6 - 10 * tuck;
            z = -sign * 4;
            break;
        }
        rotation.setFromEuler(new Euler(rad(x), rad(y), rad(z)));
      }
      rotation.normalize().toArray(track.values, i * 4);
    }
  }
  checkClip(clip, rig);
  return clip;
}

// Counter-rotate the upper chest to keep the shoulders and head level.
export function ninjaIdleV1(rig: Object3D) {
  const duration = 4;
  const rad = MathUtils.degToRad;
  const tracks: AnimationClip['tracks'] = [];
  const pose = (joint: string, x: number, z: number) => {
    const q = new Quaternion().setFromEuler(new Euler(rad(x), 0, rad(z)));
    tracks.push(
      new QuaternionKeyframeTrack(
        joint + '.quaternion',
        [0, duration],
        [...q.toArray(), ...q.toArray()],
      ),
    );
  };
  const length = (joint: string) => rig.getObjectByName(joint)!.position.length();
  const leg = length('LeftLowerLeg') + length('LeftFoot');
  const spread = 6;
  const height = rig.getObjectByName('Hips')!.position.y - leg * (1 - Math.cos(rad(spread)));
  tracks.push(
    new VectorKeyframeTrack('Hips.position', [0, duration], [0, height, 0, 0, height, 0]),
  );
  for (const side of ['Left', 'Right']) {
    const sign = side === 'Left' ? 1 : -1;
    pose(side + 'UpperLeg', 0, sign * spread);
    pose(side + 'Foot', 0, -sign * spread);
    pose(side + 'UpperArm', 5, -sign * 1.5);
    pose(side + 'LowerArm', -11, 0);
    pose(side + 'Hand', 3, -sign * 3);
  }
  const times = Array.from({ length: 97 }, (_, i) => i / 24);
  const ratio = length('Chest') / length('UpperChest');
  for (const joint of ['Spine', 'Chest', 'UpperChest']) {
    const values = times.flatMap((t) => {
      const u = t < 1.6 ? t / 1.6 : (duration - t) / 2.4;
      const lift = rad(0.85) * -Math.cos(Math.PI * u);
      const counter = Math.asin(ratio * Math.sin(lift));
      const angle = joint === 'Spine' ? lift : joint === 'Chest' ? -lift - counter : counter;
      return [Math.sin(angle / 2), 0, 0, Math.cos(angle / 2)];
    });
    tracks.push(new QuaternionKeyframeTrack(joint + '.quaternion', times, values));
  }
  const clip = new AnimationClip('Ninja_Idle_v1', duration, tracks);
  checkClip(clip, rig);
  return clip;
}

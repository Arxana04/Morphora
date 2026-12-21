import { AnimationClip, Euler, MathUtils, Object3D, Quaternion, QuaternionKeyframeTrack, VectorKeyframeTrack } from 'three';
import { checkClip } from './motion';

export const NINJA_SPRINT = 'Ninja_Sprint';

// Use Alex's pinned sprint contacts and airborne intervals unchanged. Replace
// the upright counter-swing with a forward drive and trailing arm recovery.
export function ninjaSprint(library: AnimationClip[], rig: Object3D) {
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
      ![
        'Spine',
        'Chest',
        'Neck',
        'Head',
        'Shoulder',
        'UpperArm',
        'LowerArm',
        'Hand',
      ].includes(part)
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
      angles.set(
        MathUtils.degToRad(x),
        MathUtils.degToRad(y),
        MathUtils.degToRad(z),
        'XYZ',
      );
      rotation
        .setFromEuler(angles)
        .normalize()
        .toArray(track.values, i * 4);
    }
  }
  checkClip(clip, rig);
  return clip;
}

export const NINJA_JUMP = 'Ninja_Jump_Landing';
export const NINJA_IDLE = 'Ninja_Idle';
export const isNinja = (id: string) => id === NINJA_IDLE || id === NINJA_SPRINT || id === NINJA_JUMP;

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
        h =
          mix(reach - 0.267, extended, smooth(u)) +
          speed * (launch - 0.31) * u * u * (u - 1);
      } else if (t <= touchdown) {
        h = extended + speed * (t - launch) - 4.905 * (t - launch) ** 2;
      } else if (t < 1.22) {
        const u = (t - touchdown) / (1.22 - touchdown);
        h =
          mix(extended, reach - 0.34, smooth(u)) -
          speed * (1.22 - touchdown) * u * (1 - u) ** 2;
      } else if (t < 1.85)
        h = mix(reach - 0.34, rest, smooth((t - 1.22) / 0.63));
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
          MathUtils.clamp(
            (d * d - thigh * thigh - shin * shin) / (2 * thigh * shin),
            -1,
            1,
          ),
        );
        const hip = -Math.atan2(
          shin * Math.sin(knee),
          thigh + shin * Math.cos(knee),
        );
        const bend = mix(knee, rad(left ? 114 : 126), tuck);
        const lift = mix(hip, rad(left ? -87 : -18), tuck);
        const spread = sign * Math.atan2(0.074, Math.min(h, extended));
        if (joint.endsWith('UpperLeg'))
          rotation.setFromEuler(new Euler(lift, 0, spread, 'ZXY'));
        else if (joint.endsWith('LowerLeg'))
          rotation.setFromEuler(new Euler(bend, 0, 0));
        else
          rotation.setFromEuler(
            new Euler(
              -lift - bend + rad(left ? 24 : 60) * tuck,
              0,
              -spread,
              'XYZ',
            ),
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
export function ninjaIdle(rig: Object3D) {
  const duration = 4;
  const rad = MathUtils.degToRad;
  const tracks: AnimationClip['tracks'] = [];
  const pose = (joint: string, x: number, z: number) => {
    const q = new Quaternion().setFromEuler(new Euler(rad(x), 0, rad(z)));
    tracks.push(new QuaternionKeyframeTrack(joint + '.quaternion', [0, duration], [...q.toArray(), ...q.toArray()]));
  };
  const length = (joint: string) => rig.getObjectByName(joint)!.position.length();
  const leg = length('LeftLowerLeg') + length('LeftFoot');
  const spread = 6;
  const height = rig.getObjectByName('Hips')!.position.y - leg * (1 - Math.cos(rad(spread)));
  tracks.push(new VectorKeyframeTrack('Hips.position', [0, duration], [0, height, 0, 0, height, 0]));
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
    const values = times.flatMap(t => {
      const u = t < 1.6 ? t / 1.6 : (duration - t) / 2.4;
      const lift = rad(0.85) * -Math.cos(Math.PI * u);
      const counter = Math.asin(ratio * Math.sin(lift));
      const angle = joint === 'Spine' ? lift : joint === 'Chest' ? -lift - counter : counter;
      return [Math.sin(angle / 2), 0, 0, Math.cos(angle / 2)];
    });
    tracks.push(new QuaternionKeyframeTrack(joint + '.quaternion', times, values));
  }
  const clip = new AnimationClip(NINJA_IDLE, duration, tracks);
  checkClip(clip, rig);
  return clip;
}

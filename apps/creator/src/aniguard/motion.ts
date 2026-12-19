import {
  AnimationClip,
  MathUtils,
  Object3D,
  Quaternion,
  QuaternionKeyframeTrack,
  Vector3,
  VectorKeyframeTrack,
} from 'three';

export type Landmark = { x: number; y: number; z: number; visibility?: number };
export type Frame = { time: number; points: Landmark[]; floorY?: number; hipY?: number };
export const VIDEO = 'Video preview';

// The preview rig permits relative joint rotations and a single root translation.
export function checkClip(clip: AnimationClip, rig: Object3D) {
  const seen = new Set<string>();
  const fail = (detail: string): never => {
    throw Error(`AniGuard: ${clip.name} — ${detail}`);
  };
  if (!clip.tracks.length || !Number.isFinite(clip.duration) || clip.duration <= 0)
    fail('invalid duration or empty motion');
  for (const track of clip.tracks) {
    const [name, channel] = track.name.split('.');
    const rotation = channel === 'quaternion';
    if (
      !rig.getObjectByName(name!) ||
      track.name.split('.').length !== 2 ||
      (!rotation && track.name !== 'Hips.position') ||
      seen.has(track.name)
    )
      fail('invalid or duplicate binding ' + track.name);
    seen.add(track.name);
    const size = rotation ? 4 : 3;
    if (
      !track.times.length ||
      track.values.length !== size * track.times.length ||
      track.ValueTypeName !== (rotation ? 'quaternion' : 'vector')
    )
      fail('invalid channel ' + track.name);
    for (let i = 0; i < track.times.length; i++) {
      const t = track.times[i]!;
      if (!Number.isFinite(t) || t < 0 || t > clip.duration + 0.0001 || (i && t <= track.times[i - 1]!))
        fail('invalid time ' + track.name + ' key ' + i);
      const values = track.values.subarray(i * size, (i + 1) * size);
      if (!values.every(Number.isFinite) || (rotation && Math.abs(Math.hypot(...values) - 1) > 0.002))
        fail('invalid value ' + track.name + ' key ' + i);
    }
  }
}

const limbs = [
  ['UpperArm', 'LowerArm', 11, 13],
  ['LowerArm', 'Hand', 13, 15],
  ['UpperLeg', 'LowerLeg', 23, 25],
  ['LowerLeg', 'Foot', 25, 27],
] as const;

// Estimate flight only when both feet AND hips rise in a stationary shot.
// Use a bounded ballistic arc between the two observed ground contacts.
export function flightOffsets(frames: Frame[]) {
  const lift = frames.map(() => 0);
  if (frames.some((f) => !Number.isFinite(f.floorY) || !Number.isFinite(f.hipY))) return lift;
  const floor = Math.max(...frames.map((f) => f.floorY!));
  let last = -1;
  frames.forEach((f, i) => {
    if (floor - f.floorY! > 0.04) return;
    if (last >= 0 && i - last >= 3) {
      const start = frames[last]!;
      const duration = f.time - start.time;
      const mid = frames[Math.floor((last + i) / 2)]!;
      if (duration > 0 && duration <= 0.75 && mid.hipY! < Math.min(start.hipY!, f.hipY!) - 0.03) {
        for (let k = last + 1; k < i; k++) {
          const t = frames[k]!.time - start.time;
          lift[k] = 0.5 * 9.81 * t * (duration - t);
        }
      }
    }
    last = i;
  });
  return lift;
}

// Solve in the target's bind frame. Never change bone lengths or the source landmarks.
export function solveVideo(root: Object3D, frames: Frame[]) {
  if (frames.length < 3) throw Error('Too few tracked frames');
  root.updateMatrixWorld(true);
  const bone = (name: string) => {
    const b = root.getObjectByName(name);
    if (!b) throw Error('Missing joint ' + name);
    return b;
  };
  const times = frames.map((f) => f.time - frames[0]!.time);
  const tracks = [];
  let sliding = 0;
  const height = frames.map(() => 0);
  const flight = flightOffsets(frames);
  const feet: Vector3[][] = [];
  for (const [s, side] of ['Left', 'Right'].entries()) {
    const upper = new Map<string, Quaternion[]>();
    for (const [part, end, a, b] of limbs) {
      const joint = bone(side + part);
      const rest = bone(side + end).position.clone();
      const parent = joint.parent!.getWorldQuaternion(new Quaternion());
      const lower = part.startsWith('Lower');
      const chain = part.endsWith('Arm') ? 'arm' : 'leg';
      const world: Quaternion[] = [];
      const keys: number[] = [];
      const smooth = new Vector3();
      let previous: Quaternion | undefined;
      const samples: Vector3[] = [];
      frames.forEach(({ points }, i) => {
        const point = (k: number) => {
          const p = points[k + s];
          if (!p || (p.visibility ?? 1) < 0.35 || ![p.x, p.y, p.z].every(Number.isFinite))
            throw Error('Keep both arms and legs visible in every frame.');
          return new Vector3(p.x, -p.y, -p.z);
        };
        const tip = point(b);
        const direction = tip.clone().sub(point(a));
        if (direction.length() < 0.015) throw Error('Could not resolve ' + side + part);
        const dt = i ? times[i]! - times[i - 1]! : 0;
        if (dt > 0.21) throw Error('Tracking lost. Try a clear, continuous shot.');
        smooth.lerp(direction.normalize(), i ? 1 - Math.exp(-dt * 22) : 1).normalize();
        const basis = lower ? upper.get(chain)![i]! : parent;
        const target = smooth.clone().applyQuaternion(basis.clone().invert());
        const swing = new Quaternion().setFromUnitVectors(
          rest.clone().normalize().applyQuaternion(joint.quaternion),
          target,
        );
        const limit = MathUtils.degToRad(lower ? 150 : chain === 'leg' ? 120 : 170);
        const local = new Quaternion().rotateTowards(swing, limit).multiply(joint.quaternion);
        if (previous && previous.dot(local) < 0) local.set(-local.x, -local.y, -local.z, -local.w);
        previous = local;
        keys.push(...local.toArray());
        world.push(basis.clone().multiply(local));
        if (chain === 'leg' && lower) {
          const foot = joint.position
            .clone()
            .applyQuaternion(basis)
            .add(rest.clone().applyQuaternion(world[i]!));
          height[i] = Math.max(height[i]!, -foot.y);
          samples.push(foot);
        }
      });
      if (samples.length) feet.push(samples);
      if (!lower) upper.set(chain, world);
      tracks.push(new QuaternionKeyframeTrack(side + part + '.quaternion', times, keys));
    }
  }
  for (const samples of feet) {
    const planted = (i: number) => height[i]! + samples[i]!.y + flight[i]! < 0.025;
    for (let i = 1; i < samples.length; i++) {
      const dt = times[i]! - times[i - 1]!;
      const a = samples[i - 1]!,
        b = samples[i]!;
      if (planted(i - 1) && planted(i) && Math.hypot(a.x - b.x, a.z - b.z) > 0.5 * dt) sliding++;
    }
  }
  const hips = bone('Hips').position;
  const ankle =
    bone('LeftFoot').getWorldPosition(new Vector3()).y - root.getWorldPosition(new Vector3()).y;
  tracks.push(
    new VectorKeyframeTrack(
      'Hips.position',
      times,
      height.flatMap((h, i) => [hips.x, h + ankle + flight[i]!, hips.z]),
    ),
  );
  const clip = new AnimationClip(VIDEO, -1, tracks);
  checkClip(clip, root);
  return { clip, sliding };
}

import * as T from 'three';
import { HairAnimation, restHairGeometry } from '@character-studio/character-assembler';

// Only the export snapshot gets these asset-local deltas. Capture one
// settled cycle, leaving the wearable's authored shapes and roots intact.
export function bakeSprintHair(
  root: T.Object3D,
  clip: T.AnimationClip,
  speed: number,
  loop: boolean,
  siblings: T.AnimationClip[] = [],
) {
  const solver = new HairAnimation(root);
  const mixer = new T.AnimationMixer(root);
  const samples = new Map<T.Mesh, T.BufferAttribute[]>();
  const n = Math.ceil(clip.duration * 24),
    dt = clip.duration / n;
  // Idle motion is slow. Simulate at full rate and store only two
  // samples per second so a four-clip export stays compact.
  const interval = clip.userData.idle ? 12 : 1;
  const times = Array.from({ length: n / interval + 1 }, (_, i) => i * interval * dt);
  try {
    root.traverseVisible((o) => {
      if (!(o instanceof T.Mesh)) return;
      const base = restHairGeometry(o.geometry);
      if (!base || (!base.morphTargetsRelative && base.morphAttributes.position?.length)) return;
      if (clip.tracks.some((t) => t.name === o.name + '.morphTargetInfluences')) return;
      samples.set(o, []);
    });
    if (!samples.size) return;
    const action = mixer.clipAction(clip);
    if (!loop) {
      action.setLoop(T.LoopOnce, 1);
      action.clampWhenFinished = true;
    }
    action.play();
    for (let i = loop ? -n : 0; i <= n; i++) {
      mixer.setTime((i + (loop ? n : 0)) * dt);
      const progress = T.MathUtils.smoothstep(i / n, 0, 1);
      updateMovingHair(
        solver, root, dt,
        0,
        speed * (loop ? 1 : clip.name.endsWith('_Start') ? progress : 1 - progress),
      );
      if (i < 0 || i % interval) continue;
      for (const [mesh, frames] of samples) {
        if (loop && i === n) {
          frames.push(frames[0]!.clone());
          continue;
        }
        const rest = restHairGeometry(mesh.geometry)!.attributes.position!;
        const live = mesh.geometry.attributes.position!;
        const delta = new Float32Array(rest.count * 3);
        for (let j = 0; j < delta.length; j++) delta[j] = live.array[j]! - rest.array[j]!;
        frames.push(new T.BufferAttribute(delta, 3));
      }
    }
  } finally {
    mixer.stopAllAction();
    mixer.uncacheRoot(root);
    solver.dispose();
  }
  for (const [mesh, frames] of samples) {
    const geometry = mesh.geometry;
    const attrs = geometry.morphAttributes;
    const weights = mesh.morphTargetInfluences?.slice() ?? [];
    const dict = { ...mesh.morphTargetDictionary };
    geometry.morphTargetsRelative = true;
    attrs.position ??= [];
    frames.forEach((frame, i) => {
      frame.name = clip.name + '_Hair' + i;
      dict[frame.name] = attrs.position!.length;
      attrs.position!.push(frame);
      for (const key of ['normal', 'color'] as const) {
        if (attrs[key]?.length)
          attrs[key]!.push(new T.BufferAttribute(new Float32Array(frame.array.length), 3));
      }
    });
    // All animation samplers on the same mesh must have the final
    // morph width, even when the clips use different sets of deltas.
    for (const previous of siblings) {
      const t = previous.tracks.find((t) => t.name === mesh.uuid + '.morphTargetInfluences');
      if (!t) continue;
      const width = t.getValueSize();
      const padded = new Float32Array((width + frames.length) * t.times.length);
      t.times.forEach((_, i) =>
        padded.set(t.values.subarray(i * width, (i + 1) * width), i * (width + frames.length)),
      );
      t.values = padded;
    }
    mesh.morphTargetDictionary = dict;
    mesh.morphTargetInfluences = weights.concat(times.map(() => 0));
    const values = times.flatMap((_, i) => weights.concat(times.map((_, j) => Number(i === j))));
    clip.tracks.push(
      new T.NumberKeyframeTrack(mesh.uuid + '.morphTargetInfluences', times, values),
    );
  }
}

// Feed character-relative airflow through the same world-space wind interface
// used by the preview. Restore the caller's provider even on an interrupted frame.
export function updateMovingHair(
  solver: HairAnimation, root: T.Object3D, dt: number, distance: number, speed: number,
) {
  if (!(speed > 0) || !(dt > 0)) return solver.update(dt, distance);
  const ambient = solver.wind;
  if (solver.enabled && ambient === solver.preview) solver.preview.update(dt);
  solver.wind = {
    sample(position, out) {
      ambient?.sample(position, out);
      const back = new T.Vector3(0, 0, -1).transformDirection(root.matrixWorld);
      out.addScaledVector(back, Math.min(1, speed / 6));
    },
  };
  try {
    solver.update(dt, distance);
  } finally {
    solver.wind = ambient;
  }
}

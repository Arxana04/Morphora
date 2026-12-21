import { readFileSync } from 'node:fs';
import { it, expect } from 'vitest';
import { AnimationClip, QuaternionKeyframeTrack } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { checkPlaybackSource } from '../../scripts/aniguard/source';
import { checkClip, flightOffsets, solveVideo } from '../../apps/creator/src/aniguard/motion';
import { parseMotionClips } from '../../apps/creator/src/runtime/alexMotion';

const bytes = Uint8Array.from(readFileSync('review/alex-v2/creator-dev/Alex-motion.glb')).buffer;
const rig = (await new GLTFLoader().parseAsync(bytes, '')).scene;

it('requires elapsed seconds and playback speed in both Studio mixers', () => {
  for (const file of ['runtime/alexMotion.ts', 'animeModels/CastPreview.tsx']) {
    expect(checkPlaybackSource(file, readFileSync('apps/creator/src/' + file, 'utf8'))).toEqual([]);
  }
  expect(checkPlaybackSource('fixed.ts', 'mixer.update(1/60)')).toHaveLength(2);
  expect(checkPlaybackSource('comment.ts', '// mixer.update(dt*speed)')).toHaveLength(1);
});

it('validates every built-in motion against the source rig', async () => {
  const clips = await parseMotionClips(bytes);
  expect(clips.map((c) => c.name)).toEqual([
    'Idle',
    'Walk_Forward',
    'Run_Forward',
    'Sprint_Forward',
    'Jump',
  ]);
  for (const clip of clips) checkClip(clip, rig);
});

it('rejects malformed motion instead of silently playing it', () => {
  const track = new QuaternionKeyframeTrack('Hips.quaternion', [0, 1], [0, 0, 0, 1, 0, 0, 0, 1]);
  const clip = new AnimationClip('test', 1, [track]);
  checkClip(clip, rig);
  track.times[1] = 0;
  expect(() => checkClip(clip, rig)).toThrow('invalid time');
  track.times[1] = 1;
  track.values[3] = Number.NaN;
  expect(() => checkClip(clip, rig)).toThrow('invalid value');
  track.values[3] = 2;
  expect(() => checkClip(clip, rig)).toThrow('invalid value');
  track.name = 'Missing.quaternion';
  expect(() => checkClip(clip, rig)).toThrow('binding');
});

it('retargets changing landmarks without modifying the rig and rejects hidden joints', () => {
  const frames = Array.from({ length: 15 }, (_, i) => ({
    time: i / 15,
    points: Array.from({ length: 33 }, (_, k) => ({
      x: k === 15 ? i / 100 : 0,
      y: k / 10,
      z: 0,
      visibility: 1,
    })),
  }));
  const hand = rig.getObjectByName('LeftHand')!;
  const before = hand.position.clone();
  const { clip } = solveVideo(rig, frames);
  expect(hand.position.equals(before)).toBe(true);
  const arm = clip.tracks.find((t) => t.name === 'LeftLowerArm.quaternion')!;
  expect(arm.values.slice(0, 4)).not.toEqual(arm.values.slice(-4));
  expect(clip.tracks.filter((t) => t.name.endsWith('.position')).map((t) => t.name)).toEqual([
    'Hips.position',
  ]);
  frames[4]!.points[13]!.visibility = 0.1;
  expect(() => solveVideo(rig, frames)).toThrow('visible');
});

it('estimates a bounded flight arc and ignores knee lifts or missing landings', () => {
  const frames = [0, 0.1, 0.2, 0.3, 0.4].map((time, i) => ({
    time,
    points: [],
    floorY: i === 0 || i === 4 ? 0.95 : 0.75,
    hipY: i === 2 ? 0.4 : 0.5,
  }));
  const lift = flightOffsets(frames);
  expect(lift[2]).toBeCloseTo(0.1962, 4);
  expect(lift[0]).toBe(0);
  expect(lift[4]).toBe(0);
  expect(flightOffsets(frames.slice(0, 4))).toEqual([0, 0, 0, 0]);
  expect(flightOffsets(frames.map((f) => ({ ...f, hipY: 0.5 })))).toEqual([0, 0, 0, 0, 0]);
});

it('projects garment particles out of capsule sides, center and round caps', async () => {
  const { projectContact } = await import('../../apps/creator/src/aniguard/cloth');
  const { Vector3 } = await import('three');
  const cap = { start: new Vector3(), axis: new Vector3(0, 1, 0), radius: 0.1 };
  for (const p of [new Vector3(0.03, 0.5, 0), new Vector3(0, 0.5, 0), new Vector3(0, 1.03, 0)]) {
    projectContact(p, cap);
    expect(p.distanceTo(new Vector3(0, Math.min(1, p.y), 0))).toBeCloseTo(0.1);
  }
  const outside = new Vector3(0.2, 0.4, 0);
  projectContact(outside, cap);
  expect(outside.x).toBe(0.2);
});

it('constrains knees and elbows to opposing hinge directions', () => {
  const frames = [0, 0.05, 0.1].map((time) => ({
    time,
    points: Array.from({ length: 33 }, (_, k) => ({
      x: 0,
      y: k / 10,
      z: [15, 16, 27, 28].includes(k) ? 0.3 : 0,
    })),
  }));
  const { clip } = solveVideo(rig, frames);
  for (const side of ['Left', 'Right']) {
    for (const part of ['LowerArm', 'LowerLeg']) {
      const q = clip.tracks.find((t) => t.name === side + part + '.quaternion')!.values;
      expect(q[1]).toBeCloseTo(0);
      expect(q[2]).toBeCloseTo(0);
      expect(q[0]! * (part === 'LowerArm' ? -1 : 1)).toBeGreaterThan(0);
    }
  }
});

it('bakes relative cloth offsets on both garment slots and restores shared geometry on clear', async () => {
  const { bakeCloth } = await import('../../apps/creator/src/aniguard/cloth');
  const { SkinnedMesh, AnimationMixer } = await import('three');
  const skins: InstanceType<typeof SkinnedMesh>[] = [];
  rig.traverse((node) => {
    if (node instanceof SkinnedMesh) skins.push(node);
  });
  const [run] = (await parseMotionClips(bytes)).filter((c) => c.name === 'Run_Forward');
  const clothing = skins.filter((m) => /tee|short/i.test(m.name));
  expect(clothing.map((m) => m.name)).toHaveLength(2);
  const before = clothing.map((m) => m.geometry);
  for (const mesh of clothing)
    mesh.userData.morphoraSlot = /tee/i.test(mesh.name) ? 'upperClothing' : 'lowerClothing';
  const clip = run!.clone();
  const dispose = bakeCloth(rig, clip);
  const mixer = new AnimationMixer(rig);
  try {
    mixer.clipAction(clip).play();
    mixer.setTime(clip.duration * 0.36);
    for (const m of clothing) {
      const start = m.morphTargetDictionary!.AniGuardFrame0!;
      expect(m.morphTargetInfluences!.slice(start).reduce((a, b) => a + b, 0)).toBeCloseTo(1);
      const offsets = m.geometry.morphAttributes.position![start + 1]!.array;
      expect(offsets.every(Number.isFinite)).toBe(true);
      expect(offsets.some((x) => Math.abs(x) > 0.0001)).toBe(true);
    }
  } finally {
    mixer.stopAllAction();
    mixer.uncacheRoot(rig);
    dispose();
    clothing.forEach((m) => delete m.userData.morphoraSlot);
  }
  clothing.forEach((m, i) => expect(m.geometry).toBe(before[i]));
});

it('loops Ninja Sprint with the original Alex footwork, low torso and both wrists behind the hips', async () => {
  const { ninjaSprint } = await import('../../apps/creator/src/aniguard/ninja');
  const { AnimationMixer, Vector3 } = await import('three');
  const library = await parseMotionClips(bytes);
  const sprint = library.find((c) => c.name === 'Sprint_Forward')!;
  const original = sprint.clone();
  const clip = ninjaSprint(library, rig);
  expect(clip.name).toBe('Ninja_Sprint');
  checkClip(clip, rig);
  for (const [i, track] of clip.tracks.entries()) {
    expect(sprint.tracks[i]!.values).toEqual(original.tracks[i]!.values);
    if (/Hips|Leg|Foot|Toes/.test(track.name))
      expect(track.values).toEqual(original.tracks[i]!.values);
    const size = track.getValueSize();
    for (let j = 0; j < size; j++)
      expect(track.values[j]).toBeCloseTo(
        track.values[track.values.length - size + j]!,
        4,
      );
  }
  const mixer = new AnimationMixer(rig);
  mixer.clipAction(clip).play();
  const at = (id: string) =>
    rig.getObjectByName(id)!.getWorldPosition(new Vector3());
  try {
    for (let i = 0; i < 24; i++) {
      mixer.setTime((i * clip.duration) / 24);
      expect(at('Head').z - at('Hips').z).toBeGreaterThan(0.19);
      for (const side of ['Left', 'Right']) {
        expect(at(side + 'Hand').z - at('Hips').z).toBeLessThan(-0.1);
      }
    }
  } finally {
    mixer.stopAllAction();
    mixer.uncacheRoot(rig);
  }
});

it('keeps Alex planted on both sides of the ninja jump and absorbs the landing', async () => {
  const { ninjaJump } = await import('../../apps/creator/src/aniguard/ninja');
  const { AnimationMixer, Vector3 } = await import('three');
  const library = await parseMotionClips(bytes);
  const clip = ninjaJump(library, rig);
  checkClip(clip, rig);
  expect(clip.name).toBe('Ninja_Jump_Landing');
  for (const track of clip.tracks) {
    const width = track.getValueSize();
    for (let j = 0; j < width; j++)
      expect(track.values[j]).toBeCloseTo(
        track.values[track.values.length - width + j]!,
        5,
      );
  }
  const mixer = new AnimationMixer(rig);
  mixer.clipAction(clip).play();
  const at = (name: string) =>
    rig.getObjectByName(name)!.getWorldPosition(new Vector3());
  try {
    const feet = ['LeftFoot', 'RightFoot'];
    mixer.setTime(0);
    const start = feet.map(at);
    const standing = at('Hips').y;
    const arms = ['Left', 'Right'].map(side => ({
      side,
      upper: at(side + 'UpperArm').distanceTo(at(side + 'LowerArm')),
      lower: at(side + 'LowerArm').distanceTo(at(side + 'Hand')),
    }));
    for (let i = 0; i < 48; i++) {
      const t = i / 24;
      mixer.setTime(t);
      for (const { side, upper, lower } of arms) {
        const shoulder = at(side + 'UpperArm');
        const elbow = at(side + 'LowerArm');
        const wrist = at(side + 'Hand');
        expect(shoulder.distanceTo(elbow)).toBeCloseTo(upper, 5);
        expect(elbow.distanceTo(wrist)).toBeCloseTo(lower, 5);
        // Keep visible elbow flexion through push-off, flight and impact.
        if (t >= 0.5 && t <= 1.38)
          expect(shoulder.distanceTo(wrist)).toBeLessThan(0.96 * (upper + lower));
      }
      if (t <= 0.5 || t >= 1.04)
        feet.forEach((name, j) =>
          expect(at(name).distanceTo(start[j]!)).toBeLessThan(0.001),
        );
      if (i === 18) {
        expect(at('Hips').y).toBeGreaterThan(standing + 0.32);
        expect(at('LeftLowerLeg').y).toBeGreaterThan(
          at('RightLowerLeg').y + 0.2,
        );
      }
      if (i === 30) expect(at('Hips').y).toBeLessThan(standing - 0.28);
    }
  } finally {
    mixer.stopAllAction();
    mixer.uncacheRoot(rig);
  }
});

it('checks both Alex elbow contours during idle and strain during the ninja jump', async () => {
  const { AnimationMixer, SkinnedMesh, Vector3 } = await import('three');
  const { fitAlexArms } =
    await import('../../packages/character-assembler/src/alexArms');
  const { ninjaJump } = await import('../../apps/creator/src/aniguard/ninja');
  const loader = new GLTFLoader();
  loader.register((parser) => ({
    name: 'GeometryOnly',
    beforeRoot() {
      parser.json.materials = parser.json.materials.map(() => ({}));
      return Promise.resolve();
    },
  }));
  const body = readFileSync('review/alex-v2/creator-dev/male_base_v2.glb');
  const { scene } = await loader.parseAsync(Uint8Array.from(body).buffer, '');
  const mesh = scene.getObjectByName('AlexBody');
  if (!(mesh instanceof SkinnedMesh)) throw Error('Missing Alex skin');
  const original = mesh.geometry;
  fitAlexArms(scene);
  const {bindPoseCorrectives,applyPoseCorrectives}=await import('../../packages/character-assembler/src/upperFit');
  bindPoseCorrectives(scene);
  expect(mesh.geometry).not.toBe(original);
  scene.updateMatrixWorld(true);
  const indices = mesh.geometry.index!;
  const vertex = (i: number) =>
    mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld);
  const mixer = new AnimationMixer(scene);
  const clip = ninjaJump(await parseMotionClips(bytes), scene);
  const probes = ['Left', 'Right'].map((side) => {
    const center = scene
      .getObjectByName(side + 'LowerArm')!
      .getWorldPosition(new Vector3());
    const points = new Map<number, InstanceType<typeof Vector3>>();
    for (let i = 0; i < mesh.geometry.attributes.position!.count; i++) {
      const v = vertex(i);
      if (v.distanceTo(center) < 0.075) points.set(i, v);
    }
    const edges: [number, number, number][] = [];
    for (let i = 0; i < indices.count; i++) {
      const a = indices.getX(i),
        b = indices.getX(i % 3 === 2 ? i - 2 : i + 1);
      if (!points.has(a) || !points.has(b)) continue;
      const d = points.get(a)!.distanceTo(points.get(b)!);
      if (d > 0.0001) edges.push([a, b, d]);
    }
    expect(edges.length).toBeGreaterThan(100);
    return { side, points, edges };
  });
  // Measure the rendered inner contour at rest and peak inhalation. A
  // bent silhouette can have perfectly valid bone lengths and edge strain.
  const { ninjaIdle } = await import('../../apps/creator/src/aniguard/ninja');
  mixer.clipAction(ninjaIdle(scene)).play();
  for (const time of [0, 1.6, 3.2]) {
    mixer.setTime(time);
    scene.updateMatrixWorld(true);
    for (const { side, points, edges } of probes) {
      const joint = (name: string) => scene.getObjectByName(side + name)!.getWorldPosition(new Vector3());
      const center = joint('LowerArm');
      const length = center.distanceTo(joint('Hand'));
      const axis = joint('Hand').sub(joint('UpperArm')).normalize();
      const front = new Vector3(0, 0, 1).projectOnPlane(axis).normalize();
      for (const i of points.keys()) points.set(i, vertex(i).sub(center).divideScalar(length));
      const profile = (offset: number) => {
        let depth = -Infinity;
        for (const [a, b] of edges) {
          const p = points.get(a)!, q = points.get(b)!;
          const start = p.dot(axis), span = q.dot(axis) - start;
          if (Math.abs(span) < 1e-8) continue;
          const t = (offset - start) / span;
          if (t >= 0 && t <= 1) depth = Math.max(depth, p.clone().lerp(q, t).dot(front));
        }
        expect(Number.isFinite(depth)).toBe(true);
        return depth;
      };
      const notch = (profile(-0.18) + profile(0.18)) / 2 - profile(0);
      expect(notch).toBeLessThan(0.045);
    }
  }
  mixer.stopAllAction();
  mixer.clipAction(clip).play();
  for (let frame = 0; frame < 48; frame++) {
    mixer.setTime(frame / 24);
    applyPoseCorrectives(mesh);
    scene.updateMatrixWorld(true);
    for (const { points, edges } of probes) {
      for (const i of points.keys()) points.set(i, vertex(i));
      const strain = edges.map(
        ([a, b, d]) => points.get(a)!.distanceTo(points.get(b)!) / d,
      );
      expect(Math.max(...strain)).toBeLessThan(1.5);
      expect(Math.min(...strain)).toBeGreaterThan(0.35);
    }
  }
});

it('loops Ninja Idle with only ribcage motion and planted feet', async () => {
  const { ninjaIdle } = await import('../../apps/creator/src/aniguard/ninja');
  const { AnimationMixer, Vector3 } = await import('three');
  const ankleHeight = rig.getObjectByName('LeftFoot')!.getWorldPosition(new Vector3()).y;
  const clip = ninjaIdle(rig);
  const mixer = new AnimationMixer(rig);
  mixer.clipAction(clip).play();
  const at = (name: string) => rig.getObjectByName(name)!.getWorldPosition(new Vector3());
  try {
    mixer.setTime(0);
    const fixed = ['Head', 'LeftHand', 'RightHand', 'LeftFoot', 'RightFoot', 'Hips'];
    for (const side of ['Left', 'Right']) {
      expect(at(side + 'Foot').y).toBeCloseTo(ankleHeight, 5);
      expect(at(side + 'Foot').z).toBeCloseTo(at('Hips').z, 5);
    }
    const start = fixed.map(at);
    const chest = at('Chest');
    let excursion = 0;
    for (let i = 0; i <= 96; i++) {
      mixer.setTime(i / 24);
      fixed.forEach((name, j) => expect(at(name).distanceTo(start[j]!)).toBeLessThan(0.0003));
      excursion = Math.max(excursion, at('Chest').distanceTo(chest));
    }
    expect(excursion).toBeGreaterThan(0.004);
    expect(excursion).toBeLessThan(0.007);
    expect(at('Chest').distanceTo(chest)).toBeLessThan(1e-6);
  } finally {
    mixer.stopAllAction();
    mixer.uncacheRoot(rig);
  }
});

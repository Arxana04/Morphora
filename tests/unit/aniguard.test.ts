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

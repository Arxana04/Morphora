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

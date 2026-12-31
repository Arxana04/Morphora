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

it('loops Ninja Sprint with planted toes, flight intervals, low torso and both wrists behind the hips', async () => {
  const { ninjaSprint } = await import('../../apps/creator/src/aniguard/ninja');
  const { AnimationMixer, Vector3 } = await import('three');
  const library = await parseMotionClips(bytes);
  const sprint = library.find((c) => c.name === 'Sprint_Forward')!;
  const original = sprint.clone();
  const clip = ninjaSprint(library, rig);
  expect(clip.name).toBe('Ninja_Sprint');
  checkClip(clip, rig);
  expect(sprint.tracks.map((t) => t.values)).toEqual(original.tracks.map((t) => t.values));
  expect(clip.duration).toBeGreaterThanOrEqual(0.65);
  expect(clip.duration).toBeLessThanOrEqual(0.85);
  for (const track of clip.tracks) {
    const size = track.getValueSize();
    for (let j = 0; j < size; j++)
      expect(track.values[j]).toBeCloseTo(track.values[track.values.length - size + j]!, 4);
  }
  const mixer = new AnimationMixer(rig);
  mixer.clipAction(clip).play();
  const at = (id: string) => rig.getObjectByName(id)!.getWorldPosition(new Vector3());
  try {
    const floor = at('LeftToes').y;
    const scale = rig.getObjectByName('Hips')!.getWorldScale(new Vector3()).z;
    const speed = (clip.userData.sprint as { speed: number }).speed * scale;
    let air = 0;
    const contact = [0, 0];
    for (let i = 0; i < 192; i++) {
      mixer.setTime((i * clip.duration) / 192);
      const neck = at('Neck').sub(at('Hips'));
      expect((Math.atan2(neck.z, neck.y) * 180) / Math.PI).toBeGreaterThan(34);
      expect(at('Head').z - at('Hips').z).toBeGreaterThan(0.19);
      if (['Left', 'Right'].every((side) => at(side + 'Toes').y > floor + 0.015)) air++;
      for (const [index, side] of ['Left', 'Right'].entries()) {
        expect(at(side + 'Hand').z - at('Hips').z).toBeLessThan(-0.1);
        for (const [parent, child] of [
          ['UpperLeg', 'LowerLeg'],
          ['LowerLeg', 'Foot'],
          ['UpperArm', 'LowerArm'],
          ['LowerArm', 'Hand'],
        ] as const) {
          const length = rig.getObjectByName(side + child)!.position.length();
          const world = rig.getObjectByName(side + parent)!.getWorldScale(new Vector3());
          expect(at(side + parent).distanceTo(at(side + child))).toBeCloseTo(length * world.y, 2);
        }
        const toe = at(side + 'Toes');
        expect(toe.y).toBeGreaterThanOrEqual(floor - 0.002);
        const p = (i / 192 + index * 0.5) % 1;
        if (!p) contact[index] = toe.z;
        if (p <= 0.15625) {
          expect(Math.abs(toe.y - floor)).toBeLessThan(0.002);
          expect(Math.abs(toe.z + speed * p * clip.duration - contact[index]!)).toBeLessThan(0.003);
        }
      }
    }
    expect(air).toBeGreaterThan(40);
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
      expect(track.values[j]).toBeCloseTo(track.values[track.values.length - width + j]!, 5);
  }
  const mixer = new AnimationMixer(rig);
  mixer.clipAction(clip).play();
  const at = (name: string) => rig.getObjectByName(name)!.getWorldPosition(new Vector3());
  try {
    const feet = ['LeftFoot', 'RightFoot'];
    mixer.setTime(0);
    const start = feet.map(at);
    const standing = at('Hips').y;
    const arms = ['Left', 'Right'].map((side) => ({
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
        feet.forEach((name, j) => expect(at(name).distanceTo(start[j]!)).toBeLessThan(0.001));
      if (i === 18) {
        expect(at('Hips').y).toBeGreaterThan(standing + 0.32);
        expect(at('LeftLowerLeg').y).toBeGreaterThan(at('RightLowerLeg').y + 0.2);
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
  const { fitAlexArms } = await import('../../packages/character-assembler/src/alexArms');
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
  const { bindPoseCorrectives, applyPoseCorrectives } =
    await import('../../packages/character-assembler/src/upperFit');
  bindPoseCorrectives(scene);
  expect(mesh.geometry).not.toBe(original);
  scene.updateMatrixWorld(true);
  const indices = mesh.geometry.index!;
  const vertex = (i: number) =>
    mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld);
  const mixer = new AnimationMixer(scene);
  const clip = ninjaJump(await parseMotionClips(bytes), scene);
  const probes = ['Left', 'Right'].map((side) => {
    const center = scene.getObjectByName(side + 'LowerArm')!.getWorldPosition(new Vector3());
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
      const joint = (name: string) =>
        scene.getObjectByName(side + name)!.getWorldPosition(new Vector3());
      const center = joint('LowerArm');
      const length = center.distanceTo(joint('Hand'));
      const axis = joint('Hand').sub(joint('UpperArm')).normalize();
      const front = new Vector3(0, 0, 1).projectOnPlane(axis).normalize();
      for (const i of points.keys()) points.set(i, vertex(i).sub(center).divideScalar(length));
      const profile = (offset: number) => {
        let depth = -Infinity;
        for (const [a, b] of edges) {
          const p = points.get(a)!,
            q = points.get(b)!;
          const start = p.dot(axis),
            span = q.dot(axis) - start;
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
  const { ninjaSprint } = await import('../../apps/creator/src/aniguard/ninja');
  const stride = ninjaSprint(await parseMotionClips(bytes), scene);
  for (const motion of [clip, stride]) {
    mixer.clipAction(motion).play();
    for (let frame = 0; frame < 48; frame++) {
      mixer.setTime(motion === clip ? frame / 24 : (motion.duration * frame) / 48);
      applyPoseCorrectives(mesh);
      scene.updateMatrixWorld(true);
      for (const { points, edges } of probes) {
        for (const i of points.keys()) points.set(i, vertex(i));
        const strain = edges.map(([a, b, d]) => points.get(a)!.distanceTo(points.get(b)!) / d);
        expect(Math.max(...strain)).toBeLessThan(1.5);
        expect(Math.min(...strain)).toBeGreaterThan(0.35);
      }
    }
    mixer.stopAllAction();
  }
});

it('preserves legacy Ninja Idle with only ribcage motion and planted feet', async () => {
  const { ninjaIdleV1: ninjaIdle } = await import('../../apps/creator/src/aniguard/ninja');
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

it('matches sprint transition endpoints and retains the V1 fallback', async () => {
  const { ninjaSprint, ninjaSprintV1, SPRINT_START, SPRINT_STOP } =
    await import('../../apps/creator/src/aniguard/ninja');
  const library = await parseMotionClips(bytes);
  const loop = ninjaSprint(library, rig);
  expect(ninjaSprintV1(library, rig).duration).toBe(library[3]!.duration);
  for (const id of [SPRINT_START, SPRINT_STOP]) {
    const transition = ninjaSprint(library, rig, id);
    expect(transition.duration).not.toBe(loop.duration);
    transition.tracks.forEach((track, i) => {
      const n = track.getValueSize();
      const offset = id === SPRINT_START ? track.values.length - n : 0;
      for (let j = 0; j < n; j++)
        expect(track.values[offset + j]).toBeCloseTo(loop.tracks[i]!.values[j]!, 5);
    });
  }
  const moving = ninjaSprint(library, rig, loop.name, true);
  expect(moving.tracks[0]!.values.at(-1)).toBeCloseTo(3.9, 2);
});

it.each(['sprint', 'idles'])(
  'checks %s garment clearance against estimated limb cores',
  async (mode) => {
    const { ninjaSprint } = await import('../../apps/creator/src/aniguard/ninja');
    const { bakeCloth } = await import('../../apps/creator/src/aniguard/cloth');
    const { SkinnedMesh, AnimationMixer, Vector3, Line3 } = await import('three');
    const { idles, ninjaIdle } = await import('../../apps/creator/src/aniguard/idle');
    const clips =
      mode === 'sprint'
        ? [ninjaSprint(await parseMotionClips(bytes), rig)]
        : idles.map((id) => ninjaIdle(rig, id));
    const garments: InstanceType<typeof SkinnedMesh>[] = [];
    rig.traverse((o) => {
      if (o instanceof SkinnedMesh && /tee|short/i.test(o.name)) {
        o.userData.morphoraSlot = /tee/i.test(o.name) ? 'upperClothing' : 'lowerClothing';
        garments.push(o);
      }
    });
    expect(garments).toHaveLength(2);
    const release = bakeCloth(rig, clips[0]!, clips.slice(1));
    const mixer = new AnimationMixer(rig);
    const at = (name: string) => rig.getObjectByName(name)!.getWorldPosition(new Vector3());
    const point = new Vector3(),
      nearest = new Vector3();
    try {
      for (const clip of clips) {
        mixer.clipAction(clip).play();
        for (let frame = 0; frame < 36; frame++) {
          mixer.setTime((clip.duration * frame) / 36);
          rig.updateMatrixWorld(true);
          for (const mesh of garments) {
            const shirt = /tee/i.test(mesh.name);
            const axes = ['Left', 'Right'].map(
              (side) =>
                new Line3(
                  at(side + (shirt ? 'UpperArm' : 'UpperLeg')),
                  at(side + (shirt ? 'LowerArm' : 'LowerLeg')),
                ),
            );
            let clearance = Infinity;
            for (let i = 0; i < mesh.geometry.attributes.position!.count; i += 3) {
              mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
              for (const axis of axes) {
                axis.closestPointToPoint(point, true, nearest);
                clearance = Math.min(clearance, point.distanceTo(nearest));
              }
            }
            expect(clearance, mesh.name + ' frame ' + frame).toBeGreaterThan(shirt ? 0.035 : 0.055);
          }
        }
        mixer.stopAllAction();
      }
    } finally {
      mixer.stopAllAction();
      mixer.uncacheRoot(rig);
      release();
      garments.forEach((o) => delete o.userData.morphoraSlot);
    }
  },
);

it('grounds each Shinobi stance through the full cycle and replants one foot at a time', async () => {
  const { capturePose, idles, idleTransition, ninjaIdle } =
    await import('../../apps/creator/src/aniguard/idle');
  const { AnimationMixer, Vector3, Quaternion, LoopOnce } = await import('three');
  const mixer = new AnimationMixer(rig);
  const at = (name: string) => rig.getObjectByName(name)!.getWorldPosition(new Vector3());
  const feet = ['LeftFoot', 'RightFoot', 'LeftToes', 'RightToes'];
  const floor = feet.map((n) => at(n).y);
  const poses = [];
  const widths = [];
  for (const id of idles) {
    const clip = ninjaIdle(rig, id);
    checkClip(clip, rig);
    for (const track of clip.tracks) {
      const n = track.getValueSize();
      for (let j = 0; j < n; j++) expect(track.values[j]).toBeCloseTo(track.values.at(j - n)!, 5);
      if (n === 4) {
        let max = 0;
        for (let i = n; i < track.values.length; i += n)
          max = Math.max(
            max,
            new Quaternion()
              .fromArray(track.values, i - n)
              .angleTo(new Quaternion().fromArray(track.values, i)),
          );
        expect(max).toBeLessThan(0.06);
      }
    }
    mixer.clipAction(clip).play();
    mixer.setTime(0);
    poses.push(capturePose(rig));
    const planted = feet.map(at);
    widths.push(planted[0]!.distanceTo(planted[1]!));
    const hip = at('Hips'),
      head = at('Head');
    let shift = 0,
      look = 0,
      drift = 0;
    for (let i = 0; i < clip.duration * 48; i++) {
      mixer.setTime(i / 48);
      shift = Math.max(shift, hip.distanceTo(at('Hips')));
      look = Math.max(look, head.distanceTo(at('Head')));
      for (const [j, name] of feet.entries()) {
        drift = Math.max(drift, at(name).distanceTo(planted[j]!), Math.abs(at(name).y - floor[j]!));
      }
    }
    expect(drift).toBeLessThan(0.0005);
    expect(shift).toBeGreaterThan(0.002);
    expect(look).toBeGreaterThan(0.002);
    mixer.stopAllAction();
  }
  expect(widths[2]).toBeGreaterThan(widths[1]!);
  expect(widths[1]).toBeGreaterThan(widths[0]!);
  for (const [a, b] of [
    [0, 1],
    [1, 2],
    [2, 0],
    [0, 3],
    [3, 0],
  ] as const) {
    const step = idleTransition(rig, poses[a]!, poses[b]!);
    const action = mixer.clipAction(step).setLoop(LoopOnce, 1).play();
    action.clampWhenFinished = true;
    let previous: ReturnType<typeof at>[] = [];
    for (let i = 0; i <= 60; i++) {
      mixer.setTime((i * step.duration) / 60);
      const points = feet.slice(0, 2).map(at);
      const support = i <= 30 ? 1 : 0;
      if (i !== 0 && i !== 31)
        expect(points[support]!.distanceTo(previous[support]!)).toBeLessThan(0.001);
      for (const [j, v] of points.entries()) expect(v.y).toBeGreaterThan(floor[j]! - 0.001);
      previous = points;
    }
    mixer.stopAllAction();
  }
});
it('retargets Shinobi idles on available Naruto collection bind poses', async () => {
  const { idles, ninjaIdle } = await import('../../apps/creator/src/aniguard/idle');
  const { AnimationMixer, Vector3 } = await import('three');
  const loader = new GLTFLoader();
  loader.register((parser) => ({
    name: 'RigOnly',
    beforeRoot() {
      parser.json.materials = parser.json.materials.map(() => ({}));
      return Promise.resolve();
    },
  }));
  for (const name of ['Naruto', 'Sakura', 'Kakashi', 'Itachi']) {
    const { scene } = await loader.parseAsync(
      Uint8Array.from(readFileSync('review/studio-cast/' + name + '.glb')).buffer,
      '',
    );
    const mixer = new AnimationMixer(scene);
    for (const id of idles) {
      const clip = ninjaIdle(scene, id);
      mixer.clipAction(clip).play();
      mixer.setTime(0);
      const foot = scene.getObjectByName('RightFoot')!;
      const start = foot.getWorldPosition(new Vector3());
      for (let i = 1; i < 24; i++) {
        mixer.setTime((clip.duration * i) / 24);
        const chest = scene.getObjectByName('UpperChest')!;
        for (const side of ['Left', 'Right']) {
          const joint = (part: string) =>
            chest.worldToLocal(scene.getObjectByName(side + part)!.getWorldPosition(new Vector3()));
          const axis = joint('LowerArm').sub(joint('UpperArm')).normalize();
          const spread = (Math.asin(Math.abs(axis.x)) * 180) / Math.PI;
          const target = id === idles[3] && side === 'Left' ? 17 : [7, 13, 21, 7][idles.indexOf(id)]!;
          expect(Math.abs(spread - target), name + ' ' + id + ' ' + side).toBeLessThan(3);
        }
        expect(foot.getWorldPosition(new Vector3()).distanceTo(start)).toBeLessThan(0.001);
      }
      mixer.stopAllAction();
    }
  }
});

it('uses a reachable pocket wrist anchor only on equipped lower clothing', async () => {
  const { ninjaIdle, idles } = await import('../../apps/creator/src/aniguard/idle');
  const { Object3D, AnimationMixer, Vector3 } = await import('three');
  const hips = rig.getObjectByName('Hips')!,
    wrist = rig.getObjectByName('LeftHand')!;
  const socket = new Object3D(),
    garment = new Object3D();
  socket.userData.idlePocketWrist = 'LeftHand';
  socket.position.set(0.186, -0.028, 0.084);
  hips.add(garment);
  garment.add(socket);
  const mixer = new AnimationMixer(rig);
  try {
    for (const enabled of [false, true]) {
      garment.userData.morphoraSlot = enabled ? 'lowerClothing' : 'upperClothing';
      const clip = ninjaIdle(rig, idles[3]);
      mixer.clipAction(clip).play();
      let error = 0;
      for (let i = 0; i < 24; i++) {
        mixer.setTime((i * clip.duration) / 24);
        error = Math.max(
          error,
          wrist.getWorldPosition(new Vector3()).distanceTo(socket.getWorldPosition(new Vector3())),
        );
      }
      if (enabled) expect(error).toBeLessThan(0.001);
      else expect(error).toBeGreaterThan(0.004);
      mixer.stopAllAction();
    }
  } finally {
    mixer.stopAllAction();
    hips.remove(garment);
  }
});

it('keeps the relaxed pose and speech independent of eyelid closure', async () => {
  const { resolveEyelids } = await import('../../packages/character-assembler/src/eyelids');
  const { blinkWeight } = await import('../../packages/character-assembler/src/blink');
  const { expressions } = await import('@character-studio/shared-types');
  const base = { ...expressions.relaxed.face, ...expressions.aa.face };
  const original = { ...base };
  for (const phase of [0, .125, .25, .4, .5, .65, .8, 1]) {
    const weight = blinkWeight(phase);
    const lids = resolveEyelids({ ...base, eyeCloseLeft: weight, eyeWide: 1 });
    expect(lids.left).toBe(weight);
    expect(lids.right).toBe(0);
    expect(lids.relax).toBe(1);
    expect(lids.opening).toBe(0);
    expect(lids.corrections).toContain('eyeWide');
  }
  expect(base).toEqual(original);
  expect(resolveEyelids({ eyeCloseRight: 2 }).right).toBe(1);
  expect(() => resolveEyelids({ eyeRelax: NaN })).toThrow(/eyeRelax/);
});

it('anchors both ends of each authored aperture and keeps the seam inside it', async () => {
  const { eyeContours, resolveContour } = await import('../../packages/character-assembler/src/eyeContours');
  const { resolveEyelids } = await import('../../packages/character-assembler/src/eyelids');
  const { expressions } = await import('@character-studio/shared-types');
  for (const base of [eyeContours(false,false), eyeContours(false,true), eyeContours(true,false),
    eyeContours(true,false,'female_ruby_doll_v1'), eyeContours(true,false,'female_pink_doll_v1')]) {
    const state = new Float32Array(68);
    for (const { face } of Object.values(expressions)) {
      resolveContour(base, resolveEyelids(face), state);
      base.forEach((p,i) => {
        const top = state[i*4]!, bottom = state[i*4+1]!, seam = state[i*4+2]!;
        expect(top).toBeLessThanOrEqual(seam);
        expect(seam).toBeLessThanOrEqual(bottom);
        if (i === 0 || i === 16) {
          expect(top).toBeCloseTo(p.upper, 3);
          expect(bottom).toEqual(top);
        } else expect(bottom).toBeGreaterThan(top);
      });
    }
  }
  const alex = eyeContours(false,true);
  const out = new Float32Array(68);
  resolveContour(alex,resolveEyelids(expressions.relaxed.face),out);
  // Reference values from the authored portrait aperture: corners first, then the middle of each lid.
  expect([alex[0]!.x, alex[16]!.x]).toEqual([194, 450]);
  expect(alex[0]!.upper).toBeCloseTo(313, 3);
  expect(alex[16]!.upper).toBeCloseTo(376, 3);
  expect(alex[8]!.upper).toBeCloseTo(330.73, 1);
  expect(alex[8]!.lower).toBeCloseTo(424.12, 1);
  // Relaxed lowers the upper lid by about 6px and lifts the lower one by about 1.5px.
  const chord = (out[0]!+out[64]!)/2;
  expect(chord-out[32]!).toBeCloseTo(7.96, 1);
  expect(out[33]!-chord).toBeCloseTo(78.1, 1);
  expect((out[33]!-out[32]!)/(alex[8]!.lower-alex[8]!.upper)).toBeCloseTo(.92,2);
});

it('rebinds edited corners and documents independent wink contact', async () => {
  const { portraitAnatomy } = await import('@character-studio/character-assembler');
  const { neutralFace, expressions } = await import('@character-studio/shared-types');
  const design = {...neutralFace(), eyeTilt: .5, eyeSpacing: -.4, eyeSize: .3};
  const id = 'body_male_alex_v2';
  const rest = portraitAnatomy(id,'original',design,true,expressions.relaxed.face);
  const wink = portraitAnatomy(id,'original',design,true,{...expressions.relaxed.face,eyeCloseLeft:1});
  if (!rest.supported || !wink.supported) throw Error('Missing Alex calibration');
  expect(wink.eyes[0]).toEqual(rest.eyes[0]);
  expect(wink.eyes[1]!.inner).toEqual(rest.eyes[1]!.inner);
  expect(wink.eyes[1]!.outer).toEqual(rest.eyes[1]!.outer);
  for (const sample of wink.eyes[1]!.lids) {
    expect(sample.upper).toEqual(sample.closed);
    expect(sample.lower).toEqual(sample.closed);
  }
  expect(portraitAnatomy(id,'replacement',design,true).supported).toBe(false);
});

import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import * as T from 'three';
import { AssetLoader } from '@character-studio/asset-loader';
import { AssetRegistry } from '@character-studio/asset-registry';
import { spawnCharacter } from '@character-studio/character-runtime';
import { readNpz, readSomaMotion, retargetSoma, SOMA_HANDS, SOMA_JOINTS, SOMA_LEGS, type SomaMotion } from '@character-studio/motion-retarget';
import { createDefaultCharacterConfig, defaultUpperClothing } from '@character-studio/shared-types';
import { withAlexPreview } from '../../apps/creator/src/runtime/runtimeBridge';
import manifest from '../../assets/registry.json';

const file = () => Uint8Array.from(readFileSync('tests/fixtures/kimodo-wave.npz')).buffer;
/** One uncompressed entry, enough for the reader. */
function storedZip(name: string, data: Uint8Array) {
  const label = new TextEncoder().encode(name), n = label.length, start = 30 + n, central = start + data.length;
  const out = new Uint8Array(central + 46 + n + 22), v = new DataView(out.buffer);
  v.setUint32(0, 0x04034b50, true); v.setUint16(26, n, true); out.set(label, 30); out.set(data, start);
  v.setUint32(central, 0x02014b50, true); v.setUint32(central + 20, data.length, true); v.setUint32(central + 24, data.length, true);
  v.setUint16(central + 28, n, true); out.set(label, central + 46);
  const end = central + 46 + n;
  v.setUint32(end, 0x06054b50, true); v.setUint16(end + 10, 1, true); v.setUint32(end + 16, central, true);
  return out.buffer;
}
let motion: SomaMotion;
beforeAll(async () => { motion = await readSomaMotion(file()); });

async function actor(gender: 'male' | 'female') {
  const registry = withAlexPreview(new AssetRegistry(manifest));
  const loader = new AssetLoader({ fetchImpl: async (input) => new Response(new Uint8Array(readFileSync(String(input).replace('/assets/alex-preview/', 'review/alex-v2/creator-dev/').replace('creator-dev/upper-r1/', 'upper-r1/models/').replace(/^\//, '')))) });
  const config = createDefaultCharacterConfig(gender, gender === 'male' ? 'male_lean' : 'female_slim');
  config.body.assetId = gender === 'male' ? 'body_male_alex_v2' : 'body_female_anya_v2';
  config.body.assetVersion = '2.0.0';
  config.slots.upperClothing = defaultUpperClothing(config.body.assetId);
  return (await spawnCharacter({ registry, loader, config })).object3D;
}
const locate = (root: T.Object3D, name: string) => root.getObjectByName(name)!.getWorldPosition(new T.Vector3());

/** Source ankle in metres, from the SOMA skeleton itself. */
function ankle(side: 'Left' | 'Right', f: number) {
  const p = new T.Vector3().fromArray(motion.root, f * 3);
  SOMA_LEGS[side].joints.forEach((j, k) => {
    const m = new T.Matrix3().fromArray(motion.rotations, (f * SOMA_JOINTS + j) * 9).transpose();
    p.add(new T.Vector3(...SOMA_LEGS[side].offsets[k]!).applyMatrix3(m));
  });
  return p;
}

describe('Kimodo files', () => {
  it('reads a real generated clip and skips its text field', async () => {
    const arrays = await readNpz(file());
    expect([...arrays.keys()].sort()).toEqual(['fps', 'soma_global_rots', 'soma_hip_y', 'soma_root_pos']);
    expect(motion).toMatchObject({ frames: 120, fps: 30 });
  });
  it('rejects other files, truncation and inflated sizes', async () => {
    await expect(readSomaMotion(new ArrayBuffer(8))).rejects.toThrow('not a .npz');
    await expect(readSomaMotion(file().slice(0, 9000))).rejects.toThrow();
    const header = "'shape': (".repeat(20_000);
    const npy = new Uint8Array(12 + header.length);
    npy.set([0x93, 78, 85, 77, 80, 89, 2, 0]);
    new DataView(npy.buffer).setUint32(8, header.length, true);
    npy.set(new TextEncoder().encode(header), 12);
    await expect(readNpz(storedZip('a.npy', npy))).rejects.toThrow('damaged');
    const lying = file();
    const v = new DataView(lying);
    const directory = v.getUint32(lying.byteLength - 6, true);
    v.setUint32(directory + 24, 64, true);
    await expect(readNpz(lying)).rejects.toThrow('damaged');
  });
});

describe.each(['male', 'female'] as const)('retargeting to the %s body', (gender) => {
  it('waves the right hand, keeps bones rigid and feet planted', async () => {
    const root = await actor(gender);
    root.updateMatrixWorld(true);
    const hipRest = locate(root, 'Hips');
    const armLength = locate(root, 'RightUpperArm').distanceTo(locate(root, 'RightLowerArm'));
    const ankleRest = { Left: locate(root, 'LeftFoot'), Right: locate(root, 'RightFoot') };
    const clip = retargetSoma(root, motion, { name: 'Wave' });
    expect(clip.validate()).toBe(true);
    expect(clip.duration).toBeCloseTo(119 / 30, 4);
    const mixer = new T.AnimationMixer(root);
    mixer.clipAction(clip).play();
    const ratio = hipRest.y / motion.hipHeight;
    const right: number[] = [], left: number[] = [];
    let worst = 0;
    for (let f = 0; f < 119; f += 3) {
      mixer.setTime(f / 30);
      root.updateMatrixWorld(true);
      right.push(locate(root, 'RightHand').y);
      left.push(locate(root, 'LeftHand').y);
      expect(locate(root, 'RightUpperArm').distanceTo(locate(root, 'RightLowerArm'))).toBeCloseTo(armLength, 4);
      for (const side of ['Left', 'Right'] as const) {
        const want = ankle(side, f).setX(ankle(side, f).x - motion.root[0]!).setZ(ankle(side, f).z - motion.root[2]!).multiplyScalar(ratio);
        const restAnkle = (motion.hipHeight - 0.938) * ratio;
        want.y += ankleRest[side].y - restAnkle;
        want.x += hipRest.x;
        want.z += hipRest.z;
        worst = Math.max(worst, locate(root, side + 'Foot').distanceTo(want));
      }
    }
    expect(Math.max(...right)).toBeGreaterThan(locate(root, 'Head').y);
    expect(Math.max(...left)).toBeLessThan(locate(root, 'Chest').y);
    expect(worst).toBeLessThan(0.012);
  });

  it('reproduces the rest pose of the arms from a T-pose source', async () => {
    const root = await actor(gender);
    const still: SomaMotion = { frames: 2, fps: 30, hipHeight: motion.hipHeight,
      rotations: Float32Array.from({ length: 2 * SOMA_JOINTS * 9 }, (_, i) => (i % 9) % 4 === 0 ? 1 : 0),
      root: Float32Array.from([0, motion.hipHeight, 0, 0, motion.hipHeight, 0]) };
    const mixer = new T.AnimationMixer(root);
    mixer.clipAction(retargetSoma(root, still, { name: 'T' })).play();
    mixer.setTime(0);
    root.updateMatrixWorld(true);
    for (const [side, x] of [['Left', 1], ['Right', -1]] as const) {
      const arm = locate(root, side + 'Hand').sub(locate(root, side + 'UpperArm')).normalize();
      expect(arm.x * x).toBeGreaterThan(0.999);
    }
  });

  it('stays on the spot and closes a loop when asked', async () => {
    const root = await actor(gender);
    const clip = retargetSoma(root, motion, { name: 'Loop', inPlace: true, loop: true });
    const mixer = new T.AnimationMixer(root);
    const rest = locate(root, 'Hips');
    mixer.clipAction(clip).play();
    for (const t of [0, 1, 2, 3]) {
      mixer.setTime(t);
      root.updateMatrixWorld(true);
      const p = locate(root, 'Hips');
      expect(Math.hypot(p.x - rest.x, p.z - rest.z)).toBeLessThan(1e-4);
    }
    for (const track of clip.tracks) {
      const n = track.getValueSize(), last = track.values.length - n;
      const dot = n === 4 ? Math.abs([0, 1, 2, 3].reduce((s, i) => s + track.values[i]! * track.values[last + i]!, 0)) : 1;
      expect(dot).toBeCloseTo(1, 4);
      if (n === 3) for (let i = 0; i < 3; i++) expect(track.values[last + i]).toBeCloseTo(track.values[i]!, 4);
    }
  });
});

describe.each(['male', 'female'] as const)('hands on the %s body', (gender) => {
  const palm = (root: T.Object3D, side: 'Left' | 'Right') => {
    const at = (n: string) => locate(root, side[0] + n);
    const along = at('Middle0').sub(locate(root, side + 'Hand')).normalize();
    return { along, normal: along.clone().cross(at('Index0').sub(at('Little0'))).multiplyScalar(side === 'Left' ? 1 : -1).normalize() };
  };
  it('turns palms exactly as the source does', async () => {
    const root = await actor(gender);
    const mixer = new T.AnimationMixer(root);
    mixer.clipAction(retargetSoma(root, motion, { name: 'wave' })).play();
    for (const f of [0, 45, 90]) {
      mixer.setTime(f / motion.fps);
      root.updateMatrixWorld(true);
      for (const side of ['Left', 'Right'] as const) {
        const [along, across] = SOMA_HANDS[side].map((v) => new T.Vector3().fromArray(v)) as [T.Vector3, T.Vector3];
        const turn = new T.Matrix3().fromArray(motion.rotations, (f * SOMA_JOINTS + (side === 'Left' ? 14 : 42)) * 9).transpose();
        const normal = along.clone().cross(across).multiplyScalar(side === 'Left' ? 1 : -1).applyMatrix3(turn).normalize();
        expect(palm(root, side).normal.angleTo(normal)).toBeLessThan(0.02);
      }
    }
  });
  it('curls fingers toward the palm and keeps them still', async () => {
    const root = await actor(gender);
    const clip = retargetSoma(root, motion, { name: 'wave' });
    expect(clip.tracks.filter((t) => /^[LR](Thumb|Index|Middle|Ring|Little)\d/.test(t.name))).toHaveLength(30);
    const mixer = new T.AnimationMixer(root);
    mixer.clipAction(clip).play();
    mixer.setTime(1);
    root.updateMatrixWorld(true);
    for (const side of ['Left', 'Right'] as const) for (const finger of ['Index', 'Middle', 'Ring', 'Little']) {
      const [a, b, c] = [0, 1, 2].map((i) => locate(root, side[0] + finger + i)) as [T.Vector3, T.Vector3, T.Vector3];
      const { along, normal } = palm(root, side);
      expect(c.clone().sub(b).normalize().dot(normal)).toBeGreaterThan(b.clone().sub(a).normalize().dot(normal) + 0.1);
      expect(c.sub(b).dot(along)).toBeGreaterThan(0);
    }
  });
  it('holds hands outside the hips when the source presses them in', async () => {
    // Arms straight down and slightly inward, as a slimmer body would hold them.
    const rotations = new Float32Array(2 * SOMA_JOINTS * 9);
    const m = new T.Matrix4();
    for (let f = 0; f < 2; f++) for (let j = 0; j < SOMA_JOINTS; j++) {
      m.identity();
      if (j >= 12 && j <= 38) m.makeRotationZ(-Math.PI / 2 - 0.12);
      if (j >= 40 && j <= 66) m.makeRotationZ(Math.PI / 2 + 0.12);
      new T.Matrix3().setFromMatrix4(m).transpose().toArray(rotations, (f * SOMA_JOINTS + j) * 9);
    }
    const hang: SomaMotion = { frames: 2, fps: 30, rotations, root: new Float32Array([0, motion.hipHeight, 0, 0, motion.hipHeight, 0]), hipHeight: motion.hipHeight };
    const root = await actor(gender);
    const mixer = new T.AnimationMixer(root);
    mixer.clipAction(retargetSoma(root, hang, { name: 'hang' })).play();
    mixer.setTime(0);
    root.updateMatrixWorld(true);
    for (const side of ['Left', 'Right'] as const) {
      const axis = new T.Line3(locate(root, side + 'UpperLeg'), locate(root, side + 'LowerLeg'));
      const knuckle = locate(root, side[0] + 'Middle0');
      expect(axis.closestPointToPoint(knuckle, true, new T.Vector3()).distanceTo(knuckle)).toBeGreaterThan(0.075);
    }
  });
});

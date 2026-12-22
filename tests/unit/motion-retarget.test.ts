import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import * as T from 'three';
import { AssetLoader } from '@character-studio/asset-loader';
import { AssetRegistry } from '@character-studio/asset-registry';
import { spawnCharacter } from '@character-studio/character-runtime';
import { readNpz, readSomaMotion, retargetSoma, SOMA_JOINTS, SOMA_LEGS, type SomaMotion } from '@character-studio/motion-retarget';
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

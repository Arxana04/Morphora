import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AssetLoader } from '@character-studio/asset-loader';
import { AssetRegistry } from '@character-studio/asset-registry';
import { spawnCharacter, type SpawnedCharacter } from '@character-studio/character-runtime';
import { exportCharacterGlb } from '@character-studio/character-exporter';
import { limbs, poseAnimation, samplePoseClip, type Limb } from '@character-studio/rigging';
import {
  anatomyJoints, bodyPose, bodyPoseIds, bodyPoses, CharacterConfigSchema, copySide, createDefaultCharacterConfig, editPose, expressions, faceChannels, handJoints, handPoseIds, jointIds, mirrorPose, poseSchema, restPose,
  type CharacterPose, type JointAngles, type Motion, type PoseClip,
} from '@character-studio/shared-types';
import { withAlexPreview } from '../../apps/creator/src/runtime/runtimeBridge';
import { TOOLS } from '../../packages/morphora-mcp/lib/mcp-server.mjs';
import manifest from '../../assets/registry.json';

const file = (url: string) => new Uint8Array(readFileSync(url.replace('/assets/alex-preview/', 'review/alex-v2/creator-dev/').replace('creator-dev/upper-r1/', 'upper-r1/models/').replace(/^\//, '')));
const bodies = {} as Record<'Alex' | 'Anya', SpawnedCharacter>;
async function load(gender: 'male' | 'female', pose?: CharacterPose) {
  const registry = withAlexPreview(new AssetRegistry(manifest));
  const loader = new AssetLoader({ fetchImpl: async (url) => new Response(file(String(url))) });
  const config = createDefaultCharacterConfig(gender, gender === 'male' ? 'male_lean' : 'female_slim');
  Object.assign(config.body, { assetId: gender === 'male' ? 'body_male_alex_v2' : 'body_female_anya_v2', assetVersion: '2.0.0' });
  config.slots.upperClothing = config.slots.lowerClothing = null;
  if (pose) config.pose = pose;
  return spawnCharacter({ registry, loader, config });
}
beforeAll(async () => {
  bodies.Alex = await load('male');
  bodies.Anya = await load('female');
}, 60_000);

const skinOf = (c: SpawnedCharacter) => {
  let skin!: THREE.SkinnedMesh;
  c.object3D.traverse((n) => { if (n instanceof THREE.SkinnedMesh && /^(Alex|Anya)Body$/.test(n.name)) skin = n; });
  return skin;
};
/** Middle of the skin that hangs on a bone. On Anya the finger bones lie beside the fingers. */
const skinAt = (c: SpawnedCharacter, bone: string) => {
  c.object3D.updateMatrixWorld(true);
  const skin = skinOf(c), { skinIndex, skinWeight } = skin.geometry.attributes, slot = skin.skeleton.bones.findIndex((b) => b.name === bone);
  const sum = new THREE.Vector3(), v = new THREE.Vector3();
  let n = 0;
  for (let i = 0; i < skinIndex!.count; i++) for (let k = 0; k < 4; k++) if (skinIndex!.getComponent(i, k) === slot && skinWeight!.getComponent(i, k) > 0.6) {
    sum.add(skin.getVertexPosition(i, v).applyMatrix4(skin.matrixWorld));
    n++;
  }
  return sum.divideScalar(n);
};
const at = (c: SpawnedCharacter, bone: string) => {
  c.object3D.updateMatrixWorld(true);
  return c.object3D.getObjectByName(bone)!.getWorldPosition(new THREE.Vector3());
};
const pose = (joints: CharacterPose['joints'], face: CharacterPose['face'] = {}): CharacterPose => ({ version: 1, joints, face });

describe.each(['Alex', 'Anya'] as const)('AnatomyGuard on %s', (name) => {
  it('finds every joint, and every joint moves its own skin', () => {
    const c = bodies[name], skin = skinOf(c);
    expect([...c.rig!.joints.keys()].sort()).toEqual([...jointIds].sort());
    const { skinIndex, skinWeight } = skin.geometry.attributes;
    const load: Record<string, number> = {};
    for (let i = 0; i < skinIndex!.count; i++) for (let k = 0; k < 4; k++) {
      const bone = skin.skeleton.bones[skinIndex!.getComponent(i, k)]!.name;
      load[bone] = (load[bone] ?? 0) + skinWeight!.getComponent(i, k);
    }
    for (const bone of [...jointIds.map((id) => anatomyJoints[id]!.bone), 'Jaw']) expect(load[bone], bone).toBeGreaterThan(3);
  });

  it('keeps the authored rest pose exactly', () => {
    const c = bodies[name], before = c.allBones.map((b) => b.matrix.clone());
    c.pose(restPose());
    const base = Object.fromEntries(jointIds.map((id) => [id, c.rig!.angles(id)]));
    for (const id of jointIds) {
      const q = c.rig!.quaternion(id, base[id]!);
      expect(q.angleTo(c.rig!.joints.get(id)!.rest), id).toBeLessThan(1e-3);
    }
    c.object3D.updateMatrixWorld(true);
    c.allBones.forEach((b, i) => b.matrix.elements.forEach((v, k) => expect(v).toBeCloseTo(before[i]!.elements[k]!, 5)));
  });

  it('sweeps every motion of every joint through its whole range and reads it back', () => {
    const c = bodies[name], rig = c.rig!;
    for (const id of jointIds) for (const [motion, { range }] of Object.entries(anatomyJoints[id]!.motions) as [Motion, { range: readonly [number, number] }][])
      for (const value of [range[0], (range[0] + range[1]) / 2, range[1]]) {
        const angles: JointAngles = { [motion]: value }, q = rig.quaternion(id, angles);
        expect(q.length()).toBeCloseTo(1, 5);
        const back = rig.read(id, q, rig.angles(id, { joints: { [id]: angles } }));
        expect(rig.quaternion(id, back).angleTo(q), `${id}.${motion}=${value}`).toBeLessThan(0.02);
      }
  });

  it('bends the right way on both sides', () => {
    const c = bodies[name], point = (bone: string) => (/\d$/.test(bone) ? skinAt : at)(c, bone), rest = (bone: string) => { c.pose(undefined); return point(bone); };
    const move = (joints: CharacterPose['joints'], bone: string) => {
      const from = rest(bone);
      c.pose(pose(joints));
      return point(bone).sub(from);
    };
    for (const [side, out] of [['left', 1], ['right', -1]] as const) {
      const S = side === 'left' ? 'Left' : 'Right', F = S[0]!;
      expect(move({ [side + 'UpperArm']: { flex: 90, side: 0 } }, S + 'Hand').z).toBeGreaterThan(0.3);
      expect(move({ [side + 'LowerArm']: { flex: 90 } }, S + 'Hand').z).toBeGreaterThan(0.12);
      expect(move({ [side + 'UpperLeg']: { flex: 90 } }, S + 'Foot').z).toBeGreaterThan(0.4);
      expect(move({ [side + 'UpperLeg']: { side: 40 } }, S + 'Foot').x * out).toBeGreaterThan(0.3);
      const knee = move({ [side + 'LowerLeg']: { flex: 90 } }, S + 'Foot');
      expect(knee.z).toBeLessThan(-0.2);
      expect(move({ [side + 'Foot']: { flex: 20 } }, S + 'Toes').y).toBeGreaterThan(0.02);
      expect(move({ [side + 'Shoulder']: { flex: 25 } }, S + 'UpperArm').y).toBeGreaterThan(0.02);
      // A curled finger comes toward the palm, which faces the body.
      expect(move({ [side + 'Index0']: { flex: 80 } }, F + 'Index2').x * out).toBeLessThan(-0.01);
      expect(move({ [side + 'Index0']: { side: 20 } }, F + 'Index2').z).toBeGreaterThan(0.003);
      expect(move({ [side + 'Little0']: { side: 20 } }, F + 'Little2').z).toBeLessThan(-0.002);
    }
    expect(move({ head: { flex: 20 } }, 'LeftEye').z).toBeGreaterThan(0);
    expect(move({ head: { twist: 40 } }, 'LeftEye').z).toBeLessThan(0);
    c.pose(undefined);
  });

  it('keeps the skin of a hand together in every hand shape', () => {
    const c = bodies[name], skin = skinOf(c), index = skin.geometry.index!, { skinIndex } = skin.geometry.attributes;
    const hand = new Set(skin.skeleton.bones.flatMap((b, i) => (/^L(Thumb|Index|Middle|Ring|Little)\d$/.test(b.name) ? [i] : [])));
    const edges: [number, number][] = [];
    for (let i = 0; i < index.count; i += 3) for (let k = 0; k < 3; k++) {
      const a = index.getX(i + k), b = index.getX(i + ((k + 1) % 3));
      if (hand.has(skinIndex!.getX(a)) && hand.has(skinIndex!.getX(b))) edges.push([a, b]);
    }
    const v = new THREE.Vector3(), w = new THREE.Vector3();
    const lengths = () => { c.object3D.updateMatrixWorld(true); return edges.map(([a, b]) => skin.getVertexPosition(a, v).distanceTo(skin.getVertexPosition(b, w))); };
    c.pose(undefined);
    const before = lengths();
    for (const id of handPoseIds) {
      c.pose(pose(handJoints('left', id)));
      const longest = Math.max(...lengths().map((l, i) => l - before[i]!));
      expect(longest, id).toBeLessThan(0.012);
    }
    c.pose(undefined);
  });

  it('gives a level T-pose from either rest stance', () => {
    const c = bodies[name];
    c.pose(bodyPose('tPose'));
    for (const [S, out] of [['Left', 1], ['Right', -1]] as const) {
      const arm = at(c, S + 'LowerArm').sub(at(c, S + 'UpperArm')).normalize();
      expect(arm.x * out).toBeGreaterThan(0.98);
    }
    c.pose(undefined);
  });

  it('mirrors into a symmetrical pose', () => {
    const c = bodies[name], one = editPose(undefined, { joints: { leftUpperArm: { flex: 60, side: 30, twist: 20 }, leftLowerArm: { flex: 70 }, spine: { side: 10, twist: 8 }, ...handJoints('left', 'point') } }).pose;
    c.pose(one);
    const a = at(c, 'LIndex2');
    c.pose(mirrorPose(one));
    const b = at(c, 'RIndex2');
    expect(b.distanceTo(a.setX(-a.x))).toBeLessThan(0.012);
    expect(mirrorPose(mirrorPose(one))).toEqual(one);
    c.pose(undefined);
  });

  it('places hands and feet by bending only the joints of that limb', () => {
    const c = bodies[name];
    for (const [limb, delta] of [['leftHand', [-0.05, 0.2, 0.2]], ['rightHand', [0.06, 0.22, 0.24]], ['leftFoot', [0.05, 0.25, 0.25]], ['rightFoot', [0, 0.2, 0.2]]] as [Limb, number[]][]) {
      c.pose(undefined);
      const bone = anatomyJoints[limbs[limb][2]]!.bone, target = at(c, bone).add(new THREE.Vector3(...delta));
      const joints = c.rig!.reach(limb, target, restPose());
      expect(Object.keys(joints)).toEqual([limbs[limb][0], limbs[limb][1]]);
      c.pose(editPose(undefined, { joints }).pose);
      expect(at(c, bone).distanceTo(target), limb).toBeLessThan(0.003);
      // Out of reach it stretches toward the target and stays inside the limits.
      const far = editPose(undefined, { joints: c.rig!.reach(limb, new THREE.Vector3(0, 0.6, 9), restPose()) });
      expect(far.warnings).toEqual([]);
    }
    c.pose(undefined);
  });

  it('drops the chin with the jaw and leaves the rest of the head alone', () => {
    const c = bodies[name], skin = skinOf(c), p = new THREE.Vector3();
    const heights = () => {
      c.object3D.updateMatrixWorld(true);
      return Array.from({ length: skin.geometry.attributes.position!.count }, (_, i) => skin.getVertexPosition(i, p).y);
    };
    c.pose(undefined);
    const before = heights();
    c.pose(pose({}, { jawOpen: 1 }));
    const drop = heights().map((y, i) => before[i]! - y), moved = drop.filter((d) => Math.abs(d) > 0.001);
    expect(Math.max(...drop)).toBeGreaterThan(0.01);
    expect(moved.length).toBeGreaterThan(30);
    expect(moved.length).toBeLessThan(before.length * 0.12);
    c.pose(undefined);
  });

  it('exports the pose and the hand-made animation as clips that load back', async () => {
    const c = bodies[name];
    const clip: PoseClip = { version: 1, duration: 1.2, loop: true, keys: [{ time: 0, pose: bodyPose('standing') }, { time: 0.5, pose: bodyPose('wave') }] };
    const wave = poseAnimation(c.rig!, clip, 'Pose_Animation');
    expect(wave.duration).toBeCloseTo(1.2);
    expect(wave.validate()).toBe(true);
    const names = wave.tracks.map((t) => t.name);
    for (const track of ['LeftUpperArm.quaternion', 'LIndex1.quaternion', 'Jaw.quaternion', 'LeftEye.quaternion', 'Hips.position']) expect(names).toContain(track);
    // The first and last frames meet, so a loop has no jump.
    for (const track of wave.tracks) {
      const size = track.getValueSize(), last = track.values.length - size;
      for (let i = 0; i < size; i++) expect(Math.abs(track.values[i]!)).toBeCloseTo(Math.abs(track.values[last + i]!), 4);
    }
    const result = await exportCharacterGlb(c, { reviewMotion: wave });
    expect(result.buffer.byteLength).toBeGreaterThan(100_000);
  }, 30_000);
});

describe('AnatomyGuard poses', () => {
  it('stops at human limits and says so', () => {
    const { pose: made, warnings } = editPose(undefined, { joints: { leftLowerArm: { flex: -40 }, head: { twist: 170 }, leftLowerLeg: { side: 5 }, tail: { flex: 1 } } as never, face: { jawOpen: 3, wings: 1 } });
    expect(made.joints).toEqual({ leftLowerArm: { flex: 0 }, head: { twist: 40 }, leftLowerLeg: {} });
    expect(made.face).toEqual({ jawOpen: 1 });
    expect(warnings).toHaveLength(6);
    expect(poseSchema.safeParse({ version: 1, joints: { leftLowerArm: { flex: -40 } }, face: {} }).success).toBe(false);
  });
  it('ships libraries that need no correction', () => {
    for (const id of bodyPoseIds) {
      const made = bodyPose(id);
      expect(editPose(undefined, made).warnings, id).toEqual([]);
      expect(poseSchema.safeParse(made).success, id).toBe(true);
      expect(bodyPoses[id].label).toBeTruthy();
    }
    for (const id of handPoseIds) expect(editPose(undefined, { joints: handJoints('right', id) }).warnings, id).toEqual([]);
    for (const [id, { face }] of Object.entries(expressions)) expect(editPose(undefined, { face }).warnings, id).toEqual([]);
    for (const { range } of Object.values(faceChannels)) expect(range[0]).toBeLessThanOrEqual(0);
  });
  it('copies one hand to the other', () => {
    const made = copySide(pose(handJoints('left', 'peace')), 'left');
    expect(made.joints.rightIndex0).toEqual(made.joints.leftIndex0);
  });
  it('blends keys and closes a loop', () => {
    const clip: PoseClip = { version: 1, duration: 1, loop: true, keys: [{ time: 0.25, pose: pose({ head: { twist: 0 } }) }, { time: 0.75, pose: pose({ head: { twist: 40 } }, { jawOpen: 1 }) }] };
    expect(samplePoseClip(clip, 0.5).joints.head!.twist).toBeCloseTo(20);
    expect(samplePoseClip(clip, 0).joints.head!.twist).toBeCloseTo(20);
    expect(samplePoseClip({ ...clip, loop: false }, 1).face.jawOpen).toBe(1);
  });
  it('saves with the character and comes back when it is spawned', async () => {
    const saved = CharacterConfigSchema.parse({ ...createDefaultCharacterConfig('male', 'male_lean'), pose: bodyPose('tPose') });
    expect(saved.pose).toEqual(bodyPose('tPose'));
    const c = await load('male', bodyPose('tPose'));
    expect(at(c, 'LeftHand').y).toBeGreaterThan(at(c, 'LeftUpperArm').y - 0.1);
  }, 30_000);
});

it('offers assistants exactly the poses, hands, expressions and face controls the rig has', () => {
  type Schema = { enum?: string[]; properties: Record<string, Schema> };
  const { properties } = TOOLS.find((t: { name: string }) => t.name === 'morphora_pose')!.inputSchema as unknown as Schema;
  expect(properties.body!.enum).toEqual(bodyPoseIds);
  expect(properties.hands!.properties.both!.enum).toEqual(handPoseIds);
  expect(properties.expression!.enum).toEqual(Object.keys(expressions));
  expect(Object.keys(properties.face!.properties)).toEqual(Object.keys(faceChannels));
  expect(Object.keys(properties.reach!.properties)).toEqual(Object.keys(limbs));
});

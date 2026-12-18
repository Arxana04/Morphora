import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { assertSelfContainedGlb, parseUntrustedGlb } from '@character-studio/asset-loader';
import { HUMANOID_V1_SOCKETS, type HumanoidBoneName } from '@character-studio/rigging';
import { PropManager, MAX_PROPS, MAX_PROP_SIZE } from '../../apps/creator/src/runtime/props';
import { makeTriangleGlb } from './glb-fixture';

describe('untrusted GLB import', () => {
  it('accepts a self-contained GLB and reports its stats', async () => {
    const model = await parseUntrustedGlb(makeTriangleGlb(), { label: 'tri' });
    expect(model.meshCount).toBe(1);
    expect(model.triangleCount).toBe(1);
    model.dispose();
  });

  it('rejects external buffer and image URIs before parsing', () => {
    expect(() => assertSelfContainedGlb(makeTriangleGlb({ externalBufferUri: 'https://evil.example/x.bin' }), 'x')).toThrow(/external/i);
    expect(() => assertSelfContainedGlb(makeTriangleGlb({ externalImageUri: '../../secret.png' }), 'x')).toThrow(/external/i);
  });

  it('rejects files that are not GLB 2.0 or are truncated', () => {
    expect(() => assertSelfContainedGlb(new TextEncoder().encode('{"asset":{"version":"2.0"}}').buffer as ArrayBuffer)).toThrow();
    const glb = makeTriangleGlb();
    expect(() => assertSelfContainedGlb(glb.slice(0, glb.byteLength - 8))).toThrow(/truncated/);
    const v1 = glb.slice(0);
    new DataView(v1).setUint32(4, 1, true);
    expect(() => assertSelfContainedGlb(v1)).toThrow(/only glTF 2.0/);
  });
});

function makeBoneMap() {
  const root = new THREE.Group();
  root.scale.setScalar(0.01); // like a centimetre-scaled rig
  const boneMap: Partial<Record<HumanoidBoneName, THREE.Bone>> = {};
  for (const socket of HUMANOID_V1_SOCKETS) {
    if (boneMap[socket.parentBone]) continue;
    const bone = new THREE.Bone();
    bone.name = socket.parentBone;
    root.add(bone);
    boneMap[socket.parentBone] = bone;
  }
  return { root, boneMap };
}

function worldSize(object: THREE.Object3D) {
  object.updateWorldMatrix(true, true);
  const size = new THREE.Box3().setFromObject(object).getSize(new THREE.Vector3());
  return Math.max(size.x, size.y, size.z);
}

describe('PropManager', () => {
  it('places props beside the character at the requested real-world size', async () => {
    const manager = new PropManager();
    const mount = new THREE.Group();
    manager.bind(mount, {});
    const prop = await manager.add(makeTriangleGlb({ scale: 5 }), { name: 'Big', size: 0.8, source: 'upload' });
    expect(prop.placement).toBe('ground');
    expect(mount.children).toHaveLength(1);
    expect(worldSize(mount.children[0]!)).toBeCloseTo(0.8, 4);
  });

  it('attaches to a socket bone and compensates for the rig scale', async () => {
    const manager = new PropManager();
    const { root, boneMap } = makeBoneMap();
    const mount = new THREE.Group();
    mount.add(root);
    manager.bind(mount, boneMap);
    const prop = await manager.add(makeTriangleGlb(), { name: 'Sword', placement: 'hand_r', size: 0.5, source: 'agent' });
    const socket = HUMANOID_V1_SOCKETS.find((s) => s.name === 'socket_hand_r')!;
    const bone = boneMap[socket.parentBone]!;
    expect(bone.children).toHaveLength(1);
    expect(worldSize(bone.children[0]!)).toBeCloseTo(0.5, 4);

    manager.update(prop.id, { placement: 'back', size: 99 });
    const back = boneMap[HUMANOID_V1_SOCKETS.find((s) => s.name === 'socket_back')!.parentBone]!;
    expect(back.children).toHaveLength(1);
    expect(manager.list()[0]!.size).toBe(MAX_PROP_SIZE);
  });

  it('re-attaches props when the character reloads and falls back to the ground without bones', async () => {
    const manager = new PropManager();
    const first = makeBoneMap();
    manager.bind(new THREE.Group(), first.boneMap);
    await manager.add(makeTriangleGlb(), { name: 'Hat', placement: 'head_top', source: 'upload' });
    const second = makeBoneMap();
    const mount = new THREE.Group();
    manager.bind(mount, second.boneMap);
    const headBone = second.boneMap[HUMANOID_V1_SOCKETS.find((s) => s.name === 'socket_head_top')!.parentBone]!;
    expect(headBone.children).toHaveLength(1);
    const oldHead = first.boneMap[HUMANOID_V1_SOCKETS.find((s) => s.name === 'socket_head_top')!.parentBone]!;
    expect(oldHead.children).toHaveLength(0);

    const bare = new THREE.Group();
    manager.bind(bare, null);
    expect(bare.children).toHaveLength(1);
  });

  it('notifies subscribers, removes props and enforces the prop limit', async () => {
    const manager = new PropManager();
    manager.bind(new THREE.Group(), {});
    const seen: number[] = [];
    manager.subscribe((props) => seen.push(props.length));
    const ids: string[] = [];
    for (let i = 0; i < MAX_PROPS; i++) ids.push((await manager.add(makeTriangleGlb(), { name: `p${i}`, source: 'upload' })).id);
    await expect(manager.add(makeTriangleGlb(), { name: 'one too many', source: 'upload' })).rejects.toThrow(/up to/);
    expect(manager.remove(ids[0]!)).toBe(true);
    expect(manager.remove('nope')).toBe(false);
    expect(() => manager.update('nope', { size: 1 })).toThrow(/No imported model/);
    expect(() => manager.update(ids[1]!, { size: Number.NaN })).toThrow(/finite/);
    expect(seen[0]).toBe(0);
    expect(seen.at(-1)).toBe(MAX_PROPS - 1);
  });

  it('rejects unsafe models without adding anything', async () => {
    const manager = new PropManager();
    manager.bind(new THREE.Group(), {});
    await expect(
      manager.add(makeTriangleGlb({ externalBufferUri: 'file:///etc/passwd' }), { name: 'bad', source: 'agent' }),
    ).rejects.toThrow();
    expect(manager.list()).toHaveLength(0);
  });
});

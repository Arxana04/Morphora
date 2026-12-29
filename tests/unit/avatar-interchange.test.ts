import { describe, expect, it } from 'vitest';
import { Bone, Group, Vector3 } from 'three';
import { avatarJson, avatarRestPose, recolorVrm, studioVrm } from '../../packages/character-exporter/src/vrm';
import { writeVrma } from '../../packages/character-exporter/src/vrma';
import { checkPuppet, clampValues, moveLayer, noSway, readLayerProject, readPuppet, rigLayers, roomFor, savePuppet, writePuppet } from '@character-studio/puppet';
import { loomDirectory } from '../../apps/creator/src/puppet/layered';
import { psdRole } from '../../apps/creator/src/puppet/layeredPsd';

const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
function layer(order: number, role: string, b = box(0.3, 0.1, 0.4, 0.55)) {
  const uvs = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
  return {
    order, role, id: 'id' + order, sourceName: role, texture: 'textures/' + order + '.png',
    bounds: b, opacity: 1, blendMode: 'normal', side: 'right', weights: { head: 1, body: 0, gaze: 1, physics: 0.8 },
    mesh: { uvs, triangles: [0, 1, 2, 0, 2, 3], points: uvs.map(({ x, y }) => ({ x: b.x + x * b.width, y: b.y + y * b.height })) },
  };
}
const face = layer(0, 'face'), white = layer(1, 'eyeWhite', box(0.35, 0.35, 0.10, 0.08)), iris = layer(2, 'iris', box(0.37, 0.36, 0.05, 0.06));
const raw = { version: 4, name: 'Sky', canvas: { width: 600, height: 800 }, anchors: {}, layers: [iris, face, white] };
const atlas = { size: 512, places: [0, 1, 2, 3].map((i) => box(i * 100, 0, 100, 100)) };
const picture = { type: 'image/png' as const, bytes: new Uint8Array(8), size: atlas.size };

describe('PuppetLoom and PSD', () => {
  it('keeps normalized positions, draw order, UVs, anatomical side and iris masks', () => {
    const p = readLayerProject(raw), { input } = rigLayers(p, atlas);
    const puppet = readPuppet(writePuppet({ ...input, pictures: [picture] }));
    expect(puppet.header.parts.map((part) => part.id)).toEqual(['face', 'eyeWhite', 'iris']);
    const { left, right, top } = puppet.header.canvas;
    const eye = puppet.layers[2]!;
    expect(eye.part.eye).toBe(0);
    expect(eye.part.clip).toBe('eyeWhite');
    expect(eye.uvs[0]).toBeCloseTo(200 / 512, 7);
    expect(eye.uvs[3]).toBe(0);
    expect((eye.points[0]! - left) / (right - left)).toBeCloseTo(0.37, 6);
    expect(eye.points[1]! / top).toBeCloseTo(0.64, 6);
    const moved = moveLayer(puppet, eye, clampValues({ 'gaze.x': 1, 'head.yaw': 12 }), noSway(), roomFor(eye));
    expect(moved.points[0]).toBeGreaterThan(eye.points[0]!);
    expect(checkPuppet(puppet)).toEqual([]);
  });
  it('respects missing functions and keeps authored closed eyes on re-save', () => {
    const closed = layer(3, 'eyeClosed', white.bounds);
    const project = { ...raw, layers: [...raw.layers, closed] };
    const { input } = rigLayers(readLayerProject(project), atlas);
    const file = writePuppet({ ...input, pictures: [picture] });
    const parts = readPuppet(savePuppet(readPuppet(file))).header.parts;
    expect(parts[3]!.fade).toEqual({ channel: 'eye.left', reverse: false });
    expect(parts[2]!.fade?.reverse).toBe(true);
    const disabled = rigLayers(readLayerProject({ ...project, runtime: { features: { blink: false, headTurn: false, gaze: false, hairPhysics: false } } }), atlas);
    expect(disabled.input.limits.yaw).toBe(0);
    expect(disabled.input.layers[3]!.visible).toBe(false);
    expect(disabled.input.layers[2]!.eye).toBeUndefined();
    expect(disabled.input.layers[0]!.sway).toBeUndefined();
  });
  it('rejects bad paths, duplicate identities, broken calibration and invalid mesh data', () => {
    for (const texture of ['../a.png', '/x.png', 'data:image/png;base64,x.png', 'https://host.com/a.png', 'a\\b.png', '%2e%2e/x.png']) {
      expect(() => readLayerProject({ ...raw, layers: [{ ...iris, texture }] })).toThrow(/PNG/);
    }
    for (const bad of [
      { ...raw, version: 8 }, { ...raw, layers: [iris, iris] }, { ...raw, layers: [{ ...iris, clipLayerId: 'none' }] },
      { ...raw, layers: [{ ...iris, mesh: { ...iris.mesh, triangles: [0, 1, 4] } }] },
      { ...raw, layers: [{ ...iris, mesh: { ...iris.mesh, influences: { head: [1] } } }] },
      { ...raw, layers: [{ ...iris, mesh: { ...iris.mesh, uvs: [] } }] },
    ]) expect(() => readLayerProject(bad)).toThrow();
    const manifest = new File(['{}'], 'puppetloom.json');
    expect(() => loomDirectory([manifest, manifest])).toThrow(/one exported folder/);
    expect(loomDirectory([manifest]).get('textures/missing.png')).toBeUndefined();
  });
  it('classifies common PSD names without turning unnamed layers into face parts', () => {
    expect(['hair_back', '眉', 'iris_l', 'eye_closed_R', 'front hair', '口', 'Layer 18'].map(psdRole))
      .toEqual(['backHair', 'eyebrow', 'iris', 'eyeClosed', 'frontHair', 'mouth', 'unknown']);
  });
});

function glb(data: object) {
  const json = new TextEncoder().encode(JSON.stringify(data));
  const n = 4 * Math.ceil(json.length / 4), bytes = new Uint8Array(32 + n), view = new DataView(bytes.buffer);
  [0x46546c67, 2, bytes.length, n, 0x4e4f534a].forEach((v, i) => view.setUint32(i * 4, v, true));
  bytes.fill(32, 20, 20 + n); bytes.set(json, 20);
  view.setUint32(20 + n, 4, true); view.setUint32(24 + n, 0x004e4942, true);
  bytes.set([36, 15, 90, 240], 28 + n);
  return bytes.buffer;
}

describe('VRM 1.0 interchange', () => {
  it('restores both arm segments to a T pose in parent space', () => {
    const scene = new Group(); scene.rotation.y = 0.2;
    for (const side of ['Left', 'Right']) {
      const upper = new Bone(), lower = new Bone(), hand = new Bone();
      upper.name = side + 'UpperArm'; lower.name = side + 'LowerArm'; hand.name = side + 'Hand';
      scene.add(upper); upper.add(lower); lower.add(hand);
      lower.position.set(0.04, -0.26, 0.02); hand.position.set(0.03, -0.20, -0.02);
    }
    avatarRestPose(scene);
    const right = scene.getObjectByName('RightHand')!.getWorldPosition(new Vector3());
    const left = scene.getObjectByName('LeftHand')!.getWorldPosition(new Vector3());
    expect(left.x).toBeGreaterThan(0.46); expect(right.x).toBeCloseTo(-left.x, 6);
    expect(right.y).toBeCloseTo(0, 6); expect(left.z).toBeCloseTo(0, 6);
  });
  it('does not substitute an unrelated model for a missing skeleton or version', () => {
    expect(() => studioVrm(glb({ nodes: [] }), 'Face', 'Artist', false)).toThrow(/required humanoid/);
    expect(() => recolorVrm(glb({ nodes: [] }), {})).toThrow(/VRM 1.0/);
    expect(() => recolorVrm(glb({ nodes: [], extensions: { VRMC_vrm: { meta: {} } } }), {})).toThrow(/permit modification/);
    expect(() => avatarJson(new ArrayBuffer(16))).toThrow(/complete/);
  });
  it('edits only the chosen color, leaving the binary, texture, opacity, license and custom extensions alone', () => {
    const original = { nodes: [], extensions: { VRMC_vrm: { meta: { authors: ['Artist'], modification: 'allowModification' } }, vendor: { key: 111 } },
      materials: [{ pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 0.45], baseColorTexture: { index: 42 } } }] };
    const source = glb(original), colored = recolorVrm(source, { 0: [0.125, 0.25, 0.75] });
    expect(avatarJson(source)).toEqual(original);
    expect(avatarJson(colored).extensions).toEqual(original.extensions);
    expect(avatarJson(colored).materials![0]!.pbrMetallicRoughness).toEqual({ baseColorFactor: [0.125, 0.25, 0.75, 0.45], baseColorTexture: { index: 42 } });
    expect(new Uint8Array(colored.slice(-12))).toEqual(new Uint8Array(source.slice(-12)));
    expect(() => recolorVrm(source, { 1: [0, 1, 0] })).toThrow(/Invalid/);
  });
  it('writes normalized VRMA keys and excludes eye rotations, meshes and texture data', () => {
    const bones = [{ name: 'hips', position: [0, 1, 0] }, { name: 'head', position: [0, 0.5, 0], parent: 'hips' }];
    const key = { time: 3, rotation: {}, expression: {} };
    expect(() => writeVrma(bones, [key, key])).toThrow(/different times/);
    const result = writeVrma(bones, [key, { time: 3.5, rotation: { head: [0, 30, 0] }, expression: { happy: 0.8, lookLeft: 1 } }]);
    const json = avatarJson(result);
    expect(json.extensions?.VRMC_vrm_animation).toMatchObject({ specVersion: '1.0', expressions: { preset: { happy: { node: 2 } } } });
    expect(json.nodes).toHaveLength(3); expect(json.meshes).toBeUndefined();
    const start = new DataView(result).getUint32(12, true) + 28;
    expect([...new Float32Array(result, start, 2)]).toEqual([0, 0.5]);
    expect(new Float32Array(result, start)[7]).toBeCloseTo(Math.sin(Math.PI / 12), 6);
  });
});

describe('Artwork precision and compatibility', () => {
  it('retains corrected source vertices and recovers paint outside an outline when safe', async () => {
    const { coverEdges } = await import('../../apps/creator/src/puppet/artGrid');
    const l = readLayerProject(raw).layers[0]!;
    l.mesh.influences = { head: [0, 1, 1, 0] };
    l.mesh.points[0]!.x += 0.1;
    const original = l.mesh;
    expect(coverEdges(l, 50, 100, { left: 1000 })).toBe(false);
    expect(l.mesh).toBe(original);
    l.mesh.points[0]!.x -= 0.1;
    expect(coverEdges(l, 50, 100, { left: 1 })).toBe(false);
    expect(coverEdges(l, 50, 100, { left: 1000 })).toBe(true);
    expect(l.mesh.points.length).toBeGreaterThan(4);
    expect(l.mesh.influences?.head?.[0]).toBe(0);
    expect(l.mesh.influences?.head?.at(-1)).toBe(1);
  });

  it('opens sliced buffers and keeps version 1 saves usable while rejecting contradictory versions', () => {
    const { input } = rigLayers(readLayerProject(raw),atlas);
    const file = writePuppet({ ...input, pictures: [picture] });
    const padded = Buffer.concat([Buffer.alloc(9), Buffer.from(file), Buffer.alloc(13)]);
    const result = readPuppet(padded.subarray(9,9+file.byteLength));
    expect(result.header.version).toBe(2);
    expect(result.layers[0]!.points).toEqual(input.layers[0]!.points);
    expect(readPuppet(savePuppet(result)).header.resolution).toEqual(raw.canvas);
    const old = writePuppet({ ...input, resolution: undefined, pictures: [picture] });
    expect(readPuppet(old).header.version).toBe(1);
    new DataView(file.buffer).setUint32(4,1,true);
    expect(() => readPuppet(file)).toThrow(/versions/);
  });
});

describe('PuppetLoom input sessions', () => {
  it('samples smoothly, respects held poses and round-trips left and right channels at 30 fps', async () => {
    const { writeLoomPerformance, readLoomPerformance, samplePerformance } = await import('@character-studio/puppet');
    const clip = { mode: 'linear' as const, keys: [{ time: 0, values: {} }, { time: 1, values: { 'head.yaw': 30, 'eye.left': 1, 'arm.right': 75 } }] };
    expect(samplePerformance(clip, 0.25)['head.yaw']).toBe(7.5);
    expect(samplePerformance({ ...clip, mode: 'hold' },0.25)).toEqual({});
    const data = writeLoomPerformance(clip,'Test');
    expect(data.events).toHaveLength(31);
    expect(data.events[15]!.source.motion).toMatchObject({ blinkRight: .5, blinkLeft: 0, armLeft: .5, headYaw: .5 });
    const { performance, notes } = readLoomPerformance(data);
    expect(samplePerformance(performance,0.5)).toMatchObject({ 'eye.left': .5, 'head.yaw':15, 'arm.right':37.5 });
    expect(notes).toEqual([]);
  });
  it('mixes simultaneous inputs by priority, expires transient changes and releases a source', async () => {
    const { readLoomPerformance, samplePerformance } = await import('@character-studio/puppet');
    const data = { version: 1, durationMs: 900, events: [
      { op: 'set', atMs: 100, source: { id:'base', motion:{ headYaw: -1 }, priority: 10 } },
      { op: 'set', atMs: 200, source: { id:'override', motion:{ headYaw: 1 }, priority: 70, blend:.75, ttlMs:100 } },
      { op: 'trigger', atMs: 350, behaviorId:'pose' },
      { op: 'release', atMs: 500, sourceId:'base' },
    ] };
    const { performance, notes } = readLoomPerformance(data);
    expect([0,.15,.2,.3,.5].map((t) => samplePerformance(performance,t)['head.yaw'] ?? 0)).toEqual([0,-30,15,-30,0]);
    expect(notes.some((n) => n.includes('triggers'))).toBe(true);
    expect(() => readLoomPerformance({ ...data, events: [...data.events].reverse() })).toThrow(/order/);
    expect(() => readLoomPerformance({ ...data, durationMs: 121000 })).toThrow(/120 seconds/);
    expect(() => readLoomPerformance({ ...data, events: [{ atMs: 100, op:'set', source: { id:'bad', motion: { headYaw: 8 } } }] })).toThrow();
  });
});

describe('Avatar controls and performance transfer', () => {
  it('positions wrists without changing segment lengths, including rotated parents and both anatomical sides', async () => {
    const { reachArm, armOffset } = await import('../../apps/creator/src/avatars/reach');
    for (const side of ['left','right'] as const) {
      const sign = side === 'left' ? 1 : -1;
      const skeleton = [
        { name: 'hips', position: [0,1,0] },
        { name: side+'UpperArm', parent: 'hips', position: [.2*sign,.3,0] },
        { name: side+'LowerArm', parent: side+'UpperArm', position: [.26*sign,0,0] },
        { name: side+'Hand', parent: side+'LowerArm', position: [.24*sign,0,0] },
      ];
      for (const target of [[.25*sign,.15,.18],[0,-.29,.22],[.12,-.1,.15]] as [number,number,number][]) {
        const r = reachArm(skeleton, { hips: [3,17,-8] }, side, target, -14, false);
        const actual = armOffset(skeleton,r.rotation,side);
        expect(r.error).toBe(0);
        expect(Math.hypot(...target.map((n,i) => n - actual[i]!))).toBeLessThan(0.000005);
      }
      const far = reachArm(skeleton,{},side,[0,0,1],0,false);
      expect(far.error).toBeCloseTo(.5,5);
      expect(Math.hypot(...armOffset(skeleton,far.rotation,side))).toBeCloseTo(.5,5);
      const zero = reachArm(skeleton,{},side,[0,0,0],0,false);
      expect(Math.hypot(...armOffset(skeleton,zero.rotation,side))).toBeCloseTo(.02,5);
    }
  });
  it('mirrors normalized joint angles, curls available fingers and leaves other bones unchanged', async () => {
    const { turnJoint, curlHand } = await import('../../apps/creator/src/avatars/posing');
    const rig = turnJoint({},'rightHand',[6,39,-22],true,['leftHand','rightHand']);
    expect(rig.leftHand).toEqual([6,-39,22]);
    const hand = curlHand(rig,'left',.5,['leftIndexProximal','rightIndexProximal']);
    expect(hand.leftIndexProximal).toEqual([0,0,-32]);
    expect(hand.rightIndexProximal).toBeUndefined();
    expect(hand.rightHand).toEqual(rig.rightHand);
  });
  it('preserves common face channels, signs, gaze and time across a VRM to puppet round trip', async () => {
    const { puppetPerformance, avatarPerformance } = await import('../../apps/creator/src/avatars/retarget');
    const take = puppetPerformance([{ time: 0, rotation: {}, expression: {} },
      { time: 1.25, rotation: { head: [5, -7, 12] }, expression: { happy: .8, blinkLeft: .65 }, gaze: [22.5,-7] }]);
    expect(take.keys[1]!.values).toMatchObject({ 'eye.left': 0, 'eye.right': .65, 'head.pitch': -5, 'gaze.x': .5 });
    const { keys } = avatarPerformance(take,['happy','blinkLeft','blinkRight'],true);
    expect(keys[1]).toMatchObject({ time: 1.25, rotation: { head: [5,-7,12] }, expression: { happy: .8, blinkLeft: .65 }, gaze: [22.5,-7] });
    const file = writeVrma([{name:'hips',position:[0,1,0]},{name:'head',parent:'hips',position:[0,1,0]}],keys);
    expect(avatarJson(file).extensions?.VRMC_vrm_animation).toMatchObject({lookAt:{node:expect.any(Number)}});
  });
});

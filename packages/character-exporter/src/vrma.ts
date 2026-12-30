import { Euler, MathUtils, Quaternion } from 'three';

export type Angles = [number, number, number];
export interface MotionKey {
  time: number;
  rotation: Partial<Record<string, Angles>>;
  expression: Record<string, number>;
  /** LookAt yaw, pitch in degrees. Eye bones and gaze expression tracks are excluded by VRMA. */
  gaze?: [number, number];
}
export interface MotionBone { name: string; parent?: string; position: number[] }
const presets = new Set(['happy', 'angry', 'sad', 'relaxed', 'surprised', 'aa', 'ih', 'ou', 'ee', 'oh', 'blink', 'blinkLeft', 'blinkRight', 'neutral']);

/** Normalized T-pose skeleton and local YXZ angles to VRM Animation 1.0. No avatar pixels or license data. */
export function writeVrma(skeleton: MotionBone[], keys: MotionKey[]) {
  if (keys.length < 2 || keys.length > 512 || keys.some(({ time }, i) =>
    !Number.isFinite(time) || time < 0 || (i && time - keys[i - 1]!.time < 0.001))) {
    throw Error('Set at least two keys at different times.');
  }
  const nodes: { name: string; translation?: number[]; children?: number[] }[] = [];
  const roots: number[] = [], humanBones: Record<string, { node: number }> = Object.create(null);
  const preset: typeof humanBones = Object.create(null), custom: typeof humanBones = Object.create(null);
  for (const { name, position } of skeleton) {
    if (humanBones[name] || position.length !== 3 || !position.every(Number.isFinite)) throw Error('Invalid normalized skeleton.');
    humanBones[name] = { node: nodes.length };
    nodes.push({ name, translation: position });
  }
  if (!humanBones.hips) throw Error('The animation needs a hips bone.');
  for (const { name, parent } of skeleton) {
    const i = humanBones[name]!.node;
    if (parent && humanBones[parent]) (nodes[humanBones[parent]!.node]!.children ??= []).push(i);
    else roots.push(i);
  }
  const data: number[] = [], accessors: object[] = [], bufferViews: object[] = [], channels: object[] = [], samplers: object[] = [];
  const write = (type: string, values: number[]) => {
    if (!values.every(Number.isFinite)) throw Error('Invalid motion sample.');
    const index = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset: data.length * 4, byteLength: values.length * 4 });
    accessors.push({ bufferView: index, componentType: 5126, type, count: keys.length,
      ...(type === 'SCALAR' && { min: [0], max: [values.at(-1)] }) });
    data.push(...values);
    return index;
  };
  const input = write('SCALAR', keys.map((k) => k.time - keys[0]!.time));
  function track(node: number, path: 'rotation' | 'translation', values: number[]) {
    channels.push({ sampler: samplers.length, target: { node, path } });
    samplers.push({ input, interpolation: 'LINEAR', output: write(path === 'rotation' ? 'VEC4' : 'VEC3', values) });
  }
  for (const { name } of skeleton) {
    if (/^(left|right)Eye$/.test(name) || !keys.some((k) => k.rotation[name])) continue;
    let previous: Quaternion | undefined;
    track(humanBones[name]!.node, 'rotation', keys.flatMap((key) => {
      const [x, y, z] = (key.rotation[name] ?? [0, 0, 0]).map(MathUtils.degToRad);
      const q = new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ'));
      if (previous && previous.dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      previous = q;
      return q.toArray();
    }));
  }
  for (const id of new Set(keys.flatMap((k) => Object.keys(k.expression)))) {
    if (['lookLeft', 'lookRight', 'lookUp', 'lookDown'].includes(id)) continue;
    const node = nodes.length;
    (presets.has(id) ? preset : custom)[id] = { node };
    nodes.push({ name: 'Expression_' + node }); roots.push(node);
    track(node, 'translation', keys.flatMap((key) => [MathUtils.clamp(key.expression[id] ?? 0, 0, 1), 0, 0]));
  }
  const lookAt = keys.some((key) => key.gaze) ? { node: nodes.length } : undefined;
  if (lookAt) {
    nodes.push({ name: 'LookAt' }); roots.push(lookAt.node);
    track(lookAt.node, 'rotation', keys.flatMap((key) => {
      const [yaw, pitch] = key.gaze ?? [0,0];
      return new Quaternion().setFromEuler(new Euler(MathUtils.degToRad(pitch), MathUtils.degToRad(yaw), 0, 'YXZ')).toArray();
    }));
  }
  if (!channels.length) throw Error('Adjust a joint or expression before adding a key.');
  const extension = { specVersion: '1.0', humanoid: { humanBones }, lookAt,
    ...(Object.keys(preset).length + Object.keys(custom).length > 0 && { expressions: {
      ...(Object.keys(preset).length && { preset }), ...(Object.keys(custom).length && { custom }),
    } }) };
  const binary = new Float32Array(data);
  const json = new TextEncoder().encode(JSON.stringify({
    asset: { version: '2.0', generator: 'Morphora' }, extensionsUsed: ['VRMC_vrm_animation'],
    extensions: { VRMC_vrm_animation: extension }, scene: 0, scenes: [{ nodes: roots }], nodes,
    animations: [{ name: 'Performance', channels, samplers }], accessors, bufferViews, buffers: [{ byteLength: binary.byteLength }],
  }));
  const size = 4 * Math.ceil(json.byteLength / 4), bytes = new Uint8Array(28 + size + binary.byteLength);
  const view = new DataView(bytes.buffer);
  [0x46546c67, 2, bytes.length, size, 0x4e4f534a].forEach((value, i) => view.setUint32(i * 4, value, true));
  bytes.fill(32, 20, 20 + size); bytes.set(json, 20);
  view.setUint32(20 + size, binary.byteLength, true); view.setUint32(24 + size, 0x004e4942, true);
  bytes.set(new Uint8Array(binary.buffer), 28 + size);
  return bytes.buffer;
}

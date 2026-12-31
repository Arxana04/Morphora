// Builds tiny GLB files by hand for import tests.
export function makeTriangleGlb(options: { externalBufferUri?: string; externalImageUri?: string; scale?: number } = {}): ArrayBuffer {
  const s = options.scale ?? 1;
  const positions = new Float32Array([0, 0, 0, s, 0, 0, 0, s, 0]);
  const bin = new Uint8Array(positions.buffer);
  const json: Record<string, unknown> = {
    asset: { version: '2.0', generator: 'morphora-test' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: 'Triangle' }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [s, s, 0] }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: bin.byteLength }],
    buffers: [options.externalBufferUri ? { byteLength: bin.byteLength, uri: options.externalBufferUri } : { byteLength: bin.byteLength }],
  };
  if (options.externalImageUri) json.images = [{ uri: options.externalImageUri }];
  let jsonBytes = new TextEncoder().encode(JSON.stringify(json));
  const jsonPad = (4 - (jsonBytes.length % 4)) % 4;
  const paddedJson = new Uint8Array(jsonBytes.length + jsonPad).fill(0x20);
  paddedJson.set(jsonBytes);
  jsonBytes = paddedJson;
  const binPad = (4 - (bin.length % 4)) % 4;
  const total = 12 + 8 + jsonBytes.length + 8 + bin.length + binPad;
  const out = new ArrayBuffer(total);
  const view = new DataView(out);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, total, true);
  view.setUint32(12, jsonBytes.length, true);
  view.setUint32(16, 0x4e4f534a, true);
  new Uint8Array(out, 20, jsonBytes.length).set(jsonBytes);
  const binStart = 20 + jsonBytes.length;
  view.setUint32(binStart, bin.length + binPad, true);
  view.setUint32(binStart + 4, 0x004e4942, true);
  new Uint8Array(out, binStart + 8, bin.length).set(bin);
  return out;
}

/** A waving strip whose two bones reuse humanoid names on purpose. */
export function makeAnimatedFlagGlb(): ArrayBuffer {
  const rows = 9;
  const position: number[] = [], joints: number[] = [], weights: number[] = [], index: number[] = [];
  for (let r = 0; r < rows; r++) for (const x of [-0.15, 0.15]) {
    const y = r / (rows - 1), bend = Math.min(1, Math.max(0, (y - 0.2) / 0.6));
    position.push(x, y, 0);
    joints.push(0, 1, 0, 0);
    weights.push(1 - bend, bend, 0, 0);
  }
  for (let r = 0; r < rows - 1; r++) index.push(2 * r, 2 * r + 1, 2 * r + 2, 2 * r + 1, 2 * r + 3, 2 * r + 2);
  const turn = (angle: number) => [0, 0, Math.sin(angle / 2), Math.cos(angle / 2)];
  const bind = (y: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -y, 0, 1];
  const parts: [ArrayLike<number> & ArrayBufferView, object][] = [
    [Float32Array.from(position), { componentType: 5126, type: 'VEC3', count: rows * 2, min: [-0.15, 0, 0], max: [0.15, 1, 0] }],
    [Uint16Array.from(joints), { componentType: 5123, type: 'VEC4', count: rows * 2 }],
    [Float32Array.from(weights), { componentType: 5126, type: 'VEC4', count: rows * 2 }],
    [Uint16Array.from(index), { componentType: 5123, type: 'SCALAR', count: index.length }],
    [Float32Array.from([...bind(0), ...bind(0.5)]), { componentType: 5126, type: 'MAT4', count: 2 }],
    [Float32Array.from([0, 0.25, 0.75, 1]), { componentType: 5126, type: 'SCALAR', count: 4, min: [0], max: [1] }],
    [Float32Array.from([turn(0), turn(1), turn(-1), turn(0)].flat()), { componentType: 5126, type: 'VEC4', count: 4 }],
  ];
  const size = parts.reduce((n, [data]) => n + data.byteLength, 0);
  const views: object[] = [], bin = new Uint8Array(size);
  let at = 0;
  for (const [data] of parts) {
    bin.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), at);
    views.push({ buffer: 0, byteOffset: at, byteLength: data.byteLength });
    at += data.byteLength;
  }
  const json = new TextEncoder().encode(JSON.stringify({
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0, 1] }],
    nodes: [{ name: 'Flag', mesh: 0, skin: 0 }, { name: 'Hips', children: [2] }, { name: 'Head', translation: [0, 0.5, 0] }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, JOINTS_0: 1, WEIGHTS_0: 2 }, indices: 3 }] }],
    skins: [{ joints: [1, 2], inverseBindMatrices: 4 }],
    animations: [{ name: 'Wave', samplers: [{ input: 5, output: 6 }], channels: [{ sampler: 0, target: { node: 2, path: 'rotation' } }] }],
    accessors: parts.map(([, accessor], bufferView) => ({ bufferView, ...accessor })), bufferViews: views, buffers: [{ byteLength: size }],
  }));
  const padded = Math.ceil(json.length / 4) * 4;
  const out = new Uint8Array(28 + padded + size), head = new DataView(out.buffer);
  out.fill(0x20, 20, 20 + padded);
  [0x46546c67, 2, out.length, padded, 0x4e4f534a].forEach((v, i) => head.setUint32(i * 4, v, true));
  out.set(json, 20);
  head.setUint32(20 + padded, size, true);
  head.setUint32(24 + padded, 0x004e4942, true);
  out.set(bin, 28 + padded);
  return out.buffer;
}

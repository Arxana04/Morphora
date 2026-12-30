import { isFacialMorph } from '@character-studio/shared-types';

interface View { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number }
interface Accessor {
  bufferView?: number;
  byteOffset?: number;
  componentType: number;
  type: string;
  count: number;
  sparse?: { count: number; indices: { bufferView: number; componentType: number }; values: { bufferView: number } };
}
interface BinaryScene {
  buffers: { byteLength: number }[];
  bufferViews: View[];
  accessors: Accessor[];
  meshes: {
    extras?: { targetNames?: string[] };
    primitives: { targets?: Record<string, number>[] }[];
  }[];
}

/**
 * Three emits a full body-sized float array for every face action, including normals.
 * Repack only its standalone float VEC3 streams. Preserve accessor numbers, morph
 * order, animation tracks and the original bits of every nonzero delta.
 * Input is the binary output of our GLTFExporter, never a user-supplied file.
 */
export function compactFaceTargets(source: ArrayBuffer): ArrayBuffer {
  const header = new DataView(source);
  const length = header.getUint32(12, true);
  const scene: BinaryScene = JSON.parse(new TextDecoder().decode(new Uint8Array(source, 20, length)));
  if (scene.buffers?.length !== 1 || !scene.meshes) return source;
  const start = 28 + length;
  const chunks = scene.bufferViews.map(v => new Uint8Array(source, start + (v.byteOffset ?? 0), v.byteLength));
  const shared = new Set<number>(), seen = new Set<number>();
  for (const { bufferView } of scene.accessors) {
    if (bufferView === undefined) continue;
    if (seen.has(bufferView)) shared.add(bufferView);
    seen.add(bufferView);
  }
  const targets = new Set<number>();
  for (const mesh of scene.meshes) {
    const names = mesh.extras?.targetNames;
    if (!names) continue;
    for (const primitive of mesh.primitives) {
      primitive.targets?.forEach((target, i) => {
        if (isFacialMorph(names[i] ?? '')) for (const id of Object.values(target)) targets.add(id);
      });
    }
  }
  let changed = false;
  for (const id of targets) {
    const a = scene.accessors[id]!;
    const index = a.bufferView;
    if (index === undefined || shared.has(index) || a.sparse || a.byteOffset || a.type !== 'VEC3' || a.componentType !== 5126) continue;
    const view = scene.bufferViews[index]!;
    if ((view.byteStride ?? 12) !== 12 || view.byteLength !== a.count * 12) continue;
    const words = new Uint32Array(source, start + (view.byteOffset ?? 0), a.count * 3);
    const rows: number[] = [];
    for (let i = 0; i < a.count; i++) {
      if (words[3 * i] || words[3 * i + 1] || words[3 * i + 2]) rows.push(i);
    }
    // An all-zero stream can use a single explicit zero, even on readers that
    // require sparse data whenever the base bufferView is omitted.
    if (!rows.length) rows.push(0);
    if (rows.length * 16 + 256 >= view.byteLength) continue;
    const values = new Uint32Array(rows.length * 3);
    rows.forEach((row, i) => values.set(words.subarray(3 * row, 3 * row + 3), 3 * i));
    const indices = new Uint32Array(rows);
    // Reuse the original view number so images and other references stay valid.
    const valueView = chunks.length;
    chunks[index] = new Uint8Array(indices.buffer);
    chunks.push(new Uint8Array(values.buffer));
    scene.bufferViews[index] = { buffer: 0, byteLength: indices.byteLength };
    scene.bufferViews.push({ buffer: 0, byteLength: values.byteLength });
    delete a.bufferView;
    delete a.byteOffset;
    a.sparse = { count: rows.length, indices: { bufferView: index, componentType: 5125 }, values: { bufferView: valueView } };
    changed = true;
  }
  if (!changed) return source;
  let size = 0;
  for (const view of scene.bufferViews) {
    view.byteOffset = size;
    size += Math.ceil(view.byteLength / 4) * 4;
  }
  scene.buffers[0]!.byteLength = size;
  const json = new TextEncoder().encode(JSON.stringify(scene));
  const padded = Math.ceil(json.length / 4) * 4;
  const out = new Uint8Array(28 + padded + size);
  const data = new DataView(out.buffer);
  out.set(new Uint8Array(source, 0, 20));
  data.setUint32(8, out.length, true);
  data.setUint32(12, padded, true);
  out.fill(32, 20, 20 + padded);
  out.set(json, 20);
  data.setUint32(20 + padded, size, true);
  data.setUint32(24 + padded, 0x004e4942, true);
  chunks.forEach((chunk, i) => out.set(chunk, 28 + padded + scene.bufferViews[i]!.byteOffset!));
  return out.buffer;
}

/** Small GLB writer. Shapes that move few vertices are stored sparsely. */
export class Glb {
  json = { asset: { version: '2.0', generator: 'Morphora body-v3' }, scene: 0, scenes: [{ name: 'Scene', nodes: [] }], nodes: [], meshes: [], skins: [], materials: [], textures: [], images: [], samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }], accessors: [], bufferViews: [] };
  chunks = [];
  size = 0;

  view(data, target) {
    const bytes = Buffer.from(data.buffer, data.byteOffset, data.byteLength), pad = (4 - (bytes.length % 4)) % 4;
    this.json.bufferViews.push({ buffer: 0, byteOffset: this.size, byteLength: bytes.length, ...(target && { target }) });
    this.chunks.push(bytes, Buffer.alloc(pad));
    this.size += bytes.length + pad;
    return this.json.bufferViews.length - 1;
  }

  accessor(data, type, { index = false, bounds = false } = {}) {
    const width = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[type];
    const componentType = { Float32Array: 5126, Uint16Array: 5123, Uint32Array: 5125, Uint8Array: 5121 }[data.constructor.name];
    const entry = { bufferView: this.view(data, type === 'MAT4' ? undefined : index ? 34963 : 34962), componentType, count: data.length / width, type };
    if (bounds) Object.assign(entry, range(data, width));
    return this.json.accessors.push(entry) - 1;
  }

  /** Offsets for one shape. Moves under a hundredth of a millimetre are dropped. */
  shape(delta) {
    const n = delta.length / 3, used = [];
    for (let i = 0; i < n; i++) if (Math.hypot(delta[i * 3], delta[i * 3 + 1], delta[i * 3 + 2]) > 1e-5) used.push(i);
    const kept = new Float32Array(used.length * 3);
    used.forEach((v, i) => { for (let k = 0; k < 3; k++) kept[i * 3 + k] = delta[v * 3 + k]; });
    if (used.length * 14 > n * 12) return this.accessor(Float32Array.from(delta), 'VEC3', { bounds: true });
    const bounds = range(kept, 3);
    const entry = { componentType: 5126, count: n, type: 'VEC3', min: bounds.min.map((v) => Math.min(0, v)), max: bounds.max.map((v) => Math.max(0, v)) };
    if (used.length) entry.sparse = {
      count: used.length,
      indices: { bufferView: this.view(Uint16Array.from(used)), componentType: 5123 },
      values: { bufferView: this.view(kept) },
    };
    return this.json.accessors.push(entry) - 1;
  }

  image(name, bytes) {
    this.json.images.push({ name, mimeType: 'image/png', bufferView: this.view(bytes) });
    this.json.textures.push({ sampler: 0, source: this.json.images.length - 1 });
    return this.json.textures.length - 1;
  }

  write() {
    for (const key of ['skins', 'materials', 'textures', 'images']) if (!this.json[key].length) delete this.json[key];
    this.json.buffers = [{ byteLength: this.size }];
    let text = JSON.stringify(this.json);
    text += ' '.repeat((4 - (Buffer.byteLength(text) % 4)) % 4);
    const json = Buffer.from(text), head = Buffer.alloc(20), bin = Buffer.alloc(8);
    head.write('glTF', 0, 'latin1');
    head.writeUInt32LE(2, 4);
    head.writeUInt32LE(28 + json.length + this.size, 8);
    head.writeUInt32LE(json.length, 12);
    head.write('JSON', 16, 'latin1');
    bin.writeUInt32LE(this.size, 0);
    bin.write('BIN\0', 4, 'latin1');
    return Buffer.concat([head, json, bin, ...this.chunks]);
  }
}

function range(data, width) {
  const min = Array(width).fill(Infinity), max = Array(width).fill(-Infinity);
  for (let i = 0; i < data.length; i++) { min[i % width] = Math.min(min[i % width], data[i]); max[i % width] = Math.max(max[i % width], data[i]); }
  return data.length ? { min, max } : { min: Array(width).fill(0), max: Array(width).fill(0) };
}

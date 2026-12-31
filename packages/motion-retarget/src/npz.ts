export interface NpyArray {
  shape: number[];
  data: Float32Array;
}

const MAX_ENTRY = 64 * 1024 * 1024;
/** NumPy headers for plain arrays are about 128 bytes. */
const MAX_HEADER = 4096;

/**
 * Reads the numeric arrays of a NumPy .npz archive. Object and text arrays are
 * skipped: they may hold pickles, which must never be evaluated.
 */
export async function readNpz(bytes: ArrayBuffer): Promise<Map<string, NpyArray>> {
  const view = new DataView(bytes);
  let end = -1;
  for (let i = bytes.byteLength - 22; i >= Math.max(0, bytes.byteLength - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Error('This is not a .npz motion file.');
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const text = new TextDecoder();
  const out = new Map<string, NpyArray>();
  let total = 0;
  for (let n = 0; n < count; n++) {
    if (at + 46 > bytes.byteLength || view.getUint32(at, true) !== 0x02014b50) throw new Error('The motion file is damaged.');
    const method = view.getUint16(at + 10, true);
    const packed = view.getUint32(at + 20, true);
    const size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const name = text.decode(new Uint8Array(bytes, at + 46, nameLength));
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    if (!name.endsWith('.npy')) continue;
    if (packed === 0xffffffff || size === 0xffffffff || (total += size) > MAX_ENTRY) throw new Error('The motion file is too large.');
    if (local + 30 > bytes.byteLength) throw new Error('The motion file is damaged.');
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    if (start + packed > bytes.byteLength) throw new Error('The motion file is damaged.');
    const raw = new Uint8Array(bytes, start, packed);
    const content = method === 0 ? raw : method === 8 ? await inflate(raw, size) : null;
    if (!content) throw new Error('The motion file uses an unsupported compression.');
    const array = readNpy(content);
    if (array) out.set(name.slice(0, -4), array);
  }
  return out;
}

async function inflate(raw: Uint8Array, size: number) {
  const stream = new DecompressionStream('deflate-raw');
  const writer = stream.writable.getWriter();
  // Failures surface through the reader below.
  writer.write(raw as BufferSource).then(() => writer.close()).catch(() => {});
  const reader = stream.readable.getReader();
  const out = new Uint8Array(size);
  let used = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    // The declared size is a hard limit, so a crafted archive cannot fill memory.
    if (used + value.length > size) {
      await reader.cancel();
      throw new Error('The motion file is damaged.');
    }
    out.set(value, used);
    used += value.length;
  }
  if (used !== size) throw new Error('The motion file is damaged.');
  return out;
}

function readNpy(bytes: Uint8Array): NpyArray | null {
  if (bytes[0] !== 0x93 || String.fromCharCode(...bytes.subarray(1, 6)) !== 'NUMPY') throw new Error('The motion file is damaged.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const wide = bytes[6]! >= 2;
  const length = wide ? view.getUint32(8, true) : view.getUint16(8, true);
  const start = (wide ? 12 : 10) + length;
  if (length > MAX_HEADER || start > bytes.byteLength) throw new Error('The motion file is damaged.');
  const header = new TextDecoder().decode(bytes.subarray(wide ? 12 : 10, start));
  const kind = between(header, "'descr': '", "'");
  const dims = between(header, "'shape': (", ')');
  if (!header.includes("'fortran_order': False") || dims === undefined) return null;
  const width = kind === '<f4' ? 4 : kind === '<f8' ? 8 : kind === '<f2' ? 2 : 0;
  if (!width) return null;
  const shape = dims.split(',').map((d) => d.trim()).filter(Boolean).map(Number);
  const count = shape.reduce((a, b) => a * b, 1);
  if (!Number.isSafeInteger(count) || start + count * width !== bytes.byteLength) throw new Error('The motion file is damaged.');
  const data = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const o = start + i * width;
    data[i] = width === 4 ? view.getFloat32(o, true) : width === 8 ? view.getFloat64(o, true) : half(view.getUint16(o, true));
  }
  return { shape, data };
}

/** Plain search instead of a pattern, so a crafted header cannot make it slow. */
function between(text: string, open: string, close: string) {
  const from = text.indexOf(open);
  const to = from < 0 ? -1 : text.indexOf(close, from + open.length);
  return to < 0 ? undefined : text.slice(from + open.length, to);
}

function half(h: number) {
  const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, f = h & 1023;
  if (e === 31) return f ? NaN : s * Infinity;
  return s * (e ? 2 ** (e - 15) * (1 + f / 1024) : 2 ** -14 * (f / 1024));
}

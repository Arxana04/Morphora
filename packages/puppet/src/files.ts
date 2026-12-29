import { writePuppet, type Puppet } from './format.js';

/** The puppet as a file again, with any changed settings and layer choices. */
export const savePuppet = ({ header, layers, pictures }: Puppet) => {
  const { format: _format, version: _version, parts: _parts, textures, ...rest } = header;
  return writePuppet({
    ...rest,
    layers: layers.map(({ part, sway, limb, ...data }) => ({ ...data, id: part.id, role: part.role, texture: part.texture, visible: part.visible, ...(part.eye !== undefined && { eye: part.eye }), ...(part.ink && { ink: part.ink }), ...(part.clip && { clip: part.clip }), ...(sway && { sway }), ...(limb && { limb }) })),
    pictures: pictures.map((p, i) => ({ bytes: p.bytes, type: textures[i]!.type, size: textures[i]!.size })),
  });
};

const text = (s: string) => new TextEncoder().encode(s);
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (data: Uint8Array) => { let c = 0xffffffff; for (const b of data) c = TABLE[(c ^ b) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

/** A plain ZIP. Pictures are already packed, so nothing is packed twice. */
export function zip(files: { name: string; data: Uint8Array }[]): Blob {
  const body: Uint8Array[] = [], list: Uint8Array[] = [];
  let at = 0, listed = 0;
  for (const { name, data } of files) {
    const id = text(name), sum = crc(data), head = new Uint8Array(30 + id.length), h = new DataView(head.buffer), entry = new Uint8Array(46 + id.length), e = new DataView(entry.buffer);
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true); h.setUint16(12, 33, true); h.setUint32(14, sum, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, id.length, true); head.set(id, 30);
    e.setUint32(0, 0x02014b50, true); e.setUint16(4, 20, true); e.setUint16(6, 20, true); e.setUint16(8, 0x800, true); e.setUint16(14, 33, true); e.setUint32(16, sum, true); e.setUint32(20, data.length, true); e.setUint32(24, data.length, true); e.setUint16(28, id.length, true); e.setUint32(42, at, true); entry.set(id, 46);
    body.push(head, data); list.push(entry); at += head.length + data.length; listed += entry.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, listed, true); end.setUint32(16, at, true);
  return new Blob([...body, ...list, end.buffer] as BlobPart[], { type: 'application/zip' });
}

/** One picture of a layered file, straight (not premultiplied) RGBA. The first layer is the lowest. */
export interface PsdLayer { name: string; left: number; top: number; width: number; height: number; pixels: Uint8ClampedArray; visible?: boolean }

/** PackBits, the run packing every PSD reader knows. */
function packRow(row: Uint8Array): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < row.length; ) {
    let run = 1;
    while (run < 128 && i + run < row.length && row[i + run] === row[i]) run++;
    if (run > 2) { out.push(257 - run, row[i]!); i += run; continue; }
    const start = i;
    while (i < row.length && i - start < 128 && !(row[i] === row[i + 1] && row[i] === row[i + 2] && i + 2 < row.length)) i++;
    out.push(i - start - 1, ...row.subarray(start, i));
  }
  return Uint8Array.from(out);
}
function packChannel(pixels: ArrayLike<number>, width: number, height: number, channel: number) {
  const counts = new DataView(new ArrayBuffer(2 * height)), rows: Uint8Array[] = [], row = new Uint8Array(width);
  let size = 0;
  for (let y = 0; y < height; y++) { for (let x = 0; x < width; x++) row[x] = pixels[4 * (y * width + x) + channel]!; const packed = packRow(row); counts.setUint16(2 * y, packed.length); rows.push(packed); size += packed.length; }
  return { counts: new Uint8Array(counts.buffer), rows, size: size + 2 * height };
}

/** Writes an 8-bit RGB Photoshop file with layers. `whole` is the finished picture, for programs that only show that. */
export function writePsd(width: number, height: number, layers: PsdLayer[], whole: Uint8ClampedArray): Blob {
  const u16 = (...v: number[]) => { const d = new DataView(new ArrayBuffer(2 * v.length)); v.forEach((x, i) => d.setUint16(2 * i, x & 0xffff)); return new Uint8Array(d.buffer); };
  const u32 = (...v: number[]) => { const d = new DataView(new ArrayBuffer(4 * v.length)); v.forEach((x, i) => d.setUint32(4 * i, x >>> 0)); return new Uint8Array(d.buffer); };
  const total = (a: Uint8Array[]) => a.reduce((s, b) => s + b.length, 0), records: Uint8Array[] = [], data: Uint8Array[] = [];
  for (const l of layers) {
    const channels = [3, 0, 1, 2].map((c) => ({ id: c === 3 ? -1 : c, ...packChannel(l.pixels, l.width, l.height, c) }));
    const ascii = Uint8Array.from(l.name.replace(/[^\x20-\x7e]/g, '?').slice(0, 63), (c) => c.charCodeAt(0)), pascal = new Uint8Array(Math.ceil((ascii.length + 1) / 4) * 4);
    pascal[0] = ascii.length; pascal.set(ascii, 1);
    const wide = u16(...Array.from(l.name, (c) => c.charCodeAt(0))), pad = new Uint8Array(wide.length % 4 ? 2 : 0), unicode = [text('8BIMluni'), u32(4 + wide.length + pad.length), u32(l.name.length), wide, pad];
    const extra = [u32(0), u32(0), pascal, ...unicode];
    records.push(u32(l.top, l.left, l.top + l.height, l.left + l.width), u16(4), ...channels.flatMap((c) => [u16(c.id), u32(c.size + 2)]), text('8BIMnorm'), Uint8Array.of(255, 0, l.visible === false ? 2 : 0, 0), u32(total(extra)), ...extra);
    for (const c of channels) data.push(u16(1), c.counts, ...c.rows);
  }
  const info = [u16(-layers.length), ...records, ...data], odd = new Uint8Array((4 - (total(info) % 4)) % 4), size = total(info) + odd.length;
  const merged = [0, 1, 2, 3].map((c) => packChannel(whole, width, height, c));
  return new Blob([text('8BPS'), u16(1, 0, 0, 0, 4), u32(height, width), u16(8, 3), u32(0), u32(0), u32(size + 8), u32(size), ...info, odd, u32(0), u16(1), ...merged.map((m) => m.counts), ...merged.flatMap((m) => m.rows)] as BlobPart[], { type: 'image/vnd.adobe.photoshop' });
}

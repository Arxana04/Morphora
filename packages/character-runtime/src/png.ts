import * as T from 'three';
import type { GLTFLoaderPlugin, GLTFParser } from 'three/addons/loaders/GLTFLoader.js';

// GLTFLoader normally uses ImageBitmapLoader or DOM image elements. For a
// headless host decode the same validated buffer view directly into RGBA.
interface PngSource {
  textures: { source: number; name?: string; sampler?: number }[];
  images: { bufferView: number; name?: string }[];
  samplers?: { wrapS?: number; wrapT?: number; minFilter?: number; magFilter?: number }[];
}
function wrap(n?: number) {
  return n === 33071 ? T.ClampToEdgeWrapping : n === 33648 ? T.MirroredRepeatWrapping : T.RepeatWrapping;
}
const filters: Record<number, T.MinificationTextureFilter> = {
  9728: T.NearestFilter,
  9729: T.LinearFilter,
  9984: T.NearestMipmapNearestFilter,
  9985: T.LinearMipmapNearestFilter,
  9986: T.NearestMipmapLinearFilter,
  9987: T.LinearMipmapLinearFilter,
};
async function checkInflation(input: ArrayBuffer) {
  const v = new DataView(input),
    chunks: Uint8Array<ArrayBuffer>[] = [];
  const width = v.getUint32(16),
    height = v.getUint32(20);
  if (v.getUint8(24) !== 8 || ![2, 6].includes(v.getUint8(25)) || v.getUint8(28) !== 0)
    throw Error('Headless textures require non-interlaced 8-bit RGB or RGBA');
  let remaining = height * (1 + width * (v.getUint8(25) === 2 ? 3 : 4));
  for (let i = 8; i < input.byteLength;) {
    const n = v.getUint32(i),
      kind = String.fromCharCode(...new Uint8Array(input, i + 4, 4));
    if (kind === 'IEND') {
      if (n !== 0 || input.byteLength - i - 12 > 3) throw Error('Unexpected PNG trailer');
      break;
    }
    if (kind === 'IDAT') chunks.push(new Uint8Array(input, i + 8, n));
    if (['iCCP', 'zTXt', 'iTXt', 'acTL'].includes(kind) || (kind === 'IHDR' && i !== 8))
      throw Error('Unsupported PNG chunk');
    i += 12 + n;
  }
  const stream = new Blob(chunks).stream().pipeThrough(new DecompressionStream('deflate'));
  const reader = stream.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      remaining -= value.byteLength;
      if (remaining < 0) throw Error('Excessive inflated texture size');
    }
    if (remaining !== 0) throw Error('Truncated texture');
  } finally {
    await reader.cancel();
  }
}
export function headlessTextures(parser: GLTFParser): GLTFLoaderPlugin {
  const json: PngSource = parser.json;
  return {
    name: 'MorphoraEmbeddedPng',
    async loadTexture(index) {
      const t = json.textures[index]!,
        src = json.images[t.source]!;
      const bytes: ArrayBuffer = await parser.getDependency('bufferView', src.bufferView);
      await checkInflation(bytes);
      const { decode } = await import('fast-png');
      const image = decode(bytes, { checkCrc: true });
      const rgba = new Uint8Array(image.width * image.height * 4);
      for (let i = 0, j = 0; i < rgba.length; i += 4, j += image.channels) {
        rgba[i] = image.data[j]!;
        rgba[i + 1] = image.data[j + 1]!;
        rgba[i + 2] = image.data[j + 2]!;
        rgba[i + 3] = image.channels === 4 ? image.data[j + 3]! : 255;
      }
      const tex = new T.DataTexture(rgba, image.width, image.height);
      const sampler = json.samplers?.[t.sampler ?? -1];
      tex.name = t.name ?? src.name ?? '';
      tex.wrapS = wrap(sampler?.wrapS);
      tex.wrapT = wrap(sampler?.wrapT);
      tex.minFilter = filters[sampler?.minFilter ?? 9987]!;
      tex.magFilter = sampler?.magFilter === 9728 ? T.NearestFilter : T.LinearFilter;
      tex.generateMipmaps = tex.minFilter !== T.NearestFilter && tex.minFilter !== T.LinearFilter;
      tex.needsUpdate = true;
      parser.associations.set(tex, { textures: index });
      return tex;
    },
  };
}

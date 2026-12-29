import {
  SECURITY_LIMITS,
  parseManifest,
  sha256,
  descriptorSchema,
  type Descriptor,
} from '@character-studio/shared-types';

type Bytes = ArrayBuffer | Uint8Array;
export type CharacterSource =
  Bytes | Blob | { url: string; sha256: string; signal?: AbortSignal } | { manifest: unknown; glb: Bytes };
const max = SECURITY_LIMITS.maxGlbBytes;
function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw Error(message);
}
// Core glTF plus the ratified material extensions the realistic export writes. All of them are optional to a reader.
const extensions = [
  'KHR_materials_unlit',
  'KHR_texture_transform',
  'KHR_mesh_quantization',
  'KHR_materials_clearcoat',
  'KHR_materials_sheen',
  'KHR_materials_anisotropy',
  'KHR_materials_ior',
  'KHR_materials_specular',
];
function limit(value: number, bound: number, label: string) {
  check(Number.isSafeInteger(value) && value >= 0 && value <= bound, 'Invalid or excessive ' + label);
}
export function boundedJSON(value: unknown, depth = 0): void {
  check(depth <= 32, 'Excessive nesting');
  if (typeof value === 'number') check(Number.isFinite(value), 'Non-finite JSON');
  if (!value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    if (key === 'extensions' && child && typeof child === 'object')
      check(
        Object.keys(child).every((k) =>
          extensions.includes(k),
        ),
        'Unsupported extension',
      );
    check(
      !['__proto__', 'constructor', 'prototype', 'uri', 'script', 'shader'].includes(key),
      'Unsafe key or external resource: ' + key,
    );
    boundedJSON(child, depth + 1);
  }
}
async function download(source: { url: string; sha256: string; signal?: AbortSignal }) {
  const url = new URL(source.url);
  check(
    url.protocol === 'https:' && !url.username && !url.password && /^[a-f0-9]{64}$/.test(source.sha256),
    'Expected a host-approved HTTPS URL and SHA-256',
  );
  const response = await fetch(url, {
    signal: source.signal,
    redirect: 'error',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  });
  check(response.ok && response.body, 'Asset fetch failed');
  limit(Number(response.headers.get('content-length')), max, 'response size');
  const reader = response.body.getReader(),
    chunks: Uint8Array<ArrayBuffer>[] = [];
  let total = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.length;
      limit(total, max, 'stream length');
      chunks.push(value);
    }
  } finally {
    await reader.cancel();
  }
  return new Blob(chunks).arrayBuffer();
}
interface Layout {
  buffers: { byteLength: number }[];
  bufferViews: { byteOffset?: number; byteLength: number }[];
  accessors: { count: number; sparse?: unknown; bufferView?: number }[];
  nodes: { mesh?: number; children?: number[]; extras?: { morphora?: unknown } }[];
  skins: { joints: number[] }[];
  meshes: {
    primitives: {
      mode?: number;
      attributes: Record<string, number>;
      indices?: number;
      targets?: unknown[];
    }[];
  }[];
  images?: { bufferView: number; mimeType: string }[];
  textures?: { source: number }[];
  animations?: { channels: unknown[] }[];
  scenes: unknown[];
  extensionsUsed?: string[];
}
function preflight(bytes: ArrayBuffer) {
  const v = new DataView(bytes);
  check(
    bytes.byteLength >= 28 &&
      v.getUint32(0, true) === 0x46546c67 &&
      v.getUint32(4, true) === 2 &&
      v.getUint32(8, true) === bytes.byteLength &&
      v.getUint32(16, true) === 0x4e4f534a,
    'Expected binary glTF 2.0',
  );
  const n = v.getUint32(12, true),
    start = 28 + n;
  limit(n, SECURITY_LIMITS.maxJsonBytes, 'GLB JSON');
  check(
    start < bytes.byteLength &&
      v.getUint32(start - 4, true) === 0x004e4942 &&
      v.getUint32(start - 8, true) === bytes.byteLength - start,
    'Expected a single embedded binary chunk',
  );
  const g: Layout = JSON.parse(
    new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(bytes, 20, n)),
  );
  boundedJSON(g);
  check(
    g.buffers?.length === 1 && g.scenes?.length === 1 && g.skins?.length,
    'Expected one embedded skinned character scene',
  );
  limit(g.buffers[0]!.byteLength, bytes.byteLength - start, 'buffer');
  limit(g.meshes.length, 128, 'meshes');
  limit(g.nodes.length, 1024, 'nodes');
  limit(g.skins.length, 128, 'skins');
  limit(g.textures?.length ?? 0, 64, 'textures');
  limit(g.images?.length ?? 0, 32, 'images');
  check(
    (g.extensionsUsed ?? []).every((x) =>
      extensions.includes(x),
    ),
    'Unsupported glTF extension',
  );
  let pixels = 0,
    vertices = 0,
    triangles = 0,
    targets = 0,
    samples = 0;
  const dimensions: number[] = [];
  for (const img of g.images ?? []) {
    const view = g.bufferViews[img.bufferView]!;
    const off = start + (view.byteOffset ?? 0);
    check(
      img.mimeType === 'image/png' && view.byteLength >= 24 && v.getUint32(off) === 0x89504e47,
      'Only embedded PNG textures supported',
    );
    const w = v.getUint32(off + 16),
      h = v.getUint32(off + 20);
    limit(Math.max(w, h), SECURITY_LIMITS.maxTextureDimension, 'texture dimension');
    dimensions.push(w * h);
    pixels += w * h;
  }
  limit(pixels, 32 * 1024 * 1024, 'decoded pixels');
  limit(
    (g.textures ?? []).reduce((n, t) => n + dimensions[t.source]!, 0),
    32 * 1024 * 1024,
    'texture memory',
  );
  for (const a of g.accessors) {
    check(!a.sparse && a.bufferView !== undefined, 'Sparse or implicit accessor unsupported');
    limit(a.count, 750000, 'accessor count');
    samples += a.count;
  }
  limit(samples, 12000000, 'accessor memory');
  const joints = new Set<number>();
  for (const skin of g.skins) for (const j of skin.joints) joints.add(j);
  limit(joints.size, 512, 'joints');
  const count = (index: number) => g.accessors[index]!.count;
  for (const node of g.nodes) {
    if (node.mesh === undefined) continue;
    for (const p of g.meshes[node.mesh]!.primitives) {
      check((p.mode ?? 4) === 4, 'Expected triangles');
      const length = count(p.attributes.POSITION!);
      vertices += length;
      triangles += (p.indices === undefined ? length : count(p.indices)) / 3;
      limit(p.targets?.length ?? 0, 128, 'morphs');
      targets += length * (p.targets?.length ?? 0);
    }
  }
  limit(vertices, 500000, 'vertices');
  limit(triangles, SECURITY_LIMITS.maxTriangles, 'triangles');
  limit(targets, 4000000, 'morph memory');
  limit(
    (g.animations ?? []).reduce((n, a) => n + a.channels.length, 0),
    2048,
    'animation channels',
  );
  const meta = g.nodes.filter((node) => node.extras?.morphora !== undefined);
  check(meta.length <= 1, 'Ambiguous package metadata');
  return meta.length ? descriptorSchema.parse(meta[0]!.extras!.morphora) : undefined;
}
async function verifyCharacterBuffer(
  buffer: ArrayBuffer,
  options: { expected?: string; external?: Descriptor; remote?: boolean } = {},
) {
  const { expected, external, remote = false } = options;
  limit(buffer.byteLength, max, 'GLB size');
  const digest = await sha256(buffer);
  check(!expected || expected === digest, 'Character hash mismatch');
  const metadata = preflight(buffer);
  check(
    !external || JSON.stringify(metadata) === JSON.stringify(external),
    'Manifest differs from embedded character',
  );
  if (metadata) {
    check(metadata.rig.id === 'humanoid_v1' && metadata.rig.version === '1.0.0', 'Unsupported rig revision');
    check(
      metadata.required.every((x) => ['skinning', 'morphs', 'animation'].includes(x)),
      'Unsupported required runtime capability',
    );
  }
  const { validateBytes } = await import('gltf-validator');
  const { issues } = await validateBytes(new Uint8Array(buffer), {
    format: 'glb',
    maxIssues: 500,
    writeTimestamp: false,
  });
  check(!issues.truncated, 'Khronos issue budget exceeded: ' + issues.messages.at(-1)?.code);
  check(
    !issues.numErrors,
    'Invalid GLB: ' + JSON.stringify(issues.messages.filter((m) => m.severity === 0).slice(0, 6)),
  );
  return {
    buffer,
    metadata,
    report: {
      digest,
      integrity: remote ? 'host-pinned' : external ? 'self-declared' : 'unverified',
      issues,
      warnings: ['Standalone GLB viewers use glTF materials. Morphora Engine applies Studio shading. Live fitting is unavailable.'],
    },
  };
}

/** Validate local GLB bytes without any network download path. */
export async function readCharacterBytes(bytes: Bytes) {
  limit(bytes.byteLength, max, 'GLB size');
  const buffer = ArrayBuffer.isView(bytes) ? new Uint8Array(bytes).buffer : bytes.slice(0);
  return verifyCharacterBuffer(buffer);
}

export async function readCharacter(source: CharacterSource) {
  let buffer: ArrayBuffer, expected: string | undefined, external: Descriptor | undefined;
  const remote =
    typeof source === 'object' &&
    source !== null &&
    !(source instanceof ArrayBuffer) &&
    !ArrayBuffer.isView(source) &&
    !(typeof Blob !== 'undefined' && source instanceof Blob) &&
    'url' in source;
  if (remote) {
    expected = source.sha256;
    buffer = await download(source);
  } else if ('size' in source) {
    limit(source.size, max, 'file size');
    buffer = await source.arrayBuffer();
  } else {
    if ('manifest' in source) {
      boundedJSON(source.manifest);
      limit(JSON.stringify(source.manifest).length, SECURITY_LIMITS.maxJsonBytes, 'manifest');
      const m = parseManifest(source.manifest);
      expected = m.files['character.glb'];
      external = m.character;
    }
    const bytes = 'glb' in source ? source.glb : source;
    limit(bytes.byteLength, max, 'GLB size');
    buffer = ArrayBuffer.isView(bytes) ? new Uint8Array(bytes).buffer : bytes.slice(0);
  }
  return verifyCharacterBuffer(buffer, { expected, external, remote });
}

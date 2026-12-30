import { z } from 'zod';

/**
 * A Morphora 2D puppet: layered art on flexible meshes, moved by named values. One file, like a GLB: a JSON header and
 * one block of numbers and pictures. Every point carries a depth, so a face turns on its real shape and near things
 * cover far ones without a hand-made drawing order for each angle.
 *
 * Units: the canvas is measured in the character's own metres. x to the viewer's right, y up, depth towards the viewer.
 */
export const PUPPET_FORMAT = 'morphora-puppet', PUPPET_VERSION = 2;

/** Every value a puppet can take, with its range. */
export const digits = ['thumb','index','middle','ring','little'] as const;
export const parameters = {
  'head.yaw': { label: 'Head turn', min: -30, max: 30, unit: '°' },
  'head.pitch': { label: 'Head nod', min: -20, max: 20, unit: '°' },
  'head.roll': { label: 'Head tilt', min: -20, max: 20, unit: '°' },
  'body.yaw': { label: 'Body turn', min: -15, max: 15, unit: '°' },
  'body.lean': { label: 'Body lean', min: -10, max: 10, unit: '°' },
  'body.breath': { label: 'Breath', min: 0, max: 1, unit: '' },
  'gaze.x': { label: 'Look sideways', min: -1, max: 1, unit: '' },
  'gaze.y': { label: 'Look up and down', min: -1, max: 1, unit: '' },
  'eye.left': { label: 'Left eye closed', min: 0, max: 1, unit: '' },
  'eye.right': { label: 'Right eye closed', min: 0, max: 1, unit: '' },
  'brow.up': { label: 'Brows up', min: 0, max: 1, unit: '' },
  'brow.down': { label: 'Brows down', min: 0, max: 1, unit: '' },
  'mouth.open': { label: 'Mouth open', min: 0, max: 1, unit: '' },
  'mouth.smile': { label: 'Smile', min: 0, max: 1, unit: '' },
  'mouth.frown': { label: 'Frown', min: 0, max: 1, unit: '' },
  'mouth.o': { label: 'Rounded lips', min: 0, max: 1, unit: '' },
  'mouth.press': { label: 'Pressed lips', min: 0, max: 1, unit: '' },
  'arm.left': { label: 'Left arm up', min: -75, max: 75, unit: '°' },
  'arm.right': { label: 'Right arm up', min: -75, max: 75, unit: '°' },
  'elbow.left': { label: 'Left elbow', min: -10, max: 145, unit: '°' },
  'elbow.right': { label: 'Right elbow', min: -10, max: 145, unit: '°' },
  'reach.left': { label: 'Left forearm forward', min: 0, max: 55, unit: '°' },
  'reach.right': { label: 'Right forearm forward', min: 0, max: 55, unit: '°' },
  'wrist.left': { label: 'Left wrist tilt', min: -42, max: 42, unit: '°' },
  'wrist.right': { label: 'Right wrist tilt', min: -42, max: 42, unit: '°' },
  'palm.left': { label: 'Left palm turn', min: 0, max: 1, unit: '' },
  'palm.right': { label: 'Right palm turn', min: 0, max: 1, unit: '' },
  'spread.left': { label: 'Left finger spread', min: 0, max: 1, unit: '' },
  'spread.right': { label: 'Right finger spread', min: 0, max: 1, unit: '' },
  'curl.left': { label: 'Left finger curl', min: 0, max: 1, unit: '' },
  'curl.right': { label: 'Right finger curl', min: 0, max: 1, unit: '' },
  'thumb.left': { label: 'Left thumb curl', min: 0, max: 1, unit: '' },
  'thumb.right': { label: 'Right thumb curl', min: 0, max: 1, unit: '' },
  'index.left': { label: 'Left index curl', min: 0, max: 1, unit: '' },
  'index.right': { label: 'Right index curl', min: 0, max: 1, unit: '' },
  'middle.left': { label: 'Left middle curl', min: 0, max: 1, unit: '' },
  'middle.right': { label: 'Right middle curl', min: 0, max: 1, unit: '' },
  'ring.left': { label: 'Left ring curl', min: 0, max: 1, unit: '' },
  'ring.right': { label: 'Right ring curl', min: 0, max: 1, unit: '' },
  'little.left': { label: 'Left little curl', min: 0, max: 1, unit: '' },
  'little.right': { label: 'Right little curl', min: 0, max: 1, unit: '' },
} as const;
export type ParameterId = keyof typeof parameters;
export const parameterIds = Object.keys(parameters) as ParameterId[];
export type Values = Partial<Record<ParameterId, number>>;

/** Values that move points along a stored path. The others turn joints. */
export const shapeIds = ['body.breath', 'gaze.x', 'gaze.y', 'eye.left', 'eye.right', 'brow.up', 'brow.down', 'mouth.open', 'mouth.smile', 'mouth.frown', 'mouth.o', 'mouth.press'] as const satisfies readonly ParameterId[];
export type ShapeId = (typeof shapeIds)[number];

/** Joints in order. Each hangs on the one before it. */
export const jointIds = ['body', 'neck', 'head'] as const;

const place = z.object({ at: z.number().int().min(0), count: z.number().int().min(0) }).strict();
const name = z.string().min(1).max(64), metre = z.number().finite().min(-10).max(10);
const point = z.tuple([metre, metre, metre]);
const color = z.string().regex(/^#[0-9a-f]{6}$/i);

const PartSchema = z.object({
  id: name,
  /** What the layer is, for editors and exports. */
  role: z.enum(['body', 'face', 'eyes', 'lashes', 'mouth', 'hair', 'clothing', 'prop']),
  visible: z.boolean().default(true),
  texture: z.number().int().min(0).max(15),
  points: place, normals: place, uvs: place, triangles: place,
  /** Share of each point that follows the body, neck and head, 0 to 255. What is left stays on the ground. */
  weights: place,
  /** How freely each point swings with the hair springs, 0 to 255. */
  sway: place.optional(),
  /** Share of each point that follows the upper arm and forearm on the viewer's left, then on the right, 0 to 255. */
  limb: place.optional(),
  /** Optional articulated replacement for the edge-on hand of a painted
   * forearm. The wrist and hand length are in the original drawing's metres. */
  hand: z.object({
    side: z.union([z.literal(0),z.literal(1)]), wrist: point,
    length: z.number().min(0.015).max(0.6), skin: color, shadow: color, ink: color,
  }).strict().optional(),
  /** Shows only where the part with this name covers it, as an iris in its eye. */
  clip: name.optional(),
  /** Crossfade a pair of painted expression layers. */
  fade: z.object({ channel: z.enum(['eye.left', 'eye.right', 'mouth.open']), reverse: z.boolean(),
    /** Optional response window. Closed-lid artwork appears only as the eyelid meets the lower lash. */
    range: z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]).refine(([a,b]) => a < b).optional(),
  }).strict().optional(),
  /** Index of the point's eye, if it turns with one. */
  eye: z.number().int().min(0).max(1).optional(),
  shapes: z.array(z.object({ id: z.enum(shapeIds), points: place, offsets: place }).strict()).max(16),
  ink: z.object({ color, width: z.number().min(0).max(12) }).strict().optional(),
}).strict();
export type PuppetPart = z.infer<typeof PartSchema>;

export const PuppetHeaderSchema = z.object({
  format: z.literal(PUPPET_FORMAT), version: z.union([z.literal(1), z.literal(PUPPET_VERSION)]),
  /** Original VRM metadata, including its creator and terms. No image payload. */
  vrmCredit: z.object({ authors: z.array(z.string().min(1).max(1024)).min(1).max(256), metadata: z.string().min(1).max(65536) }).strict().optional(),
  /** Pixel dimensions of layered source artwork. Optional in older files and generated characters. */
  resolution: z.object({ width: z.number().int().positive().max(8192), height: z.number().int().positive().max(8192) }).strict().optional(),
  name: z.string().min(1).max(64),
  /** `solid` parts cover each other by depth. `painted` parts have soft edges and lie on each other in their listed order. */
  drawing: z.enum(['solid', 'painted']).default('solid'),
  /** The part of the plane the picture shows. */
  canvas: z.object({ left: metre, right: metre, bottom: metre, top: metre }).strict().refine((c) => c.right - c.left > 0.05 && c.top - c.bottom > 0.05, 'The canvas has no size'),
  joints: z.tuple([point, point, point]),
  eyes: z.tuple([point, point]),
  /** Shoulder and elbow on the viewer's left and right. Null where an arm cannot move. */
  arms: z.tuple([z.tuple([point, point]).nullable(), z.tuple([point, point]).nullable()]).optional(),
  textures: z.array(z.object({ at: z.number().int().min(0), bytes: z.number().int().min(8).max(64 * 1024 * 1024), type: z.enum(['image/png', 'image/webp']), size: z.number().int().min(1).max(8192) }).strict()).min(1).max(16),
  parts: z.array(PartSchema).min(1).max(300),
  /** Turns the face stays correct in. The player never goes past them. */
  limits: z.object({ yaw: z.number().min(0).max(45), pitch: z.number().min(0).max(35) }).strict(),
  hair: z.object({ frequency: z.number().min(0.2).max(10), damping: z.number().min(0.02).max(2) }).strict().default({ frequency: 1.6, damping: 0.35 }),
}).strict();
export type PuppetHeader = z.infer<typeof PuppetHeaderSchema>;

export interface PuppetLayer {
  part: PuppetPart;
  points: Float32Array; normals: Int8Array; uvs: Float32Array; triangles: Uint32Array; weights: Uint8Array; sway: Uint8Array | null; limb: Uint8Array | null;
  shapes: { id: ShapeId; points: Uint32Array; offsets: Float32Array }[];
}
export interface Puppet { header: PuppetHeader; layers: PuppetLayer[]; pictures: { type: string; bytes: Uint8Array }[] }

const MAGIC = 0x5055504d; // "MPUP"
const MAX_POINTS = 400_000;

/** What a builder hands over. Places in the file are worked out here. */
export interface LayerInput extends Pick<PuppetPart, 'id' | 'role' | 'texture'>, Partial<Pick<PuppetPart, 'eye' | 'ink' | 'visible' | 'clip' | 'fade' | 'hand'>> {
  points: Float32Array; normals: Int8Array; uvs: Float32Array; triangles: Uint32Array; weights: Uint8Array; sway?: Uint8Array; limb?: Uint8Array;
  shapes: { id: ShapeId; points: Uint32Array; offsets: Float32Array }[];
}
export type PuppetInput = Omit<PuppetHeader, 'format' | 'version' | 'parts' | 'textures' | 'hair' | 'drawing'> & { drawing?: PuppetHeader['drawing']; hair?: PuppetHeader['hair']; layers: LayerInput[]; pictures: { type: 'image/png' | 'image/webp'; bytes: Uint8Array; size: number }[] };

export function writePuppet({ layers, pictures, ...rest }: PuppetInput): Uint8Array<ArrayBuffer> {
  const blocks: { at: number; bytes: Uint8Array }[] = [];
  let end = 0;
  const put = (data: ArrayBufferView, count: number) => {
    const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength), at = end;
    blocks.push({ at, bytes }); end += Math.ceil(bytes.length / 4) * 4;
    return { at, count };
  };
  const header = PuppetHeaderSchema.parse({
    ...rest, format: PUPPET_FORMAT,
    // Keep existing drawings compatible with the version 1 player.
    version: rest.resolution || rest.vrmCredit || layers.some((l) => l.hand || l.fade || l.shapes.some(({ id }) => id.startsWith('gaze.'))) ? PUPPET_VERSION : 1,
    parts: layers.map((l) => ({
      id: l.id, role: l.role, visible: l.visible ?? true, texture: l.texture, ...(l.eye !== undefined && { eye: l.eye }), ...(l.ink && { ink: l.ink }), ...(l.clip && { clip: l.clip }), ...(l.fade && { fade: l.fade }), ...(l.hand && { hand: l.hand }),
      points: put(l.points, l.points.length / 3), normals: put(l.normals, l.normals.length / 3), uvs: put(l.uvs, l.uvs.length / 2), triangles: put(l.triangles, l.triangles.length / 3),
      weights: put(l.weights, l.weights.length / 3), ...(l.sway && { sway: put(l.sway, l.sway.length) }), ...(l.limb && { limb: put(l.limb, l.limb.length / 4) }),
      shapes: l.shapes.map((s) => ({ id: s.id, points: put(s.points, s.points.length), offsets: put(s.offsets, s.offsets.length / 3) })),
    })),
    textures: pictures.map((p) => ({ at: put(p.bytes, 0).at, bytes: p.bytes.length, type: p.type, size: p.size })),
  });
  let json = new TextEncoder().encode(JSON.stringify(header));
  const padded = new Uint8Array(Math.ceil(json.length / 4) * 4).fill(32); padded.set(json); json = padded;
  const file = new Uint8Array(16 + json.length + end), view = new DataView(file.buffer);
  view.setUint32(0, MAGIC, true); view.setUint32(4, header.version, true); view.setUint32(8, json.length, true); view.setUint32(12, end, true);
  file.set(json, 16);
  for (const { at, bytes } of blocks) file.set(bytes, 16 + json.length + at);
  return file;
}

/** Opens a puppet file. Anything that does not add up is refused with a reason, because files come from strangers. */
export function readPuppet(source: ArrayBuffer | Uint8Array): Puppet {
  // Node Buffer.slice aliases its entire backing store. Use plain typed-array slices for binary blocks.
  const file = source instanceof Uint8Array ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength) : new Uint8Array(source);
  if (file.length < 20) throw new Error('This is not a Morphora puppet.');
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  if (view.getUint32(0, true) !== MAGIC) throw new Error('This is not a Morphora puppet.');
  const version = view.getUint32(4, true);
  if (version !== 1 && version !== PUPPET_VERSION) throw new Error('This puppet was made by a newer Morphora.');
  const jsonSize = view.getUint32(8, true), size = view.getUint32(12, true);
  if (16 + jsonSize + size !== file.length) throw new Error('This puppet file is incomplete.');
  let json: unknown;
  try { json = JSON.parse(new TextDecoder().decode(file.subarray(16, 16 + jsonSize))); } catch { throw new Error('This puppet file is damaged.'); }
  const parsed = PuppetHeaderSchema.safeParse(json);
  if (!parsed.success) throw new Error(`This puppet file is damaged: ${parsed.error.issues[0]!.path.join('.')} ${parsed.error.issues[0]!.message}`);
  const header = parsed.data, start = 16 + jsonSize;
  if (header.version !== version || (version === 1 && (header.resolution || header.vrmCredit || header.parts.some((p) => p.hand || p.fade || p.shapes.some(({ id }) => id.startsWith('gaze.')))))) {
    throw Error('The puppet file and header versions do not match.');
  }
  if (new Set(header.parts.map((p) => p.id)).size !== header.parts.length) throw Error('Puppet layer IDs must be unique.');
  const attached = new Set<number>();
  for (const part of header.parts) if (part.hand) {
    const { side, wrist } = part.hand, arm = header.arms?.[side];
    if (!part.limb || header.drawing !== 'painted' || !arm || attached.has(side) ||
        Math.hypot(wrist[0]-arm[1][0],wrist[1]-arm[1][1]) < 0.005) throw Error('Invalid wrist attachment.');
    attached.add(side);
  }
  let allocated = 0;
  const take = <A>(Type: { new (buffer: ArrayBuffer): A; BYTES_PER_ELEMENT: number }, { at, count }: { at: number; count: number }, width: number): A => {
    const bytes = count * width * Type.BYTES_PER_ELEMENT;
    allocated += bytes;
    if (allocated > size) throw Error('This puppet reuses data beyond its file size.');
    if (at + bytes > size) throw new Error('This puppet file is damaged: a part lies outside the file.');
    return new Type(file.slice(start + at, start + at + bytes).buffer as ArrayBuffer);
  };
  const finite = (a: Float32Array) => { for (const v of a) if (!Number.isFinite(v)) throw new Error('This puppet file is damaged: a point is not a number.'); return a; };
  let total = 0;
  const layers = header.parts.map((part): PuppetLayer => {
    const n = part.points.count; total += n;
    if (total > MAX_POINTS) throw new Error('This puppet is too large.');
    if ([part.normals, part.uvs, part.weights, part.sway, part.limb].some((p) => p && p.count !== n)) throw new Error(`This puppet file is damaged: "${part.id}" has uneven parts.`);
    if (part.texture >= header.textures.length) throw new Error(`This puppet file is damaged: "${part.id}" has no picture.`);
    if (part.clip !== undefined && !header.parts.some((p) => p.id === part.clip && !p.clip)) throw new Error(`This puppet file is damaged: "${part.id}" is cut by a missing part.`);
    const inside = (a: Uint32Array) => { for (const v of a) if (v >= n) throw new Error(`This puppet file is damaged: "${part.id}" uses a missing point.`); return a; };
    return {
      part, points: finite(take(Float32Array, part.points, 3)), normals: take(Int8Array, part.normals, 3), uvs: finite(take(Float32Array, part.uvs, 2)), triangles: inside(take(Uint32Array, part.triangles, 3)),
      weights: take(Uint8Array, part.weights, 3), sway: part.sway ? take(Uint8Array, part.sway, 1) : null, limb: part.limb ? take(Uint8Array, part.limb, 4) : null,
      shapes: part.shapes.map((s) => {
        if (s.points.count !== s.offsets.count) throw new Error(`This puppet file is damaged: "${part.id}" has uneven parts.`);
        return { id: s.id, points: inside(take(Uint32Array, s.points, 1)), offsets: finite(take(Float32Array, s.offsets, 3)) };
      }),
    };
  });
  return { header, layers, pictures: header.textures.map(({ at, bytes, type }) => { if ((allocated += bytes) > size || at + bytes > size) throw new Error('This puppet file is damaged: a picture lies outside the file.'); return { type, bytes: file.slice(start + at, start + at + bytes) }; }) };
}

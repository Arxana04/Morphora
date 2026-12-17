import { z } from 'zod';

const id = z.string().min(1).max(256);
const digest = z.string().regex(/^[0-9a-f]{64}$/);
const semver = z.string().regex(/^\d+\.\d+\.\d+$/);
const vector = z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]);
export const dependencySchema = z
  .object({
    slot: id,
    id,
    version: semver,
    sha256: digest,
    topology: id,
    rig: id,
    approval: z.enum(['review', 'unverified', 'approved']),
    source: id,
    fit: z.object({ body: digest, rig: id, profile: id }).strict().optional(),
  })
  .strict();
export type Dependency = z.infer<typeof dependencySchema>;
export const sculptSchema = z
  .object({
    version: z.literal(1),
    base: digest,
    topology: id,
    vertexCount: z.number().int().positive().max(500000),
    deltas: z.array(z.tuple([z.number().int().nonnegative(), vector])).max(500000),
    landmarks: z.record(id, vector),
    fittingReferences: z.array(id),
    collisionRevision: id.nullable(),
  })
  .strict()
  .superRefine((s, ctx) => {
    const indices = new Set<number>();
    for (const [index] of s.deltas) {
      if (index >= s.vertexCount || indices.has(index))
        ctx.addIssue({ code: 'custom', message: 'Invalid sculpt correspondence' });
      indices.add(index);
    }
  });
export type SculptData = z.infer<typeof sculptSchema>;

// The GLB contains evaluated base positions and live (unbaked) morph weights.
export const descriptorSchema = z
  .object({
    version: z.literal('1.0.0'),
    runtime: z.literal('>=1.0.0 <2.0.0'),
    id,
    name: id,
    assetVersion: semver,
    mode: z.enum(['review', 'production']),
    coordinates: z.literal('m/+Y-up/+Z-forward/+X-left/floor/A'),
    body: z
      .object({
        id,
        revision: digest,
        topology: id,
        preset: id,
        height: z.number().finite().positive(),
        proportions: z.record(id, z.number().finite()),
        morphs: z.record(id, z.number().finite()),
      })
      .strict(),
    rig: z.object({ id, version: semver, bones: z.record(id, id), sockets: z.record(id, id) }).strict(),
    geometry: z.literal('sculpt-evaluated/morphs-live'),
    sculpt: sculptSchema.optional(),
    assets: z.array(dependencySchema).min(1).max(64),
    materials: z.array(id),
    textures: z.array(id),
    rendering: z
      .object({
        profile: id,
        fallback: z.literal('glTF-PBR'),
        faceMask: id.nullable(),
        parameters: z.record(id, z.string().max(4096)),
      })
      .strict(),
    animations: z.array(id),
    facial: z.array(id),
    physics: z.object({ hair: id.nullable(), cloth: id.nullable() }).strict(),
    required: z.array(id),
    optional: z.array(id),
    exporter: id,
  })
  .strict()
  .superRefine((m, ctx) => {
    const body = m.assets.find((a) => a.slot === 'body');
    if (
      !body ||
      body.id !== m.body.id ||
      body.sha256 !== m.body.revision ||
      body.topology !== m.body.topology ||
      body.version !== m.assetVersion ||
      new Set(m.assets.map((a) => a.slot)).size !== m.assets.length ||
      m.assets.some((a) => a.rig !== m.rig.id || (m.mode === 'production' && a.approval !== 'approved')) ||
      (m.sculpt && (m.sculpt.base !== body.sha256 || m.sculpt.topology !== body.topology))
    )
      ctx.addIssue({
        code: 'custom',
        message: 'Incompatible asset, approval, rig or sculpt topology. Remap explicitly.',
      });
  });
export type Descriptor = z.infer<typeof descriptorSchema>;
export const manifestSchema = z
  .object({ character: descriptorSchema, files: z.object({ 'character.glb': digest }).strict() })
  .strict();
export type PortableManifest = z.infer<typeof manifestSchema>;
export function parseManifest(input: unknown): PortableManifest {
  const header = z.object({ character: z.object({ version: id }) }).parse(input);
  if (header.character.version !== '1.0.0')
    throw Error('Unsupported manifest ' + header.character.version + '; migrate to 1.0.0');
  return manifestSchema.parse(input);
}
export function migrateManifest(input: unknown, migrate: (previous: unknown) => unknown) {
  return parseManifest(migrate(input));
}
export async function sha256(bytes: ArrayBuffer) {
  const hash = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), (v) => v.toString(16).padStart(2, '0')).join('');
}

// Engine-neutral exchange boundary. Implementations live in the cloth engine.
export interface FitRequestV1 {
  version: 1;
  body: Dependency;
  garment: Dependency;
  measurements: Readonly<Record<string, number>>;
  evaluated: { positions: Float32Array; normals: Float32Array; indices: Uint32Array };
  skin: { joints: Uint16Array; weights: Float32Array };
  anchors: Readonly<Record<string, number>>;
  layers: readonly string[];
  proxies: readonly string[];
  fabric: Readonly<Record<string, number>>;
  correctives: Readonly<Record<string, number>>;
  sculpt?: SculptData;
}
export interface ClothServiceV1 {
  fit(request: FitRequestV1): { compatible: boolean; issues: string[]; positions?: Float32Array };
  update(dt: number, evaluated: FitRequestV1['evaluated']): void;
  dispose(): void;
}
export const animeRamps = {
  skin: ['#572f3c', 1.45, 0.52, 0.79, 0.023, 0.035, 0.88],
  eyes: ['#23192f', 0.85, 0.9, 0.97, 0.018, 0.1, 0.96],
  hair: ['#1b102b', 1.28, 0.39, 0.73, 0.025, 0.44, 0.68],
  cotton: ['#353047', 1.42, 0.4, 0.66, 0.022, 0.035, 0.87],
  knitwear: ['#302738', 1.35, 0.49, 0.73, 0.04, 0.025, 0.92],
  denim: ['#181a2c', 1.25, 0.42, 0.68, 0.025, 0.08, 0.84],
  leather: ['#1c1421', 1.2, 0.32, 0.63, 0.025, 0.32, 0.81],
  metal: ['#242033', 0.92, 0.21, 0.56, 0.014, 0.88, 0.74],
  accessories: ['#281d36', 1, 0.46, 0.7, 0.022, 0.14, 0.85],
  effects: ['#6541af', 0.5, 0.83, 0.94, 0.06, 0.85, 0.55],
} as const;

import { Vector3 as V } from 'three';
import type { Point } from './state.js';
import { z } from 'zod';
import { Surface } from './geometry.js';
import { mapBody, measure } from './anatomy.js';
import { revision, version, type BodyState } from './state.js';

const arms = ['LeftUpperArmGirth', 'RightUpperArmGirth'],
  wrists = ['LeftWristGirth', 'RightWristGirth'];
const top = [
    'chest',
    'waist',
    'shoulderWidth',
    'LeftArmpitDepth',
    'RightArmpitDepth',
    'LeftArmholeReference',
    'RightArmholeReference',
    ...arms,
  ],
  long = [...top, ...wrists, 'LeftSleeve', 'RightSleeve'];
const hip = ['waist', 'fullHip'],
  shorts = [...hip, 'LeftUpperThighGirth', 'RightUpperThighGirth', 'crotchPath'];
const categories: Record<string, string[]> = {
  'T-shirt': top,
  Shirt: [...long, 'neckBase'],
  Hoodie: [...long, 'neckBase'],
  Jacket: long,
  Sweater: long,
  'High-collar uniform': [...long, 'neck', 'neckBase'],
  Shorts: shorts,
  Trousers: [...shorts, 'LeftInseam', 'RightInseam', 'LeftKneeGirth', 'RightKneeGirth'],
  Skirt: hip,
  Dress: [...top, ...hip],
  Gloves: [...wrists, 'LeftHandLength', 'RightHandLength', 'LeftPalmGirth', 'RightPalmGirth'],
  Footwear: [
    'LeftFootLength',
    'RightFootLength',
    'LeftForefootWidth',
    'RightForefootWidth',
    'LeftHeelWidth',
    'RightHeelWidth',
    'LeftInstep',
    'RightInstep',
  ],
  Accessories: ['neck'],
};

export function analyze(state: BodyState, full = false) {
  const surface = new Surface(state, full);
  try {
    return buildProfile(surface);
  } finally {
    surface.dispose();
  }
}
function buildProfile(surface: Surface, mapping = mapBody(surface)) {
  const { state, full } = surface;
  const rev = revision(state),
    data = measure(surface, rev.shape, mapping);
  const diagnostics = [...surface.continuity.issues, ...surface.intersections].map((issue) => {
    const affected = [
      ...new Set(
        [...issue.vertices, ...(issue.other != null ? surface.ids(issue.other) : [])].map(
          (i) => mapping.weights[i]!.primary,
        ),
      ),
    ];
    const region = affected[0]!;
    const primitive = state.primitives.filter((p) => p.triangle <= issue.triangle).at(-1);
    return {
      ...issue,
      region,
      affected,
      mesh: primitive?.name ?? 'body',
      localTriangle: issue.triangle - (primitive?.triangle ?? 0),
    };
  });
  const jointRelationships = Object.entries(state.joints).map(([id, p]) => ({
    id,
    position: p,
    ...surface.closestSurfacePoint(p),
    occupancy: surface.occupancy(p),
  }));
  const regions = Object.entries(mapping.regions).map(([id, ids]) => ({
    id,
    vertices: ids.length,
    issues: diagnostics.filter((d) => d.affected.includes(id)).length,
  }));
  const symmetry = data.measurements
    .filter((m) => m.id.startsWith('Left'))
    .map((m) => {
      const right = data.measurements.find((r) => r.id === 'Right' + m.id.slice(4));
      return {
        id: m.id.slice(4),
        leftMinusRight: m.value != null && right?.value != null ? m.value - right.value : null,
      };
    });
  const collision = {
    kind: 'full-resolution BVH',
    maxDeviationMm: 0,
    p95DeviationMm: 0,
    reliableSign: surface.reliable,
  };
  const skeletonConcerns = state.diagnostics.slice();
  if (surface.indexed.volumeM3 <= 0 && surface.indexed.boundaries === 0)
    skeletonConcerns.push('Check winding or collapsed volume');
  if (mapping.size.y < 0.1 || mapping.size.y > 10) skeletonConcerns.push('Review metre scale');
  if (state.layers?.some((l) => l.enabled && l.kind === 'structural'))
    skeletonConcerns.push('Validate structural edit against rig');
  const readiness = Object.entries(categories).map(([category, required]) => {
    const missing = required.filter((id) => data.measurements.find((m) => m.id === id)?.value == null);
    const requested = new Set(
      required.flatMap((id) => data.measurements.find((m) => m.id === id)?.sourceRegions ?? [id]),
    );
    if (requested.delete('shoulder'))
      for (const side of ['Left', 'Right']) requested.add(side + 'Shoulder');
    if (category === 'Trousers') for (const side of ['Left', 'Right']) requested.add(side + 'Calf');
    const available = regions.filter((r) => requested.has(r.id)).map((r) => r.id);
    const concerns = regions.filter((r) => requested.has(r.id) && r.issues);
    const critical = diagnostics.some(
      (d) =>
        ['degenerate', 'non-manifold', 'opposing'].includes(d.kind) &&
        d.affected.some((id) => requested.has(id)),
    );
    const status =
      state.pose !== 'rest' || critical
        ? 'BLOCKED'
        : !available.length
          ? 'UNSUPPORTED'
          : !full ||
              missing.length ||
              concerns.length ||
              skeletonConcerns.length ||
              available.length !== requested.size
            ? 'REQUIRES_REVIEW'
            : surface.reliable
              ? 'READY'
              : 'READY_WITH_WARNINGS';
    return {
      category,
      status,
      requiredRegions: [...requested],
      available,
      missing,
      concerns,
      skeletonConcerns,
      reliableSign: surface.reliable,
      sculpt: rev.sculpt,
      action:
        status === 'READY'
          ? 'Validate garment independently'
          : !full
            ? 'Run full audit'
            : 'Review missing landmarks, regional defects and sign uncertainty',
    };
  });
  const summary = (a: Surface['indexed']) => ({
    areaM2: a.areaM2,
    signedVolumeM3: a.volumeM3,
    boundaries: a.boundaries,
    components: a.components,
    issues: a.issues.length,
  });
  return {
    schemaVersion: 'uce/1' as const,
    engineVersion: version,
    review: 'local preview' as const,
    body: {
      ...state.descriptor,
      schemaVersion: 'body/1',
      topologyHash: rev.topology,
      skeletonRevision: rev.skeleton,
    },
    revision: rev,
    coordinateSystem: 'metres +Y up +Z forward +X left',
    geometry: {
      displayScale: state.scale,
      vertices: mapping.weights.length,
      triangles: state.indices.length / 3,
      primitives: state.primitives,
      indexed: summary(surface.indexed),
      continuity: summary(surface.continuity),
      gridM: surface.tolerance,
      contacts: full ? surface.intersections.length : null,
    },
    morphs: state.morphs,
    skinCoverage: state.influences ?? {},
    layers: state.bindLayerCount ?? state.layers?.length ?? 0,
    regions,
    ...data,
    symmetry,
    jointRelationships,
    collision,
    readiness,
    diagnostics,
    skeletonConcerns,
    capabilities: {
      skinning: !!Object.keys(state.influences ?? {}).length,
      morphs: Object.keys(state.morphs),
      stableMapping: !!state.source,
      collisionQueries: true,
      reliableInsideOutside: surface.reliable,
    },
  };
}
export type BodyProfile = ReturnType<typeof analyze>;
const number = z.number().finite(),
  point = z.tuple([number, number, number]),
  hash = z.string().regex(/^[a-f0-9]{16}$/);
const profileSchema = z.object({
  schemaVersion: z.literal('uce/1'),
  engineVersion: z.literal(version),
  review: z.literal('local preview'),
  body: z.object({
    bodyId: z.string(),
    bodyRevision: z.string(),
    skeletonId: z.string(),
    preset: z.string(),
    fittingPose: z.string(),
  }),
  revision: z.object({
    shape: hash,
    topology: hash,
    morph: hash,
    sculpt: hash,
    skeleton: hash,
    collision: hash,
    measurement: hash,
    pose: z.enum(['rest', 'live']),
  }),
  geometry: z.object({ vertices: number.int().positive(), triangles: number.int().positive() }),
  measurements: z.array(
    z.object({
      id: z.string(),
      unit: z.enum(['m', 'ratio', 'degrees']),
      value: number.nullable(),
      sourceRevision: hash,
      confidence: number.min(0).max(1),
      method: z.string(),
      status: z.enum(['estimated', 'measured', 'unavailable', 'ambiguous']),
      sourceRegions: z.array(z.string()),
      path: z.array(point).optional(),
    }),
  ),
  landmarks: z.record(
    z.object({ position: point, confidence: number.min(0).max(1), bodyRevision: hash }),
  ),
  collision: z.object({ maxDeviationMm: z.literal(0), reliableSign: z.boolean() }),
  readiness: z.array(
    z.object({
      category: z.string(),
      status: z.enum(['BLOCKED', 'UNSUPPORTED', 'REQUIRES_REVIEW', 'READY', 'READY_WITH_WARNINGS']),
    }),
  ),
});
export function verifyProfile(json: string, state: BodyState) {
  const raw = JSON.parse(json),
    parsed = profileSchema.parse(raw);
  if (parsed.revision.shape !== revision(state).shape) throw Error('Obsolete profile');
  const rebuilt = analyze(state, raw.geometry.contacts !== null);
  if (JSON.stringify(raw) !== JSON.stringify(rebuilt))
    throw Error('Profile does not match independent reconstruction');
  return rebuilt;
}
export function display(m: BodyProfile['measurements'][number], unit: 'mm' | 'cm' = 'mm') {
  return m.value == null ? null : m.unit === 'm' ? m.value * (unit === 'cm' ? 100 : 1000) : m.value;
}
export interface Query {
  revision: string;
  space: BodyState['pose'];
  regions?: string[];
  maxDistance?: number;
  orientation?: Point;
  minDot?: number;
}
export class ClothEngine {
  private readonly mapping: ReturnType<typeof mapBody>;

  readonly surface: Surface;
  readonly profile: BodyProfile;
  constructor(state: BodyState, full = false) {
    const snapshot = structuredClone(state);
    this.surface = new Surface(snapshot, full);
    this.mapping = mapBody(this.surface);
    this.profile = buildProfile(this.surface, this.mapping);
  }
  getLandmark(id: string) {
    return this.profile.landmarks[id];
  }
  getMeasurement(id: string) {
    return this.profile.measurements.find((m) => m.id === id);
  }
  getRegion(id: string) {
    return this.profile.regions.find((r) => r.id === id);
  }
  getJointRelationship(id: string) {
    return this.profile.jointRelationships.find((j) => j.id === id);
  }
  getCrossSection(origin: Point, axis?: Point) {
    return this.surface.getCrossSection(origin, axis);
  }
  getSurfacePath(a: number, b: number, regions: string[]) {
    return this.surface.path(a, b, (i) => regions.includes(this.mapping.weights[i]!.primary));
  }
  getChangedRegions(previous: ClothEngine) {
    if (
      previous.profile.revision.topology !== this.profile.revision.topology ||
      previous.profile.body.bodyId !== this.profile.body.bodyId
    )
      throw Error('Incompatible correspondence');
    const changed = new Set<string>();
    this.mapping.weights.forEach((w, i) => {
      if (!this.surface.point(i).equals(previous.surface.point(i))) {
        changed.add(w.primary);
        changed.add(previous.mapping.weights[i]!.primary);
      }
    });
    return [...changed];
  }
  sampleSurface(position: Point, query: Query) {
    const rev = this.profile.revision;
    if (query.revision !== rev.shape || query.space !== rev.pose)
      throw Error('Obsolete or mismatched query');
    const target = new V(...position),
      point = new V(),
      normal = new V();
    let distance = query.maxDistance ?? Infinity,
      index = -1;
    if (!position.every(Number.isFinite) || !(distance >= 0)) throw Error('Invalid search');
    const facing = query.orientation && new V(...query.orientation).normalize();
    this.surface.bvh.shapecast({
      boundsTraverseOrder: (b) => b.distanceToPoint(target),
      intersectsBounds: (b) => b.distanceToPoint(target) <= distance,
      intersectsTriangle: (triangle, i) => {
        if (
          query.regions &&
          !this.surface.ids(i).every((v) => query.regions!.includes(this.mapping.weights[v]!.primary))
        )
          return false;
        if (facing && triangle.getNormal(normal).dot(facing) < (query.minDot ?? 0)) return false;
        const d = triangle.closestPointToPoint(target, point).distanceTo(target);
        if (d <= distance) {
          distance = d;
          index = i;
        }
        return false;
      },
    });
    if (index < 0) return null;
    const region = this.mapping.weights[this.surface.ids(index)[0]!]!.primary;
    return {
      ...this.surface.sampleSurface(position, index),
      region,
      revision: rev.shape,
      confidence: region === 'unknown' ? 0 : 0.65,
    };
  }
  dispose() {
    this.surface.dispose();
  }
}

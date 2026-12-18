export type Point = [number, number, number];
export type Joints = Record<string, Point>;
export interface BodyDescriptor {
  bodyId: string;
  bodyRevision: string;
  skeletonId: string;
  preset: string;
  fittingPose: string;
  /** Verified external asset digest if available. */
  assetHash?: string;
  landmarks?: Joints;
  groups?: Record<string, number[]>;
}
export interface BodyState {
  descriptor: BodyDescriptor;
  positions: Float32Array;
  indices: Uint32Array;
  joints: Joints;
  pose: 'rest' | 'live';
  morphs: Record<string, number>;
  rig: string;
  source: string;
  diagnostics: string[];
  primitives: { name: string; vertex: number; triangle: number; visibleTriangles: number }[];
  influences?: Record<string, number>;
  bindEdit?: string;
  bindLayerCount?: number;
  floorOffset?: number;
  scale?: number;
  layers?: SculptLayer[];
}
export interface BodyAdapter<T> {
  read(input: T): BodyState;
}
export const version = '0.2.0';
// Local change detector only. Asset approval requires an independent cryptographic digest.
export function fingerprint(...parts: unknown[]) {
  let a = 2166136261,
    b = 5381;
  for (const part of parts) {
    const bytes = ArrayBuffer.isView(part)
      ? new Uint8Array(part.buffer, part.byteOffset, part.byteLength)
      : new TextEncoder().encode(JSON.stringify(part));
    for (const n of bytes) {
      a = Math.imul(a ^ n, 16777619);
      b = Math.imul(b, 33) ^ n;
    }
    a ^= bytes.length;
  }
  return [a, b].map((n) => (n >>> 0).toString(16).padStart(8, '0')).join('');
}
export function revision(s: BodyState) {
  const topology = fingerprint(
    s.positions.length,
    s.indices,
    s.primitives.map((p) => [p.name, p.vertex, p.triangle]),
  );
  const morph = fingerprint(s.morphs),
    sculpt = fingerprint(s.bindEdit ?? '', s.layers ?? []),
    skeleton = fingerprint(s.rig, s.joints);
  const shape = fingerprint(
    version,
    s.descriptor,
    s.source,
    topology,
    morph,
    sculpt,
    skeleton,
    s.pose,
    s.positions,
    s.diagnostics,
    s.influences ?? {},
  );
  return {
    asset: s.source,
    topology,
    morph,
    sculpt,
    skeleton,
    pose: s.pose,
    shape,
    collision: shape,
    measurement: shape,
    algorithm: version,
  };
}
export interface SculptLayer {
  id: string;
  enabled: boolean;
  space: 'rest-metres';
  operation: string;
  regions: string[];
  kind: 'surface' | 'volume' | 'structural';
  reference: string;
  topology: string;
  assetRevision: string;
  indices: number[];
  deltas: number[];
}
export function compose(base: BodyState, layers: SculptLayer[]): BodyState {
  if (base.pose !== 'rest' || base.layers?.length) throw Error('Expected unedited rest reference');
  const ref = revision(base),
    positions = base.positions.slice();
  for (const l of layers) {
    if (
      l.reference !== ref.shape ||
      l.topology !== ref.topology ||
      l.assetRevision !== base.descriptor.bodyRevision ||
      l.space !== 'rest-metres'
    )
      throw Error('Incompatible sculpt reference. Remapping required');
    if (layers.filter((x) => x.id === l.id).length !== 1) throw Error('Duplicate layer identity');
    if (l.deltas.length !== 3 * l.indices.length || new Set(l.indices).size !== l.indices.length)
      throw Error('Invalid sparse displacement');
    l.indices.forEach((i, k) => {
      if (!Number.isInteger(i) || i < 0 || 3 * i >= positions.length)
        throw Error('Invalid sculpt index');
      for (let c = 0; c < 3; c++) {
        const d = l.deltas[3 * k + c]!;
        if (!Number.isFinite(d)) throw Error('Invalid displacement');
        if (l.enabled) positions[3 * i + c] = positions[3 * i + c]! + d;
      }
    });
  }
  if (!positions.every(Number.isFinite)) throw Error('Non-finite sculpt result');
  return { ...base, positions, layers: structuredClone(layers) };
}
export type Edit =
  | 'started'
  | 'updated'
  | 'committed'
  | 'cancelled'
  | 'undone'
  | 'redone'
  | 'reset'
  | 'preset'
  | 'morph'
  | 'topology'
  | 'skeleton';
export class SculptHistory {
  private past: SculptLayer[][] = [];
  private future: SculptLayer[][] = [];
  private layers: SculptLayer[] = [];
  constructor(
    private base: BodyState,
    private publish: (event: Edit, state: BodyState) => void,
  ) {}
  current() {
    return compose(this.base, this.layers);
  }
  preview(layer: SculptLayer) {
    this.publish('updated', compose(this.base, [...this.layers, layer]));
  }
  cancel() {
    this.publish('cancelled', this.current());
  }
  commit(layer: SculptLayer) {
    this.set([...this.layers, layer], 'committed');
  }
  reset(id?: string, region?: string) {
    this.set(
      this.layers.filter((l) => (id ? l.id !== id : region ? !l.regions.includes(region) : false)),
      'reset',
    );
  }
  private set(next: SculptLayer[], event: Edit) {
    const result = compose(this.base, next);
    this.past.push(this.layers);
    this.future = [];
    this.layers = structuredClone(next);
    this.publish(event, result);
  }
  undo() {
    const p = this.past.pop();
    if (p) {
      this.future.push(this.layers);
      this.layers = p;
      this.publish('undone', this.current());
    }
  }
  redo() {
    const p = this.future.pop();
    if (p) {
      this.past.push(this.layers);
      this.layers = p;
      this.publish('redone', this.current());
    }
  }
}

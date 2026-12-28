import { BufferGeometry, BufferAttribute, Vector3 } from 'three';
import cages from './cages.json';
import { computeTopologyFingerprint } from './SculptGeometry';
import type { SculptAppliedSnapshot } from './SculptSession';

export type Region = keyof typeof cages.alex.faces;
export type Refinement = { level: 1 | 2; regions: Region[] };
export type Revision = Refinement & { version: 2; parent: string };
export const regions = Object.keys(cages.alex.faces) as Region[];
const key = (ids: number[]) =>
  ids
    .slice()
    .sort((a, b) => a - b)
    .join(',');
const edge = (a: number, b: number) => (a < b ? a + ':' + b : b + ':' + a);
export function fingerprint(g: BufferGeometry) {
  return computeTopologyFingerprint(
    g.attributes.position!.count,
    Uint32Array.from(g.index!.array),
    Float32Array.from(g.attributes.position!.array),
  );
}

// Parent indices precede their children, so a single forward pass transfers any
// bind-space channel. The original vertex prefix and seam identities never move.
export function refine(source: BufferGeometry, body: string, plan: Refinement) {
  const cage = body === 'body_male_alex_v2' ? cages.alex : body === 'body_female_anya_v2' ? cages.anya : null;
  const base = source.attributes.position!.count;
  if (
    !cage ||
    base !== cage.vertices ||
    !source.index ||
    source.groups.length ||
    ![1, 2].includes(plan.level) ||
    !plan.regions.length ||
    new Set(plan.regions).size !== plan.regions.length ||
    plan.regions.some((r) => !regions.includes(r))
  )
    throw Error('Unsupported authoring cage or region');
  const parent = fingerprint(source);
  if ('parent' in plan && (plan.parent !== parent || !('version' in plan) || plan.version !== 2))
    throw Error('Stale topology revision');
  const revision: Revision = {
    parent,
    version: 2,
    regions: regions.filter((r) => plan.regions.includes(r)),
    level: plan.level,
  };
  const parents: number[][] = [];
  function add(ids: number[]) {
    return base + parents.push(ids) - 1;
  }
  let triangles = Array.from(source.index.array);
  let quads: number[][] = [];
  for (const r of regions.filter((r) => plan.regions.includes(r))) {
    const ids = cage.faces[r];
    for (let i = 0; i < ids.length; i += 4) quads.push(ids.slice(i, i + 4));
  }
  for (let level = 0; level < plan.level; level++) {
    const lookup = new Map<string, number>(),
      removed = new Set<number>(),
      mids = new Map<string, number>(),
      next: number[][] = [],
      out: number[] = [];
    for (let i = 0; i < triangles.length; i += 3) lookup.set(key(triangles.slice(i, i + 3)), i);
    function midpoint(a: number, b: number) {
      const k = edge(a, b);
      if (!mids.has(k)) mids.set(k, add([a, b]));
      return mids.get(k)!;
    }
    for (const q of quads) {
      let face = q;
      let found = false;
      for (let i = 0; i < 2; i++) {
        const [a, b, c, d] = face as [number, number, number, number];
        const t = lookup.get(key([a, b, c])),
          u = lookup.get(key([a, c, d]));
        if (t !== undefined && u !== undefined && !removed.has(t) && !removed.has(u)) {
          const tri = triangles.slice(t, t + 3);
          if (tri[(tri.indexOf(a) + 1) % 3] !== b) face = [a, d, c, b];
          removed.add(t);
          removed.add(u);
          found = true;
          break;
        }
        face = [b, c, d, a];
      }
      if (!found) throw Error('Authored face does not match this body');
      const center = add(face);
      const mid = face.map((a, i) => midpoint(a, face[(i + 1) % 4]!));
      face.forEach((a, i) => {
        const b = mid[i]!,
          d = mid[(i + 3) % 4]!;
        next.push([a, b, center, d]);
        out.push(a, b, center, a, center, d);
      });
    }
    // Stitch the runtime boundary without propagating cuts through the whole body.
    for (let i = 0; i < triangles.length; i += 3) {
      if (removed.has(i)) continue;
      const tri = triangles.slice(i, i + 3),
        ring: number[] = [];
      tri.forEach((a, j) => {
        ring.push(a);
        const m = mids.get(edge(a, tri[(j + 1) % 3]!));
        if (m !== undefined) ring.push(m);
      });
      if (ring.length === 3) out.push(...tri);
      else {
        const center = add(tri);
        ring.forEach((a, j) => out.push(a, ring[(j + 1) % ring.length]!, center));
      }
    }
    triangles = out;
    quads = next;
  }
  const count = base + parents.length;
  function transfer(input: ArrayLike<number>, size: number) {
    if (input.length !== base * size) throw Error('Mismatched source channel');
    const values = new Float32Array(count * size);
    values.set(input);
    parents.forEach((ids, k) => {
      for (let j = 0; j < size; j++)
        values[(base + k) * size + j] = ids.reduce((s, i) => s + values[i * size + j]!, 0) / ids.length;
    });
    if (!values.every(Number.isFinite)) throw Error('Nonfinite authoring channel');
    return values;
  }
  function expand(attr: BufferAttribute) {
    const src = Float32Array.from({ length: attr.count * attr.itemSize }, (_, k) =>
      attr.getComponent(Math.floor(k / attr.itemSize), k % attr.itemSize),
    );
    const result = new BufferAttribute(transfer(src, attr.itemSize), attr.itemSize);
    result.name = attr.name;
    return result;
  }
  const g = new BufferGeometry();
  g.setIndex(triangles);
  for (const [name, attr] of Object.entries(source.attributes)) {
    if (name !== 'skinIndex' && name !== 'skinWeight') g.setAttribute(name, expand(attr as BufferAttribute));
  }
  g.morphTargetsRelative = source.morphTargetsRelative;
  for (const [name, attrs] of Object.entries(source.morphAttributes)) {
    (g.morphAttributes as Record<string, BufferAttribute[]>)[name] = attrs!.map((a) =>
      expand(a as BufferAttribute),
    );
  }
  const si = source.attributes.skinIndex!,
    sw = source.attributes.skinWeight!;
  const joints = new BufferAttribute(new Uint16Array(count * 4), 4),
    weights = new BufferAttribute(new Float32Array(count * 4), 4);
  for (let i = 0; i < base; i++) {
    joints.copyAt(i, si as BufferAttribute, i);
    for (let k = 0; k < 4; k++) weights.setComponent(i, k, sw.getComponent(i, k));
  }
  function interpolateSkin(joints: BufferAttribute, weights: BufferAttribute) {
    parents.forEach((ids, k) => {
      const influence = new Map<number, number>();
      for (const id of ids)
        for (let j = 0; j < 4; j++) {
          const bone = joints.getComponent(id, j);
          influence.set(bone, (influence.get(bone) ?? 0) + weights.getComponent(id, j));
        }
      const top = [...influence].sort((a, b) => b[1] - a[1]).slice(0, 4);
      const sum = top.reduce((s, b) => s + b[1], 0);
      if (!(sum > 0)) throw Error('Unbound refined vertex');
      joints.setXYZW(base + k, 0, 0, 0, 0);
      weights.setXYZW(base + k, 0, 0, 0, 0);
      top.forEach(([bone, w], j) => {
        joints.setComponent(base + k, j, bone);
        weights.setComponent(base + k, j, w / sum);
      });
    });
  }
  interpolateSkin(joints, weights);
  function corrections(entries: SculptAppliedSnapshot['skinWeightCorrections']) {
    if (!entries.length) return [];
    const js = joints.clone(),
      ws = weights.clone();
    const changed = new Set<number>();
    const out = entries.slice();
    for (const entry of entries) {
      const { vertexIndex: i, indices, weights } = entry;
      if (changed.has(i) || !Number.isInteger(i) || i < 0 || i >= base)
        throw Error('Invalid corrected vertex');
      changed.add(i);
      js.setXYZW(i, ...indices);
      ws.setXYZW(i, ...weights);
    }
    interpolateSkin(js, ws);
    parents.forEach((ids, k) => {
      if (!ids.some((i) => changed.has(i))) return;
      const i = base + k;
      changed.add(i);
      out.push({
        vertexIndex: i,
        indices: [js.getX(i), js.getY(i), js.getZ(i), js.getW(i)],
        weights: [ws.getX(i), ws.getY(i), ws.getZ(i), ws.getW(i)],
      });
    });
    return out;
  }
  g.setAttribute('skinIndex', joints);
  g.setAttribute('skinWeight', weights);
  g.userData = { ...source.userData, sculptRevision: revision };
  const normal = g.attributes.normal!;
  const n = new Vector3();
  for (let i = base; i < count; i++) {
    n.fromBufferAttribute(normal, i).normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return { g, revision, parents, quads, transfer, corrections, base };
}

export function migrate(
  snapshot: SculptAppliedSnapshot,
  patch: ReturnType<typeof refine>,
): SculptAppliedSnapshot {
  if (snapshot.topologyFingerprint !== patch.revision.parent || snapshot.refinement)
    throw Error('Migration requires the matching base');
  const layers = snapshot.layers.map((layer) => {
    const d = new Float32Array(patch.base * 3);
    if (
      layer.deltas.length !== layer.indices.length * 3 ||
      new Set(layer.indices).size !== layer.indices.length
    )
      throw Error('Invalid layer');
    layer.indices.forEach((i, j) => {
      if (!Number.isInteger(i) || i < 0 || i >= patch.base) throw Error('Unknown vertex');
      d.set(layer.deltas.slice(j * 3, j * 3 + 3), i * 3);
    });
    const values = patch.transfer(d, 3),
      indices: number[] = [],
      deltas: number[] = [];
    for (let i = 0; i < values.length; i += 3)
      if (values[i] || values[i + 1] || values[i + 2]) {
        indices.push(i / 3);
        deltas.push(values[i]!, values[i + 1]!, values[i + 2]!);
      }
    return { ...layer, indices, deltas };
  });
  return {
    ...snapshot,
    layers,
    skinWeightCorrections: patch.corrections(snapshot.skinWeightCorrections),
    refinement: patch.revision,
    topologyFingerprint: fingerprint(patch.g),
    mask: snapshot.mask ? Array.from(patch.transfer(snapshot.mask, 1)) : undefined,
    validationStatus: 'red',
  };
}

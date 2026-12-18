import { describe, it, expect } from 'vitest';
import {
  BoxGeometry,
  CylinderGeometry,
  SphereGeometry,
  TubeGeometry,
  CatmullRomCurve3,
  Vector3,
  Group,
  Mesh,
  BufferGeometry,
  BufferAttribute,
} from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  bindGarment,
  Surface,
  readThree,
  revision,
  SculptHistory,
  compose,
  analyze,
  verifyProfile,
  type SculptLayer,
  type BodyState,
  ClothEngine,
} from '@character-studio/cloth-engine';
function weld(g: BufferGeometry) {
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  return mergeVertices(g, 1e-5);
}
function fixture(g: BufferGeometry): BodyState {
  return {
    descriptor: {
      bodyId: 'fixture',
      bodyRevision: '1',
      preset: 'custom',
      skeletonId: 'partial',
      fittingPose: 'authored',
    },
    positions: new Float32Array(g.getAttribute('position').array),
    indices: new Uint32Array(g.index!.array),
    joints: {},
    pose: 'rest',
    morphs: {},
    source: 'fixture',
    diagnostics: [],
    primitives: [],
    rig: 'none',
  };
}
const cylinder = () => weld(new CylinderGeometry(1, 1, 2, 96, 4));
describe('surface geometry', () => {
  it('measures indexed primitives and rejects unreliable signs', () => {
    const s = new Surface(fixture(cylinder()), true);
    expect(s.indexed.areaM2).toBeCloseTo(6 * Math.PI, 1);
    expect(s.indexed.boundaries).toBe(0);
    expect(s.occupancy([0, 0, 0])).toBe('inside');
    expect(s.occupancy([2, 0, 0])).toBe('outside');
    const h = s.sampleSurface([2, 0, 0]);
    expect(h.distance).toBeCloseTo(1);
    expect(h.normal[0]).toBeGreaterThan(0.99);
    const section = s.getCrossSection([0, 0, 0]).selected!;
    expect(section.perimeter).toBeCloseTo(2 * Math.PI, 2);
    expect(section.area).toBeCloseTo(Math.PI, 2);
    expect(section.width).toBeCloseTo(2);
    expect(section.depth).toBeCloseTo(2);
    const opposite = s.adjacency.findIndex(
      (_, i) => s.point(i).distanceTo(new Vector3(0, 1, -1)) < 1e-5,
    );
    expect(
      s.path(0, opposite, (i) => s.point(i).y === 1 && s.point(i).length() > 1.1)!.length,
    ).toBeCloseTo(Math.PI, 2);
    expect(s.path(0, opposite, (i) => i === 0 || i === opposite)).toBeNull();
    const inverted = fixture(cylinder());
    inverted.indices.reverse();
    expect(new Surface(inverted, true).reliable).toBe(false);
  });
  it('distinguishes tapered, elliptical, asymmetric and separate contours', () => {
    const tapered = new Surface(fixture(new CylinderGeometry(0.5, 1, 2, 96)));
    expect(tapered.getCrossSection([0, 0, 0]).selected?.perimeter).toBeCloseTo(1.5 * Math.PI, 2);
    const g = cylinder().scale(2, 1, 1).translate(0.3, 0, 0);
    const s = new Surface(fixture(mergeGeometries([g, cylinder().translate(5, 0, 0)])));
    const c = s.getCrossSection([0, 0.2, 0]);
    expect(c.status).toBe('multiple');
    expect(c.selected?.width).toBeCloseTo(4);
    expect(c.selected?.perimeter).toBeCloseTo(9.68845, 2);
    expect(s.getCrossSection([3, 0, 0]).selected).toBeNull();
    expect(s.indexed.components).toBe(2);
  });
  it('supports sphere and curved tube', () => {
    const s = new Surface(fixture(weld(new SphereGeometry(1, 64, 48))));
    expect(s.indexed.areaM2).toBeCloseTo(4 * Math.PI, 1);
    const curve = new CatmullRomCurve3([
      new Vector3(-2, 0, 0),
      new Vector3(0, 1, 0),
      new Vector3(2, 0, 0),
    ]);
    const tube = new Surface(fixture(new TubeGeometry(curve, 48, 0.1, 48)));
    expect(tube.getCrossSection([0, 1, 0], [1, 0, 0]).selected?.perimeter).toBeCloseTo(0.2 * Math.PI, 2);
  });
  it('reports broken geometry and refuses invalid indices', () => {
    const state = fixture(cylinder());
    state.indices = new Uint32Array([...state.indices, ...state.indices.slice(0, 3), 0, 0, 0]);
    const issues = new Surface(state).indexed.issues.map((i) => i.kind);
    expect(issues).toEqual(expect.arrayContaining(['non-manifold', 'degenerate', 'duplicate']));
    state.indices[1] = 999999;
    expect(() => new Surface(state)).toThrow();
    const open = new Surface(fixture(new CylinderGeometry(1, 1, 1, 12, 1, true, 0, Math.PI)), true);
    expect(open.getCrossSection([0, 0, 0]).status).toBe('open');
    expect(open.occupancy([0, 0, 0])).toBe('uncertain');
  });
});
it('registers a multi-part stylized humanoid with custom joint names', () => {
  const root = new Group(),
    sources = new Map<Mesh, BufferGeometry>();
  for (const x of [-0.24, 0.24]) {
    for (const g of [
      new BoxGeometry(0.2, 0.9, 0.2).translate(x, 0.45, 0),
      new CylinderGeometry(0.08, 0.08, 0.7).translate(2 * x, 1.27, 0),
    ]) {
      const m = new Mesh(g);
      root.add(m);
      sources.set(m, g);
    }
  }
  for (const g of [
    new CylinderGeometry(0.36, 0.32, 0.78, 17).translate(0, 1.28, 0),
    new SphereGeometry(0.29).translate(0, 1.95, 0),
  ]) {
    const m = new Mesh(g);
    root.add(m);
    sources.set(m, g);
  }
  const bones: Record<string, Group> = {};
  for (const [name, y] of Object.entries({
    Hips: 0.92,
    Spine: 1.15,
    Chest: 1.45,
    UpperChest: 1.61,
    Neck: 1.68,
    Head: 1.86,
  })) {
    const b = new Group();
    b.name = 'custom_' + name;
    b.position.y = y;
    root.add(b);
    bones[name] = b;
  }
  root.updateMatrixWorld();
  const input = {
    root,
    sources,
    locals: new Map(root.children.map((n) => [n, n.matrix])),
    bones,
    morphNames: [],
    descriptor: {
      bodyId: 'robot',
      preset: 'tall',
      bodyRevision: 'a',
      skeletonId: 'mapped',
      fittingPose: 'stand',
    },
  };
  const body = new ClothEngine(readThree(input));
  expect(body.getMeasurement('waist')?.value).toBeGreaterThan(1.9);
  expect(body.getMeasurement('LeftWristGirth')?.value).toBeNull();
  expect(body.profile.geometry.primitives.length).toBe(6);
  root.scale.x = -1;
  expect(() => readThree(input)).toThrow();
  body.dispose();
});
it('rejects incompatible edits and restores deterministic history and profiles', () => {
  const base = fixture(cylinder()),
    r = revision(base),
    history = new SculptHistory(base, () => {});
  const layer: SculptLayer = {
    id: 'stroke',
    kind: 'volume',
    operation: 'grab',
    enabled: true,
    space: 'rest-metres',
    regions: ['waist'],
    reference: r.shape,
    assetRevision: '1',
    topology: r.topology,
    indices: [1],
    deltas: [0.1, 0, 0],
  };
  history.commit(layer);
  const changed = revision(history.current());
  expect(changed.shape).not.toBe(r.shape);
  history.undo();
  expect(revision(history.current())).toEqual(r);
  history.redo();
  expect(revision(history.current())).toEqual(changed);
  history.reset();
  expect(revision(history.current())).toEqual(r);
  expect(() => compose(base, [{ ...layer, reference: 'stale' }])).toThrow();
  expect(() => compose(base, [{ ...layer, deltas: [NaN, 0, 0] }])).toThrow();
  const profile = analyze(base);
  expect(verifyProfile(JSON.stringify(profile), base).revision).toEqual(r);
  profile.measurements[0]!.value = 999;
  expect(() => verifyProfile(JSON.stringify(profile), base)).toThrow();
});
it('cancels old jobs and preserves current visibility on cache hits', async () => {
  const { AnalysisScheduler } = await import('@character-studio/cloth-engine');
  const scheduler = new AnalysisScheduler();
  const state = fixture(cylinder());
  const a = analyze(state);
  let release!: (p: typeof a) => void;
  let cancelled = false;
  const stale = scheduler.request(state, false, () => ({
    result: new Promise((resolve) => {
      release = resolve;
    }),
    cancel() {
      cancelled = true;
    },
  }));
  state.positions[0]! += 0.001;
  const current = await scheduler.request(state, false, (s) => ({
    result: Promise.resolve(analyze(s)),
    cancel() {},
  }));
  release(a);
  expect(cancelled).toBe(true);
  expect(await stale).toBeNull();
  expect(current?.revision.shape).toBe(revision(state).shape);
  state.primitives.push({ vertex: 0, triangle: 0, name: 'masked', visibleTriangles: 1 });
  await scheduler.request(state, false, (s) => ({ result: Promise.resolve(analyze(s)), cancel() {} }));
  state.primitives[0]!.visibleTriangles = 0;
  const cached = await scheduler.request(state, false, () => {
    throw Error('Unexpected cache miss');
  });
  expect(cached?.geometry.primitives[0]?.visibleTriangles).toBe(0);
  scheduler.clear();
});
it('constrains nearest triangles to permitted regions, facing, distance and revision', () => {
  const state = fixture(mergeGeometries([cylinder(), cylinder().translate(3, 0, 0)]));
  const n = state.positions.length / 6;
  state.descriptor.groups = {
    arm: Array.from({ length: n }, (_, i) => i + n),
    torso: Array.from({ length: n }, (_, i) => i),
  };
  const engine = new ClothEngine(state);
  const query = { revision: revision(state).shape, space: 'rest' as const, regions: ['arm'] };
  const hit = engine.sampleSurface([1.1, 0, 0], query);
  expect(hit?.region).toBe('arm');
  expect(hit?.distance).toBeCloseTo(0.9);
  expect(engine.sampleSurface([1.1, 0, 0], { ...query, maxDistance: 0.4 })).toBeNull();
  expect(
    engine.sampleSurface([1.1, 0, 0], { ...query, orientation: [1, 0, 0], maxDistance: 1 }),
  ).toBeNull();
  expect(() => engine.sampleSurface([0, 0, 0], { ...query, revision: 'obsolete' })).toThrow();
  engine.dispose();
});

it('preserves garment clearance through rotation, rejects stale targets and leaves outliers untouched', () => {
  const base = fixture(weld(new BoxGeometry(1, 1, 1)));
  base.descriptor.groups = { chest: Array.from({ length: base.positions.length / 3 }, (_, i) => i) };
  const source = new Float32Array([0.1, 0.2, 0.52, 5, 5, 5]);
  const link = bindGarment(base, {
    positions: source,
    id: 'panel',
    assetRevision: '1',
    bodyShape: revision(base).shape,
    regions: ['chest'],
    maxDistanceM: 0.04,
  });
  expect(link.bound).toBe(1);
  const target = structuredClone(base);
  const axis = new Vector3(0, 1, 0),
    angle = Math.PI / 4;
  for (let i = 0; i < target.positions.length; i += 3)
    new Vector3()
      .fromArray(target.positions, i)
      .applyAxisAngle(axis, angle)
      .toArray(target.positions, i);
  const shape = revision(target).shape;
  const result = link.preview(target, shape);
  expect(result.unresolved).toEqual([1]);
  expect(
    new Vector3()
      .fromArray(result.positions)
      .distanceTo(new Vector3().fromArray(source).applyAxisAngle(axis, angle)),
  ).toBeLessThan(1e-6);
  expect(result.positions.slice(3)).toEqual(source.slice(3));
  expect(() => link.preview(target, revision(base).shape)).toThrow(/Stale/);
  target.indices.reverse();
  expect(() => link.preview(target, revision(target).shape)).toThrow(/incompatible/);
});

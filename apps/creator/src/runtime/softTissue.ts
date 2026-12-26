// Draws soft-tissue motion on the character. The solver gives a few numbers a side; this file finds the regions on the
// body, moves the skin and everything worn over it by the same field, and puts the resting shape back after each draw.
// It never decides who may use it: document/tissueGate.ts does, and callers ask it first.
import * as T from 'three';
import {
  controlsToParams, fieldAt, FIELD_CORE, SIDE_VALUES, type Engine, type SideInput, type TissueControls, type TissueParams, type TissueShape, type TissueSolver,
} from '@character-studio/mo-engine';

/** The regions this level draws. The document can hold settings for others; they have no effect yet. */
export const drawnRegions = ['chest', 'glutes'] as const;
export type DrawnRegion = (typeof drawnRegions)[number];
export type RegionSettings = Partial<Record<DrawnRegion, TissueControls>>;
export type TissueMap = 'off' | 'movement' | 'stretch';

interface RegionPlan {
  bone: string;
  /** Points held by other bones, such as an arm near the chest, stay where they are. */
  owners: ReadonlySet<string>;
  /** The solver looks along +z. A region on the back is turned half way round. */
  turned: boolean;
}
const plans: Record<DrawnRegion, RegionPlan> = {
  chest: { bone: 'UpperChest', owners: new Set(['Hips', 'Spine', 'Chest', 'UpperChest', 'Neck', 'LeftShoulder', 'RightShoulder']), turned: false },
  glutes: { bone: 'Hips', owners: new Set(['Hips', 'Spine', 'Chest', 'LeftUpperLeg', 'RightUpperLeg', 'LeftUpLeg', 'RightUpLeg']), turned: true },
};
/** Muscle under the tissue makes these quicker and smaller. The same slider then looks the same on every region. */
const build = (region: DrawnRegion, male: boolean) => region === 'glutes' ? { frequency: 1.25, gain: 0.7 } : male ? { frequency: 1.4, gain: 0.5 } : { frequency: 1, gain: 1 };
export function regionParams(region: DrawnRegion, controls: TissueControls, male: boolean): TissueParams {
  const params = controlsToParams(controls), { frequency, gain } = build(region, male);
  return { ...params, frequency: params.frequency * frequency, gain: params.gain * gain };
}
/** Part of the region's radius that is the tissue itself. The rest is the faded edge. */
const DOME = 1 / 1.75;

type Points = ArrayLike<number>;
export type JointHeights = Record<string, { x: number; y: number; z: number }>;

/** Finds one side of a region on a resting body, in meters, looking along +z. `sign` is the side of x to search. */
export function findSide(points: Points, held: Points, joints: JointHeights, region: DrawnRegion, sign: number): TissueShape | null {
  const chest = region === 'chest', flip = plans[region].turned ? -1 : 1;
  const low = chest ? joints.Chest!.y - 0.05 : joints.LeftUpperLeg!.y - 0.09, high = chest ? joints.UpperChest!.y + 0.02 : joints.Spine!.y - 0.01;
  const near = chest ? 0.045 : 0.05, far = chest ? 0.13 : 0.14;
  let best = -Infinity, x = 0, y = 0;
  const each = (visit: (px: number, py: number, pz: number) => void) => {
    for (let i = 0, v = 0; i < points.length; i += 3, v++) if (held[v]! > 0.9) visit(points[i]! * flip, points[i + 1]!, points[i + 2]! * flip);
  };
  each((px, py, pz) => { if (px * sign > near && px * sign < far && py > low && py < high && pz > best) { best = pz; x = px; y = py; } });
  if (best === -Infinity) return null;
  // The size follows the body: half the distance between the shoulder joints, or the hip joints.
  const span = chest ? Math.abs(joints.LeftUpperArm!.x) : Math.abs(joints.LeftUpperLeg!.x) + 0.075;
  const dome = span * (chest ? 0.43 : 0.5);
  // The wall behind the tissue: the surface just outside it, above, below and towards the outside.
  const ring: number[] = [];
  each((px, py, pz) => {
    const d = Math.hypot(px - x, py - y);
    if (d > dome * 1.15 && d < dome * 1.4 && pz > best - 0.09) ring.push(pz);
  });
  ring.sort((a, b) => a - b);
  const wall = ring.length ? ring[Math.floor(ring.length * 0.4)]! : best - 0.03;
  const depth = Math.min(0.09, Math.max(0.018, best - wall));
  return { centre: [x, y, best - depth], radius: [dome / DOME, dome / DOME, dome / DOME], depth, volume: (2 / 3) * Math.PI * dome * dome * depth };
}

interface Moved {
  mesh: T.SkinnedMesh;
  geometry: T.BufferGeometry;
  skin: boolean;
  regions: { region: Region; index: Uint32Array; hold: Float32Array; at: Float32Array }[];
  first: number; last: number;
  /** Resting values of first..last, and what is drawn instead. */
  restAt: Float32Array; restNormal: Float32Array | null;
  drawnAt: Float32Array; drawnNormal: Float32Array | null;
  map: { mesh: T.SkinnedMesh; colors: T.BufferAttribute } | null;
}
interface Region {
  /** World pose of the last frame: place, then turn. */
  last: number[] | null; name: DrawnRegion; plan: RegionPlan; bone: T.Bone; inverse: T.Matrix4; origin: T.Vector3; shapes: [TissueShape, TissueShape]; scale: number; solver: TissueSolver }

const linear = (m: T.Matrix4) => { const e = m.elements; return Math.abs(e[0]! - 1) + Math.abs(e[5]! - 1) + Math.abs(e[10]! - 1) + Math.abs(e[1]!) + Math.abs(e[2]!) + Math.abs(e[6]!) < 1e-3; };

/** The resting surface with the body sliders applied, before the skeleton moves it. */
function shaped(mesh: T.Mesh): Float32Array {
  const at = mesh.geometry.getAttribute('position'), out = new Float32Array(at.count * 3), shapes = mesh.geometry.morphAttributes.position;
  for (let i = 0; i < at.count; i++) { out[3 * i] = at.getX(i); out[3 * i + 1] = at.getY(i); out[3 * i + 2] = at.getZ(i); }
  mesh.morphTargetInfluences?.forEach((amount, k) => {
    const d = shapes?.[k];
    if (!amount || !d) return;
    for (let i = 0; i < at.count; i++) { out[3 * i]! += amount * d.getX(i); out[3 * i + 1]! += amount * d.getY(i); out[3 * i + 2]! += amount * d.getZ(i); }
  });
  return out;
}

/** Share of each point that belongs to the region's own bones. */
function ownership(mesh: T.SkinnedMesh, owners: ReadonlySet<string>): Float32Array {
  const joint = mesh.geometry.getAttribute('skinIndex'), weight = mesh.geometry.getAttribute('skinWeight'), out = new Float32Array(joint.count);
  const mine = mesh.skeleton.bones.map((b) => owners.has(b.name));
  for (let i = 0; i < joint.count; i++) for (let k = 0; k < 4; k++) if (mine[joint.getComponent(i, k)]) out[i]! += weight.getComponent(i, k);
  return out;
}

const isBodySkin = (mesh: T.Mesh) => ['AdultFemale', 'AdultMale'].includes(mesh.name);
/** Everything that lies on the torso. Hair has its own springs, and eyes and teeth are in the head. */
function follows(node: T.Object3D): node is T.SkinnedMesh {
  if (!(node instanceof T.SkinnedMesh) || node.userData.layer === 'hair') return false;
  return ![node.material].flat().some((m) => /hair|^mat_(eyes|lashes|mouth)$/i.test(m.name));
}

export interface TissueReading { region: DrawnRegion; side: 'left' | 'right'; millimetres: number }

/** Fixed colours for the tuning maps. Movement: 0 to 20 mm. Stretch: 15% squeezed to 15% stretched. */
export const mapScale = { movement: 0.02, stretch: 0.15 };
const mapColor = (kind: TissueMap, value: number, out: T.Color) => {
  if (kind === 'movement') return out.setHSL(0.62 - 0.62 * Math.min(1, value / mapScale.movement), 0.85, 0.5);
  const s = T.MathUtils.clamp(value / mapScale.stretch, -1, 1);
  return s > 0 ? out.setRGB(1, 1 - 0.8 * s, 1 - 0.9 * s) : out.setRGB(1 + 0.9 * s, 1 + 0.6 * s, 1);
};

/** The solver takes a gap over 0.1 s as a pause and starts from rest. */
const SHORT = 0.08;
/** Up to here a gap is a slow computer, and the motion goes on. */
const SLOW = 0.5;
const before = new T.Quaternion(), after = new T.Quaternion(), between = new T.Quaternion();

/** One frame of motion. A slow frame goes in short steps along the way, so motion does not vanish below 10 frames a second. */
export function advanceFrame(solver: Pick<Region['solver'], 'advance'>, last: number[] | null, pose: number[], seconds: number): number[] {
  const steps = last && seconds > SHORT && seconds <= SLOW ? Math.ceil(seconds / SHORT) : 1;
  if (last && steps > 1) {
    before.fromArray(last, 3); after.fromArray(pose, 3);
    // A jump to another place or a sudden turn is a cut. The solver sees it whole and starts from rest.
    // The solver takes 0.5 m within its 0.1 s as a jump. Here that is the same speed over a longer frame.
    const cut = Math.hypot(...[0, 1, 2].map((i) => pose[i]! - last[i]!)) > 5 * seconds || before.angleTo(after) > (100 * Math.PI) / 180;
    if (!cut) {
      for (let k = 1; k <= steps; k++) {
        between.slerpQuaternions(before, after, k / steps);
        solver.advance([0, 1, 2].map((i) => last[i]! + ((pose[i]! - last[i]!) * k) / steps), between.toArray(), seconds / steps);
      }
      return pose.slice();
    }
  }
  solver.advance(pose.slice(0, 3), pose.slice(3), seconds);
  return pose.slice();
}

export class SoftTissue {
  private regions: Region[] = [];
  private moved: Moved[] = [];
  private signature = '';
  private settings: RegionSettings = {};
  private showing: TissueMap = 'off';
  private dirty = false;
  private drawn = false;
  private readonly male: boolean;
  private readonly unhook: () => void;
  private readonly out = new Float64Array(6);
  private readonly matrix = new T.Matrix4(); private readonly at = new T.Vector3();
  private readonly position = new T.Vector3(); private readonly rotation = new T.Quaternion(); private readonly size = new T.Vector3();
  private readonly pose = [0, 0, 0]; private readonly turn = [0, 0, 0, 1];
  private readonly half = new T.Quaternion(0, 1, 0, 0);

  constructor(private readonly root: T.Object3D, private readonly engine: Engine, private readonly scene: T.Object3D) {
    this.male = Boolean(root.getObjectByName('AdultMale'));
    // Geometry holds the moved points only while a picture is being made. Everything else that reads the body, such as
    // clothes being cut, hair being fitted and exports, sees it at rest.
    const before = scene.onBeforeRender, after = scene.onAfterRender;
    const put: typeof before = (...args) => { before.apply(scene, args); this.put(); };
    const back: typeof after = (...args) => { this.takeBack(); after.apply(scene, args); };
    scene.onBeforeRender = put; scene.onAfterRender = back;
    this.unhook = () => { if (scene.onBeforeRender === put) scene.onBeforeRender = before; if (scene.onAfterRender === back) scene.onAfterRender = after; };
  }

  get readings(): TissueReading[] {
    return this.regions.flatMap(({ name, solver, plan }) => [0, 1].map((s) => {
      const o = s * SIDE_VALUES + 6, v = solver.output;
      // Region sides run from -x. On a turned region that is the character's left.
      return { region: name, side: (s === 1) !== plan.turned ? 'left' as const : 'right' as const, millimetres: Math.hypot(v[o]!, v[o + 1]!, v[o + 2]!) * 1000 };
    }));
  }
  /** Height of the front of one side against its rest, in millimetres. For the graph. */
  lift(region: DrawnRegion): number { return (this.regions.find((r) => r.name === region)?.solver.output[SIDE_VALUES + 7] ?? 0) * 1000; }
  get shapes() { return this.regions.map(({ name, shapes }) => ({ name, shapes })); }
  get points() { return this.moved.reduce((n, m) => n + m.regions.reduce((k, r) => k + r.index.length, 0), 0); }

  configure(settings: RegionSettings, map: TissueMap = 'off') {
    const names = (s: RegionSettings) => drawnRegions.filter((r) => s[r]).join();
    if (names(settings) !== names(this.settings)) this.signature = '';
    this.settings = settings;
    for (const region of this.regions) { const own = settings[region.name]; if (own) region.solver.setParams(regionParams(region.name, own, this.male)); }
    if (map !== this.showing) { this.showing = map; this.signature = ''; }
  }

  /** Call after the skeleton has been posed for this frame. */
  update(seconds: number) {
    this.follow();
    let change = 0;
    for (const region of this.regions) {
      const { bone, inverse, origin, solver, plan, scale } = region;
      bone.updateWorldMatrix(true, false);
      this.matrix.multiplyMatrices(bone.matrixWorld, inverse);
      this.position.copy(origin).applyMatrix4(this.matrix);
      this.matrix.decompose(this.at, this.rotation, this.size);
      if (Math.abs(this.size.y - scale) > 0.01 * scale) { this.signature = ''; }
      if (plan.turned) this.rotation.multiply(this.half);
      this.position.toArray(this.pose); this.rotation.toArray(this.turn as [number, number, number, number]);
      const last = Float64Array.from(solver.output);
      region.last = advanceFrame(solver, region.last, [...this.pose, ...this.turn], seconds);
      for (let i = 0; i < last.length; i++) change = Math.max(change, Math.abs(solver.output[i]! - last[i]!));
    }
    if (change > 1e-7) this.solveSkin();
  }

  /** Starts from rest, for a pose picked by hand or a cut in the animation. */
  reset() { for (const region of this.regions) { region.solver.reset(); region.last = null; } this.solveSkin(); }

  dispose() {
    this.clear();
    this.unhook();
  }

  private clear() {
    this.takeBack();
    for (const { solver } of this.regions) solver.dispose();
    for (const m of this.moved) { m.map?.mesh.removeFromParent(); m.map?.mesh.geometry.dispose(); (m.map?.mesh.material as T.Material | undefined)?.dispose(); this.upload(m); }
    this.regions = []; this.moved = []; this.dirty = false;
  }

  /** Measures again when the shape, the height or the clothes change. */
  private follow() {
    const meshes: T.SkinnedMesh[] = [];
    this.root.traverse((node) => { if (follows(node)) meshes.push(node); });
    const skin = meshes.find(isBodySkin);
    const signature = meshes.map((m) => m.geometry.uuid + ':' + m.geometry.getAttribute('position').count).join() + JSON.stringify(skin?.morphTargetInfluences?.slice(0, 11)) + this.root.matrixWorld.getMaxScaleOnAxis().toFixed(3) + (this.signature === '' ? '!' : '');
    if (signature === this.signature) return;
    this.clear();
    this.signature = signature.replace(/!$/, '');
    if (skin) this.measure(skin, meshes);
  }

  private measure(skin: T.SkinnedMesh, meshes: T.SkinnedMesh[]) {
    const points = shaped(skin), index = skin.geometry.index!;
    const joints: JointHeights = {};
    skin.skeleton.bones.forEach((bone, i) => {
      const at = new T.Vector3().setFromMatrixPosition(skin.skeleton.boneInverses[i]!.clone().invert());
      joints[bone.name] = at;
    });
    for (const name of drawnRegions) {
      const controls = this.settings[name], plan = plans[name], b = skin.skeleton.bones.findIndex((bone) => bone.name === plan.bone);
      if (!controls || b < 0) continue;
      const held = ownership(skin, plan.owners), sides = [findSide(points, held, joints, name, -1), findSide(points, held, joints, name, 1)];
      if (!sides[0] || !sides[1]) continue;
      const bone = skin.skeleton.bones[b]!, inverse = skin.skeleton.boneInverses[b]!.clone();
      bone.updateWorldMatrix(true, false);
      const scale = this.size.setFromMatrixScale(this.matrix.multiplyMatrices(bone.matrixWorld, inverse)).y;
      const flip = plan.turned ? -1 : 1, height = (sides[0].centre[1] + sides[1].centre[1]) / 2, deep = (sides[0].centre[2] + sides[1].centre[2]) / 2 - 0.08;
      const origin = new T.Vector3(0, height, deep * flip);
      const shapes = sides.map((s) => ({
        centre: [s!.centre[0] * scale, (s!.centre[1] - height) * scale, (s!.centre[2] - deep) * scale] as [number, number, number],
        radius: s!.radius.map((r) => r * scale) as [number, number, number], depth: s!.depth * scale, volume: s!.volume * scale ** 3,
      })) as [TissueShape, TissueShape];
      const near = new Float64Array(points.length);
      for (let i = 0; i < points.length; i += 3) { near[i] = points[i]! * flip * scale; near[i + 1] = (points[i + 1]! - height) * scale; near[i + 2] = (points[i + 2]! * flip - deep) * scale; }
      const inputs = shapes.map((shape): SideInput => {
        const map = new Map<number, number>(), positions: number[] = [], triangles: number[] = [];
        const inside = (v: number) => held[v]! > 0.5 && Math.hypot(near[3 * v]! - shape.centre[0], near[3 * v + 1]! - shape.centre[1], Math.min(0, near[3 * v + 2]! - shape.centre[2])) < shape.radius[0];
        const own = (v: number) => { let k = map.get(v); if (k === undefined) { map.set(v, (k = map.size)); positions.push(near[3 * v]!, near[3 * v + 1]!, near[3 * v + 2]!); } return k; };
        for (let i = 0; i < index.count; i += 3) {
          const a = index.getX(i), c = index.getX(i + 1), d = index.getX(i + 2);
          if (inside(a) || inside(c) || inside(d)) triangles.push(own(a), own(c), own(d));
        }
        return { shape, skin: { positions, triangles } };
      }) as [SideInput, SideInput];
      this.regions.push({ name, plan, bone, inverse, origin, shapes, scale, last: null, solver: this.engine.createTissueSolver(inputs, regionParams(name, controls, this.male)) });
    }
    if (this.regions.length) for (const mesh of meshes) this.take(mesh, mesh === skin);
  }

  /** Lists the points of one mesh that a region reaches. */
  private take(mesh: T.SkinnedMesh, skin: boolean) {
    const { geometry } = mesh, at = geometry.getAttribute('position'), normal = geometry.getAttribute('normal');
    if (!(at instanceof T.BufferAttribute) || at.itemSize !== 3 || !(at.array instanceof Float32Array) || !linear(mesh.bindMatrix)) return;
    const points = shaped(mesh), regions: Moved['regions'] = [];
    let first = at.count, last = -1;
    for (const region of this.regions) {
      const held = ownership(mesh, region.plan.owners), flip = region.plan.turned ? -1 : 1, { scale, origin } = region;
      const index: number[] = [], hold: number[] = [], own: number[] = [];
      for (let v = 0; v < at.count; v++) {
        if (held[v]! < 0.02) continue;
        const x = points[3 * v]! * flip * scale, y = (points[3 * v + 1]! - origin.y) * scale, z = (points[3 * v + 2]! - origin.z) * flip * scale;
        const reach = region.shapes.some((s) => Math.hypot((x - s.centre[0]) / s.radius[0], (y - s.centre[1]) / s.radius[1], Math.min(0, z - s.centre[2]) / s.radius[2]) < 1);
        if (!reach) continue;
        index.push(v); hold.push(Math.min(1, held[v]!)); own.push(x, y, z);
        first = Math.min(first, v); last = Math.max(last, v);
      }
      if (index.length) regions.push({ region, index: Uint32Array.from(index), hold: Float32Array.from(hold), at: Float32Array.from(own) });
    }
    if (!regions.length) return;
    const span = (a: T.BufferAttribute) => (a.array as Float32Array).slice(3 * first, 3 * last + 3);
    const plainNormal = normal instanceof T.BufferAttribute && normal.array instanceof Float32Array ? normal : null;
    const entry: Moved = { mesh, geometry, skin, regions, first, last, restAt: span(at), restNormal: plainNormal && span(plainNormal), drawnAt: span(at), drawnNormal: plainNormal && span(plainNormal), map: null };
    if (skin && this.showing !== 'off') entry.map = this.overlay(entry);
    this.moved.push(entry);
  }

  private solveSkin() {
    const { out } = this, color = new T.Color();
    for (const m of this.moved) {
      m.drawnAt.set(m.restAt); if (m.drawnNormal) m.drawnNormal.set(m.restNormal!);
      if (m.map) (m.map.colors.array as Float32Array).fill(0);
      for (const { region, index, hold, at } of m.regions) {
        const { shapes, scale, plan, solver } = region, flip = plan.turned ? -1 : 1, v = solver.output, step = 0.002;
        const offset = (x: number, y: number, z: number, into: number[]) => {
          into[0] = into[1] = into[2] = 0;
          for (let s = 0; s < 2; s++) {
            if (!fieldAt(shapes[s]!, v, s * SIDE_VALUES, x, y, z, out)) continue;
            const squeeze = v[s * SIDE_VALUES + 12]!;
            for (let a = 0; a < 3; a++) into[a]! += out[a]! + squeeze * out[3 + a]!;
          }
          return into;
        };
        const d = [0, 0, 0], ex = [0, 0, 0], ey = [0, 0, 0], ez = [0, 0, 0];
        for (let i = 0; i < index.length; i++) {
          const o = 3 * (index[i]! - m.first), x = at[3 * i]!, y = at[3 * i + 1]!, z = at[3 * i + 2]!, w = hold[i]!;
          offset(x, y, z, d);
          m.drawnAt[o]! += (w * flip * d[0]!) / scale; m.drawnAt[o + 1]! += (w * d[1]!) / scale; m.drawnAt[o + 2]! += (w * flip * d[2]!) / scale;
          if (!m.drawnNormal) continue;
          // The surface tilts with the slope of the field: n' = n - Jᵀ·n.
          offset(x + step, y, z, ex); offset(x, y + step, z, ey); offset(x, y, z + step, ez);
          const nx = m.restNormal![o]! * flip, ny = m.restNormal![o + 1]!, nz = m.restNormal![o + 2]! * flip, k = w / step;
          const slope = (e: number[]) => k * ((e[0]! - d[0]!) * nx + (e[1]! - d[1]!) * ny + (e[2]! - d[2]!) * nz);
          const tx = slope(ex), ty = slope(ey), tz = slope(ez);
          const qx = m.drawnNormal[o]! - flip * tx, qy = m.drawnNormal[o + 1]! - ty, qz = m.drawnNormal[o + 2]! - flip * tz, length = Math.hypot(qx, qy, qz) || 1;
          m.drawnNormal[o] = qx / length; m.drawnNormal[o + 1] = qy / length; m.drawnNormal[o + 2] = qz / length;
          if (m.map) {
            const spread = k * (ex[0]! - d[0]! + ey[1]! - d[1]! + ez[2]! - d[2]!) - (nx * tx + ny * ty + nz * tz);
            mapColor(this.showing, this.showing === 'movement' ? w * Math.hypot(d[0]!, d[1]!, d[2]!) : spread, color);
            m.map.colors.setXYZW(index[i]!, color.r, color.g, color.b, 0.8 * Math.min(1, (1 - Math.min(1, this.edge(shapes, x, y, z))) / (1 - FIELD_CORE) * 2));
          }
        }
      }
      if (m.map) m.map.colors.needsUpdate = true;
    }
    this.dirty = true;
  }

  private edge(shapes: readonly TissueShape[], x: number, y: number, z: number) {
    return Math.min(...shapes.map((s) => Math.hypot((x - s.centre[0]) / s.radius[0], (y - s.centre[1]) / s.radius[1], Math.min(0, z - s.centre[2]) / s.radius[2])));
  }

  private overlay({ mesh, geometry, regions }: Moved) {
    const colors = new T.BufferAttribute(new Float32Array(geometry.getAttribute('position').count * 4), 4), inside = new Set(regions.flatMap((r) => [...r.index])), index: number[] = [];
    const all = geometry.index!;
    for (let i = 0; i < all.count; i += 3) { const t = [all.getX(i), all.getX(i + 1), all.getX(i + 2)]; if (t.every((v) => inside.has(v))) index.push(...t); }
    const own = new T.BufferGeometry();
    for (const name of ['position', 'normal', 'skinIndex', 'skinWeight']) own.setAttribute(name, geometry.getAttribute(name));
    own.setAttribute('color', colors); own.setIndex(index); own.morphAttributes = { ...(geometry.morphAttributes.position && { position: geometry.morphAttributes.position }) }; own.morphTargetsRelative = geometry.morphTargetsRelative;
    // Outside the character, so exports never hold it. Drawn over the clothes, so the map shows the tissue and not what covers it.
    const map = new T.SkinnedMesh(own, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, toneMapped: false }));
    map.name = 'TissueMap'; map.renderOrder = 20; map.frustumCulled = false; map.raycast = () => {};
    map.morphTargetInfluences = mesh.morphTargetInfluences; map.bind(mesh.skeleton, mesh.bindMatrix);
    this.scene.add(map);
    return { mesh: map, colors };
  }

  private write(m: Moved, at: Float32Array, normal: Float32Array | null) {
    ((m.geometry.getAttribute('position') as T.BufferAttribute).array as Float32Array).set(at, 3 * m.first);
    if (normal) ((m.geometry.getAttribute('normal') as T.BufferAttribute).array as Float32Array).set(normal, 3 * m.first);
  }
  private upload(m: Moved) {
    for (const name of m.drawnNormal ? ['position', 'normal'] : ['position']) {
      const a = m.geometry.getAttribute(name) as T.BufferAttribute;
      a.addUpdateRange(3 * m.first, 3 * (m.last - m.first + 1)); a.needsUpdate = true;
    }
  }
  private put() {
    if (!this.dirty) return;
    for (const m of this.moved) { this.write(m, m.drawnAt, m.drawnNormal); this.upload(m); }
    this.dirty = false; this.drawn = true;
  }
  private takeBack() {
    if (!this.drawn) return;
    for (const m of this.moved) this.write(m, m.restAt, m.restNormal);
    this.drawn = false;
  }
}

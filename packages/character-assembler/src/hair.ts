import * as T from 'three';
import { PreviewWind, type WindProvider } from './wind.js';

type Profile = {
  segments: number;
  stiffness: number;
  damping: number;
  gravity: number;
  wind: number;
  inertia: number;
  degrees: number;
  reach: number;
  radius: number;
};
function profile(
  segments: number,
  stiffness: number,
  damping: number,
  gravity: number,
  wind: number,
  inertia: number,
  degrees: number,
  reach: number,
  radius: number,
): Profile {
  return { segments, stiffness, damping, gravity, wind, inertia, degrees, reach, radius };
}
// Distances in metres. Wind is transverse spring acceleration at unit intensity.
export const hairProfiles = {
  rigidShort: profile(2, 300, 30, 0.04, 2, 0.08, 5, 0.005, 0.004),
  short: profile(3, 210, 22, 0.08, 5, 0.14, 11, 0.013, 0.005),
  medium: profile(3, 150, 18, 0.16, 7, 0.21, 15, 0.023, 0.008),
  long: profile(5, 95, 15, 0.35, 9, 0.28, 22, 0.055, 0.012),
  ponytail: profile(5, 92, 14, 0.45, 11, 0.31, 23, 0.065, 0.014),
  twins: profile(5, 88, 14, 0.4, 10, 0.28, 21, 0.053, 0.013),
  braid: profile(4, 155, 21, 0.32, 7, 0.2, 14, 0.035, 0.012),
  bun: profile(1, 340, 34, 0.02, 1, 0.04, 3, 0.002, 0.003),
  decorative: profile(2, 175, 17, 0.08, 5, 0.17, 14, 0.009, 0.002),
};
type Kind = keyof typeof hairProfiles;
const authored: Record<string, Kind> = {
  mat_hair_alex: 'short',
  mat_hair_anya: 'medium',
  mat_hair_violet_twins: 'twins',
};
const originals = new WeakMap<T.BufferGeometry, T.BufferGeometry>();
export function restHairGeometry(g: T.BufferGeometry) {
  return originals.get(g);
}
const V = T.Vector3,
  clamp = T.MathUtils.clamp;
const v = new V(),
  a = new V(),
  b = new V(),
  c = new V(),
  q = new T.Quaternion();
const up = new V(0, 1, 0);
const flex = [0, 0.1, 0.35, 0.7, 1];
function weight(t: number) {
  const s = clamp(t, 0, 1) * 4,
    i = Math.min(3, Math.floor(s));
  return T.MathUtils.lerp(flex[i]!, flex[i + 1]!, s - i);
}

// Separate connected locks once. The scalp shell and fasteners never receive particles.
function islands(g: T.BufferGeometry) {
  const n = g.getAttribute('position').count;
  const ids = Int32Array.from({ length: n }, (_, i) => i);
  function find(i: number): number {
    while (ids[i] !== i) {
      ids[i] = ids[ids[i]!]!;
      i = ids[i]!;
    }
    return i;
  }
  const ix = g.index;
  if (!ix) return [];
  for (let i = 0; i < ix.count; i += 3) {
    const root = find(ix.getX(i));
    ids[find(ix.getX(i + 1))] = root;
    ids[find(ix.getX(i + 2))] = root;
  }
  const sets = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const id = find(i);
    if (!sets.has(id)) sets.set(id, []);
    sets.get(id)!.push(i);
  }
  return [...sets.values()].sort((x, y) => y.length - x.length);
}

class Joint {
  center = new V();
  rest = new V();
  last = new V();
  velocity = new V();
  acceleration = new V();
  offset = new V();
  speed = new V();
  rotation = new T.Quaternion();
  frame = new T.Matrix4();
  inverse = new T.Matrix4();
  local = new V();
  sample = 0;
  constructor(public t: number) {}
}
type Lock = {
  profile: Profile;
  points: Joint[];
  vertices: { id: number; i: number; t: number }[];
  exposure: number;
  side: number;
};
type Surface = { mesh: T.Mesh; source: T.BufferGeometry; locks: Lock[]; kind: Kind };

function prepare(mesh: T.Mesh, kind: Kind) {
  const source = mesh.geometry;
  const pos = source.getAttribute('position'),
    mask = source.getAttribute('_hairflex');
  const groups = islands(source);
  const locks: Lock[] = [];
  const swing = mesh.morphTargetDictionary;
  const tailTargets = ['swingLeft', 'swingRight'].map(
    (name) => source.morphAttributes.position?.[swing?.[name] ?? -1],
  );
  for (const group of groups) {
    if (group.length < 6 || (!mask && group === groups[0] && groups.length > 1)) continue;
    const box = new T.Box3();
    for (const id of group) box.expandByPoint(v.fromBufferAttribute(pos, id));
    const span = box.getSize(new V()),
      mid = box.getCenter(new V());
    const tail =
      kind === 'twins' &&
      tailTargets.some(
        (target) => target && group.some((id) => Math.abs(target.getX(id)) > 0.00001),
      );
    const tuft = kind === 'twins' ? box.min.y > 1.49 : kind === 'short' && box.max.y > 0.234;
    if (
      !mask &&
      (kind === 'bun' ||
        (kind === 'twins' && !tail && !tuft && box.min.y < 1.28) ||
        (!tuft && span.y < 0.025))
    )
      continue;
    const shape = tuft ? 'decorative' : kind === 'twins' && !tail ? 'short' : kind;
    const base = hairProfiles[shape];
    const config = mesh.userData.hairAnimation;
    const p = { ...base };
    for (const key of [
      'stiffness',
      'damping',
      'wind',
      'gravity',
      'inertia',
      'degrees',
      'reach',
      'radius',
    ] as const) {
      if (Number.isFinite(config?.[key]))
        p[key] = clamp(config[key], base[key] * 0.5, base[key] * 1.5);
    }
    const points = Array.from({ length: p.segments + 1 }, (_, i) => new Joint(i / p.segments));
    const counts = points.map(() => 0);
    const vertices = group.map((id) => {
      const u = mask
        ? mask.getX(id)
        : tuft
          ? (pos.getY(id) - box.min.y) / Math.max(0.001, span.y)
          : (box.max.y - pos.getY(id)) / span.y;
      const t =
        clamp((u - (mask ? 0 : tail ? 0.07 : 0.21)) / (mask ? 1 : tail ? 0.93 : 0.79), 0, 1) *
        p.segments;
      const k = Math.round(t);
      points[k]!.center.add(v.fromBufferAttribute(pos, id));
      counts[k]!++;
      const i = Math.min(p.segments - 1, Math.floor(t));
      return { id, i, t: t - i };
    });
    if (!counts[0] || !counts[p.segments]) continue;
    points.forEach((point, i) => {
      if (counts[i]) point.center.divideScalar(counts[i]!);
    });
    points.forEach((point, i) => {
      if (!counts[i])
        point.center.lerpVectors(points[0]!.center, points[p.segments]!.center, point.t);
      let d = Infinity;
      for (const id of group) {
        const dist = v.fromBufferAttribute(pos, id).distanceToSquared(point.center);
        if (dist < d) {
          d = dist;
          point.sample = id;
        }
      }
    });
    locks.push({
      profile: p,
      points,
      vertices,
      exposure: clamp(0.95 + mid.x * 0.8 + mid.z * 0.45, 0.78, 1.15),
      side: tail ? Math.sign(mid.x) : 0,
    });
  }
  if (!locks.length) return;
  mesh.geometry = source.clone();
  originals.set(mesh.geometry, source);
  mesh.userData.hairAnimation = {
    ...mesh.userData.hairAnimation,
    profile: kind,
    solver: 'constrainedLocks',
    version: 1,
  };
  for (const key of ['position', 'normal']) {
    const attr = mesh.geometry.getAttribute(key) as T.BufferAttribute;
    attr.setUsage(T.DynamicDrawUsage);
  }
  return { mesh, source, locks, kind };
}

const skin = new T.Matrix4(),
  bone = new T.Matrix4();
// Transform each control point with its nearest authored joint blend. Return
// displacements to bind space so Three's ordinary skinning runs exactly once.
function pose(mesh: T.Mesh, j: Joint) {
  j.frame.copy(mesh.matrixWorld);
  const sk = mesh as T.SkinnedMesh;
  if (sk.isSkinnedMesh) {
    const indices = mesh.geometry.getAttribute('skinIndex'),
      weights = mesh.geometry.getAttribute('skinWeight');
    skin.elements.fill(0);
    for (let k = 0; k < 4; k++) {
      const w = weights.getComponent(j.sample, k);
      if (!w) continue;
      const index = indices.getComponent(j.sample, k);
      bone.multiplyMatrices(
        sk.skeleton.bones[index]!.matrixWorld,
        sk.skeleton.boneInverses[index]!,
      );
      for (let m = 0; m < 16; m++) skin.elements[m]! += w * bone.elements[m]!;
    }
    j.frame.multiply(sk.bindMatrixInverse).multiply(skin).multiply(sk.bindMatrix);
  }
  j.inverse.copy(j.frame).invert();
  j.rest.copy(j.center);
  const morphs = mesh.geometry.morphAttributes.position;
  if (morphs && mesh.geometry.morphTargetsRelative) {
    for (let i = 0; i < morphs.length; i++) {
      const f = mesh.morphTargetInfluences?.[i];
      if (f) j.rest.addScaledVector(v.fromBufferAttribute(morphs[i]!, j.sample), f);
    }
  }
  j.rest.applyMatrix4(j.frame);
}

const proxySpecs: [string, number, number, number, number][] = [
  ['Head', 0, 0.108, 0, 0.084],
  ['Head', 0, 0.077, 0.049, 0.055],
  ['Head', 0.07, 0.073, 0, 0.023],
  ['Head', -0.07, 0.073, 0, 0.023],
  ['Neck', 0, 0, 0, 0.045],
  ['Chest', 0, 0.042, 0, 0.089],
  ['Chest', 0, 0.045, -0.044, 0.065],
  ['LeftUpperArm', 0, 0, 0, 0.057],
  ['RightUpperArm', 0, 0, 0, 0.057],
];
type Proxy = {
  bone: T.Object3D;
  center: T.Vector3;
  offset: T.Vector3;
  radius: number;
  size: number;
};
const step = 1 / 120;
export class HairAnimation {
  private active = true;
  get enabled() {
    return this.active;
  }
  set enabled(value: boolean) {
    if (value !== this.active) this.reset();
    this.active = value;
  }
  gravity = true;
  collisions = true;
  stiffness = 1;
  damping = 1;
  wind?: WindProvider;
  readonly preview = new PreviewWind();
  readonly debug = new T.Group();
  private surfaces: Surface[] = [];
  private proxies: Proxy[] = [];
  private ready = false;
  private elapsed = 0;
  private force = new V();
  private origin = new V();
  private last = new V();
  private head: T.Object3D;
  private still = true;
  private chains = new T.LineSegments(
    new T.BufferGeometry(),
    new T.LineBasicMaterial({ color: 0x72fff0, depthTest: false }),
  );
  private spheres: T.Mesh[] = [];
  private sphere = new T.SphereGeometry(1, 10, 7);
  private wire = new T.MeshBasicMaterial({
    color: 0xffaa45,
    wireframe: true,
    transparent: true,
    opacity: 0.35,
    depthTest: false,
  });
  constructor(private root: T.Object3D) {
    this.head = root.getObjectByName('Head') ?? root;
    this.debug.add(this.chains);
    this.chains.visible = false;
    this.chains.renderOrder = 20;
    this.chains.frustumCulled = false;
    this.rebind();
  }
  rebind() {
    this.release();
    let count = 0;
    this.root.traverse((obj) => {
      const mesh = obj as T.Mesh;
      if (!mesh.isMesh || !mesh.geometry.getAttribute('normal')) return;
      const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      const name = mesh.userData.hairAnimation?.profile ?? authored[mat?.name ?? ''];
      if (!Object.hasOwn(hairProfiles, name) || mesh.userData.hairAnimation?.enabled === false)
        return;
      const surface = prepare(mesh, name);
      if (surface) {
        this.surfaces.push(surface);
        for (const lock of surface.locks) count += lock.points.length - 1;
      }
    });
    this.chains.geometry.dispose();
    this.chains.geometry = new T.BufferGeometry();
    this.chains.geometry.setAttribute(
      'position',
      new T.BufferAttribute(new Float32Array(count * 6), 3),
    );
    for (const [name, x, y, z, radius] of proxySpecs) {
      const bone = this.root.getObjectByName(name);
      if (bone) this.addProxy(bone, new V(x, y, z), radius);
    }
    this.root.traverse((obj) => {
      const proxies = obj.userData.hairColliders;
      if (!Array.isArray(proxies)) return;
      for (const entry of proxies.slice(0, 16)) {
        if (
          typeof entry?.bone !== 'string' ||
          !Array.isArray(entry.offset) ||
          entry.offset.length !== 3 ||
          !entry.offset.every(Number.isFinite) ||
          !Number.isFinite(entry.radius)
        )
          continue;
        const bone = this.root.getObjectByName(entry.bone);
        if (bone)
          this.addProxy(bone, new V().fromArray(entry.offset), clamp(entry.radius, 0.001, 0.3));
      }
    });
    this.reset();
  }
  private addProxy(bone: T.Object3D, offset: T.Vector3, radius: number) {
    this.proxies.push({ bone, offset, center: new V(), radius, size: radius });
    const m = new T.Mesh(this.sphere, this.wire);
    m.visible = false;
    m.renderOrder = 19;
    this.debug.add(m);
    this.spheres.push(m);
  }
  showChains(on: boolean) {
    this.chains.visible = on;
  }
  showColliders(on: boolean) {
    for (const m of this.spheres) m.visible = on;
  }
  reset() {
    this.ready = false;
    this.still = true;
    this.elapsed = 0;
    this.preview.reset();
    for (const { mesh, source, locks } of this.surfaces) {
      for (const key of ['turnLeft', 'turnRight']) {
        const index = mesh.morphTargetDictionary?.[key];
        if (index !== undefined && mesh.morphTargetInfluences) mesh.morphTargetInfluences[index] = 0;
      }
      for (const key of ['position', 'normal']) {
        const attr = mesh.geometry.getAttribute(key);
        attr.array.set(source.getAttribute(key).array);
        attr.needsUpdate = true;
      }
      for (const lock of locks)
        for (const j of lock.points) {
          j.offset.setScalar(0);
          j.velocity.setScalar(0);
          j.speed.setScalar(0);
          j.local.setScalar(0);
          j.rotation.identity();
        }
    }
  }
  update(dt: number, distance = 0, forwardSpeed = 0) {
    if (!this.surfaces.length || !(dt > 0)) return;
    this.root.updateWorldMatrix(true, true);
    this.origin.setFromMatrixPosition(this.head.matrixWorld);
    if (
      dt > 0.25 ||
      !Number.isFinite(dt) ||
      (this.origin.distanceToSquared(this.last) > 0.16 && this.ready)
    ) {
      this.reset();
      dt = step;
    }
    this.last.copy(this.origin);
    dt = Math.min(0.25, dt);
    if (this.enabled && this.wind === this.preview) this.preview.update(dt);
    this.force.setScalar(0);
    this.wind?.sample(this.origin, this.force);
    if(forwardSpeed>0) this.force.addScaledVector(
      a.set(0,0,-1).transformDirection(this.root.matrixWorld), Math.min(1,forwardSpeed/6));
    this.force.clampLength(0, 1);
    if (this.debug.parent) this.debug.matrix.copy(this.debug.parent.matrixWorld).invert();
    this.debug.matrixAutoUpdate = false;
    this.debug.matrixWorldNeedsUpdate = true;
    for (let i = 0; i < this.proxies.length; i++) {
      const p = this.proxies[i]!,
        sphere = this.spheres[i]!;
      p.center.copy(p.offset).applyMatrix4(p.bone.matrixWorld);
      p.size = p.radius * p.bone.matrixWorld.getMaxScaleOnAxis();
      if (sphere.visible) {
        sphere.position.copy(p.center);
        sphere.scale.setScalar(p.size);
      }
    }
    this.elapsed += dt;
    const h = distance > 9 ? 2 * step : step;
    const steps = Math.floor(this.elapsed / h);
    this.elapsed -= steps * h;
    let moving = this.force.lengthSq() > 1e-10;
    const wasStill = this.still;
    let line = 0;
    const lines = this.chains.geometry.getAttribute('position');
    for (const s of this.surfaces) {
      if (!s.mesh.visible) continue;
      const { mesh, source, locks } = s;
      const values = mesh.morphTargetInfluences,
        dict = mesh.morphTargetDictionary;
      if (values && dict && s.kind === 'twins') {
        const yaw = clamp(this.head.rotation.y / 1.14, -1, 1);
        if (dict.turnLeft !== undefined) values[dict.turnLeft] = Math.max(0, yaw);
        if (dict.turnRight !== undefined) values[dict.turnRight] = Math.max(0, -yaw);
      }
      for (const lock of locks) {
        for (const j of lock.points) {
          pose(mesh, j);
          v.subVectors(j.rest, j.last)
            .multiplyScalar(1 / dt)
            .clampLength(0, 8);
          if (!this.ready) v.setScalar(0);
          j.acceleration
            .subVectors(v, j.velocity)
            .multiplyScalar(1 / dt)
            .clampLength(0, 30);
          if (
            v.lengthSq() > 1e-8 ||
            j.acceleration.lengthSq() > 1e-6 ||
            j.offset.lengthSq() > 1e-12 ||
            j.speed.lengthSq() > 1e-10
          )
            moving = true;
          if (this.gravity && b.copy(up).transformDirection(j.frame).y < 0.999999) moving = true;
          j.velocity.copy(v);
          j.last.copy(j.rest);
        }
      }
      if (wasStill && !moving && !this.chains.visible) continue;
      if (this.enabled)
        for (let k = 0; k < steps; k++) {
          for (const lock of locks) this.solve(lock, locks, h);
        }
      const pos = mesh.geometry.getAttribute('position'),
        normal = mesh.geometry.getAttribute('normal');
      const base = source.getAttribute('position'),
        norm = source.getAttribute('normal');
      for (const lock of locks) {
        const points = lock.points;
        for (let i = 1; i < points.length; i++) {
          const j = points[i]!,
            parent = points[i - 1]!;
          j.local.copy(j.rest).add(j.offset).applyMatrix4(j.inverse);
          j.local.sub(v.copy(j.rest).applyMatrix4(j.inverse));
          a.subVectors(j.rest, parent.rest);
          b.copy(a).add(j.offset).sub(parent.offset);
          a.transformDirection(j.inverse);
          b.transformDirection(j.inverse);
          if (a.lengthSq() && b.lengthSq()) j.rotation.setFromUnitVectors(a, b);
          if (this.chains.visible) {
            v.copy(parent.rest).add(parent.offset);
            lines.setXYZ(line++, v.x, v.y, v.z);
            v.copy(j.rest).add(j.offset);
            lines.setXYZ(line++, v.x, v.y, v.z);
          }
        }
        if (!this.enabled || !steps) continue;
        for (const { id, i, t } of lock.vertices) {
          const lo = points[i]!,
            hi = points[i + 1]!;
          q.copy(lo.rotation).slerp(hi.rotation, t);
          a.lerpVectors(lo.center, hi.center, t);
          b.fromBufferAttribute(base, id).sub(a).applyQuaternion(q).add(a);
          b.add(v.lerpVectors(lo.local, hi.local, t));
          pos.setXYZ(id, b.x, b.y, b.z);
          v.fromBufferAttribute(norm, id).applyQuaternion(q);
          normal.setXYZ(id, v.x, v.y, v.z);
        }
      }
      if (this.enabled && steps) pos.needsUpdate = normal.needsUpdate = true;
    }
    if (this.chains.visible) {
      lines.needsUpdate = true;
      this.chains.geometry.setDrawRange(0, line);
    }
    this.still = !moving;
    this.ready = true;
  }
  private solve(lock: Lock, locks: Lock[], h: number) {
    const p = lock.profile;
    for (let i = 1; i < lock.points.length; i++) {
      const j = lock.points[i]!,
        prev = lock.points[i - 1]!;
      const f = weight(j.t),
        k = p.stiffness * clamp(this.stiffness, 0.5, 2) * (1.25 - 0.25 * f);
      a.copy(this.force)
        .addScaledVector(j.velocity, -0.06)
        .multiplyScalar(p.wind * lock.exposure);
      a.addScaledVector(j.acceleration, -p.inertia);
      if (this.gravity) {
        // Compensate terrestrial gravity in the upright authored rest pose.
        b.copy(up).transformDirection(j.frame).sub(up);
        a.addScaledVector(b, 9.81 * p.gravity);
      }
      a.multiplyScalar(f)
        .addScaledVector(j.offset, -k)
        .addScaledVector(prev.offset, k * 0.32);
      j.speed
        .addScaledVector(a, h)
        .multiplyScalar(Math.exp(-p.damping * clamp(this.damping, 0.5, 2) * h));
      j.offset.addScaledVector(j.speed, h);
      if (this.collisions) {
        for (const proxy of this.proxies) {
          b.subVectors(j.rest, proxy.center);
          const min = Math.min(b.length(), proxy.size + p.radius);
          b.add(j.offset);
          if (b.lengthSq() < min * min)
            j.offset.addScaledVector(b, min / Math.max(1e-6, b.length()) - 1);
        }
        if (lock.side)
          for (const other of locks) {
            if (other.side !== -lock.side) continue;
            const peer = other.points[i];
            if (!peer) continue;
            b.subVectors(j.rest, peer.rest).add(j.offset).sub(peer.offset);
            if (b.lengthSq() < 4 * p.radius * p.radius)
              j.offset.addScaledVector(b, p.radius / Math.max(0.00001, b.length()) - 0.5);
          }
      }
      a.subVectors(j.rest, prev.rest);
      const length = a.length();
      if (length < 0.00001) {
        j.offset.copy(prev.offset);
        continue;
      }
      b.subVectors(j.offset, prev.offset).clampLength(
        0,
        length * Math.sin((p.degrees * Math.PI) / 180) * (0.3 + 0.7 * j.t),
      );
      c.copy(a)
        .add(b)
        .setLength(length)
        .sub(a)
        .add(prev.offset)
        .clampLength(0, p.reach * f);
      j.speed.addScaledVector(v.subVectors(c, j.offset), 1 / h).clampLength(0, 0.8);
      j.offset.copy(c);
    }
  }
  private release() {
    for (const { mesh, source } of this.surfaces) {
      mesh.geometry.dispose();
      mesh.geometry = source;
    }
    this.surfaces = [];
    this.proxies = [];
    for (const sphere of this.spheres) sphere.removeFromParent();
    this.spheres = [];
  }
  dispose() {
    this.release();
    this.debug.removeFromParent();
    this.chains.geometry.dispose();
    this.chains.material.dispose();
    this.sphere.dispose();
    this.wire.dispose();
  }
}

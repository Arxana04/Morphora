import { bindCastSurface } from './refit';
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { AssetLoader, type AcquiredAssetInstance } from '@character-studio/asset-loader';
import { AssetRegistry } from '@character-studio/asset-registry';
import type { AssetMetadata } from '@character-studio/shared-types';
import { characters, type CastName } from './catalog';
import {
  accessories,
  extras,
  type Extra,
  castNames,
  nativeId,
  profiles,
  version,
  wardrobe,
  type WardrobeSlot,
} from './nativeProfiles';
import { build } from './source/models.js';
import { meshes } from './edits';

type Part = WardrobeSlot | Extra | 'body';
const slots = Object.keys(wardrobe) as WardrobeSlot[];
function baseId(name: CastName) {
  return profiles[name].gender === 'female' ? 'body_female_anya_v2' : 'body_male_alex_v2';
}
export function registerCast(registry: AssetRegistry) {
  const entries: AssetMetadata[] = [];
  for (const name of castNames) {
    const source = registry.getById(baseId(name), '2.0.0')!;
    for (const category of ['body', ...slots, ...accessories(name)] as const) {
      entries.push({
        ...source,
        id: nativeId(name, category),
        version,
        category: category === 'mask' || category === 'protector' ? 'accessories' : category,
        name: characters[name] + (category === 'body' ? '' : ' · ' + { ...wardrobe, ...extras }[category]),
        limitations: ['Experimental reconstruction. Original portrait, estimated anatomy and outfit fit.'],
        assetQuality: 'temporary_dev',
        defaultMorphs: {},
        license: {
          type: 'Experimental composite',
          source: 'Morphora v2 + JayDev-27/anime-world (MIT code only)',
        },
      });
    }
  }
  return new AssetRegistry({
    libraryVersion: registry.getLibraryVersion(),
    rigVersion: 'humanoid_v1',
    assets: [...registry.getAllAssets(), ...entries],
  });
}

// Keep the original index order for all retained faces. Compact every stream,
// including relative deltas, so discarded portrait vertices cannot affect bounds,
// sculpt selections or garment projections.
function torso(mesh: T.SkinnedMesh, name: CastName) {
  const source = mesh.geometry;
  const p = source.getAttribute('position');
  const sourceIndex = source.index!;
  const fit = profiles[name];
  const female = fit.gender === 'female';
  const cut = female ? 1.281 : 1.34;
  const keep = new Set<number>();
  const faces: number[] = [];
  for (let i = 0; i < sourceIndex.count; i += 3) {
    const tri = [sourceIndex.getX(i), sourceIndex.getX(i + 1), sourceIndex.getX(i + 2)];
    if (tri.some((k) => p.getY(k) > cut)) continue;
    faces.push(...tri);
    tri.forEach((k) => keep.add(k));
  }
  const original = [...keep].sort((a, b) => a - b);
  const remap = new Map(original.map((k, i) => [k, i]));
  // The cut must be a single neck loop, never a partial chin or stray eye.
  const edges = new Map<string, [number, number]>();
  for (let i = 0; i < faces.length; i += 3)
    for (let e = 0; e < 3; e++) {
      const a = faces[i + e]!,
        b = faces[i + ((e + 1) % 3)]!;
      if (!edges.delete(b + ':' + a)) edges.set(a + ':' + b, [a, b]);
    }
  const ring = new Map(edges.values());
  if (ring.size !== (female ? 16 : 12)) throw Error('Unexpected canonical neck topology');
  const first = ring.keys().next().value!;
  let next = first;
  const rim = original.length;
  const indices = faces.map((k) => remap.get(k)!);
  // Extend the last complete loop up inside the source skull. Blend into the
  // head joint and close the interior so the neck stays sealed under rotation.
  for (let e = 0; e < ring.size; e++) {
    const a = remap.get(next)!;
    original.push(next);
    next = ring.get(next)!;
    const b = remap.get(next)!;
    const u = rim + e,
      v = rim + ((e + 1) % ring.size);
    indices.push(b, a, u, b, u, v);
    if (e > 0 && e < ring.size - 1) indices.push(rim, v, u);
  }
  if (next !== first) throw Error('Open neck loop');
  const g = new T.BufferGeometry();
  g.setIndex(indices);
  function copy(a: T.BufferAttribute | T.InterleavedBufferAttribute) {
    const dst = new T.BufferAttribute(
      new (a.array.constructor as T.TypedArrayConstructor)(original.length * a.itemSize),
      a.itemSize,
      a.normalized,
    );
    dst.name = a.name;
    original.forEach((k, i) => {
      for (let c = 0; c < a.itemSize; c++) dst.setComponent(i, c, a.getComponent(k, c));
    });
    return dst;
  }
  for (const [key, a] of Object.entries(source.attributes)) g.setAttribute(key, copy(a));
  g.morphTargetsRelative = source.morphTargetsRelative;
  g.morphAttributes.position = source.morphAttributes.position!.map(copy);
  const pos = g.getAttribute('position');
  const color = g.getAttribute('color');
  const height = female ? 1.268 : 1.346;
  const hip = female ? 0.82 : 0.871;
  for (let i = 0; i < pos.count; i++) {
    if (i >= rim) {
      pos.setY(i, pos.getY(i) + 0.052);
      g.getAttribute('skinIndex').setXYZW(
        i,
        mesh.skeleton.bones.findIndex((b) => b.name === 'Head'),
        0,
        0,
        0,
      );
      g.getAttribute('skinWeight').setXYZW(i, 1, 0, 0, 0);
    }
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i);
    const trunk = 1 - T.MathUtils.smoothstep(Math.abs(x), 0.115, 0.17);
    const region =
      trunk *
      T.MathUtils.smoothstep(y, hip - 0.19, hip) *
      (1 - T.MathUtils.smoothstep(y, height - 0.13, height));
    const sx = 1 + (fit.width - 1) * region,
      sz = 1 + (fit.depth - 1) * region;
    pos.setXYZ(i, x * sx, y, z * sz);
    for (const delta of g.morphAttributes.position)
      delta.setXYZ(i, delta.getX(i) * sx, delta.getY(i), delta.getZ(i) * sz);
    // Permanent training suit on the same weighted surface, independent of slots.
    const suit =
      T.MathUtils.smoothstep(y, hip - 0.21, hip - 0.16) *
      (1 - T.MathUtils.smoothstep(y, height - 0.105, height - 0.045)) *
      (1 - T.MathUtils.smoothstep(Math.abs(x), 0.127, 0.166));
    color.setXYZ(i, 1 - 0.945 * suit, 1 - 0.937 * suit, 1 - 0.876 * suit);
  }
  g.computeVertexNormals();
  g.userData = { reconstructed: true, source: baseId(name), originalIndices: original };
  mesh.geometry = g;
  mesh.name = name + 'Body';
  (mesh.material as T.Material).dispose();
  mesh.material = new T.MeshStandardMaterial({ name: 'mat_body_skin', vertexColors: true, roughness: 0.86 });
  return g;
}

function region(node: T.Object3D) {
  for (let n: T.Object3D | null = node; n; n = n.parent) {
    if (/^(arm|elbow|thigh|shin|foot)-/.test(n.name)) return n;
  }
  return null;
}

// Project a source joint segment into its matching canonical bind frame.
// Costume vertices retain local cross sections, independent of torso length.
function place(part: T.Mesh, body: T.SkinnedMesh, name: CastName) {
  const g = part.geometry.clone().applyMatrix4(part.matrixWorld);
  const female = profiles[name].gender === 'female';
  const jaw = female ? 1.247 : 1.325;
  const scale = jaw / 1.514;
  const limb = region(part);
  const pos = g.getAttribute('position');
  const point = new T.Vector3();
  if (!limb) {
    g.scale(scale, scale, scale);
  } else {
    const side = limb.name.endsWith('-l') ? 'Left' : 'Right';
    const chain: Record<string, string[]> = {
      arm: ['UpperArm', 'LowerArm'],
      elbow: ['LowerArm', 'Hand'],
      thigh: ['UpperLeg', 'LowerLeg'],
      shin: ['LowerLeg', 'Foot'],
      foot: ['Foot', 'Toes'],
    };
    const [a, b] = chain[limb.name.split('-')[0]!]!;
    const pivot = (id: string) => body.skeleton.getBoneByName(side + id)!.getWorldPosition(new T.Vector3());
    const origin = pivot(a!),
      axis = pivot(b!).sub(origin);
    const start = limb.getWorldPosition(new T.Vector3());
    const down = new T.Vector3(0, -1, 0).transformDirection(limb.matrixWorld);
    const rotate = new T.Quaternion().setFromUnitVectors(down, axis.clone().normalize());
    const length = a === 'UpperArm' ? 0.288 : a === 'LowerArm' ? 0.286 : a === 'UpperLeg' ? 0.443 : 0.444;
    for (let i = 0; i < pos.count; i++) {
      point.fromBufferAttribute(pos, i).sub(start);
      if (a === 'Foot') point.multiplyScalar(scale);
      else {
        const d = point.dot(down);
        point
          .addScaledVector(down, -d)
          .multiplyScalar(scale)
          .applyQuaternion(rotate)
          .addScaledVector(axis, d / length);
      }
      point.add(origin);
      pos.setXYZ(i, point.x, point.y, point.z);
    }
    g.computeVertexNormals();
  }
  const color = g.getAttribute('color');
  for (let i = 0; i < color.array.length; i++) color.array[i] = T.MathUtils.clamp(color.array[i]!, 0, 1);
  return g;
}

function gloves(body: T.SkinnedMesh, name: CastName) {
  const g = body.geometry;
  const indices = g.index!;
  const joints = g.getAttribute('skinIndex'),
    weights = g.getAttribute('skinWeight');
  const p = g.getAttribute('position'),
    n = g.getAttribute('normal');
  const ids = new Set(
    body.skeleton.bones.flatMap((b, i) => (/Hand|Thumb|Index|Middle|Ring|Little/.test(b.name) ? [i] : [])),
  );
  const selected = new Set<number>();
  for (let i = 0; i < p.count; i++)
    for (let k = 0; k < 4; k++) {
      if (ids.has(joints.getComponent(i, k)) && weights.getComponent(i, k) > 0.12) selected.add(i);
    }
  const color = new T.Color(name === 'Sakura' ? 0x432e39 : 0x202539);
  const coords: number[] = [],
    normals: number[] = [],
    colors: number[] = [],
    triangles: number[] = [];
  const mapped = new Map<number, number>();
  for (let i = 0; i < indices.count; i += 3) {
    const tri = [indices.getX(i), indices.getX(i + 1), indices.getX(i + 2)];
    if (!tri.some((j) => selected.has(j))) continue;
    for (const j of tri) {
      if (!mapped.has(j)) {
        mapped.set(j, mapped.size);
        const normal = new T.Vector3().fromBufferAttribute(n, j);
        coords.push(...new T.Vector3().fromBufferAttribute(p, j).addScaledVector(normal, 0.002).toArray());
        normals.push(...normal.toArray());
        colors.push(...color.toArray());
      }
      triangles.push(mapped.get(j)!);
    }
  }
  return new T.BufferGeometry()
    .setIndex(triangles)
    .setAttribute('position', new T.Float32BufferAttribute(coords, 3))
    .setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
    .setAttribute('color', new T.Float32BufferAttribute(colors, 3));
}

function transfer(g: T.BufferGeometry, body: T.SkinnedMesh, portrait: boolean) {
  const src = body.geometry;
  const p = src.getAttribute('position'),
    dst = g.getAttribute('position');
  const index = src.getAttribute('skinIndex'),
    weight = src.getAttribute('skinWeight');
  const joints = new T.Uint16BufferAttribute(new Uint16Array(dst.count * 4), 4);
  const weights = new T.Float32BufferAttribute(new Float32Array(dst.count * 4), 4);
  const head = body.skeleton.bones.findIndex((b) => b.name === 'Head');
  const targets = portrait
    ? []
    : src.morphAttributes.position!.map((a) => {
        const delta = new T.Float32BufferAttribute(new Float32Array(dst.count * 3), 3);
        delta.name = a.name;
        return delta;
      });
  const correspondence = portrait ? undefined : new Uint32Array(dst.count);
  const samples = new Map<number, number[]>();
  const bin = (y: number) => Math.floor(y / 0.04);
  if (!portrait)
    for (let i = 0; i < p.count; i++) {
      const key = bin(p.getY(i));
      if (!samples.has(key)) samples.set(key, []);
      samples.get(key)!.push(i);
    }
  for (let i = 0; i < dst.count; i++) {
    if (portrait) {
      joints.setX(i, head);
      weights.setX(i, 1);
      continue;
    }
    const x = dst.getX(i),
      y = dst.getY(i),
      z = dst.getZ(i);
    let best = Infinity,
      nearest = -1;
    for (let k = bin(y) - 3; k <= bin(y) + 3; k++)
      for (const j of samples.get(k) ?? []) {
        const d = (x - p.getX(j)) ** 2 + (y - p.getY(j)) ** 2 + (z - p.getZ(j)) ** 2;
        if (d < best) {
          best = d;
          nearest = j;
        }
      }
    if (nearest < 0) throw Error('Costume outside body projection range');
    correspondence![i] = nearest;
    for (let c = 0; c < 4; c++) {
      joints.setComponent(i, c, index.getComponent(nearest, c));
      weights.setComponent(i, c, weight.getComponent(nearest, c));
    }
    targets.forEach((delta, k) => {
      const d = src.morphAttributes.position![k]!;
      delta.setXYZ(i, d.getX(nearest), d.getY(nearest), d.getZ(nearest));
    });
  }
  bindCastSurface(g, correspondence);
  g.setAttribute('skinIndex', joints);
  g.setAttribute('skinWeight', weights);
  if (targets.length) {
    g.morphTargetsRelative = true;
    g.morphAttributes.position = targets;
  }
}

export function reconstruct(instance: AcquiredAssetInstance, name: CastName, slot: Part, actor: T.Group) {
  const root = instance.scene;
  root.updateMatrixWorld(true);
  let skin: T.SkinnedMesh | undefined;
  const remove: T.Mesh[] = [];
  root.traverse((node) => {
    if (node instanceof T.SkinnedMesh && node.material.name === 'mat_body_skin') skin = node;
    else if (node instanceof T.Mesh) remove.push(node);
  });
  if (!skin) throw Error('Missing canonical skin');
  for (const node of remove) {
    node.removeFromParent();
    (node.material as T.Material).dispose();
  }
  const body: T.SkinnedMesh = skin;
  const native = torso(body, name);
  body.userData.nativeId = nativeId(name);
  body.userData.reconstructed = true;
  const tag = {
    mask: 'mask',
    protector: 'protector',
    body: 'face',
    hair: 'hair',
    upperClothing: 'upper',
    lowerClothing: 'lower',
    footwear: 'shoes',
  }[slot];
  const parts = meshes(actor).filter((m) => (m.userData.region ?? m.userData.layer) === tag);
  const buffers = parts.map((m) => place(m, body, name));
  if (slot === 'upperClothing' && (name === 'Sakura' || name === 'Kakashi')) buffers.push(gloves(body, name));
  // Measure each lock from the scalp. Keep cap vertices fixed and grade exposed tips.
  if (slot === 'hair') {
    const center = new T.Vector3(0, (profiles[name].gender === 'female' ? 1.247 : 1.325) * 1.115, 0);
    for (const buffer of buffers) {
      const p = buffer.getAttribute('position');
      const flex = new Float32Array(p.count);
      const point = new T.Vector3();
      let near = Infinity,
        far = 0;
      for (let i = 0; i < p.count; i++) {
        const d = point.fromBufferAttribute(p, i).distanceTo(center);
        flex[i] = d;
        near = Math.min(near, d);
        far = Math.max(far, d);
      }
      const root = Math.max(near + 0.002, 0.136);
      for (let i = 0; i < p.count; i++)
        flex[i] = far > root + 0.012 ? T.MathUtils.smoothstep(flex[i]!, root, far) : 0;
      buffer.setAttribute('_hairflex', new T.BufferAttribute(flex, 1));
    }
  }
  const g = mergeGeometries(buffers);
  buffers.forEach((b) => b.dispose());
  if (!g) throw Error('Missing ' + slot + ' geometry for ' + name);
  transfer(g, body, slot === 'body' || slot === 'hair' || slot === 'mask' || slot === 'protector');
  const material = new T.MeshStandardMaterial({
    name: name + '_' + tag,
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.88,
  });
  const piece = new T.SkinnedMesh(g, material);
  piece.name = name + '_' + ({ upper: 'shirt', lower: 'trousers' }[tag] ?? tag);
  if (g.morphAttributes.position) {
    piece.morphTargetDictionary = { ...body.morphTargetDictionary };
    piece.morphTargetInfluences = body.morphTargetInfluences!.slice();
  }
  piece.bind(body.skeleton, body.bindMatrix);
  piece.userData = { nativeId: nativeId(name, slot), sourceRevision: '6022936', fit: 'experimental' };
  if (slot === 'hair')
    piece.userData.hairAnimation = {
      profile: {
        Naruto: 'short',
        Sasuke: 'short',
        Kakashi: 'short',
        Sakura: 'medium',
        Itachi: 'ponytail',
        Hinata: 'long',
        Tsunade: 'twins',
        Annie: 'bun',
      }[name],
    };
  if (slot !== 'body') {
    body.removeFromParent();
    (body.material as T.Material).dispose();
    native.dispose();
  }
  root.add(piece);
  const owned = slot === 'body' ? [native, g] : [g];
  const release = instance.release;
  return {
    ...instance,
    meshCount: owned.length,
    materialCount: owned.length,
    triangleCount: owned.reduce((sum, m) => sum + m.index!.count / 3, 0),
    release: () => {
      owned.forEach((m) => m.dispose());
      release();
    },
  };
}

export class NativeLoader extends AssetLoader {
  private source?: T.Group;
  override async acquire(meta: AssetMetadata, options?: Parameters<AssetLoader['acquire']>[1]) {
    if (!meta.id.startsWith('cast_')) return super.acquire(meta, options);
    const slot =
      meta.category === 'accessories'
        ? meta.id.endsWith('_mask')
          ? 'mask'
          : 'protector'
        : (meta.category as Part);
    const name = castNames.find((n) => nativeId(n, slot) === meta.id);
    if (!name || meta.version !== version) throw Error('Unknown cast revision');
    const instance = await super.acquire(
      { ...meta, id: baseId(name), version: '2.0.0', category: 'body' },
      options,
    );
    try {
      if (this.source?.name !== name) {
        this.source = build(name, true);
        for (const m of meshes(this.source)) {
          if (m.userData.layer === 'face') {
            for (let n = m.parent; n; n = n.parent) {
              if (n.name === 'forehead protector' || n.name === 'tie') m.userData.region = 'protector';
              if (n.name === 'mask') m.userData.region = 'mask';
            }
          }
          if (m.userData.layer !== 'costume') continue;
          let area = 'upper';
          for (let n = m.parent; n; n = n.parent) {
            if (n.name.startsWith('foot-')) {
              area = 'shoes';
              break;
            }
            if (n.name.startsWith('thigh-') || n.name === 'hip' || n.name === 'hem') {
              area = 'lower';
              break;
            }
            if (n.name === 'body') break;
          }
          m.userData.region = area;
        }
        this.source.scale.setScalar(1);
        this.source.updateMatrixWorld(true);
      }
      return {
        ...reconstruct(instance, name, slot, this.source),
        metadata: meta,
        key: meta.id + '@' + version,
      };
    } catch (e) {
      instance.release();
      throw e;
    }
  }
}

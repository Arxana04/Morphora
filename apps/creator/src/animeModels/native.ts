import { attachSurface, fitGarmentClearance } from '@character-studio/cloth-engine';
import { headFrame } from '@character-studio/character-assembler';
import { layeredBob, sections, type Bob } from './sakuraBob';
import { sakuraParts } from './sakura';
import { bindCastSurface } from './refit';
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { AssetLoader, type AcquiredAssetInstance } from '@character-studio/asset-loader';
import { AssetRegistry } from '@character-studio/asset-registry';
import type { AssetMetadata } from '@character-studio/shared-types';
import { characters, type CastName } from './catalog';
import {
  accessories,
  isExtra,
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
        category: isExtra(category) ? 'accessories' : category,
        name:
          name === 'Sakura' && category === 'hair'
            ? 'Sakura — Layered Bob'
            : characters[name] + (category === 'body' ? '' : ' · ' + { ...wardrobe, ...extras }[category]),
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
  const assets = [
    ...registry.getAllAssets().filter((a) => !entries.some((e) => e.id === a.id)),
    ...entries.map((entry) => ({ ...entry, shared: registry.getById(entry.id)?.shared })),
  ];
  return new AssetRegistry({
    libraryVersion: registry.getLibraryVersion(),
    rigVersion: 'humanoid_v1',
    assets,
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
      trunk * T.MathUtils.smoothstep(y, hip - 0.19, hip) * (1 - T.MathUtils.smoothstep(y, height - 0.13, height));
    const sx = 1 + (fit.width - 1) * region,
      sz = 1 + (fit.depth - 1) * region;
    pos.setXYZ(i, x * sx, y, z * sz);
    for (const delta of g.morphAttributes.position)
      delta.setXYZ(i, delta.getX(i) * sx, delta.getY(i), delta.getZ(i) * sz);
    // Permanent training suit on the same weighted surface, independent of slots.
    const suit =
      (name === 'Sakura'
        ? (1 - T.MathUtils.smoothstep(y, 1.135, 1.159)) *
          (1 - T.MathUtils.smoothstep(Math.abs(x), 0.095, 0.112) * T.MathUtils.smoothstep(y, 0.96, 1.09))
        : 1) *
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
function place(part: T.Mesh, body: T.SkinnedMesh, name: CastName, target = name) {
  const g = part.geometry.clone().applyMatrix4(part.matrixWorld);
  const female = profiles[target].gender === 'female';
  const jaw = female ? 1.247 : 1.325;
  const scale = jaw / 1.514;
  const limb = region(part);
  const pos = g.getAttribute('position');
  const point = new T.Vector3();
  if (!limb) {
    g.scale(scale, scale, scale);
    if (name === 'Sakura') {
      g.scale(0.8, 0.88, 0.85);
      g.translate(0, 1.263 - jaw * 0.88, 0);
    }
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
      // Extend the inner sleeve cap toward the chest, fading out before the biceps.
      if (a === 'UpperArm' && name === 'Naruto' && !female) {
        const inward = -Math.sign(origin.x) * point.x;
        const cap = 1 - T.MathUtils.smoothstep(point.length(), 0.075, 0.16);
        point.x -= Math.sign(origin.x) * 0.029 * cap * T.MathUtils.smoothstep(inward, -0.01, 0.05);
      }
      if (part.userData.region === 'bracers') {
        const longitudinal = axis.clone().multiplyScalar(point.dot(axis)/axis.lengthSq());
        point.lerp(longitudinal,.27);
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
  const color = new T.Color(name === 'Sakura' ? 0x433b4b : 0x202539);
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
  const dst = g.getAttribute('position');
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
  const correspondence = portrait ? undefined : attachSurface(src, g);
  const morph = new T.Vector3(), sample = new T.Vector3();
  for (let i = 0; i < dst.count; i++) {
    if (!correspondence) {
      joints.setX(i, head);
      weights.setX(i, 1);
      continue;
    }
    // Merge identical influences before retaining the four supported by glTF.
    const blend = new Map<number, number>();
    for (let k = i*3; k < i*3+3; k++) {
      const id = correspondence.ids[k]!;
      for (let c = 0; c < 4; c++) {
        const bone = index.getComponent(id, c);
        const w = weight.getComponent(id, c) * correspondence.weights[k]!;
        if (w > 0) blend.set(bone, (blend.get(bone) ?? 0) + w);
      }
    }
    const influences = [...blend].sort((a,b) => b[1]-a[1] || a[0]-b[0]).slice(0,4);
    const sum = influences.reduce((total, pair) => total + pair[1], 0);
    if (!sum) throw Error('Missing skin influences');
    influences.forEach(([bone,w], c) => {
      joints.setComponent(i, c, bone);
      weights.setComponent(i, c, w/sum);
    });
    targets.forEach((delta, t) => {
      const d = src.morphAttributes.position![t]!;
      morph.setScalar(0);
      for (let k = i*3; k < i*3+3; k++)
        morph.addScaledVector(sample.fromBufferAttribute(d, correspondence.ids[k]!), correspondence.weights[k]!);
      delta.setXYZ(i, morph.x, morph.y, morph.z);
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

export function reconstruct(
  instance: AcquiredAssetInstance,
  name: CastName,
  slot: Part,
  actor: T.Group,
  bob: Bob = {},
  band = false,
  targetId = nativeId(name),
  legacy = false,
) {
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
  const target = castNames.find((n) => nativeId(n) === targetId);
  const frame = target ?? (targetId.includes('female') ? 'Hinata' : 'Naruto');
  const native = target ? torso(body, target) : body.geometry.clone();
  body.userData.nativeId = nativeId(name);
  body.userData.reconstructed = true;
  const tag = {
    bracers: 'bracers',
    shinWraps: 'shinWraps',
    ties: 'ties',
    neckPlate: 'neckPlate',
    harness: 'harness',
    belt: 'belt',
    beltPouch: 'beltPouch',
    outerwear: 'outerwear',
    scroll: 'scroll',
    shorts: 'shorts',
    sleeve: 'sleeve',
    gloves: 'gloves',
    wraps: 'wraps',
    pouch: 'pouch',
    mask: 'mask',
    protector: 'protector',
    body: 'face',
    hair: 'hair',
    upperClothing: 'upper',
    lowerClothing: 'lower',
    footwear: 'shoes',
  }[slot];
  const parts = meshes(actor).filter((m) => {
    const region = m.userData.region ?? m.userData.layer;
    if (region === tag) return true;
    if (!legacy) return false;
    if (tag === 'hair') return region === 'ties';
    if (tag === 'upper')
      return (
        ['neckPlate', 'bracers'].includes(region) ||
        (name === 'Tsunade' && ['outerwear', 'belt'].includes(region)) ||
        (name === 'Annie' && region === 'belt')
      );
    return (
      tag === 'lower' &&
      (['wraps', 'pouch', 'beltPouch', 'shinWraps', 'harness'].includes(region) ||
        (name === 'Sasuke' && region === 'belt'))
    );
  });
  const buffers =
    name === 'Sakura' && slot !== 'body'
      ? slot === 'hair'
        ? [layeredBob(bob, band)]
        : sakuraParts(slot)
      : parts.map((m) =>
          place(
            m,
            body,
            name,
            slot === 'hair' || slot === 'mask' || slot === 'protector' || slot === 'ties' ? name : frame,
          ),
        );
  if (targetId !== nativeId(name)) {
    const from = headFrame(nativeId(name)),
      to = headFrame(targetId);
    const portrait = ['hair', 'mask', 'protector', 'ties'].includes(slot);
    for (const g of buffers) {
      const p = g.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i),
          y = p.getY(i),
          z = p.getZ(i);
        if (portrait) {
          const t = (y - from.base) / from.span;
          const k = Math.max(2, Math.min(8, Math.floor(t * 10)));
          const sx = (to.profile.width[k]! * to.span) / (from.profile.width[k]! * from.span);
          const sz = (to.profile.depth[k]! * to.span) / (from.profile.depth[k]! * from.span);
          const root = T.MathUtils.smoothstep(t, -0.35, 0.25);
          p.setXYZ(
            i,
            x * T.MathUtils.lerp(1, sx, root * 0.7),
            to.base + t * (t < 0 ? from.span : to.span),
            z * T.MathUtils.lerp(1, sz, root * 0.65),
          );
        } else if (name === 'Sakura' && profiles[frame].gender === 'male') {
          const upper = T.MathUtils.smoothstep(y, 0.8, 1.16);
          p.setXYZ(i, x * (1.09 + 0.1 * upper), y * 1.063, z * (1.08 + 0.1 * upper));
        }
      }
      if (portrait || name === 'Sakura') g.computeVertexNormals();
    }
  }
  if (slot === 'gloves' || (legacy && slot === 'upperClothing' && name === 'Kakashi'))
    buffers.push(gloves(body, name));
  // Measure each lock from the scalp. Keep cap vertices fixed and grade exposed tips.
  if (slot === 'hair' && name !== 'Sakura') {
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
  // The back scroll was authored over the sage coat. Seat its inner edge
  // near the back when worn independently.
  if (slot === 'scroll') g.translate(0,0,targetId.includes('female') ? .068 : .11);
  if (slot === 'sleeve' && name === 'Sakura' && targetId.includes('male')) {
    const pivot = body.skeleton.getBoneByName('LeftLowerArm')!.getWorldPosition(new T.Vector3());
    const wrist = body.skeleton.getBoneByName('LeftHand')!.getWorldPosition(new T.Vector3());
    const axis = wrist.sub(pivot).normalize();
    const rotation = new T.Quaternion().setFromUnitVectors(new T.Vector3(.125,-.084,.007).normalize(),axis);
    g.translate(-.351,-1.124,.013).applyQuaternion(rotation).translate(pivot.x,pivot.y,pivot.z);
  }
  if (name === 'Sakura' && targetId==='body_female_anya_v2') {
    if (slot === 'pouch') g.translate(.012,0,0);
    if (slot === 'sleeve') g.translate(.009,.012,0);
  }
  const clearance: Record<string, number> = { bracers:.004, shinWraps:.004, pouch:.003,
    beltPouch:.003, wraps:.003, belt:.006, harness:.005, neckPlate:.003, gloves:.002,
    protector:.004, mask:.002, scroll:.006, upperClothing: .009, lowerClothing: .007, outerwear: .015,
    shorts: .004, sleeve: .005, footwear: .003 };
  const ease = clearance[slot];
  if (ease && !(target && (slot === 'mask' || slot === 'protector'))) fitGarmentClearance(g, native, ease);
  transfer(
    g,
    body,
    slot === 'body' || slot === 'hair' || slot === 'mask' || slot === 'protector' || slot === 'ties',
  );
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
  if (slot === 'body' && name === 'Sakura' && actor.userData.eyeStyle === 'sakuraJade')
    piece.userData.sakuraJade = true;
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
  if (slot === 'hair' && name === 'Sakura') {
    const factor = (key: string) => 1 + 0.5 * Number(bob[key] ?? 0);
    piece.userData.bob = { version: 1, settings: bob, sections, band };
    Object.assign(piece.userData.hairAnimation, {
      wind: 7 * factor('Wind'),
      stiffness: 150 * factor('Stiffness'),
      damping: 18 * factor('Damping'),
      gravity: 0.16 * factor('Gravity'),
      reach: 0.012,
    });
    const collider = (offset: number[], radius: number, bone = 'Head') => ({ bone, offset, radius });
    piece.userData.hairColliders = [
      collider([0, 0.082, 0], 0.089),
      collider([0, 0.063, 0.049], 0.046),
      collider([0, 0.006, 0.033], 0.043),
      collider([0, -0.034, 0], 0.046, 'Neck'),
      ...[-1, 1].flatMap((s) =>
        [
          collider([s * 0.072, 0.05, 0], 0.023),
          collider([s * 0.042, 0.04, 0.052], 0.029),
          collider([s * 0.091, 0.079, 0.008], 0.019),
        ].slice(0, band ? 3 : 2),
      ),
    ];
  }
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

// Retarget only the wearable. Source and recipient may have different arm
// inclinations even though both use the canonical humanoid bone names.
function fitWearable(source: T.Mesh, body: T.SkinnedMesh, from: string, to: string, hair: boolean) {
  const g = source.geometry.clone();
  if (!(source instanceof T.SkinnedMesh)) {
    source.updateWorldMatrix(true, false);
    g.applyMatrix4(source.matrixWorld);
  }
  const p = g.getAttribute('position'),
    j = g.getAttribute('skinIndex'),
    w = g.getAttribute('skinWeight');
  const src = headFrame(from),
    dst = headFrame(to);
  const joint = (s: T.SkinnedMesh, key: string) => {
    const i = s.skeleton.bones.findIndex((b) => b.name === key);
    return i < 0 ? null : new T.Vector3().setFromMatrixPosition(s.skeleton.boneInverses[i]!.clone().invert());
  };
  const links = !(source instanceof T.SkinnedMesh)
    ? []
    : source.skeleton.bones.map((b) => {
        const a = joint(source, b.name),
          c = joint(body, b.name);
        if (!a || !c) return null;
        const next = b.children.find((b) => b instanceof T.Bone)?.name;
        const u = next && joint(source, next),
          v = next && joint(body, next);
        const q = new T.Quaternion();
        let ratio = 1;
        if (u && v) {
          u.sub(a);
          v.sub(c);
          if (u.length() > 0.01 && v.length() > 0.01) {
            ratio = T.MathUtils.clamp(v.length() / u.length(), 0.75, 1.25);
            q.setFromUnitVectors(u.normalize(), v.normalize());
          }
        }
        return { a, c, q, ratio };
      });
  const point = new T.Vector3(),
    delta = new T.Vector3(),
    out = new T.Vector3();
  for (let i = 0; i < p.count; i++) {
    point.fromBufferAttribute(p, i);
    if (hair) {
      const t = (point.y - src.base) / src.span;
      const k = Math.min(8, Math.max(2, Math.round(t * 9)));
      const near = T.MathUtils.smoothstep(t, -0.4, 0.25);
      const ratio = (axis: 'width' | 'depth') =>
        T.MathUtils.lerp(1, (dst.span * dst.profile[axis][k]!) / (src.span * src.profile[axis][k]!), near);
      out.set(point.x * ratio('width'), dst.base + t * (t < 0 ? src.span : dst.span), point.z * ratio('depth'));
    } else {
      out.setScalar(0);
      for (let k = 0; k < 4; k++) {
        const weight = w.getComponent(i, k);
        if (!weight) continue;
        const link = links[j.getComponent(i, k)];
        if (!link) throw Error('Missing wearable joint mapping');
        delta.copy(point).sub(link.a).applyQuaternion(link.q).multiplyScalar(link.ratio).add(link.c);
        out.addScaledVector(delta, weight);
      }
    }
    p.setXYZ(i, out.x, out.y, out.z);
  }
  g.morphAttributes = {};
  if (!hair) fitGarmentClearance(g, body.geometry, .007);
  transfer(g, body, hair);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

export class NativeLoader extends AssetLoader {
  private readonly sources = new Map<string, T.Group>();
  override async acquire(meta: AssetMetadata, options?: Parameters<AssetLoader['acquire']>[1]) {
    const params = options as {
      template?: AssetMetadata;
      sourceBody?: AssetMetadata;
      recipient?: string;
      legacy?: boolean;
      eyeDonor?: string;
      eyeRef?: { tint?: string; eyeWidth?: number; eyeHeight?: number };
    };
    const item = meta.shared;
    if (
      item?.payload.kind === 'mesh' &&
      item.payload.source !== 'builder' &&
      params?.template &&
      params.sourceBody &&
      params.recipient
    ) {
      const embedded = item.payload.source === 'embedded';
      const from = params.sourceBody.id;
      if (!embedded && from === params.recipient) {
        if (meta.id !== 'alex_academy_shirt_v2' && !(item.donor==='Shikamaru' && item.category!=='hair')) return super.acquire(meta, options);
        const shirt = await super.acquire(meta,options);
        const owned:T.BufferGeometry[]=[];
        try {
          const base = await super.acquire(params.template,options);
          try {
            const skin=meshes(base.scene as T.Group).find(m=>m.name==='AlexBody');
            if (!skin) throw Error('Missing Alex fitting surface');
            for(const m of meshes(shirt.scene as T.Group)){
              m.geometry=m.geometry.clone();
              owned.push(m.geometry);
              fitGarmentClearance(m.geometry,skin.geometry,.005);
            }
          } finally {base.release()}
          return {...shirt,release:()=>{owned.forEach(g=>g.dispose());shirt.release()}};
        }catch(error){owned.forEach(g=>g.dispose());shirt.release();throw error}
      }
      const src = await super.acquire(embedded ? params.sourceBody : meta, options);
      let target: AcquiredAssetInstance | undefined;
      try {
        target = await super.acquire(params.template, options);
        const body = meshes(target.scene as T.Group).find(
          (m) => !Array.isArray(m.material) && m.material.name === 'mat_body_skin',
        ) as T.SkinnedMesh;
        if (!body) throw Error('No fitting surface');

        const converted: T.BufferGeometry[] = [];
        const selected = meshes(src.scene as T.Group).filter((m) => !embedded || m.name.endsWith('Body_Hair'));
        if (!selected.length) throw Error('Missing source component ' + meta.id);
        const group = new T.Group();
        for (const mesh of selected) {
          if (!embedded && !(mesh instanceof T.SkinnedMesh)) throw Error('Expected a weighted wearable');
          const g = fitWearable(mesh, body, from, params.recipient, item.category === 'hair');
          const part = new T.SkinnedMesh(g, mesh.material);
          part.name = mesh.name;
          part.userData = { ...mesh.userData, nativeId: meta.id };
          if (g.morphAttributes.position) {
            part.morphTargetDictionary = { ...body.morphTargetDictionary };
            part.morphTargetInfluences = body.morphTargetInfluences!.slice();
          }
          part.bind(body.skeleton, body.bindMatrix);
          group.add(part);
          converted.push(g);
        }
        const recipient = target;
        return {
          ...src,
          scene: group,
          metadata: meta,
          meshCount: converted.length,
          animations: [],
          release: () => {
            converted.forEach((g) => g.dispose());
            recipient.release();
            src.release();
          },
        };
      } catch (e) {
        target?.release();
        src.release();
        throw e;
      }
    }
    if (!meta.id.startsWith('cast_')) return super.acquire(meta, options);
    const slot = meta.category === 'accessories' ? (meta.id.split('_').at(-1) as Extra) : (meta.category as Part);
    const name = castNames.find((n) => nativeId(n, slot) === meta.id);
    if (!name || meta.version !== version) throw Error('Unknown cast revision');
    const targetId = params?.recipient ?? nativeId(name);
    const instance = await super.acquire(
      {
        ...(params?.template ?? meta),
        shared: undefined,
        id: targetId.includes('female') ? 'body_female_anya_v2' : 'body_male_alex_v2',
        version: '2.0.0',
        category: 'body',
      },
      options,
    );
    try {
      const style = params?.eyeDonor ? 'original' : ((options as { eyeStyle?: string })?.eyeStyle ?? 'original');
      const eyeKey = JSON.stringify(params?.eyeRef);
      const jade = !params?.eyeDonor && name === 'Sakura' && style === 'sakuraJade';
      const emerald = style === 'emerald';
      const key = JSON.stringify([name, slot === 'body' ? style : 'original', params?.eyeDonor, eyeKey]);
      let source = this.sources.get(key);
      if (!source) {
        source = build(name, true, emerald, params?.eyeDonor, params?.eyeRef);
        source.userData.eyeKey = eyeKey;
        source.userData.eyeDonor = params?.eyeDonor;
        if (name === 'Naruto')
          source.traverse((node) => {
            if (node.name === 'sage coat' || node.name === 'hem') node.visible = true;
          });
        source.userData.eyeStyle = style;
        if (jade) {
          source.traverse((node) => {
            if (node.name === 'eye') node.visible = false;
          });
        }
        for (const m of meshes(source)) {
          if (m.parent?.name === 'item:ties') m.userData.region = 'ties';
          if (m.userData.layer === 'face') {
            for (let n = m.parent; n; n = n.parent) {
              if (n.name === 'forehead protector' || n.name === 'tie') m.userData.region = 'protector';
              if (n.name === 'mask') m.userData.region = 'mask';
            }
          }
          if (m.userData.layer !== 'costume') continue;
          let area = 'upper';
          for (let n = m.parent; n; n = n.parent) {
            if (n.name.startsWith('item:')) {
              area = n.name.slice(5);
              break;
            }
            if (name === 'Naruto' && (n.name === 'sage coat' || n.name === 'hem')) {
              area = 'outerwear';
              break;
            }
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
        source.scale.setScalar(1);
        source.updateMatrixWorld(true);
        if (this.sources.size >= 10) this.sources.delete(this.sources.keys().next().value!);
        this.sources.set(key, source);
      }
      return {
        ...reconstruct(
          instance,
          name,
          slot,
          source,
          (options as { hairSettings?: Bob })?.hairSettings,
          (options as { headband?: boolean })?.headband,
          targetId,
          params?.legacy,
        ),
        metadata: meta,
        key: meta.id + '@' + version,
      };
    } catch (e) {
      instance.release();
      throw e;
    }
  }
}

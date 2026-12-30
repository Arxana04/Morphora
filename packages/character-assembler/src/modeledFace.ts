// Shapes the modeled faces of the V3 adult bodies. One smooth movement of space carries skin, lashes, eyeballs and
// every expression, so lids still meet after an eye was reshaped. Brows and lips are painted on the skin and follow it.
import * as T from 'three';
import { addTarget, modeledAnatomy, morphNormals, type FaceAnatomy } from './facialBinding.js';
import { bindActions } from './faceRig.js';
import { adultBodies, isFacialMorph, type FaceControl, type FaceDesign } from '@character-studio/shared-types';

const { clamp, smoothstep } = T.MathUtils;
const bell = (d: number) => Math.exp(-d * d);
/** 1 in the middle, 0 from a distance of 1. */
const plateau = (d: number, from = 0.45) => 1 - smoothstep(d, from, 1);

/** Rest-space landmarks in millimetres: heights from the middle of the eyeballs, depths from their centre. */
interface Face { eyeY: number; eyeZ: number; eyeX: number; lids: number; brow: number; nose: number; mouth: number; cheek: number; jaw: number; chin: number; ear: number }
const faces: Record<string, Face> = {
  [adultBodies.female]: { eyeY: 1452.4, eyeZ: 87.5, eyeX: 28.5, lids: 4, brow: 27.7, nose: -33, mouth: -60.2, cheek: -30, jaw: -66, chin: -96, ear: 68 },
  [adultBodies.male]: { eyeY: 1423.6, eyeZ: 108.2, eyeX: 26.7, lids: 1, brow: 25.6, nose: -35, mouth: -62.5, cheek: -31, jaw: -70, chin: -104, ear: 66 },
};
export const isModeledFace = (bodyId: string) => Object.hasOwn(faces, bodyId);

/** Sliders that move the surface. The iris is drawn, and the neck has its own body slider. */
export const modeledShapeKeys = ['jawWidth', 'chinLength', 'chinWidth', 'cheekWidth', 'earSize', 'eyeSize', 'eyeOpen', 'eyeSpacing', 'eyeTilt', 'eyeHeight', 'browHeight', 'browAngle', 'browThickness', 'noseLength', 'noseWidth', 'mouthWidth', 'mouthCurve', 'lipFullness'] as const satisfies readonly FaceControl[];

/** Height of the painted brow above the eyes, see faceColour() in scripts/body-v3/paint.mjs. */
const browLine = (a: number, brow: number) => {
  const t = clamp((a - 11.5) / 41.5, 0, 1);
  return brow + 6 * Math.sin(t * 2.2) - 4 * smoothstep(t, 0.6, 1);
};

/** Movement in millimetres at a point given in millimetres from the landmarks. Both sides mirror. */
export function modeledOffset(x: number, y: number, z: number, d: Partial<FaceDesign>, f: Face, out: T.Vector3): T.Vector3 {
  const a = Math.abs(x), side = Math.sign(x), front = smoothstep(z, -38, 0);
  const at = (key: (typeof modeledShapeKeys)[number]) => d[key] ?? 0;
  let dx = 0, dy = 0, dz = 0;

  // Eyes: the opening moves, turns and grows around its own middle.
  const u = a - f.eyeX, v = y - f.lids;
  const eye = plateau(Math.hypot(u / 36, v / (v > 0 ? 25 : 34))) * front;
  if (eye) {
    const inward = smoothstep(a, 1, 12), size = 0.2 * at('eyeSize'), open = 0.34 * at('eyeOpen') * plateau(Math.abs(v) / 18, 0.4), tilt = 0.13 * at('eyeTilt');
    dx += side * eye * inward * (3 * at('eyeSpacing') + size * u - tilt * v * 0.5);
    dy += eye * (4 * at('eyeHeight') + (size + open) * v + tilt * u * inward);
  }
  // Brows slide over the forehead. Below them there is little room before the lid.
  const line = y - browLine(a, f.brow);
  const brow = plateau(Math.abs(a - 32) / 40, 0.55) * plateau(line > 0 ? line / 30 : -line / 15, 0.2) * front;
  if (brow) {
    const wing = clamp(a - 32, -22, 24) * smoothstep(a, 2, 14);
    dy += brow * (6 * at('browHeight') + 0.16 * at('browAngle') * wing) + 0.55 * at('browThickness') * line * plateau(Math.abs(line) / 13, 0.25) * plateau(Math.abs(a - 32) / 34, 0.6) * front;
  }

  // Nose: the tip slides along the bridge, the wings spread around the middle.
  const face = smoothstep(z, -8, 16);
  const tip = bell(a / 15) * (y > f.nose ? smoothstep(-y, 4, -f.nose) : 1 - smoothstep(-y, -f.nose + 3, -f.mouth - 4)) * face;
  dy -= 5 * at('noseLength') * tip;
  dz += 2 * at('noseLength') * tip;
  dx += x * 0.32 * at('noseWidth') * bell(a / 15) * bell((y - f.nose) / 12) * face;

  // Mouth: width and curve fade out before the cheeks, fullness only near the lips.
  const row = y - f.mouth, lips = plateau(Math.abs(row) / 24, 0.3) * front;
  dx += x * 0.24 * at('mouthWidth') * lips * plateau(a / 52, 0.42);
  dy += 4 * at('mouthCurve') * lips * plateau(a / 50, 0.5) * (Math.min(1, (a / 23) ** 2) - 0.35);
  const full = at('lipFullness') * plateau(a / 34, 0.4) * plateau(Math.abs(row) / 18, 0.3) * front;
  dy += 0.38 * full * row;
  dz += 1.4 * full;

  // Jaw, cheeks and chin.
  const flank = side * smoothstep(a, 4, 42) * smoothstep(z, -90, -40);
  const under = smoothstep(-y, -f.chin + 14, -f.chin + 48);
  dx += 6 * at('jawWidth') * flank * smoothstep(-y, 4, -f.jaw) * (1 - under);
  dx += 4.5 * at('cheekWidth') * flank * bell((y - f.cheek) / 24) * smoothstep(z, -70, -30);
  dz += 1.5 * at('cheekWidth') * bell((a - 40) / 20) * bell((y - f.cheek) / 20) * front;
  const chin = smoothstep(-y, -f.mouth + 6, -f.chin) * (1 - under) * bell(Math.max(0, a - 10) / 30) * front;
  dy -= 8 * at('chinLength') * chin;
  dx += x * 0.24 * at('chinWidth') * smoothstep(-y, -f.mouth + 4, -f.chin - 4) * (1 - under) * plateau(a / 46, 0.35) * front;

  // Ears grow away from the skull.
  const ear = at('earSize') * smoothstep(a, f.ear - 3, f.ear + 5) * plateau(Math.abs(y + 14) / 46, 0.6) * (1 - smoothstep(z, -60, -44));
  dx += side * 0.6 * ear * Math.max(0, a - f.ear);
  dy += 0.15 * ear * (y + 14);
  return out.set(dx, dy, dz);
}

interface Part { mesh: T.Mesh; geometry: T.BufferGeometry; base: Float32Array; normal: Float32Array; near: number[]; root?: Float32Array; morphs: { target: T.BufferAttribute | T.InterleavedBufferAttribute; base: Float32Array; used: number[] }[] }
interface Ball { geometry: T.BufferGeometry; base: Float32Array; uv: Float32Array; side: number }


const flat = (a: T.BufferAttribute | T.InterleavedBufferAttribute, size: number) => Float32Array.from({ length: a.count * size }, (_, i) => a.getComponent((i / size) | 0, i % size));

/** Edits the head of one V3 character in place. Neutral settings write the authored numbers back. */
export class ModeledFace {
  anatomy?: FaceAnatomy;
  private readonly face: Face;
  private readonly parts: Part[] = [];
  private readonly balls: Ball[] = [];
  private shaped = '';
  private expressed = '';
  private design: FaceDesign | undefined;
  private readonly paint: Paint;

  /** `own` hands out a private copy of a geometry, so the asset cache stays untouched. */
  constructor(root: T.Object3D, bodyId: string, own: (mesh: T.Mesh) => T.BufferGeometry) {
    this.face = faces[bodyId]!;
    const p = new T.Vector3();
    root.traverse((node) => {
      const mesh = node as T.Mesh, side = /_(Left|Right)Eye$/.exec(node.name)?.[1];
      if (!mesh.isMesh || Array.isArray(mesh.material)) return;
      const skin = mesh.material.name === 'mat_body_skin';
      if (!skin && mesh.material.name !== 'mat_mouth' && !side && !/_Lashes$/.test(node.name)) return;
      const geometry = own(mesh),
        base = flat(geometry.getAttribute('position'), 3);
      if (side) {
        this.balls.push({ geometry, base, uv: flat(geometry.getAttribute('uv'), 2), side: side === 'Left' ? 1 : -1 });
        return;
      }
      const near: number[] = [];
      for (let i = 0; i < base.length / 3; i++) {
        this.local(base, i, p);
        if (p.y > -150 && p.y < 90) near.push(i);
      }
      mesh.morphTargetDictionary = { ...mesh.morphTargetDictionary };
      mesh.morphTargetInfluences = mesh.morphTargetInfluences?.slice() ?? [];
      const names = Object.entries(mesh.morphTargetDictionary ?? {}),
        targets = geometry.morphAttributes.position ?? [];
      const morphs = names
        .filter(([name]) => isFacialMorph(name))
        .flatMap(([, k]) => {
          const target = targets[k];
          if (!target) return [];
          const delta = flat(target, 3);
          return [
            {
              target,
              base: delta,
              used: near.filter((i) => delta[i * 3] || delta[i * 3 + 1] || delta[i * 3 + 2]),
            },
          ];
        });
      this.parts.push({ mesh, geometry, base, normal: flat(geometry.getAttribute('normal'), 3), near, morphs });
    });
    this.rootLashes();
    this.rebind();
    this.paint = new Paint(root, this.face);
  }

  private local(base: Float32Array, i: number, out: T.Vector3) {
    return out.set(base[i * 3]! * 1000, base[i * 3 + 1]! * 1000 - this.face.eyeY, base[i * 3 + 2]! * 1000 - this.face.eyeZ);
  }

  /** Where each lash grows from: the closest point of the skin. */
  private rootLashes() {
    const skin = this.parts.find((p) => (p.mesh.material as T.Material).name === 'mat_body_skin'),
      lashes = this.parts.find((p) => /_Lashes$/.test(p.mesh.name));
    if (!skin || !lashes) return;
    const lids = skin.near.filter((i) => { const p = this.local(skin.base, i, new T.Vector3()); return Math.abs(p.y - this.face.lids) < 22 && p.z > -25; });
    lashes.root = lashes.base.slice();
    for (const i of lashes.near) {
      let low = Infinity, best = -1;
      for (const j of lids) {
        const d = (skin.base[j * 3]! - lashes.base[i * 3]!) ** 2 + (skin.base[j * 3 + 1]! - lashes.base[i * 3 + 1]!) ** 2 + (skin.base[j * 3 + 2]! - lashes.base[i * 3 + 2]!) ** 2;
        if (d < low) [low, best] = [d, j];
      }
      if (best >= 0) lashes.root.set(skin.base.subarray(best * 3, best * 3 + 3), i * 3);
    }
  }

  /** Returns true if the surface moved. Call express() after the last of many tries. */
  shape(design: FaceDesign | undefined): boolean {
    this.design = design;
    const key = JSON.stringify([...modeledShapeKeys, 'lashWeight', 'irisSize'].map((k) => design?.[k as FaceControl] ?? 0));
    const moved = key !== (this.shaped || JSON.stringify(Array(modeledShapeKeys.length + 2).fill(0)));
    if (moved) {
      for (const part of this.parts) this.movePart(part);
      for (const ball of this.balls) this.moveBall(ball);
      this.shaped = key;
    }
    return moved;
  }

  /** Carries every expression along with the shape. */
  express(): boolean {
    if (this.expressed === this.shaped) return false;
    this.expressed = this.shaped;
    const p = new T.Vector3(), q = new T.Vector3(), a = new T.Vector3(), b = new T.Vector3(), d = this.design ?? {};
    for (const { base, morphs, geometry } of this.parts) {
      for (const { target, base: delta, used } of morphs) {
        for (const i of used) {
          this.local(base, i, p);
          q.set(p.x + delta[i * 3]! * 1000, p.y + delta[i * 3 + 1]! * 1000, p.z + delta[i * 3 + 2]! * 1000);
          modeledOffset(p.x, p.y, p.z, d, this.face, a);
          modeledOffset(q.x, q.y, q.z, d, this.face, b).sub(a);
          for (let k = 0; k < 3; k++) target.setComponent(i, k, delta[i * 3 + k]! + b.getComponent(k) / 1000);
        }
      }
      if (morphs.length)
        morphNormals(
          geometry,
          morphs.map(({ target }) => geometry.morphAttributes.position!.indexOf(target)),
        );
    }
    this.rebind();
    return true;
  }

  private rebind() {
    const skin = this.parts.find((p) => (p.mesh.material as T.Material).name === 'mat_body_skin');
    if (!skin) return;
    const lashes = this.parts.find((p) => /_Lashes$/.test(p.mesh.name));
    const mouth = this.parts.find((p) => (p.mesh.material as T.Material).name === 'mat_mouth');
    const anatomy = (this.anatomy = modeledAnatomy(
      skin.mesh,
      skin.geometry,
      skin.near,
      this.balls,
      lashes?.geometry,
      mouth?.mesh as T.SkinnedMesh,
    ));
    if (!anatomy) return;
    bindActions(skin.mesh, anatomy, skin.near);
    for (const { mesh, geometry: g, near } of this.parts) {
      const dict = mesh.morphTargetDictionary!,
        p = g.getAttribute('position'),
        changed = new Set<number>();
      const split = (name: string, source: string, weight: (i: number) => number) => {
        const delta = g.morphAttributes.position?.[dict[source] ?? -1];
        if (!delta || !g.morphTargetsRelative) return;
        const stream = addTarget(mesh, g, name);
        changed.add(dict[name]!);
        for (const i of near) {
          const w = weight(i);
          stream.setXYZ(i, delta.getX(i) * w, delta.getY(i) * w, delta.getZ(i) * w);
        }
      };
      // Split a symmetric authored action into a partition of unity. Equal
      // weights recover the artist's shape, including on the lashes.
      for (const side of ['Left', 'Right'] as const) {
        const eye = anatomy.eyes[side],
          sign = side === 'Left' ? 1 : -1;
        const w = (i: number) => smoothstep((sign * p.getX(i)) / eye.radii.x, -0.55, 0.55);
        split(`mouthSmile${side}`, 'smile', w);
        split(`mouthFrown${side}`, 'frown', w);
        for (const direction of ['Up', 'Down'] as const) {
          const outer = (i: number) =>
            smoothstep((sign * (p.getX(i) - eye.center.x)) / eye.radii.x, -0.65, 0.65);
          split(`browOuter${direction}${side}`, 'brow' + direction, (i) => w(i) * outer(i));
          split(`browInner${direction}${side}`, 'brow' + direction, (i) => w(i) * (1 - outer(i)));
        }
        split(`eyeWide${side}`, 'blink' + side, (i) => -0.12 * w(i));
      }
      if (mesh === mouth?.mesh)
        split('tongue', 'jawOpen', (i) => {
          const opening = g.morphAttributes.position![dict.jawOpen!]!;
          return opening.getZ(i) < -0.00001 ? -0.22 : 0;
        });
      if (changed.size) morphNormals(g, changed);
    }
  }

  private movePart({ geometry, base, normal, near, root }: Part) {
    const position = geometry.getAttribute('position'), normals = geometry.getAttribute('normal');
    const p = new T.Vector3(), d = new T.Vector3(), lo = new T.Vector3(), hi = new T.Vector3(), n = new T.Vector3(), bend = new T.Matrix3();
    const design = this.design ?? {}, length = 0.65 * (this.design?.lashWeight ?? 0);
    for (const i of near) {
      this.local(base, i, p);
      modeledOffset(p.x, p.y, p.z, design, this.face, d);
      for (let k = 0; k < 3; k++) position.setComponent(i, k, base[i * 3 + k]! + d.getComponent(k) / 1000 + (root ? length * (base[i * 3 + k]! - root[i * 3 + k]!) : 0));
      n.fromArray(normal, i * 3);
      const e = bend.identity().elements;
      let turned = false;
      for (let axis = 0; axis < 3; axis++) {
        const c = p.getComponent(axis);
        modeledOffset(...(p.setComponent(axis, c - 0.5).toArray() as [number, number, number]), design, this.face, lo);
        modeledOffset(...(p.setComponent(axis, c + 0.5).toArray() as [number, number, number]), design, this.face, hi).sub(lo);
        p.setComponent(axis, c);
        if (hi.lengthSq() < 1e-14) continue;
        turned = true;
        for (let k = 0; k < 3; k++) e[axis * 3 + k]! += hi.getComponent(k);
      }
      if (turned) n.applyMatrix3(bend.invert().transpose()).normalize();
      normals.setXYZ(i, n.x, n.y, n.z);
    }
    position.needsUpdate = normals.needsUpdate = true;
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  }

  private moveBall({ geometry, base, uv, side }: Ball) {
    const d = this.design, { eyeX, eyeY } = this.face, size = 1 + 0.2 * (d?.eyeSize ?? 0), iris = 1 + (d?.irisSize ?? 0) * ((d?.irisSize ?? 0) > 0 ? 0.25 : 0.45);
    const position = geometry.getAttribute('position'), map = geometry.getAttribute('uv');
    const x0 = side * eyeX / 1000, y0 = eyeY / 1000;
    for (let i = 0; i < base.length / 3; i++) {
      position.setX(i, x0 + (base[i * 3]! - x0) * size + side * 0.003 * (d?.eyeSpacing ?? 0));
      position.setY(i, y0 + (base[i * 3 + 1]! - y0) * size + 0.004 * (d?.eyeHeight ?? 0));
      map.setXY(i, 0.5 + (uv[i * 2]! - 0.5) / iris, 0.5 + (uv[i * 2 + 1]! - 0.5) / iris);
    }
    position.needsUpdate = map.needsUpdate = true;
    geometry.computeBoundingSphere();
  }

  /** Iris and brow colors. */
  apply(design: FaceDesign | undefined) { this.paint.apply(design); }
  dispose() { this.paint.dispose(); }
}

const rgb = (hex: string) => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** The authored eye of scripts/body-v3/paint.mjs in another color. */
export function irisPixels(hex: string, size = 256): Uint8Array {
  const own = rgb(hex), px = new Uint8Array(size * size * 4);
  const deep = own.map((c) => c * 0.62), light = own.map((c) => Math.min(255, c * 1.22 + 10));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = ((x + 0.5) / size) * 2 - 1, v = 1 - ((y + 0.5) / size) * 2, r = Math.hypot(u, v), a = Math.atan2(v, u), iris = 0.6, pupil = 0.23;
    let c = [246, 243, 241];
    if (r < iris) {
      const fibre = 0.5 + 0.5 * Math.sin(a * 46 + 3 * Math.sin(a * 11)), t = Math.min(1, 0.25 + 0.6 * (1 - smoothstep(v, -0.45, 0.5)) + 0.15 * fibre * smoothstep(r, pupil, iris));
      c = deep.map((q, k) => mix(q, light[k]!, t)).map((q) => mix(q, 26, 0.85 * smoothstep(r, iris - 0.07, iris)));
      if (r < pupil + 0.02) c = c.map((q) => mix(16, q, smoothstep(r, pupil - 0.01, pupil + 0.02)));
    } else c = c.map((q) => mix(26, q, smoothstep(r, iris, iris + 0.03)));
    c = c.map((q) => q * mix(1, 0.72, smoothstep(v, 0.12, 0.62)));
    const spark = Math.max(1 - smoothstep(Math.hypot(u + 0.17, v - 0.2), 0.075, 0.1), 0.7 * (1 - smoothstep(Math.hypot(u - 0.2, v + 0.2), 0.03, 0.05)));
    px.set([...c.map((q) => Math.round(mix(q, 255, spark))), 255], (y * size + x) * 4);
  }
  return px;
}

/** Colors of the painted skin and brow. */
const SKIN = [255, 209, 182], BROW = [84, 58, 52];
/** Gives painted brow pixels another color. How much brow a pixel holds shows in its distance from the bare skin. */
export function tintBrow(data: Uint8ClampedArray, pixels: Iterable<number>, hex: string, tone: T.Color): void {
  const wanted = new T.Color(hex), own = new T.Color().setRGB(...([wanted.r / Math.max(tone.r, 0.02), wanted.g / Math.max(tone.g, 0.02), wanted.b / Math.max(tone.b, 0.02)].map((c) => Math.min(1, c)) as [number, number, number]));
  const to = rgb('#' + own.getHexString()), way = SKIN.map((c, k) => BROW[k]! - c), full = way.reduce((s, c) => s + c * c, 0);
  for (const i of pixels) {
    const t = clamp(way.reduce((s, c, k) => s + c * (data[i * 4 + k]! - SKIN[k]!), 0) / full, 0, 1);
    if (t > 0.02) for (let k = 0; k < 3; k++) data[i * 4 + k] = data[i * 4 + k]! + t * (to[k]! - BROW[k]!);
  }
}

class Paint {
  private readonly eyes: { mat: T.MeshStandardMaterial; map: T.Texture }[] = [];
  private readonly skin: { mat: T.MeshStandardMaterial; map: T.Texture; mesh: T.Mesh; copy?: { map: T.Texture; canvas: HTMLCanvasElement; source: ImageData; brow: number[] } }[] = [];
  private iris: { hex: string; map: T.DataTexture } | null = null;

  constructor(root: T.Object3D, private readonly face: Face) {
    const seen = new Set<T.Material>();
    root.traverse((node) => {
      const mesh = node as T.Mesh, mat = mesh.material as T.MeshStandardMaterial;
      if (!mesh.isMesh || Array.isArray(mesh.material) || seen.has(mat) || !mat.map) return;
      seen.add(mat);
      if (mat.name === 'mat_eyes') this.eyes.push({ mat, map: mat.map });
      if (mat.name === 'mat_body_skin') this.skin.push({ mat, map: mat.map, mesh });
    });
  }

  apply(design: FaceDesign | undefined) {
    const hex = design?.irisColor;
    if (hex && this.iris?.hex !== hex) {
      this.iris?.map.dispose();
      const size = 256, map = new T.DataTexture(irisPixels(hex, size), size, size, T.RGBAFormat);
      map.name = 'FaceDesignIris';
      map.colorSpace = T.SRGBColorSpace;
      map.flipY = false;
      map.magFilter = T.LinearFilter;
      map.minFilter = T.LinearMipmapLinearFilter;
      map.generateMipmaps = true;
      map.needsUpdate = true;
      this.iris = { hex, map };
    }
    for (const { mat, map } of this.eyes) mat.map = hex ? this.iris!.map : map;
    for (const item of this.skin) {
      const copy = design?.browColor ? (item.copy ??= this.copySkin(item)) : undefined;
      if (copy) {
        const next = new ImageData(copy.source.data.slice(), copy.canvas.width, copy.canvas.height);
        tintBrow(next.data, copy.brow, design!.browColor!, item.mat.color);
        copy.canvas.getContext('2d')!.putImageData(next, 0, 0);
        copy.map.needsUpdate = true;
      }
      item.mat.map = copy?.map ?? item.map;
    }
  }

  private copySkin({ map, mesh }: { map: T.Texture; mesh: T.Mesh }) {
    const image = map.image as (CanvasImageSource & { width: number; height: number }) | undefined;
    if (!image || typeof document === 'undefined') return undefined;
    const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }), ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return undefined;
    ctx.drawImage(image, 0, 0);
    const own = map.clone();
    // Texture.clone shares its source. Isolate the edit from cached bodies.
    own.source = new T.Source(canvas);
    own.name = 'FaceDesignSkin';
    return { map: own, canvas, source: ctx.getImageData(0, 0, canvas.width, canvas.height), brow: browPixels(mesh.geometry, this.face, canvas.width, canvas.height) };
  }

  dispose() {
    for (const { mat, map } of this.eyes) mat.map = map;
    for (const { mat, map, copy } of this.skin) {
      mat.map = map;
      copy?.map.dispose();
    }
    this.iris?.map.dispose();
    this.eyes.length = this.skin.length = 0;
  }
}

/** Pixels of the skin texture that show the brows. Reads the rest shape before or after shaping: brows move less than the margin. */
function browPixels(g: T.BufferGeometry, face: Face, w: number, h: number): number[] {
  const p = g.getAttribute('position'), uv = g.getAttribute('uv'), index = g.index!, out = new Set<number>();
  for (let t = 0; t < index.count; t += 3) {
    const tri = [0, 1, 2].map((k) => index.getX(t + k));
    if (!tri.some((i) => {
      const a = Math.abs(p.getX(i)) * 1000, off = p.getY(i) * 1000 - face.eyeY - browLine(a, face.brow);
      return a > 5 && a < 60 && off > -9 && off < 14 && p.getZ(i) * 1000 > face.eyeZ - 30;
    })) continue;
    const c = tri.map((i) => [uv.getX(i) * w, uv.getY(i) * h] as const), [A, B, C] = c as [readonly [number, number], readonly [number, number], readonly [number, number]];
    const area = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]);
    if (!area) continue;
    for (let y = Math.max(0, Math.floor(Math.min(...c.map((q) => q[1])))); y < Math.min(h, Math.max(...c.map((q) => q[1]))); y++) for (let x = Math.max(0, Math.floor(Math.min(...c.map((q) => q[0])))); x < Math.min(w, Math.max(...c.map((q) => q[0]))); x++) {
      const X = x + 0.5, Y = y + 0.5, b = ((X - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (Y - A[1])) / area, d = ((B[0] - A[0]) * (Y - A[1]) - (X - A[0]) * (B[1] - A[1])) / area;
      if (b >= -0.05 && d >= -0.05 && b + d <= 1.05) out.add(y * w + x);
    }
  }
  return [...out];
}

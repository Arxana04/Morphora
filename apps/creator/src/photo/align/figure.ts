// The live character as plain points and triangles, in any stance. Written for Morphora:
// the fit needs the shape after morphs, proportions and posing, without rendering it.
import * as THREE from 'three';
import type { CharacterInstance } from '@character-studio/character-assembler';
import type { Figure } from './outline';

/** Angles in degrees, seen from the front. Side 0 is the viewer's left. */
export interface Stance {
  /** Upper arm away from straight down: 90 is a T-pose. */
  arm: [number, number];
  /** Forearm relative to the upper arm, positive further up. */
  elbow: [number, number];
  /** Thigh away from straight down, outwards. */
  leg: [number, number];
  /** Shin relative to the thigh, positive outwards. */
  knee: [number, number];
  /** Upper body to the viewer's right. */
  lean: number;
}

/** Angles in degrees for a figure seen from its side. Positive is forwards. Both sides move alike. */
export interface SideStance {
  /** Upper arm away from straight down. */
  arm: number;
  /** Forearm relative to the upper arm. */
  elbow: number;
  /** Whole leg away from straight down. */
  leg: number;
  /** Upper body. */
  lean: number;
  /** Neck in front of the upper body, with the face kept level. */
  neck?: number;
}

/** From eye heights back to the scene: metres per unit, the soles in the picture and in the scene, and the hips. */
export interface ViewFrame { unit: number; ground: number; floor: number; x: number; z: number }

interface Part {
  mesh: THREE.Mesh;
  offset: number;
  count: number;
  /** Shape before skinning, with the current morphs. */
  shape: Float32Array;
  influences: number[];
  version: number;
  skin?: { index: ArrayLike<number>; weight: ArrayLike<number>; size: number };
}

const RIGHT_FIRST = ['Right', 'Left'] as const;
const under = (node: THREE.Object3D | null, roots: Set<THREE.Object3D>): boolean => !!node && (roots.has(node) || under(node.parent, roots));

export class PosedFigure {
  readonly triangles: Uint32Array;
  readonly arm: Float32Array;
  readonly leg: Float32Array;
  private readonly parts: Part[] = [];
  private readonly world: Float32Array;
  private readonly rest = new Map<THREE.Bone, THREE.Quaternion>();
  private readonly points: Float32Array;

  /** Eyes and chin are given in the head bone's own space, so they follow every change of proportions. */
  constructor(private readonly instance: CharacterInstance, private readonly isHair: (mesh: THREE.Object3D) => boolean, private readonly eyes: THREE.Vector3, private readonly chin: THREE.Vector3) {
    const { boneMap, object3D } = instance;
    const arms = new Set<THREE.Object3D>([boneMap.LeftUpperArm, boneMap.RightUpperArm].filter((b) => !!b));
    const legs = [boneMap.RightUpperLeg, boneMap.LeftUpperLeg].map((b) => new Set<THREE.Object3D>(b ? [b] : []));
    const triangles: number[] = [], arm: number[] = [], leg: number[] = [];
    let offset = 0;
    object3D.updateWorldMatrix(true, true);
    object3D.traverseVisible((node) => {
      const mesh = node as THREE.SkinnedMesh;
      const position = mesh.isMesh && mesh.geometry.getAttribute('position');
      if (!position || isHair(mesh)) return;
      const count = position.count;
      const index = mesh.geometry.index, range = mesh.geometry.drawRange;
      const total = Math.min(index?.count ?? count, range.start + range.count);
      for (let k = range.start; k < total; k++) triangles.push(offset + (index ? index.getX(k) : k));
      const part: Part = { mesh, offset, count, shape: new Float32Array(count * 3), influences: [NaN], version: -1 };
      if (mesh.isSkinnedMesh) {
        const si = mesh.geometry.getAttribute('skinIndex'), sw = mesh.geometry.getAttribute('skinWeight');
        const read = (a: typeof si, k: number) => a.getComponent((k / a.itemSize) | 0, k % a.itemSize);
        const flags = mesh.skeleton.bones.map((b) => [under(b, arms) ? 1 : 0, under(b, legs[1]!) ? 1 : under(b, legs[0]!) ? -1 : 0] as const);
        const indices = Float32Array.from({ length: count * si.itemSize }, (_, k) => read(si, k));
        const weights = Float32Array.from({ length: count * sw.itemSize }, (_, k) => read(sw, k));
        part.skin = { index: indices, weight: weights, size: si.itemSize };
        for (let i = 0; i < count; i++) {
          let a = 0, l = 0;
          for (let k = i * si.itemSize; k < (i + 1) * si.itemSize; k++) {
            const [fa, fl] = flags[indices[k]!]!;
            a += weights[k]! * fa;
            l += weights[k]! * fl;
          }
          arm.push(a);
          leg.push(l);
        }
      } else {
        const onArm = under(mesh, arms) ? 1 : 0, onLeg = under(mesh, legs[1]!) ? 1 : under(mesh, legs[0]!) ? -1 : 0;
        for (let i = 0; i < count; i++) {
          arm.push(onArm);
          leg.push(onLeg);
        }
      }
      this.parts.push(part);
      offset += count;
    });
    this.triangles = Uint32Array.from(triangles);
    this.arm = Float32Array.from(arm);
    this.leg = Float32Array.from(leg);
    this.world = new Float32Array(offset * 3);
    this.points = new Float32Array(offset * 2);
  }

  private reset(): void {
    for (const [bone, q] of this.rest) bone.quaternion.copy(q);
    this.rest.clear();
    this.instance.object3D.updateWorldMatrix(true, true);
  }
  /** Turns a bone around an axis of the scene. */
  private turn(bone: THREE.Bone, axis: THREE.Vector3, angle: number): void {
    if (!this.rest.has(bone)) this.rest.set(bone, bone.quaternion.clone());
    const turn = new THREE.Quaternion().setFromAxisAngle(axis, angle), own = bone.getWorldQuaternion(new THREE.Quaternion());
    bone.quaternion.copy(bone.parent!.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(turn).multiply(own));
    bone.updateWorldMatrix(false, true);
  }

  /** Brings the limbs into a stance seen from the side. The arms keep their distance from the body. */
  poseSide(stance: SideStance): void {
    this.reset();
    const { boneMap } = this.instance, axis = new THREE.Vector3(1, 0, 0), rad = THREE.MathUtils.degToRad;
    const at = (b: THREE.Object3D) => new THREE.Vector3().setFromMatrixPosition(b.matrixWorld);
    // Turning around x by a positive angle moves what hangs down backwards.
    const forwards = (a: THREE.Object3D, b: THREE.Object3D) => {
      const d = at(b).sub(at(a));
      return Math.atan2(d.z, -d.y);
    };
    if (boneMap.Spine && stance.lean) this.turn(boneMap.Spine, axis, rad(stance.lean));
    if (boneMap.Neck && boneMap.Head && stance.neck) {
      this.turn(boneMap.Neck, axis, rad(stance.neck));
      this.turn(boneMap.Head, axis, -rad(stance.neck));
    }
    for (const side of RIGHT_FIRST) {
      const upper = boneMap[`${side}UpperArm`], lower = boneMap[`${side}LowerArm`], hand = boneMap[`${side}Hand`];
      if (upper && lower && hand) {
        this.turn(upper, axis, forwards(upper, lower) - rad(stance.arm));
        this.turn(lower, axis, forwards(lower, hand) - rad(stance.arm + stance.elbow));
      }
      const thigh = boneMap[`${side}UpperLeg`], foot = boneMap[`${side}Foot`];
      if (thigh && foot && stance.leg) {
        const flat = foot.getWorldQuaternion(new THREE.Quaternion());
        this.turn(thigh, axis, -rad(stance.leg));
        this.rest.set(foot, foot.quaternion.clone());
        foot.quaternion.copy(foot.parent!.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(flat));
        foot.updateWorldMatrix(false, true);
      }
    }
  }

  /** Brings the limbs into a stance. Call it after changing proportions, which resets the bones. */
  pose(stance: Stance | null): void {
    const { boneMap } = this.instance;
    this.reset();
    if (!stance) return;
    const at = (b: THREE.Object3D) => new THREE.Vector3().setFromMatrixPosition(b.matrixWorld);
    const parent = new THREE.Quaternion(), axis = new THREE.Vector3(0, 0, 1);
    /** Swings a bone in the picture plane by an angle, around the viewing axis. */
    const swing = (bone: THREE.Bone, angle: number) => this.turn(bone, axis, angle);
    // A picture shows straight arms at their full length. An arm that rests towards the viewer would look too short in it.
    const flatten = (bone: THREE.Bone, end: THREE.Object3D) => {
      const d = at(end).sub(at(bone)), across = Math.hypot(d.x, d.y);
      if (across > 1e-6) this.turn(bone, new THREE.Vector3(d.y / across, -d.x / across, 0), -Math.atan2(d.z, across));
    };
    if (boneMap.Spine && stance.lean) swing(boneMap.Spine, -THREE.MathUtils.degToRad(stance.lean));
    for (const [i, side] of RIGHT_FIRST.entries()) {
      const s = i ? 1 : -1;
      const direction = (a: THREE.Object3D, b: THREE.Object3D) => {
        const d = at(b).sub(at(a));
        return Math.atan2(s * d.x, -d.y);
      };
      const upper = boneMap[`${side}UpperArm`], lower = boneMap[`${side}LowerArm`], hand = boneMap[`${side}Hand`];
      if (upper && lower && hand) {
        const wanted = THREE.MathUtils.degToRad(stance.arm[i]!);
        flatten(upper, lower);
        swing(upper, s * (wanted - direction(upper, lower)));
        // At the elbow 0 means straight, whatever the authored arm does.
        flatten(lower, hand);
        swing(lower, s * (wanted + THREE.MathUtils.degToRad(stance.elbow[i]!) - direction(lower, hand)));
      }
      const thigh = boneMap[`${side}UpperLeg`], shin = boneMap[`${side}LowerLeg`], foot = boneMap[`${side}Foot`];
      if (thigh && shin && foot) {
        const a = THREE.MathUtils.degToRad(stance.leg[i]!), b = THREE.MathUtils.degToRad(stance.knee[i]!);
        const flat = foot.getWorldQuaternion(new THREE.Quaternion());
        swing(thigh, s * (a - direction(thigh, shin)));
        swing(shin, s * (a + b - direction(shin, foot)));
        // The soles stay flat on the ground.
        this.rest.set(foot, foot.quaternion.clone());
        shin.getWorldQuaternion(parent);
        foot.quaternion.copy(parent.invert().multiply(flat));
        foot.updateWorldMatrix(false, true);
      }
    }
  }

  /** The stance the character has right now. */
  stance(): Stance {
    const { boneMap } = this.instance;
    this.instance.object3D.updateWorldMatrix(true, true);
    const out: Stance = { arm: [0, 0], elbow: [0, 0], leg: [0, 0], knee: [0, 0], lean: 0 };
    for (const [i, side] of RIGHT_FIRST.entries()) {
      const angle = (from: 'UpperArm' | 'LowerArm' | 'UpperLeg' | 'LowerLeg', to: 'LowerArm' | 'Hand' | 'LowerLeg' | 'Foot') => {
        const a = boneMap[`${side}${from}`], b = boneMap[`${side}${to}`];
        if (!a || !b) return 0;
        const dx = b.matrixWorld.elements[12]! - a.matrixWorld.elements[12]!, dy = b.matrixWorld.elements[13]! - a.matrixWorld.elements[13]!;
        return THREE.MathUtils.radToDeg(Math.atan2((i ? 1 : -1) * dx, -dy));
      };
      out.arm[i] = angle('UpperArm', 'LowerArm');
      out.elbow[i] = angle('LowerArm', 'Hand') - out.arm[i]!;
      out.leg[i] = angle('UpperLeg', 'LowerLeg');
      out.knee[i] = angle('LowerLeg', 'Foot') - out.leg[i]!;
    }
    return out;
  }

  private shape(part: Part): Float32Array {
    const { mesh } = part, position = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const influences = mesh.morphTargetInfluences ?? [];
    if (position.version === part.version && influences.length === part.influences.length && influences.every((v, i) => v === part.influences[i])) return part.shape;
    const { shape } = part;
    for (let i = 0; i < part.count; i++) {
      shape[3 * i] = position.getX(i);
      shape[3 * i + 1] = position.getY(i);
      shape[3 * i + 2] = position.getZ(i);
    }
    const relative = mesh.geometry.morphTargetsRelative;
    const base = relative ? null : shape.slice();
    for (const [k, morph] of (mesh.geometry.morphAttributes.position ?? []).entries()) {
      const f = influences[k] ?? 0;
      if (f) for (let i = 0; i < part.count; i++) for (let c = 0; c < 3; c++) shape[3 * i + c]! += f * (morph.getComponent(i, c) - (base ? base[3 * i + c]! : 0));
    }
    part.influences = [...influences];
    part.version = position.version;
    return shape;
  }

  /** World positions of every vertex. The array is reused. */
  positions(): Float32Array {
    const m = new THREE.Matrix4(), { world } = this;
    for (const part of this.parts) {
      const shape = this.shape(part), { mesh, skin, offset, count } = part;
      const write = (i: number, x: number, y: number, z: number) => {
        const o = (offset + i) * 3;
        world[o] = x;
        world[o + 1] = y;
        world[o + 2] = z;
      };
      if (!skin) {
        const e = mesh.matrixWorld.elements;
        for (let i = 0; i < count; i++) {
          const x = shape[3 * i]!, y = shape[3 * i + 1]!, z = shape[3 * i + 2]!;
          write(i, e[0]! * x + e[4]! * y + e[8]! * z + e[12]!, e[1]! * x + e[5]! * y + e[9]! * z + e[13]!, e[2]! * x + e[6]! * y + e[10]! * z + e[14]!);
        }
        continue;
      }
      const { skeleton, bindMatrix, bindMatrixInverse, bindMode } = mesh as THREE.SkinnedMesh;
      const outer = bindMode === 'attached' ? null : new THREE.Matrix4().multiplyMatrices(mesh.matrixWorld, bindMatrixInverse);
      const bones = new Float32Array(skeleton.bones.length * 12);
      skeleton.bones.forEach((bone, b) => {
        m.multiplyMatrices(bone.matrixWorld, skeleton.boneInverses[b]!).multiply(bindMatrix);
        if (outer) m.premultiply(outer);
        const e = m.elements;
        for (let c = 0; c < 4; c++) for (let r = 0; r < 3; r++) bones[b * 12 + c * 3 + r] = e[c * 4 + r]!;
      });
      const { index, weight, size } = skin;
      for (let i = 0; i < count; i++) {
        const x = shape[3 * i]!, y = shape[3 * i + 1]!, z = shape[3 * i + 2]!;
        let X = 0, Y = 0, Z = 0;
        for (let k = i * size; k < (i + 1) * size; k++) {
          const f = weight[k]!;
          if (!f) continue;
          const b = index[k]! * 12;
          X += f * (bones[b]! * x + bones[b + 3]! * y + bones[b + 6]! * z + bones[b + 9]!);
          Y += f * (bones[b + 1]! * x + bones[b + 4]! * y + bones[b + 7]! * z + bones[b + 10]!);
          Z += f * (bones[b + 2]! * x + bones[b + 5]! * y + bones[b + 8]! * z + bones[b + 11]!);
        }
        write(i, X, Y, Z);
      }
    }
    return world;
  }

  /** The figure from the front in eye heights, standing on 0. `eye` is their sideways position. `project` may add a lens. */
  view(project?: (x: number, y: number, z: number, out: [number, number]) => void): Figure & { eye: number; head: number; frame: ViewFrame } {
    const { boneMap } = this.instance, p = this.positions(), { points } = this;
    const eye = boneMap.Head!.localToWorld(this.eyes.clone()), chin = boneMap.Head!.localToWorld(this.chin.clone());
    const hips = new THREE.Vector3().setFromMatrixPosition((boneMap.Hips ?? boneMap.Head!).matrixWorld);
    const out: [number, number] = [0, 0];
    const place = (x: number, y: number, z: number) => {
      if (project) project(x - hips.x, y, z - hips.z, out);
      else [out[0], out[1]] = [x - hips.x, y];
    };
    let ground = Infinity, floor = Infinity;
    for (let i = 0; i < p.length; i += 3) floor = Math.min(floor, p[i + 1]!);
    for (let i = 0; i < p.length; i += 3) {
      place(p[i]!, p[i + 1]! - floor, p[i + 2]!);
      points[(i / 3) * 2] = out[0];
      points[(i / 3) * 2 + 1] = out[1];
      ground = Math.min(ground, out[1]);
    }
    place(eye.x, eye.y - floor, eye.z);
    const eyeAt = out[0], unit = out[1] - ground;
    for (let i = 0; i < points.length; i += 2) {
      points[i]! /= unit;
      points[i + 1] = (points[i + 1]! - ground) / unit;
    }
    return { points, arm: this.arm, leg: this.leg, eye: eyeAt / unit, triangles: this.triangles, head: eye.distanceTo(chin) / unit, frame: { unit, ground, floor, x: hips.x, z: hips.z } };
  }

  dispose(): void {
    this.pose(null);
  }
}

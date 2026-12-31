// The figure and hair masks of photo/stage.ts, drawn in software from the live character. Not used by the photo match
// yet: that code is being changed elsewhere, so the hookup comes later.
import * as THREE from 'three';
import type { CharacterInstance } from '@character-studio/character-assembler';
import { scriptEngine, type Engine, type OutlineCamera, type OutlineRenderer, type OutlineShape } from '@character-studio/mo-engine';
import { isHair, type Shooting, type Window } from '../photo/stage';

type Attribute = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
const versionOf = (a: Attribute) => ('isInterleavedBufferAttribute' in a && a.isInterleavedBufferAttribute ? a.data.version : (a as THREE.BufferAttribute).version);
const same = (a: ArrayLike<number>, b: ArrayLike<number>) => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
const read = (a: Attribute, size: number) => {
  const { array, itemSize } = a as THREE.BufferAttribute, plain = !('isInterleavedBufferAttribute' in a) && !a.normalized && itemSize === size;
  return plain ? (array as ArrayLike<number>) : Float32Array.from({ length: a.count * size }, (_, k) => a.getComponent((k / size) | 0, k % size));
};

/** World positions of one mesh. Worked out again only when its shape, morphs or bones changed. */
class Part implements OutlineShape {
  positions = new Float32Array(0);
  triangles: Uint32Array = new Uint32Array(0);
  private geometry: THREE.BufferGeometry | null = null;
  private seen = { version: -1, index: -1, range: '', morphs: [NaN] as number[], bones: new Float32Array(0) as Float32Array };
  private skin: { index: ArrayLike<number>; weight: ArrayLike<number> } | null = null;
  private shape: ArrayLike<number> = [];

  constructor(readonly mesh: THREE.Mesh, readonly hair: boolean) {}

  /** True when something moved. */
  update(): boolean {
    const { mesh, seen } = this, { geometry } = mesh, position = geometry.getAttribute('position') as Attribute, fresh = geometry !== this.geometry;
    const { index, drawRange } = geometry, range = `${drawRange.start}:${drawRange.count}:${position.count}`;
    let changed = fresh;
    if (fresh || seen.index !== (index?.version ?? -1) || seen.range !== range) {
      const total = Math.min(index?.count ?? position.count, drawRange.start + drawRange.count);
      this.triangles = Uint32Array.from({ length: Math.max(0, total - drawRange.start) }, (_, k) => (index ? index.getX(drawRange.start + k) : drawRange.start + k));
      [seen.index, seen.range, changed] = [index?.version ?? -1, range, true];
    }
    if (fresh) {
      const skinned = (mesh as THREE.SkinnedMesh).isSkinnedMesh;
      this.skin = skinned ? { index: read(geometry.getAttribute('skinIndex') as Attribute, 4), weight: read(geometry.getAttribute('skinWeight') as Attribute, 4) } : null;
    }
    const morphs = mesh.morphTargetInfluences ?? [];
    if (fresh || seen.version !== versionOf(position) || !same(morphs, seen.morphs)) {
      this.shape = this.morphed(position, morphs);
      [seen.version, seen.morphs, changed] = [versionOf(position), [...morphs], true];
    }
    const bones = this.bones();
    if (changed || !same(bones, seen.bones)) { seen.bones = bones; this.place(bones); changed = true; }
    this.geometry = geometry;
    return changed;
  }

  private morphed(position: Attribute, influences: number[]): ArrayLike<number> {
    const base = read(position, 3), { morphAttributes, morphTargetsRelative } = this.mesh.geometry, targets = morphAttributes.position ?? [];
    if (!targets.some((_, k) => influences[k])) return base;
    const out = Float32Array.from(base);
    for (const [k, target] of targets.entries()) {
      const f = influences[k];
      if (!f) continue;
      const t = read(target as Attribute, 3);
      for (let i = 0; i < out.length; i++) out[i]! += f * (morphTargetsRelative ? t[i]! : t[i]! - base[i]!);
    }
    return out;
  }

  /** Twelve numbers for each bone, or for the mesh itself. */
  private bones(): Float32Array {
    const { mesh } = this, m = new THREE.Matrix4();
    const write = (out: Float32Array, b: number, e: ArrayLike<number>) => { for (let c = 0; c < 4; c++) for (let r = 0; r < 3; r++) out[12 * b + 3 * c + r] = e[4 * c + r]!; };
    if (!this.skin) { const out = new Float32Array(12); write(out, 0, mesh.matrixWorld.elements); return out; }
    const { skeleton, bindMatrix, bindMatrixInverse } = mesh as THREE.SkinnedMesh, out = new Float32Array(12 * skeleton.bones.length);
    const outer = new THREE.Matrix4().multiplyMatrices(mesh.matrixWorld, bindMatrixInverse);
    skeleton.bones.forEach((bone, b) => write(out, b, m.multiplyMatrices(bone.matrixWorld, skeleton.boneInverses[b]!).multiply(bindMatrix).premultiply(outer).elements));
    return out;
  }

  private place(m: Float32Array) {
    const { shape, skin } = this, n = shape.length;
    if (this.positions.length !== n) this.positions = new Float32Array(n);
    const out = this.positions;
    for (let i = 0; i < n; i += 3) {
      const x = shape[i]!, y = shape[i + 1]!, z = shape[i + 2]!;
      if (!skin) { for (let r = 0; r < 3; r++) out[i + r] = m[r]! * x + m[3 + r]! * y + m[6 + r]! * z + m[9 + r]!; continue; }
      let X = 0, Y = 0, Z = 0;
      for (let k = (i / 3) * 4, end = k + 4; k < end; k++) {
        const f = skin.weight[k]!;
        if (!f) continue;
        const b = 12 * skin.index[k]!;
        X += f * (m[b]! * x + m[b + 3]! * y + m[b + 6]! * z + m[b + 9]!); Y += f * (m[b + 1]! * x + m[b + 4]! * y + m[b + 7]! * z + m[b + 10]!); Z += f * (m[b + 2]! * x + m[b + 5]! * y + m[b + 8]! * z + m[b + 11]!);
      }
      out[i] = X; out[i + 1] = Y; out[i + 2] = Z;
    }
  }
}

/** The camera of CharacterStage, whose narrow lens is 8 degrees tall unless the picture says otherwise. */
function cameraFor({ x, y, z, half }: Window, { behind = false, inverse = 0 }: Shooting, turn: { yaw: number; pitch: number }, snap: number): OutlineCamera {
  return { x, y, z, half, distance: inverse ? 1 / inverse : half / Math.tan((4 * Math.PI) / 180), yaw: THREE.MathUtils.degToRad(turn.yaw + (behind ? 180 : 0)), pitch: THREE.MathUtils.degToRad(turn.pitch), snap };
}

export class SoftwareStage {
  private parts = new Map<THREE.Mesh, Part>();
  private readonly canvases = new Map<string, { canvas: OutlineRenderer; at: string; age: number }>();
  /** Counts changes of everything but hair. A search over hair then draws the body once. */
  private bodyAge = 0;

  /** `snap`: see OutlineCamera. Only a comparison with one kind of graphics card needs it. */
  constructor(private readonly instance: CharacterInstance, private readonly snap = 0, private readonly engine: Engine = scriptEngine) {}
  dispose() { for (const { canvas } of this.canvases.values()) canvas.dispose(); this.canvases.clear(); }

  /** The same answer as CharacterStage.mask: 1 where the figure is, or where hair is in front. */
  mask(window: Window, part: 'hair' | 'figure', options?: Shooting, turn?: { yaw: number; pitch: number }): Uint8Array {
    return this.draw(window, options, turn).read(part === 'hair' ? 'front' : 'all', options?.behind);
  }
  /** Both at once, for one drawing. */
  masks(window: Window, options?: Shooting, turn?: { yaw: number; pitch: number }): { figure: Uint8Array; hair: Uint8Array } {
    const canvas = this.draw(window, options, turn);
    return { figure: canvas.read('all', options?.behind), hair: canvas.read('front', options?.behind) };
  }

  private draw(window: Window, options: Shooting = {}, turn = { yaw: 0, pitch: 0 }): OutlineRenderer {
    const { size = 384, behind = false } = options, root = this.instance.object3D, camera = cameraFor(window, options, turn, this.snap), kept = new Map<THREE.Mesh, Part>();
    root.updateWorldMatrix(true, true);
    let moved = false;
    root.traverseVisible((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry.getAttribute('position')) return;
      if ((mesh as THREE.InstancedMesh).isInstancedMesh) throw new Error('Repeated meshes are not supported by the software outline.');
      const hair = isHair(mesh), before = this.parts.get(mesh), part = before?.hair === hair ? before : new Part(mesh, hair);
      kept.set(mesh, part);
      if (part.update() && !hair) moved = true;
    });
    const bodies = (parts: Map<THREE.Mesh, Part>) => [...parts.values()].filter((p) => !p.hair).length;
    if (moved || bodies(kept) !== bodies(this.parts)) this.bodyAge++;
    this.parts = kept;

    const key = `${size}:${behind}`, at = JSON.stringify(camera);
    let own = this.canvases.get(key);
    if (!own) this.canvases.set(key, (own = { canvas: this.engine.createOutline(size), at: '', age: -1 }));
    const { canvas } = own;
    if (own.at !== at || own.age !== this.bodyAge) {
      canvas.clear();
      for (const part of kept.values()) if (!part.hair) canvas.drawSolid(part, camera);
      [own.at, own.age] = [at, this.bodyAge];
    } else canvas.clearFront();
    for (const part of kept.values()) if (part.hair) canvas.drawFront(part, camera);
    return canvas;
  }
}

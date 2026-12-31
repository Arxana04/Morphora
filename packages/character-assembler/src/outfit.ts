import * as T from 'three';
import { BodyForm, buildOutfit, hasHardware, Surface, type BuiltOutfit } from '@character-studio/outfit-design';
import type { OutfitDesign, OutfitPiece } from '@character-studio/shared-types';

const PIECES = ['top', 'bottom', 'shoes'] as const;
const NAMES: Record<OutfitPiece, string> = { top: 'DesignedTop', bottom: 'DesignedBottom', shoes: 'DesignedShoes' };

/** Which meshes a design needs. While this stays the same, edits happen in place. */
export function outfitSignature(design: OutfitDesign | undefined): string {
  if (!design) return '';
  const t=design.top;
  const layered=t?.innerColor && t.underlayer!=='none' && (t.closure==='open'||t.closure==='wrap');
  return (layered?(t.outerOff?'innerOnly+':'inner+'):'')+PIECES.filter((piece) => design[piece]).join('+') + (t?.sashColor&&t.bandHeight!==undefined?'+sash':'') + (design.top && hasHardware(design.top) ? '+hardware' : '');
}

/** Generated clothing worn by one mounted body. Shares the body's skeleton and shape sliders. */
export class DesignedOutfit {
  readonly object = new T.Group();
  form: BodyForm;
  /** Body faces hidden by all pieces together. */
  covers: number[] = [];
  lift = 0;
  private built?: BuiltOutfit;
  private readonly meshes = new Map<string, T.SkinnedMesh>();

  constructor(readonly body: T.SkinnedMesh) {
    this.object.name = 'DesignedOutfit';
    this.form = new BodyForm(body);
  }

  /** Call after the body's own surface changed. The next tailoring starts from the new shape. */
  remeasure() {
    this.form.dispose();
    this.form = new BodyForm(this.body);
    this.built = undefined;
  }

  /** Builds or rebuilds every piece. Mesh objects survive, so outlines and drivers stay attached. */
  tailor(design: OutfitDesign, worn: { bottom?: T.Object3D; shoes?: T.Object3D }) {
    const bottom = design.top && !design.bottom ? this.layer(worn.bottom) : undefined;
    const shoes = design.bottom && !design.shoes ? this.layer(worn.shoes) : undefined;
    let built: BuiltOutfit;
    try {
      built = buildOutfit(design, this.form, { bottom, shoes }, this.built);
    } finally {
      bottom?.dispose();
      shoes?.dispose();
    }
    this.built = built;
    this.lift = built.lift;
    this.covers = [];
    for (const piece of PIECES) {
      const made = built.pieces[piece];
      if (!made) continue;
      for (const face of made.covers) this.covers.push(face);
      if(made.sash)this.put('DesignedSash',piece,made.sash,'mat_outfit_design_sash');
      if(made.inner) this.put('DesignedTopL1',piece,made.inner,'mat_outfit_design_top_accessory');
      const innerOnly=piece==='top' && outfitSignature(design).startsWith('innerOnly+');
      this.put(innerOnly?'DesignedTopL1':NAMES[piece], piece, made.cloth, piece === 'shoes' ? 'mat_outfit_design_leather' : `mat_outfit_design_${piece}_accessory`);
      if (made.hardware) this.put('DesignedTopHardware', piece, made.hardware, 'mat_outfit_design_button');
    }
  }

  /**
   * Shoulder straps of a body's own base layer, which would show inside the neckline of a closed top. Everything from
   * 6 cm below the shoulder joints down stays, so the chest is covered whatever is worn over it.
   */
  straps(source: T.BufferGeometry, design: OutfitDesign): number[] {
    const closure = design.top?.closure;
    if (!closure || closure === 'open' || closure === 'wrap') return [];
    const at = source.getAttribute('position'), index = source.index!, out: number[] = [];
    const height = Math.max(this.form.joint('LeftUpperArm').y, this.form.joint('RightUpperArm').y) - 0.06;
    const above = (i: number) => at.getY(index.getX(i)) > height;
    for (let i = 0; i < index.count; i += 3) if (above(i) && above(i + 1) && above(i + 2)) out.push(i / 3);
    return out;
  }

  collarMeshes(): T.SkinnedMesh[] {
    const top = this.meshes.get(NAMES.top);
    const inner=this.meshes.get('DesignedTopL1');
    return top ? [top] : inner?[inner]:[];
  }

  private put(name: string, piece: OutfitPiece, geometry: T.BufferGeometry, material: string) {
    const worn = this.meshes.get(name);
    if (worn?.geometry === geometry) return;
    if (worn) {
      worn.geometry.dispose();
      worn.geometry = geometry;
      return;
    }
    const metal = material.endsWith('button');
    const mesh = new T.SkinnedMesh(geometry, new T.MeshStandardMaterial({
      name: material, vertexColors: true,
      roughness: metal ? 0.35 : piece === 'shoes' ? 0.42 : 0.82, metalness: metal ? 0.6 : 0,
    }));
    mesh.name = name;
    // Not a wardrobe slot: cloth simulation is tuned for the wardrobe's own meshes.
    mesh.userData.morphoraSlot = 'designed-' + piece;
    mesh.frustumCulled = false;
    mesh.castShadow = this.body.castShadow;
    this.object.add(mesh);
    mesh.bind(this.body.skeleton, new T.Matrix4());
    this.meshes.set(name, mesh);
    const own = this.body.morphTargetDictionary, values = this.body.morphTargetInfluences;
    if (own && values) for (const [key, index] of Object.entries(mesh.morphTargetDictionary ?? {}))
      mesh.morphTargetInfluences![index] = values[own[key]!] ?? 0;
  }

  /** A wardrobe piece at rest, before body sliders. Its own fit targets stay applied. */
  private layer(scene: T.Object3D | undefined): Surface | undefined {
    if (!scene) return undefined;
    const position: number[] = [], index: number[] = [];
    const shared = new Set(this.form.morphs.map((m) => m.name)), p = new T.Vector3(), d = new T.Vector3();
    scene.traverseVisible((node) => {
      if (!(node instanceof T.SkinnedMesh) || node === this.body) return;
      const material = Array.isArray(node.material) ? node.material[0] : node.material;
      if (/hair|skin|eye/i.test(material?.name ?? '')) return;
      const g = node.geometry, at = g.getAttribute('position'), base = position.length / 3;
      const targets = g.morphTargetsRelative ? g.morphAttributes.position ?? [] : [];
      const fits = Object.entries(node.morphTargetDictionary ?? {})
        .filter(([key, i]) => !shared.has(key) && targets[i] && node.morphTargetInfluences?.[i]);
      for (let i = 0; i < at.count; i++) {
        p.fromBufferAttribute(at, i);
        for (const [, k] of fits) p.addScaledVector(d.fromBufferAttribute(targets[k]!, i), node.morphTargetInfluences![k]!);
        p.applyMatrix4(node.bindMatrix);
        position.push(p.x, p.y, p.z);
      }
      const count = g.index?.count ?? at.count;
      for (let i = 0; i < count; i++) index.push(base + (g.index?.getX(i) ?? i));
    });
    return index.length ? new Surface(position, index) : undefined;
  }

  dispose() {
    this.object.removeFromParent();
    for (const mesh of this.meshes.values()) {
      mesh.geometry.dispose();
      (mesh.material as T.Material).dispose();
    }
    this.meshes.clear();
    this.form.dispose();
  }
}

import { Mesh, type BufferAttribute, type BufferGeometry, type Object3D } from 'three';

export interface BodyMask {
  preset: string;
  asset: string;
  version: string;
  bodyHash: string;
  assetHash: string;
  counts: number[];
  faces: number[][];
}

// Masks are trusted preparation outputs. Never accept a mask embedded by an
// uploaded garment. Keep the original index, morph attributes and skin intact.
export class BodyVisibility {
  private originals = new Map<Mesh, BufferGeometry>();
  private masks = new Map<string, BodyMask>();

  /** Which meshes this one governs. The skin, unless told otherwise. */
  constructor(private readonly governs: (material: string, mesh: Mesh) => boolean = (material) => material === 'mat_body_skin') {}

  apply(body: Object3D, slot: string, mask: BodyMask) {
    const meshes: Mesh[] = [];
    body.traverse((o) => {
      if (
        o instanceof Mesh &&
        !Array.isArray(o.material) &&
        this.governs(o.material.name, o)
      )
        meshes.push(o);
    });
    if (
      !meshes.length ||
      mask.faces.length !== meshes.length ||
      meshes.some((m, i) => {
        const g = this.originals.get(m) ?? m.geometry;
        const count = (g.index?.count ?? g.attributes.position!.count) / 3;
        return (
          count !== mask.counts[i] ||
          g.groups.length ||
          g.drawRange.start ||
          g.drawRange.count !== Infinity ||
          !mask.faces[i] ||
          mask.faces[i]!.some(
            (k) => !Number.isInteger(k) || k < 0 || k >= count,
          )
        );
      })
    )
      throw Error('Mask does not match the unmasked skin');
    for (const mesh of meshes)
      if (!this.originals.has(mesh)) this.originals.set(mesh, mesh.geometry);
    this.masks.set(slot, structuredClone(mask));
    this.refresh();
  }

  remove(slot: string) {
    if (this.masks.delete(slot)) this.refresh();
  }

  /** Drops every mask except `keep`, whose owner rebuilds it when the shape changes. */
  clear(keep?: string) {
    const before = this.masks.size;
    for (const slot of [...this.masks.keys()]) if (slot !== keep) this.masks.delete(slot);
    if (this.masks.size !== before) this.refresh();
  }

  /** Masked skin is drawn from a copy. Call this after moving vertices of the original. `shapes` includes its morph targets. */
  follow(shapes = false) {
    for (const [mesh, original] of this.originals) if (mesh.geometry !== original) for (const name of ['position', 'normal'] as const) {
      const from = original.getAttribute(name) as BufferAttribute, to = mesh.geometry.getAttribute(name) as BufferAttribute;
      to.array.set(from.array);
      to.needsUpdate = true;
      mesh.geometry.computeBoundingBox();
      mesh.geometry.computeBoundingSphere();
      if (!shapes) continue;
      original.morphAttributes[name]?.forEach((shape,k)=>{
        const list=mesh.geometry.morphAttributes[name]??=[];
        if(list[k])list[k]!.array.set(shape.array);
        else list[k]=shape.clone();
      });
      // The renderer packs shapes only once per geometry.
      mesh.geometry.dispose();
    }
  }

  private refresh() {
    let draw = 0;
    for (const [mesh, original] of this.originals) {
      if (mesh.geometry !== original) mesh.geometry.dispose();
      mesh.geometry = original;
      const hidden = new Set<number>();
      for (const mask of this.masks.values())
        for (const face of mask.faces[draw]!) hidden.add(face);
      draw++;
      if (!hidden.size) continue;
      const index: number[] = [];
      const count =
        original.index?.count ?? original.attributes.position!.count;
      for (let k = 0; k < count; k++)
        if (!hidden.has(Math.floor(k / 3)))
          index.push(original.index?.getX(k) ?? k);
      mesh.geometry = original.clone().setIndex(index);
    }
    if (!this.masks.size) this.originals.clear();
  }
}

import * as T from 'three';
import { illustrate } from './modeled.js';

function isBakedStudioInkObject(obj: T.Object3D): boolean {
  if (!(obj instanceof T.Mesh)) return false;
  if (obj.userData?.morphoraStudioInk || /_StudioInk$/i.test(obj.name)) return true;
  const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
  return mats.length > 0 && mats.every((m) => m?.userData?.morphoraStudioInk || /_StudioInk$/i.test(m?.name ?? ''));
}

/**
 * Calls `illustrate()` while hiding any pre-baked portable `*_StudioInk` meshes
 * so GLBs with baked outlines are never double-outlined inside Studio, and
 * keeps `anime.ts` byte-identical to its StyleGuard-reviewed revision.
 */
export function illustrateWithoutBakedInk(root: T.Object3D, parent: T.Object3D) {
  const detached: { obj: T.Object3D; host: T.Object3D; index: number }[] = [];
  root.traverse((obj) => {
    if (isBakedStudioInkObject(obj) && obj.parent) {
      detached.push({ obj, host: obj.parent, index: obj.parent.children.indexOf(obj) });
    }
  });
  for (let i = detached.length - 1; i >= 0; i--) {
    const { obj, host, index } = detached[i]!;
    host.children.splice(index, 1);
    obj.parent = null;
  }
  try {
    return illustrate(root, parent);
  } finally {
    for (const { obj, host, index } of detached) {
      host.children.splice(Math.min(index, host.children.length), 0, obj);
      obj.parent = host;
    }
  }
}

/** Mount Studio's composite on a model, with ink outside its exportable hierarchy. */
export function mountStudioEffects(model: T.Object3D, parent: T.Object3D) {
  // Unlit glTF materials lack the normal and light inputs used by Studio's shader.
  const replacements = new Map<T.MeshBasicMaterial, T.MeshStandardMaterial>();
  const originals = new Map<T.Mesh, T.Material | T.Material[]>();
  function lit(mat: T.Material) {
    if (!(mat instanceof T.MeshBasicMaterial)) return mat;
    let copy = replacements.get(mat);
    if (!copy) {
      copy = new T.MeshStandardMaterial();
      T.Material.prototype.copy.call(copy, mat);
      copy.color.copy(mat.color);
      copy.map = mat.map;
      copy.alphaMap = mat.alphaMap;
      replacements.set(mat, copy);
    }
    return copy;
  }
  model.traverse((mesh) => {
    if (!(mesh instanceof T.Mesh) || isBakedStudioInkObject(mesh)) return;
    const material = mesh.material;
    if (![material].flat().some((m) => m instanceof T.MeshBasicMaterial)) return;
    originals.set(mesh, material);
    mesh.material = Array.isArray(material) ? material.map(lit) : lit(material);
  });
  const effect = illustrateWithoutBakedInk(model, parent);
  const lines = parent.children.at(-1)!;
  lines.name = 'Studio ink';
  const viewport = new T.Vector4();
  // Use logical pixels from the game's active viewport, including on paused frames.
  for (const hull of lines.children) {
    hull.onBeforeRender = (renderer, _scene, _camera, _geometry, material) => {
      renderer.getViewport(viewport);
      const size = (material as T.ShaderMaterial).uniforms.viewportPx!.value as T.Vector2;
      size.set(Math.max(1, viewport.z), Math.max(1, viewport.w));
    };
  }
  function update(dt: number) {
    effect.update(Math.max(1, viewport.z), Math.max(1, viewport.w), dt);
  }
  update(0);
  return {
    update,
    dispose() {
      effect.dispose();
      for (const [mesh, mat] of originals) mesh.material = mat;
      for (const mat of replacements.values()) mat.dispose();
    },
  };
}

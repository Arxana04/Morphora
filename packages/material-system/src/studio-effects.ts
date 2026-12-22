import * as T from 'three';
import { illustrate } from './anime.js';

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
    if (!(mesh instanceof T.Mesh)) return;
    const material = mesh.material;
    if (![material].flat().some((m) => m instanceof T.MeshBasicMaterial)) return;
    originals.set(mesh, material);
    mesh.material = Array.isArray(material) ? material.map(lit) : lit(material);
  });
  const effect = illustrate(model, parent);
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

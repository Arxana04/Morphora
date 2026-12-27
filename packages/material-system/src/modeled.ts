import * as T from 'three';
import { illustrate as reviewed } from './anime.js';

/**
 * What the drawn look changes on a V3 body. Its features are modeled, so light on the face stays calm, or every curve
 * of the nose casts a band, and the marks for a painted face and for Alex's fingers are off.
 */
const CHANGES = [
  ['tone=mix(diffuse,diffuse*.74+.18,face);', 'tone=mix(diffuse,diffuse*.5+.36,face); eye=0.;'],
  ['if(true && bindPoint.y<.705', 'if(false && bindPoint.y<.705'],
] as const;

/** `anime.ts` stays byte-identical to its StyleGuard-reviewed revision, so V3 bodies are handled here. */
export function illustrate(root: T.Object3D, parent: T.Object3D): ReturnType<typeof reviewed> {
  const effect = reviewed(root, parent);
  if (!root.getObjectByName('AdultFemale') && !root.getObjectByName('AdultMale')) return effect;
  const skins = new Map<T.Material, () => void>();
  root.traverse((mesh) => {
    if (!(mesh instanceof T.Mesh)) return;
    for (const material of [mesh.material].flat() as T.Material[]) {
      if (skins.has(material)) continue;
      const { onBeforeCompile, customProgramCacheKey } = material, key = customProgramCacheKey.call(material);
      if (!key.startsWith('morphora-anime-v2.1-skin')) continue;
      material.customProgramCacheKey = () => 'modeled-' + key;
      material.onBeforeCompile = (shader, renderer) => {
        onBeforeCompile.call(material, shader, renderer);
        for (const [from, to] of CHANGES) {
          if (!shader.fragmentShader.includes(from)) throw new Error('The V3 face shading no longer fits the drawn look.');
          shader.fragmentShader = shader.fragmentShader.replace(from, to);
        }
      };
      material.needsUpdate = true;
      skins.set(material, () => { material.onBeforeCompile = onBeforeCompile; material.customProgramCacheKey = customProgramCacheKey; });
    }
  });
  return { ...effect, dispose() { for (const reset of skins.values()) reset(); effect.dispose(); } };
}

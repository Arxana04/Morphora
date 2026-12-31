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
  const modeled = !!(root.getObjectByName('AdultFemale') || root.getObjectByName('AdultMale'));
  const skins = new Map<T.Material, () => void>();
  root.traverse((mesh) => {
    if (!(mesh instanceof T.Mesh)) return;
    for (const material of [mesh.material].flat() as T.Material[]) {
      if (skins.has(material)) continue;
      const { onBeforeCompile, customProgramCacheKey } = material, key = customProgramCacheKey.call(material);
      // The assembler keeps this uniform alive when an editable hair plan changes.
      const crop = material.userData.cropProfile;
      const hair = crop && /^morphora-anime-v2\.1-(anya-)?hair/.test(key);
      if (!hair && !(modeled && key.startsWith('morphora-anime-v2.1-skin'))) continue;
      material.customProgramCacheKey = () => (hair ? 'cropped-hair-' : 'modeled-') + key;
      material.onBeforeCompile = (shader, renderer) => {
        onBeforeCompile.call(material, shader, renderer);
        if (hair) {
          // A glint stripe across each lock makes the short crop look striped.
          // Keep the standard hair pass for every other editable design.
          const source = shader.fragmentShader;
          const start = source.indexOf('float streak=');
          const end = source.indexOf('pigment+=base*', start);
          if (start < 0 || end < 0) throw new Error('Cropped hair requires the anime hair pass.');
          shader.uniforms.cropProfile = crop;
          shader.fragmentShader = 'uniform float cropProfile;\n' + source.slice(0, start) + `
            if (cropProfile > .5) {
              pigment *= .96 + .07 * smoothstep(.25,.8,tone);
              inkMark += .16 * (1. - smoothstep(.025,.08,edge));
            } else {
              ${source.slice(start, end)}
            }
          ` + source.slice(end).replace('pigment+=base*', 'pigment+=base*(1.-.92*cropProfile)*');
          return;
        }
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

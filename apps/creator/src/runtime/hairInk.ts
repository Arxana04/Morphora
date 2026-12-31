import type { HairDesign, UniversalHairDesign } from '@character-studio/shared-types';
import * as T from 'three';

/** Artists line pale hair in a deep tone of its shadow color. Near-black lines stay for dark hair. */
export function hairInk({ baseColor, tipColor }: Pick<HairDesign, 'baseColor' | 'tipColor'>): T.Color | null {
  const base = new T.Color(baseColor), hsl = { h: 0, s: 0, l: 0 };
  const pale = T.MathUtils.smoothstep(base.getHSL(hsl).l, 0.7, 0.9);
  if (!pale) return null;
  const tip = new T.Color(tipColor).getHSL({ h: 0, s: 0, l: 0 });
  // A tip as white as the base has no shadow color to offer.
  const { h, s } = tip.l < hsl.l - 0.04 ? tip : hsl;
  return new T.Color().setHSL(h, Math.min(0.45, s), T.MathUtils.lerp(0.12, 0.42, pale));
}

/** Recolors the outline of designed hair. The outline shells are siblings of the character. */
export function tintHairInk(parent: T.Object3D, design: Pick<HairDesign, 'baseColor' | 'tipColor'> | null | undefined): void {
  if (!design) return;
  const color = hairInk(design);
  parent.traverse((node) => {
    if (!(node instanceof T.Mesh) || node.name !== 'DesignedHair' || !(node.material instanceof T.ShaderMaterial)) return;
    const { ink } = node.material.uniforms;
    if (!ink) return;
    const own = (node.material.userData.ink ??= (ink.value as T.Color).clone()) as T.Color;
    (ink.value as T.Color).copy(color ?? own);
  });
}

export interface CanonicalHairShaderUniforms {
  uGlintIntensity: { value: number };
  uLayerDefinition: { value: number };
}

/**
 * Extends an existing Morphora hair material (MeshStandardMaterial / MeshToonMaterial)
 * to consume canonical vertex streams (`_hairglint`, `_hairlayer`) when present.
 * Leaves non-canonical materials untouched; updates cleanly via uniforms without rebuilding geometry.
 */
export function attachCanonicalHairShader(
  material: T.MeshStandardMaterial | T.MeshToonMaterial,
  geometry: T.BufferGeometry,
  options: { glintIntensity?: number; layerDefinition?: number } = {},
): CanonicalHairShaderUniforms | null {
  const hasGlint = Boolean(geometry.getAttribute('_hairglint'));
  const hasLayer = Boolean(geometry.getAttribute('_hairlayer'));
  if (!hasGlint && !hasLayer) return null;

  const existing = material.userData.canonicalHairUniforms as CanonicalHairShaderUniforms | undefined;
  if (existing) {
    if (options.glintIntensity !== undefined) existing.uGlintIntensity.value = options.glintIntensity;
    if (options.layerDefinition !== undefined) existing.uLayerDefinition.value = options.layerDefinition;
    return existing;
  }

  const uniforms: CanonicalHairShaderUniforms = {
    uGlintIntensity: { value: options.glintIntensity ?? 0.35 },
    uLayerDefinition: { value: options.layerDefinition ?? 0.14 },
  };
  material.userData.canonicalHairUniforms = uniforms;
  const prevCompile = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey?.bind(material);
  material.customProgramCacheKey = () =>
    `${prevKey ? prevKey() + '|' : ''}morphora-canonical-hair-v1-${hasGlint ? 1 : 0}-${hasLayer ? 1 : 0}`;
  material.onBeforeCompile = (shader, renderer) => {
    prevCompile?.call(material, shader, renderer);
    shader.uniforms.uGlintIntensity = uniforms.uGlintIntensity;
    shader.uniforms.uLayerDefinition = uniforms.uLayerDefinition;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
${hasGlint ? 'attribute float _hairglint;' : ''}
${hasLayer ? 'attribute float _hairlayer;' : ''}
varying float vHairGlint;
varying float vHairLayer;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vHairGlint = ${hasGlint ? '_hairglint' : '0.0'};
vHairLayer = ${hasLayer ? '_hairlayer' : '1.0'};`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uGlintIntensity;
uniform float uLayerDefinition;
varying float vHairGlint;
varying float vHairLayer;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `
        // Categorical underlayer separation (layer 0 = scalp/under-cap)
        float underOcclusion = 1.0 - uLayerDefinition * (1.0 - clamp(vHairLayer, 0.0, 1.0));
        outgoingLight *= underOcclusion;
        // Directional lock-local glint crest driven by Iris _hairglint mask & transported normal
        float glintView = pow(clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 3.0);
        outgoingLight += outgoingLight * (clamp(vHairGlint, 0.0, 1.0) * uGlintIntensity * (0.35 + 0.65 * glintView));
        #include <opaque_fragment>`,
      );
  };
  material.needsUpdate = true;
  return uniforms;
}

/**
 * Traverses a character object tree and idempotently attaches the canonical hair shader
 * to every mesh whose geometry actually carries `_hairglint` or `_hairlayer` attributes.
 * Updates live uniforms in-place on subsequent calls without recompiling shaders.
 */
export function applyCanonicalHairShaderToTree(
  root: T.Object3D,
  options: { glintIntensity?: number; layerDefinition?: number } = {},
): number {
  let attached = 0;
  root.traverse((node) => {
    if (!(node instanceof T.Mesh)) return;
    const g = node.geometry;
    if (!g || (!g.getAttribute('_hairglint') && !g.getAttribute('_hairlayer'))) return;
    const mats = Array.isArray(node.material) ? node.material : [node.material];
    for (const m of mats) {
      if (m instanceof T.MeshStandardMaterial || m instanceof T.MeshToonMaterial) {
        if (attachCanonicalHairShader(m, g, options)) attached++;
      }
    }
  });
  return attached;
}


/** Keep short overlapping locks legible without a black rim around every tip. */
export function tintCropInk(parent:T.Object3D, design:UniversalHairDesign) {
  parent.traverse(node=>{
    if(!(node instanceof T.Mesh) || node.name!=='UniversalHair' || !(node.material instanceof T.ShaderMaterial))return;
    const {ink,widthPx}=node.material.uniforms;
    if(!ink || !widthPx)return;
    const original=node.material.userData.cropInk??={color:ink.value.clone(),width:widthPx.value};
    ink.value.copy(original.color);
    widthPx.value=original.width;
    if(design.cropFit){
      ink.value.set(design.material.baseColor).multiplyScalar(.48);
      widthPx.value*=.33*design.material.outlineThickness;
    }
  });
}

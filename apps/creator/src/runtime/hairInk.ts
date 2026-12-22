import type { HairDesign } from '@character-studio/shared-types';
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

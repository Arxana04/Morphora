import type { Object3D } from 'three';
import { HairAnimation, PreviewWind } from '@character-studio/character-assembler';

// Compatibility entry point for standalone portrait tools. Creator updates
// the assembled instance directly and never installs a second solver.
export function twinTailMotion(root: Object3D, seed?: number) {
  if (!root.getObjectByName('AnyaLowTwins')) return null;
  const hair = new HairAnimation(root);
  const wind = seed === undefined ? hair.preview : new PreviewWind(seed);
  hair.wind = wind;
  return Object.assign((delta: number) => {
    if (wind !== hair.preview) wind.update(delta);
    hair.update(delta);
  }, {
    dispose: () => hair.dispose(),
  });
}

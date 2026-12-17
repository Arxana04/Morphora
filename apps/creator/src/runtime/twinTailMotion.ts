import type { Object3D } from 'three';
import { HairAnimation } from '@character-studio/character-assembler';

// Compatibility entry point for standalone portrait tools. Creator updates
// the assembled instance directly and never installs a second solver.
export function twinTailMotion(root: Object3D) {
  if (!root.getObjectByName('AnyaLowTwins')) return null;
  const hair = new HairAnimation(root);
  hair.wind = hair.preview;
  return Object.assign((delta: number) => hair.update(delta), {
    dispose: () => hair.dispose(),
  });
}

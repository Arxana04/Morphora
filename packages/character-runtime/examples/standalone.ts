import type { Scene } from 'three';
import { Morphora } from '@character-studio/character-runtime';

// Call from the host's existing scene lifecycle.
export async function addCharacter(scene: Scene, glb: Uint8Array) {
  const character = await Morphora.load(glb);
  scene.add(character.object3D);
  if (character.animations.some(clip => clip.name === 'Idle')) character.play('Idle');
  return {
    update(seconds: number) { character.update(seconds); },
    dispose() { character.dispose(); },
  };
}

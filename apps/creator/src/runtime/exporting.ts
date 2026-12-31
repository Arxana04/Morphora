import {director} from '../presence/director';
import { characterFileJson } from '@character-studio/character-document';
import { sectionsFor } from '../document/documentStore';
import { exportCharacterConfigJson, validateExportedGlb } from '@character-studio/character-exporter';
import type { CharacterConfig } from '@character-studio/shared-types';
import { download, fileName } from './capture';
import { exportCurrentCharacterGlb } from './runtimeBridge';
import { useCreatorStore } from '../store/useCreatorStore';

/** Recreates the character with the Morphora packages: editable, with moving hair, eyes and face. */
export function spawnCodeSnippet(configJson: string): string {
  return [
    "import { spawnCharacter } from '@character-studio/character-runtime';",
    '',
    `const config = ${configJson};`,
    '',
    '// Assets resolve from /assets/registry.json, the same library the studio uses.',
    'const character = await spawnCharacter({ config, position: [0, 0, 0] });',
    'scene.add(character.object3D);',
    '',
  ].join('\n');
}

/** Plays the exported GLB in any three.js project. Needs only the three package. */
export function gameCodeSnippet(file: string): string {
  return `import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Put ${file} in your public folder, next to index.html.
const { scene: character, animations } = await new GLTFLoader().loadAsync('/${encodeURIComponent(file)}');
character.traverse((part) => {
  if (!part.isMesh) return;
  part.castShadow = part.receiveShadow = true;
  part.frustumCulled = false; // Moving limbs can leave the resting bounds.
});
scene.add(character);

const mixer = new THREE.AnimationMixer(character);
const clips = Object.fromEntries(animations.map((clip) => [clip.name, mixer.clipAction(clip)]));
console.log('Animations:', Object.keys(clips));

let current;
export function play(name, fade = 0.2) {
  const next = clips[name];
  if (!next || next === current) return;
  next.reset().fadeIn(fade).play();
  current?.fadeOut(fade);
  current = next;
}
play(clips.Idle ? 'Idle' : animations[0]?.name);

// Call this once per frame with the seconds since the last one.
export const update = (delta) => mixer.update(delta);
`;
}

export const characterJson = (config: CharacterConfig) => exportCharacterConfigJson(config);
/** The file that opens again in Morphora, with everything the studio knows about the character. */
export const projectJson = (config: CharacterConfig) => characterFileJson(config, sectionsFor(config));
export const downloadJson = () => download(new Blob([projectJson(useCreatorStore.getState().config)], { type: 'application/json' }), fileName('json'));

/** Exports, validates and downloads the character. */
export async function downloadGlb() {
  const result = await exportCurrentCharacterGlb(), report = await validateExportedGlb(result.buffer);
  if (!report.valid) throw new Error(`Exported GLB validation failed: ${report.errors.join(', ')}`);
  download(new Blob([result.buffer], { type: 'model/gltf-binary' }), result.filename);
  if (director.phase.startsWith('CUSTOMIZATION')) director.complete();
  return { ...result, report };
}

const copy = (code: string) => navigator.clipboard.writeText(code);
export const copyRuntimeCode = () => copy(spawnCodeSnippet(characterJson(useCreatorStore.getState().config)));
export const copyGameCode = () => copy(gameCodeSnippet(fileName('glb')));

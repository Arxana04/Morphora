export { FacialBones, FacialAnimation, HairAnimation, restHairGeometry, PreviewWind, hairProfiles, type WindProvider } from '@character-studio/character-assembler';
import { AssetLoader } from '@character-studio/asset-loader';
import { AssetRegistry } from '@character-studio/asset-registry';
import {
  CharacterAssembler,
  CharacterInstance,
  ModularCharacterAssembler,
} from '@character-studio/character-assembler';
import { CharacterConfig } from '@character-studio/shared-types';

export interface SpawnCharacterOptions {
  config: CharacterConfig;
  position?: [number, number, number];
  rotationY?: number;
  registry?: AssetRegistry;
  registryUrl?: string;
  loader?: AssetLoader;
}

export interface SpawnedCharacter extends CharacterInstance {
  readonly assembler: CharacterAssembler;
}

let defaultRegistryPromise: Promise<AssetRegistry> | null = null;
const defaultLoader = new AssetLoader();

export class CharacterRuntime {
  readonly registry: AssetRegistry;
  readonly loader: AssetLoader;

  constructor(registry: AssetRegistry, loader: AssetLoader = new AssetLoader()) {
    this.registry = registry;
    this.loader = loader;
  }

  static async create(registryUrl = '/assets/registry.json'): Promise<CharacterRuntime> {
    const registry = await AssetRegistry.fromUrl(registryUrl);
    return new CharacterRuntime(registry, defaultLoader);
  }

  createAssembler(): CharacterAssembler {
    return new ModularCharacterAssembler(this.registry, this.loader);
  }

  async spawn(options: Omit<SpawnCharacterOptions, 'registry' | 'registryUrl' | 'loader'>): Promise<SpawnedCharacter> {
    const assembler = this.createAssembler();
    const instance = await assembler.loadCharacter(options.config);
    if (options.config.pose) instance.pose(options.config.pose);
    if (options.position && !options.position.every(Number.isFinite)) {
      assembler.dispose();
      throw new Error('Spawn position must contain three finite numbers.');
    }
    if (options.position) {
      instance.object3D.position.set(
        options.position[0],
        options.position[1] + instance.object3D.position.y,
        options.position[2],
      );
    }
    if (typeof options.rotationY === 'number') {
      instance.object3D.rotation.y = options.rotationY;
    }
    return Object.assign(instance, { assembler });
  }

  disposeUnusedAssets(): number {
    return this.loader.evictUnused();
  }
}

export async function spawnCharacter(options: SpawnCharacterOptions): Promise<SpawnedCharacter> {
  let registry = options.registry;
  if (!registry) {
    const url = options.registryUrl ?? '/assets/registry.json';
    if (!defaultRegistryPromise || options.registryUrl) {
      const pending = AssetRegistry.fromUrl(url);
      defaultRegistryPromise = pending;
      // Never cache a failure: the next spawn retries the fetch.
      pending.catch(() => {
        if (defaultRegistryPromise === pending) defaultRegistryPromise = null;
      });
    }
    registry = await defaultRegistryPromise;
  }
  const runtime = new CharacterRuntime(registry, options.loader ?? defaultLoader);
  return runtime.spawn({
    config: options.config,
    position: options.position,
    rotationY: options.rotationY,
  });
}

export function resetDefaultRuntimeCache(): void {
  defaultRegistryPromise = null;
  defaultLoader.disposeAll();
}
export { Morphora, validateClips, type PortableCharacter } from './portable.js';
export type { CharacterSource } from './importer.js';
export { loadTemplate } from './portable.js';
export { expressionIds, resolveExpression, blendFace, type FacePose } from '@character-studio/shared-types';

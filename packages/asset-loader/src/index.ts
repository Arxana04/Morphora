import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  AssetMetadata,
  isSafeAssetUrl,
  SECURITY_LIMITS,
} from '@character-studio/shared-types';

const GLB_MAGIC = 0x46546c67; // "glTF" little-endian

export interface LoadedAssetTemplate {
  key: string;
  metadata: AssetMetadata;
  gltf: GLTF;
  discoveredMorphs: string[];
  triangleCount: number;
  meshCount: number;
  materialCount: number;
  byteLength: number;
  refCount: number;
}

export interface AcquiredAssetInstance {
  key: string;
  metadata: AssetMetadata;
  scene: THREE.Object3D;
  animations: THREE.AnimationClip[];
  discoveredMorphs: string[];
  triangleCount: number;
  meshCount: number;
  materialCount: number;
  release: () => void;
}

export interface LoadProgressEvent {
  assetId: string;
  loaded: number;
  total: number;
  ratio: number;
}

export function disposeObjectMaterialsAndGeometries(
  root: THREE.Object3D,
  options: { disposeGeometries?: boolean; disposeTextures?: boolean } = {},
): void {
  const { disposeGeometries = false, disposeTextures = false } = options;
  const disposedMaterials = new Set<THREE.Material>();
  const disposedGeometries = new Set<THREE.BufferGeometry>();
  const disposedTextures = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;

    if (disposeGeometries && mesh.geometry && !disposedGeometries.has(mesh.geometry)) {
      disposedGeometries.add(mesh.geometry);
      mesh.geometry.dispose();
    }

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (!mat || disposedMaterials.has(mat)) continue;
      disposedMaterials.add(mat);

      if (disposeTextures) {
        for (const value of Object.values(mat)) {
          if (value && (value as THREE.Texture).isTexture) {
            const tex = value as THREE.Texture;
            if (!disposedTextures.has(tex)) {
              disposedTextures.add(tex);
              tex.dispose();
            }
          }
        }
      }
      mat.dispose();
    }
  });
}

function inspectSceneStats(scene: THREE.Object3D): {
  discoveredMorphs: string[];
  triangleCount: number;
  meshCount: number;
  materialCount: number;
} {
  const morphSet = new Set<string>();
  const materialSet = new Set<THREE.Material>();
  let triangleCount = 0;
  let meshCount = 0;

  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    meshCount++;

    const geom = mesh.geometry;
    if (geom) {
      if (geom.index) {
        triangleCount += Math.floor(geom.index.count / 3);
      } else {
        const pos = geom.getAttribute('position');
        if (pos) triangleCount += Math.floor(pos.count / 3);
      }
    }

    if (mesh.morphTargetDictionary) {
      for (const morphName of Object.keys(mesh.morphTargetDictionary)) {
        morphSet.add(morphName);
      }
    }

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (!mat) continue;
      materialSet.add(mat);

      for (const val of Object.values(mat)) {
        if (val && (val as THREE.Texture).isTexture) {
          const img = (val as THREE.Texture).image as { width?: number; height?: number } | undefined;
          if (
            img &&
            typeof img.width === 'number' &&
            typeof img.height === 'number' &&
            (img.width > SECURITY_LIMITS.maxTextureDimension ||
              img.height > SECURITY_LIMITS.maxTextureDimension)
          ) {
            throw new Error(
              `Texture dimensions ${img.width}x${img.height} exceed security limit of ${SECURITY_LIMITS.maxTextureDimension}px.`,
            );
          }
        }
      }
    }
  });

  if (triangleCount > SECURITY_LIMITS.maxTriangles) {
    throw new Error(
      `Asset triangle count (${triangleCount}) exceeds security limit (${SECURITY_LIMITS.maxTriangles}).`,
    );
  }

  return {
    discoveredMorphs: Array.from(morphSet),
    triangleCount,
    meshCount,
    materialCount: materialSet.size,
  };
}

export class AssetLoader {
  private readonly cache = new Map<string, LoadedAssetTemplate>();
  private readonly inFlight = new Map<string, Promise<LoadedAssetTemplate>>();
  private readonly fetchImpl: typeof fetch;
  private readonly loader: GLTFLoader;

  constructor(options?: { fetchImpl?: typeof fetch; configureLoader?: (loader: GLTFLoader) => void }) {
    this.fetchImpl = options?.fetchImpl ?? fetch.bind(globalThis);
    this.loader = new GLTFLoader();
    options?.configureLoader?.(this.loader);
  }

  private getCacheKey(metadata: AssetMetadata): string {
    return `${metadata.id}@${metadata.version}:${metadata.modelUrl}`;
  }

  async acquire(
    metadata: AssetMetadata,
    options?: {
      signal?: AbortSignal;
      onProgress?: (event: LoadProgressEvent) => void;
    },
  ): Promise<AcquiredAssetInstance> {
    if (options?.signal?.aborted) {
      throw new DOMException('Asset load aborted', 'AbortError');
    }
    if(metadata.shared && (metadata.shared.payload.kind!=='mesh'||metadata.shared.payload.source!=='glb')){
      throw Error('Component requires the native creator adapter: '+metadata.id);
    }
    if (metadata.status !== 'available') {
      throw new Error(
        `Asset "${metadata.id}" (v${metadata.version}) is not available (status: ${metadata.status}).`,
      );
    }
    if (!isSafeAssetUrl(metadata.modelUrl)) {
      throw new Error(`Unsafe asset URL rejected: ${metadata.modelUrl}`);
    }

    const key = this.getCacheKey(metadata);
    let template = this.cache.get(key);

    if (!template) {
      let pending = this.inFlight.get(key);
      if (!pending) {
        pending = this.loadTemplate(key, metadata, options?.onProgress).finally(() => {
          this.inFlight.delete(key);
        });
        this.inFlight.set(key, pending);
      }
      template = await pending;
      if (options?.signal?.aborted) {
        throw new DOMException('Asset load aborted', 'AbortError');
      }
    }

    template.refCount++;

    // Skeleton-aware clone + per-instance material & boneInverses clone so runtime mutations stay isolated
    const clonedScene = SkeletonUtils.clone(template.gltf.scene);
    const materialCloneMap = new Map<THREE.Material, THREE.Material>();
    const skeletonCloneMap = new Map<THREE.Skeleton, THREE.Skeleton>();
    clonedScene.traverse((obj) => {
      const sk = obj as THREE.SkinnedMesh;
      if (sk.isSkinnedMesh && sk.skeleton) {
        let isoSkel = skeletonCloneMap.get(sk.skeleton);
        if (!isoSkel) {
          isoSkel = new THREE.Skeleton(
            sk.skeleton.bones,
            sk.skeleton.boneInverses.map((m) => m.clone()),
          );
          skeletonCloneMap.set(sk.skeleton, isoSkel);
        }
        sk.skeleton = isoSkel;
      }
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map((m) => {
          let cloned = materialCloneMap.get(m);
          if (!cloned) {
            cloned = m.clone();
            materialCloneMap.set(m, cloned);
          }
          return cloned;
        });
      } else if (mesh.material) {
        let cloned = materialCloneMap.get(mesh.material);
        if (!cloned) {
          cloned = mesh.material.clone();
          materialCloneMap.set(mesh.material, cloned);
        }
        mesh.material = cloned;
      }
    });

    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      disposeObjectMaterialsAndGeometries(clonedScene, {
        disposeGeometries: false, // Shared with template!
        disposeTextures: false, // Shared with template!
      });
      const cached = this.cache.get(key);
      if (cached && cached.refCount > 0) {
        cached.refCount--;
      }
    };

    return {
      key,
      metadata,
      scene: clonedScene,
      animations: template.gltf.animations.map((clip) => clip.clone()),
      discoveredMorphs: [...template.discoveredMorphs],
      triangleCount: template.triangleCount,
      meshCount: template.meshCount,
      materialCount: template.materialCount,
      release,
    };
  }

  private async loadTemplate(
    key: string,
    metadata: AssetMetadata,
    onProgress?: (event: LoadProgressEvent) => void,
  ): Promise<LoadedAssetTemplate> {
    const response = await this.fetchImpl(metadata.modelUrl);
    if (!response.ok) {
      throw new Error(
        `Missing or unreadable asset file "${metadata.modelUrl}" (HTTP ${response.status}).`,
      );
    }

    const buffer = await response.arrayBuffer();
    if (buffer.byteLength === 0) {
      throw new Error(`Asset file "${metadata.modelUrl}" is empty.`);
    }
    if (buffer.byteLength > SECURITY_LIMITS.maxGlbBytes) {
      throw new Error(
        `Asset "${metadata.id}" exceeds max file size (${SECURITY_LIMITS.maxGlbBytes} bytes).`,
      );
    }

    onProgress?.({
      assetId: metadata.id,
      loaded: buffer.byteLength,
      total: buffer.byteLength,
      ratio: 1,
    });

    const isGlb = metadata.modelUrl.toLowerCase().endsWith('.glb');
    if (isGlb) {
      if (buffer.byteLength < 12) {
        throw new Error(`Invalid GLB header in "${metadata.modelUrl}".`);
      }
      const view = new DataView(buffer);
      if (view.getUint32(0, true) !== GLB_MAGIC) {
        throw new Error(`File "${metadata.modelUrl}" is not a valid binary GLB asset.`);
      }
    }

    const gltf = await new Promise<GLTF>((resolve, reject) => {
      this.loader.parse(
        buffer,
        metadata.modelUrl.substring(0, metadata.modelUrl.lastIndexOf('/') + 1),
        (parsed) => resolve(parsed),
        (err) => reject(err instanceof Error ? err : new Error(String(err))),
      );
    });

    const stats = inspectSceneStats(gltf.scene);

    const entry: LoadedAssetTemplate = {
      key,
      metadata,
      gltf,
      discoveredMorphs: stats.discoveredMorphs,
      triangleCount: stats.triangleCount,
      meshCount: stats.meshCount,
      materialCount: stats.materialCount,
      byteLength: buffer.byteLength,
      refCount: 0,
    };

    this.cache.set(key, entry);
    return entry;
  }

  getCacheStats(): Array<{ key: string; refCount: number; byteLength: number }> {
    return Array.from(this.cache.values()).map((entry) => ({
      key: entry.key,
      refCount: entry.refCount,
      byteLength: entry.byteLength,
    }));
  }

  evictUnused(): number {
    let evicted = 0;
    for (const [key, entry] of this.cache.entries()) {
      if (entry.refCount === 0) {
        disposeObjectMaterialsAndGeometries(entry.gltf.scene, {
          disposeGeometries: true,
          disposeTextures: true,
        });
        this.cache.delete(key);
        evicted++;
      }
    }
    return evicted;
  }

  disposeAll(): void {
    for (const [key, entry] of this.cache.entries()) {
      disposeObjectMaterialsAndGeometries(entry.gltf.scene, {
        disposeGeometries: true,
        disposeTextures: true,
      });
      this.cache.delete(key);
    }
  }
}

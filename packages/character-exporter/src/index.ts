import { bakePortrait } from './portrait.js';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { bindPoseCorrectives, blinkWeight, restHairGeometry, type CharacterInstance } from '@character-studio/character-assembler';
import { setWireframeMode } from '@character-studio/material-system';
import {
  CharacterConfig,
  CharacterConfigSchema,
  migrateCharacterConfig,
  SECURITY_LIMITS,
} from '@character-studio/shared-types';

export interface GlbExportResult {
  buffer: ArrayBuffer;
  byteLength: number;
  filename: string;
}

export interface GlbValidationReport {
  valid: boolean;
  meshCount: number;
  skinnedMeshCount: number;
  boneCount: number;
  morphTargetNames: string[];
  morphInfluences: Record<string, number>;
  animationCount: number;
  boundingBoxSize: [number, number, number];
  errors: string[];
}

export function exportCharacterConfigJson(config: CharacterConfig): string {
  const parsed = CharacterConfigSchema.parse(config);
  return JSON.stringify(parsed, null, 2);
}

export function importCharacterConfigJson(jsonText: string): CharacterConfig {
  if (typeof jsonText !== 'string') {
    throw new Error('Configuration JSON must be a string.');
  }
  if (jsonText.length > SECURITY_LIMITS.maxJsonBytes) {
    throw new Error(
      `Configuration JSON exceeds maximum size of ${SECURITY_LIMITS.maxJsonBytes} bytes.`,
    );
  }
  if (jsonText.trim().length === 0) {
    throw new Error('Configuration JSON is empty.');
  }
  let raw: unknown;
  try {
    raw = JSON.parse(jsonText);
  } catch (err) {
    throw new Error(
      `Malformed JSON: ${err instanceof Error ? err.message : 'Unable to parse JSON.'}`,
    );
  }
  return migrateCharacterConfig(raw);
}

function safeFilename(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || 'character';
}

// Snapshot the native eyelids so a live wink cannot become the GLB rest pose.
// glTF stores one weight vector per mesh. Preserve unrelated expression weights.
function exportPose(instance: CharacterInstance) {
  let native = false;
  let dynamicHair = false;
  instance.object3D.traverseVisible(obj => {
    if (restHairGeometry((obj as THREE.Mesh).geometry)) dynamicHair = true;
    const dict = (obj as THREE.Mesh).morphTargetDictionary;
    if (dict?.blinkLeft !== undefined || dict?.blinkRight !== undefined) native = true;
  });
  const animations = [...instance.animations];
  if (!native && !dynamicHair && !instance.config?.slots?.eyes) return { root: instance.object3D, animations };
  const root = clone(instance.object3D);
  const tracks: THREE.KeyframeTrack[] = [];
  const times = Array.from({ length: 41 }, (_, i) => i / 200);
  root.traverseVisible(obj => {
    const mesh = obj as THREE.Mesh;
    const dict = mesh.morphTargetDictionary, weights = mesh.morphTargetInfluences;
    const rest = restHairGeometry(mesh.geometry);
    if (rest) {
      mesh.geometry = rest;
      if (dict && weights) for (const key of ['turnLeft','turnRight','swingLeft','swingRight']) {
        const index = dict[key];
        if (index !== undefined) weights[index] = 0;
      }
    }
    if (!dict || !weights) return;
    const lids = [dict.blinkLeft, dict.blinkRight].filter((i): i is number => i !== undefined);
    if (!lids.length) return;
    for (const i of lids) weights[i] = 0;
    const values = times.flatMap(t => weights.map((v, i) => lids.includes(i) ? blinkWeight(t / .2) : v));
    tracks.push(new THREE.NumberKeyframeTrack(mesh.uuid + '.morphTargetInfluences', times, values));
  });
  if (tracks.length && !animations.some(clip => clip.name === 'Blink')) {
    animations.push(new THREE.AnimationClip('Blink', .2, tracks));
  }
  return { root, animations };
}

export async function exportCharacterGlb(
  instance: CharacterInstance,
): Promise<GlbExportResult> {
  const exporter = new GLTFExporter();

  // Record wireframe flags and temporarily disable wireframe during export
  const previousWireframes = new Map<THREE.Material, boolean>();
  instance.object3D.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (mat && 'wireframe' in mat && !previousWireframes.has(mat)) {
        previousWireframes.set(mat, Boolean((mat as THREE.MeshStandardMaterial).wireframe));
      }
    }
  });

  setWireframeMode(instance.object3D, false);
  let disposePortrait:()=>void=()=>{};

  try {
    bindPoseCorrectives(instance.object3D)();
    const { root, animations } = exportPose(instance);
    disposePortrait=bakePortrait(root);
    root.updateMatrixWorld(true);
    const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
      exporter.parse(
        root,
        (result) => {
          if (result instanceof ArrayBuffer) {
            resolve(result);
          } else {
            reject(new Error('Expected binary ArrayBuffer from GLTFExporter.'));
          }
        },
        (error) => {
          reject(error instanceof Error ? error : new Error(String(error)));
        },
        {
          binary: true,
          onlyVisible: true,
          animations,
        },
      );
    });

    return {
      buffer,
      byteLength: buffer.byteLength,
      filename: `${safeFilename(instance.config.name)}.glb`,
    };
  } finally {
    disposePortrait();
    // Restore original material wireframe state
    for (const [mat, wasWireframe] of previousWireframes.entries()) {
      if ('wireframe' in mat) {
        (mat as THREE.MeshStandardMaterial).wireframe = wasWireframe;
      }
    }
  }
}

export async function validateExportedGlb(buffer: ArrayBuffer): Promise<GlbValidationReport> {
  const errors: string[] = [];
  if (buffer.byteLength < 12) {
    return {
      valid: false,
      meshCount: 0,
      skinnedMeshCount: 0,
      boneCount: 0,
      morphTargetNames: [],
      morphInfluences: {},
      animationCount: 0,
      boundingBoxSize: [0, 0, 0],
      errors: ['GLB buffer is smaller than 12 bytes.'],
    };
  }

  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== 0x46546c67) {
    return {
      valid: false,
      meshCount: 0,
      skinnedMeshCount: 0,
      boneCount: 0,
      morphTargetNames: [],
      morphInfluences: {},
      animationCount: 0,
      boundingBoxSize: [0, 0, 0],
      errors: ['Invalid GLB magic header.'],
    };
  }

  const loader = new GLTFLoader();
  const gltf = await new Promise<GLTF>((resolve, reject) => {
    loader.parse(
      buffer,
      '',
      (parsed) => resolve(parsed),
      (err) => reject(err instanceof Error ? err : new Error(String(err))),
    );
  });

  let meshCount = 0;
  let skinnedMeshCount = 0;
  let boneCount = 0;
  const morphSet = new Set<string>();
  const morphInfluences: Record<string, number> = {};

  gltf.scene.traverse((obj) => {
    if ((obj as THREE.Bone).isBone) boneCount++;
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    meshCount++;
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
      skinnedMeshCount++;
    }
    if (mesh.morphTargetDictionary) {
      for (const [name, index] of Object.entries(mesh.morphTargetDictionary)) {
        morphSet.add(name);
        if (mesh.morphTargetInfluences && typeof mesh.morphTargetInfluences[index] === 'number') {
          morphInfluences[name] = mesh.morphTargetInfluences[index]!;
        }
      }
    }
  });

  if (meshCount === 0) {
    errors.push('Exported GLB contains zero meshes.');
  }

  gltf.scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(gltf.scene);
  const size = new THREE.Vector3();
  box.getSize(size);

  return {
    valid: errors.length === 0,
    meshCount,
    skinnedMeshCount,
    boneCount,
    morphTargetNames: Array.from(morphSet),
    morphInfluences,
    animationCount: gltf.animations.length,
    boundingBoxSize: [size.x, size.y, size.z],
    errors,
  };
}

import * as THREE from 'three';
import { HexColorSchema } from '@character-studio/shared-types';

function isSkinMaterial(material: THREE.Material): boolean {
  const name = material.name.toLowerCase();
  return name.includes('skin') || name === 'mat_skin' || name === 'body_skin';
}

const BASE_TEXTURED_SKIN_COLOR = new THREE.Color('#FFD1B6');

function applyColorToMaterial(mat: THREE.MeshStandardMaterial, targetColor: THREE.Color): void {
  if (mat.map) {
    // Textured anime skin atlas already encodes #FFD1B6 base tone; apply relative multiplier
    mat.color.setRGB(
      Math.min(1.35, targetColor.r / Math.max(0.01, BASE_TEXTURED_SKIN_COLOR.r)),
      Math.min(1.35, targetColor.g / Math.max(0.01, BASE_TEXTURED_SKIN_COLOR.g)),
      Math.min(1.35, targetColor.b / Math.max(0.01, BASE_TEXTURED_SKIN_COLOR.b)),
    );
  } else {
    mat.color.copy(targetColor);
  }
  mat.needsUpdate = true;
}

export function applySkinTone(root: THREE.Object3D, hexColor: string): void {
  const parsed = HexColorSchema.safeParse(hexColor);
  if (!parsed.success) {
    throw new Error(`Invalid skinTone color "${hexColor}". Expected #RRGGBB.`);
  }
  const targetColor = new THREE.Color(parsed.data);

  const visited = new Set<THREE.Material>();
  let matchedAnySkin = false;

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (!mat || visited.has(mat)) continue;
      if (isSkinMaterial(mat) && 'color' in mat && (mat as THREE.MeshStandardMaterial).color) {
        visited.add(mat);
        applyColorToMaterial(mat as THREE.MeshStandardMaterial, targetColor);
        matchedAnySkin = true;
      }
    }
  });

  // Fallback for external assets whose single body material is not explicitly named *skin*
  if (!matchedAnySkin) {
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (!mat || visited.has(mat)) continue;
        const name = mat.name.toLowerCase();
        if (name.includes('garment') || name.includes('outfit') || name.includes('cloth') || name.includes('hair')) {
          continue;
        }
        if ('color' in mat && (mat as THREE.MeshStandardMaterial).color) {
          visited.add(mat);
          applyColorToMaterial(mat as THREE.MeshStandardMaterial, targetColor);
        }
      }
    });
  }
}

export function setWireframeMode(root: THREE.Object3D, enabled: boolean): void {
  const visited = new Set<THREE.Material>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (!mat || visited.has(mat)) continue;
      visited.add(mat);
      if ('wireframe' in mat) {
        (mat as THREE.MeshStandardMaterial).wireframe = enabled;
      }
    }
  });
}

export function setMaterialProperty(
  root: THREE.Object3D,
  property: string,
  value: unknown,
): void {
  const visited = new Set<THREE.Material>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (!mat || visited.has(mat)) continue;
      visited.add(mat);
      const std = mat as THREE.MeshStandardMaterial;
      if (property === 'color' && typeof value === 'string') {
        std.color?.set(value);
      } else if (property === 'roughness' && typeof value === 'number') {
        std.roughness = Math.min(1, Math.max(0, value));
      } else if (property === 'metalness' && typeof value === 'number') {
        std.metalness = Math.min(1, Math.max(0, value));
      }
    }
  });
}

export function estimateTextureMemoryBytes(root: THREE.Object3D): number {
  const seen = new Set<THREE.Texture>();
  let totalBytes = 0;

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (!mat) continue;
      for (const value of Object.values(mat)) {
        if (value && (value as THREE.Texture).isTexture) {
          const tex = value as THREE.Texture;
          if (seen.has(tex)) continue;
          seen.add(tex);
          const img = tex.image as { width?: number; height?: number } | undefined;
          if (img && typeof img.width === 'number' && typeof img.height === 'number') {
            // RGBA8 + ~33% mipmap chain estimate
            totalBytes += Math.round(img.width * img.height * 4 * 1.33);
          }
        }
      }
    }
  });

  return totalBytes;
}

export { ramps } from './anime.js';
export { illustrate } from './modeled.js';
export { illustrateWithoutBakedInk, mountStudioEffects } from './studio-effects.js';

export * from './detail.js';
export * from './portrait.js';
export { DIFFUSION_CURVATURE, DIFFUSION_SIZE, diffusionProfile, diffusionTexture, EYE_SPAN } from './humanoit.js';

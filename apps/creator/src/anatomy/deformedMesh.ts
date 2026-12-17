import * as THREE from 'three';
import type { MeshCategory } from './types';

export interface DeformedMeshData {
  mesh: THREE.Mesh;
  name: string;
  category: MeshCategory;
  positions: Float32Array; // World-space deformed vertex positions
  normals: Float32Array;   // World-space deformed vertex normals
  indices: Uint32Array;    // Triangle indices (0..vertexCount-1)
  vertexCount: number;
  triangleCount: number;
  hasSkinning: boolean;
  bounds: THREE.Box3;
}

const matTmp = new THREE.Matrix4();
const skinMat = new THREE.Matrix4();
const normMat = new THREE.Matrix3();
const vTmp = new THREE.Vector3();
const nTmp = new THREE.Vector3();
const dTmp = new THREE.Vector3();
const accPos = new THREE.Vector3();
const accNorm = new THREE.Vector3();

/**
 * Classifies a mesh in Morphora's character scene graph into a canonical inspection category.
 * Uses mesh name, material name, and ancestor names — never hardcodes geometry.
 */
export function categorizeMesh(mesh: THREE.Mesh): MeshCategory {
  const nativeId = mesh.userData.nativeId;
  if (typeof nativeId === 'string' && nativeId.startsWith('cast_')) {
    if (nativeId.endsWith('_body')) return 'body';
    if (nativeId.endsWith('_protector') || nativeId.endsWith('_mask')) return 'accessories';
  }
  const matNames = (Array.isArray(mesh.material) ? mesh.material : [mesh.material])
    .map((m) => m?.name?.toLowerCase() ?? '')
    .join(' ');
  const key = `${mesh.name} ${matNames}`.toLowerCase();

  if (/\b(eye|iris|cornea|sclera|pupil)\b/.test(key) && !key.includes('body_skin')) return 'eyes';
  if (key.includes('hair') || key.includes('twin') || key.includes('bangs') || key.includes('bob')) return 'hair';
  if (key.includes('hoodie') || key.includes('fleece') || key.includes('pullover')) return 'hoodie';
  if (key.includes('jacket') || key.includes('gakuran') || key.includes('coat') || key.includes('blazer')) return 'jacket';
  if (key.includes('trouser') || key.includes('pant') || key.includes('twill') || key.includes('jean')) return 'trousers';
  if (key.includes('short')) return 'shorts';
  if (key.includes('tee') || key.includes('shirt') || key.includes('vest') || key.includes('academy')) return 'shirt';
  if (key.includes('shoe') || key.includes('boot') || key.includes('sneaker') || key.includes('footwear')) return 'footwear';
  if (key.includes('accessory') || key.includes('glasses') || key.includes('bag') || key.includes('hat') || key.includes('earring')) return 'accessories';
  if (key.includes('body') || key.includes('skin')) return 'body';
  return 'other';
}

export function isClothingCategory(category: MeshCategory): boolean {
  return (
    category === 'shirt' ||
    category === 'hoodie' ||
    category === 'jacket' ||
    category === 'trousers' ||
    category === 'shorts' ||
    category === 'footwear'
  );
}

export function collectCharacterMeshes(root: THREE.Object3D): THREE.Mesh[] {
  const meshes: THREE.Mesh[] = [];
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.userData.__anatomyDebug) return;
    meshes.push(mesh);
  });
  return meshes;
}

export function findPrimaryBodyMesh(root: THREE.Object3D): THREE.Mesh | null {
  const meshes = collectCharacterMeshes(root);
  const skinnedBody = meshes.find((m) => (m as THREE.SkinnedMesh).isSkinnedMesh && categorizeMesh(m) === 'body');
  if (skinnedBody) return skinnedBody;
  return meshes.find((m) => categorizeMesh(m) === 'body') ?? meshes[0] ?? null;
}

/**
 * Ensures we always return a dense Uint32Array triangle index list for a BufferGeometry.
 */
export function getTriangleIndices(geometry: THREE.BufferGeometry): Uint32Array {
  const posAttr = geometry.getAttribute('position');
  const index = geometry.getIndex();
  if (index) {
    const out = new Uint32Array(index.count);
    for (let i = 0; i < index.count; i++) {
      out[i] = index.getX(i);
    }
    return out;
  }
  const count = posAttr ? posAttr.count : 0;
  const out = new Uint32Array(count);
  for (let i = 0; i < count; i++) out[i] = i;
  return out;
}

/**
 * Evaluates exact CPU-side deformed vertex positions and normals matching Three.js's vertex shader:
 *   base + sum(morphDelta * influence) -> linear blend skinning -> mesh.matrixWorld
 * Pass `ignoreMorphs: true` or `morphOverride` for morph-displacement comparisons.
 */
export function evaluateDeformedMesh(
  mesh: THREE.Mesh,
  options?: {
    ignoreMorphs?: boolean;
    morphOverride?: Record<string, number> | null;
    ignoreSkinning?: boolean;
  },
): DeformedMeshData {
  mesh.updateWorldMatrix(true, false);
  const geo = mesh.geometry;
  const posAttr = geo.getAttribute('position');
  const normAttr = geo.getAttribute('normal');
  const vertexCount = posAttr.count;
  const indices = getTriangleIndices(geo);

  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);

  const morphPosAttrs = geo.morphAttributes.position as THREE.BufferAttribute[] | undefined;
  const morphNormAttrs = geo.morphAttributes.normal as THREE.BufferAttribute[] | undefined;
  const influences = mesh.morphTargetInfluences;
  const dict = mesh.morphTargetDictionary;
  const relative = Boolean(geo.morphTargetsRelative);

  // Build active morph weights array
  const activeMorphs: Array<{ idx: number; w: number }> = [];
  if (!options?.ignoreMorphs && morphPosAttrs && morphPosAttrs.length > 0) {
    const nameByIdx = new Map<number, string>();
    if (dict) {
      for (const [k, v] of Object.entries(dict)) nameByIdx.set(v, k);
    }
    for (let i = 0; i < morphPosAttrs.length; i++) {
      let w = influences?.[i] ?? 0;
      if (options?.morphOverride) {
        const name = nameByIdx.get(i);
        if (name !== undefined && name in options.morphOverride) {
          w = options.morphOverride[name] ?? 0;
        }
      }
      if (Math.abs(w) > 1e-6) activeMorphs.push({ idx: i, w });
    }
  }

  const skinned = mesh as THREE.SkinnedMesh;
  const useSkin =
    !options?.ignoreSkinning &&
    Boolean(skinned.isSkinnedMesh && skinned.skeleton && geo.getAttribute('skinIndex') && geo.getAttribute('skinWeight'));

  let boneTransforms: Float32Array | null = null;
  let skinIndexAttr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | null = null;
  let skinWeightAttr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | null = null;

  if (useSkin) {
    const skel = skinned.skeleton;
    boneTransforms = new Float32Array(skel.bones.length * 16);
    for (let b = 0; b < skel.bones.length; b++) {
      const bone = skel.bones[b]!;
      const inv = skel.boneInverses[b];
      if (!inv) continue;
      bone.updateWorldMatrix(true, false);
      matTmp.multiplyMatrices(bone.matrixWorld, inv);
      // Match Three.js SkinnedMesh transform: meshWorld * (bindMatrixInverse * boneWorld * boneInverse * bindMatrix)
      // Since boneWorld already includes mesh ancestors in our scene hierarchy, we compute:
      // worldPos = (bone.matrixWorld * boneInverse * bindMatrix) * localPos (for attached bindMode)
      if (skinned.bindMode === 'detached') {
        matTmp.premultiply(skinned.matrixWorld);
        matTmp.multiply(skinned.bindMatrix);
      } else {
        matTmp.multiply(skinned.bindMatrix);
      }
      matTmp.toArray(boneTransforms, b * 16);
    }
    skinIndexAttr = geo.getAttribute('skinIndex');
    skinWeightAttr = geo.getAttribute('skinWeight');
  }

  const worldMatrix = mesh.matrixWorld;
  normMat.getNormalMatrix(worldMatrix);
  const bounds = new THREE.Box3();

  for (let i = 0; i < vertexCount; i++) {
    let x = posAttr.getX(i);
    let y = posAttr.getY(i);
    let z = posAttr.getZ(i);
    let nx = normAttr ? normAttr.getX(i) : 0;
    let ny = normAttr ? normAttr.getY(i) : 1;
    let nz = normAttr ? normAttr.getZ(i) : 0;

    // 1. Apply morph targets
    if (activeMorphs.length > 0 && morphPosAttrs) {
      if (!relative) {
        let sumW = 0;
        for (const m of activeMorphs) sumW += m.w;
        const baseScale = 1 - sumW;
        x *= baseScale; y *= baseScale; z *= baseScale;
        if (normAttr && morphNormAttrs) {
          nx *= baseScale; ny *= baseScale; nz *= baseScale;
        }
      }
      for (const m of activeMorphs) {
        const mp = morphPosAttrs[m.idx];
        if (mp) {
          x += mp.getX(i) * m.w;
          y += mp.getY(i) * m.w;
          z += mp.getZ(i) * m.w;
        }
        const mn = morphNormAttrs?.[m.idx];
        if (mn) {
          nx += mn.getX(i) * m.w;
          ny += mn.getY(i) * m.w;
          nz += mn.getZ(i) * m.w;
        }
      }
    }

    if (useSkin && boneTransforms && skinIndexAttr && skinWeightAttr) {
      const w0 = skinWeightAttr.getX(i);
      const w1 = skinWeightAttr.getY(i);
      const w2 = skinWeightAttr.getZ(i);
      const w3 = skinWeightAttr.getW(i);
      const wSum = w0 + w1 + w2 + w3;
      const bi0 = Math.round(skinIndexAttr.getX(i));
      const bi1 = Math.round(skinIndexAttr.getY(i));
      const bi2 = Math.round(skinIndexAttr.getZ(i));
      const bi3 = Math.round(skinIndexAttr.getW(i));

      if (wSum > 1e-6) {
        accPos.set(0, 0, 0);
        accNorm.set(0, 0, 0);
        vTmp.set(x, y, z);
        nTmp.set(nx, ny, nz);

        const entries: Array<[number, number]> = [
          [bi0, w0],
          [bi1, w1],
          [bi2, w2],
          [bi3, w3],
        ];
        for (const [bi, w] of entries) {
          if (w === 0 || bi < 0 || bi * 16 + 15 >= boneTransforms.length) continue;
          skinMat.fromArray(boneTransforms, bi * 16);
          dTmp.copy(vTmp).applyMatrix4(skinMat);
          accPos.addScaledVector(dTmp, w);

          const e = skinMat.elements;
          const tnx = e[0]! * nTmp.x + e[4]! * nTmp.y + e[8]! * nTmp.z;
          const tny = e[1]! * nTmp.x + e[5]! * nTmp.y + e[9]! * nTmp.z;
          const tnz = e[2]! * nTmp.x + e[6]! * nTmp.y + e[10]! * nTmp.z;
          accNorm.x += tnx * w;
          accNorm.y += tny * w;
          accNorm.z += tnz * w;
        }
        vTmp.copy(accPos);
        nTmp.copy(accNorm);
      } else {
        vTmp.set(x, y, z).applyMatrix4(worldMatrix);
        nTmp.set(nx, ny, nz).applyMatrix3(normMat);
      }
    } else {
      vTmp.set(x, y, z).applyMatrix4(worldMatrix);
      nTmp.set(nx, ny, nz).applyMatrix3(normMat);
    }

    const nLen = nTmp.length();
    if (nLen > 1e-8) nTmp.divideScalar(nLen);
    else nTmp.set(0, 1, 0);

    const o = i * 3;
    positions[o] = vTmp.x;
    positions[o + 1] = vTmp.y;
    positions[o + 2] = vTmp.z;
    normals[o] = nTmp.x;
    normals[o + 1] = nTmp.y;
    normals[o + 2] = nTmp.z;
    bounds.expandByPoint(vTmp);
  }

  return {
    mesh,
    name: mesh.name || mesh.uuid.slice(0, 8),
    category: categorizeMesh(mesh),
    positions,
    normals,
    indices,
    vertexCount,
    triangleCount: Math.floor(indices.length / 3),
    hasSkinning: useSkin,
    bounds,
  };
}

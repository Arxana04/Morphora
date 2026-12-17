import * as THREE from 'three';
import { categorizeMesh, collectCharacterMeshes, getTriangleIndices, isClothingCategory } from './deformedMesh';
import type {
  MeshCategory,
  NormalDisplayMode,
  VisualizationMode,
  WireframeStyle,
} from './types';
import type { XRayOpacityMap } from './useAnatomyStore';

interface OriginalMeshState {
  material: THREE.Material | THREE.Material[];
  visible: boolean;
  castShadow: boolean;
  receiveShadow: boolean;
  renderOrder: number;
}

interface DebugMeshEntry {
  sourceMesh: THREE.Mesh;
  overlayMesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  kind: string;
}

const BARY_WIRE_VERT = `
#include <common>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <clipping_planes_pars_vertex>
attribute vec3 aBary;
varying vec3 vBary;
varying vec3 vViewNormal;
void main() {
  vBary = aBary;
  #include <morphinstance_vertex>
  #include <beginnormal_vertex>
  #include <morphnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <morphtarget_vertex>
  #include <skinning_vertex>
  #include <project_vertex>
  #include <clipping_planes_vertex>
  vViewNormal = normalize(normalMatrix * objectNormal);
}
`;

const BARY_WIRE_FRAG = `
#include <clipping_planes_pars_fragment>
uniform vec3 uLineColor;
uniform vec3 uFillColor;
uniform float uThickness;
uniform float uOpacity;
uniform float uWireOnly;
varying vec3 vBary;
varying vec3 vViewNormal;
void main() {
  #include <clipping_planes_fragment>
  vec3 d = fwidth(vBary);
  vec3 a3 = smoothstep(vec3(0.0), d * uThickness, vBary);
  float edge = 1.0 - min(min(a3.x, a3.y), a3.z);
  if (uWireOnly > 0.5) {
    if (edge < 0.04) discard;
    float backFade = gl_FrontFacing ? 1.0 : 0.35;
    gl_FragColor = vec4(uLineColor, edge * uOpacity * backFade);
  } else {
    float ndl = 0.35 + 0.65 * abs(normalize(vViewNormal).z);
    vec3 solid = uFillColor * ndl;
    vec3 col = mix(solid, uLineColor, edge * uOpacity);
    gl_FragColor = vec4(col, 1.0);
  }
}
`;

const VERTEX_HEATMAP_VERT = `
#include <common>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <clipping_planes_pars_vertex>
attribute vec3 aDebugColor;
varying vec3 vColor;
varying vec3 vViewNormal;
varying vec3 vViewDir;
void main() {
  vColor = aDebugColor;
  #include <morphinstance_vertex>
  #include <beginnormal_vertex>
  #include <morphnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <morphtarget_vertex>
  #include <skinning_vertex>
  #include <project_vertex>
  #include <clipping_planes_vertex>
  vViewNormal = normalize(normalMatrix * objectNormal);
  vViewDir = normalize(-mvPosition.xyz);
}
`;

const VERTEX_HEATMAP_FRAG = `
#include <clipping_planes_pars_fragment>
uniform float uShadedMix;
uniform float uOpacity;
varying vec3 vColor;
varying vec3 vViewNormal;
varying vec3 vViewDir;
void main() {
  #include <clipping_planes_fragment>
  vec3 n = normalize(vViewNormal);
  if (!gl_FrontFacing) n = -n;
  float ndl = 0.48 + 0.52 * max(0.0, dot(n, normalize(vec3(0.35, 0.55, 0.85))));
  vec3 col = mix(vColor, vColor * ndl, uShadedMix);
  gl_FragColor = vec4(col, uOpacity);
}
`;

const FACING_VERT = `
#include <common>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <clipping_planes_pars_vertex>
varying vec3 vViewNormal;
void main() {
  #include <morphinstance_vertex>
  #include <beginnormal_vertex>
  #include <morphnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <morphtarget_vertex>
  #include <skinning_vertex>
  #include <project_vertex>
  #include <clipping_planes_vertex>
  vViewNormal = normalize(normalMatrix * objectNormal);
}
`;

const FACING_FRAG = `
#include <clipping_planes_pars_fragment>
varying vec3 vViewNormal;
void main() {
  #include <clipping_planes_fragment>
  float shade = 0.45 + 0.55 * abs(normalize(vViewNormal).z);
  vec3 col = gl_FrontFacing ? vec3(0.18, 0.52, 0.96) * shade : vec3(0.96, 0.22, 0.22) * shade;
  gl_FragColor = vec4(col, 1.0);
}
`;

/**
 * Builds a non-indexed BufferGeometry preserving position, normal, skinIndex, skinWeight,
 * AND every morphAttribute so barycentric wireframe follows morph + skeletal deformation identically.
 */
function buildBarycentricGeometry(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const indices = getTriangleIndices(src);
  const dst = new THREE.BufferGeometry();
  const outCount = indices.length;

  const copyAttr = (
    attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
    isInteger = false,
  ): THREE.BufferAttribute => {
    const itemSize = attr.itemSize;
    const arr = isInteger ? new Uint16Array(outCount * itemSize) : new Float32Array(outCount * itemSize);
    for (let i = 0; i < outCount; i++) {
      const vi = indices[i]!;
      for (let k = 0; k < itemSize; k++) {
        arr[i * itemSize + k] =
          k === 0 ? attr.getX(vi) : k === 1 ? attr.getY(vi) : k === 2 ? attr.getZ(vi) : attr.getW(vi);
      }
    }
    return new THREE.BufferAttribute(arr, itemSize);
  };

  for (const attrName of ['position', 'normal', 'skinIndex', 'skinWeight']) {
    const attr = src.getAttribute(attrName);
    if (attr) dst.setAttribute(attrName, copyAttr(attr, attrName === 'skinIndex'));
  }

  // Copy morph targets so wireframe follows morph deformation live
  const morphKeys = ['position', 'normal', 'color'] as const;
  for (const mk of morphKeys) {
    const list = src.morphAttributes[mk];
    if (!list) continue;
    dst.morphAttributes[mk] = list.map((mAttr) => copyAttr(mAttr));
  }
  dst.morphTargetsRelative = src.morphTargetsRelative;

  const bary = new Float32Array(outCount * 3);
  for (let i = 0; i < outCount; i += 3) {
    bary[i * 3] = 1;
    bary[(i + 1) * 3 + 1] = 1;
    bary[(i + 2) * 3 + 2] = 1;
  }
  dst.setAttribute('aBary', new THREE.BufferAttribute(bary, 3));
  return dst;
}

/**
 * Clones a BufferGeometry with an extra `aDebugColor` attribute without mutating the source geometry.
 */
function buildDebugColorGeometry(src: THREE.BufferGeometry, colors: Float32Array): THREE.BufferGeometry {
  const dst = src.clone();
  dst.setAttribute('aDebugColor', new THREE.BufferAttribute(colors, 3));
  return dst;
}

/**
 * Approximates vertex ambient occlusion from concavity of neighboring triangles on CPU.
 */
function computeSimpleVertexAO(geo: THREE.BufferGeometry): Float32Array {
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const count = pos.count;
  const ao = new Float32Array(count * 3);
  if (!norm) {
    ao.fill(0.78);
    return ao;
  }

  const indices = getTriangleIndices(geo);
  const accum = new Float32Array(count);
  const deg = new Float32Array(count);

  const pA = new THREE.Vector3(), pB = new THREE.Vector3();
  const nA = new THREE.Vector3(), d = new THREE.Vector3();

  for (let t = 0; t < indices.length; t += 3) {
    const i0 = indices[t]!, i1 = indices[t + 1]!, i2 = indices[t + 2]!;
    const pairs: Array<[number, number]> = [[i0, i1], [i1, i2], [i2, i0]];
    for (const [u, v] of pairs) {
      pA.fromBufferAttribute(pos, u);
      pB.fromBufferAttribute(pos, v);
      d.subVectors(pB, pA);
      const len = d.length();
      if (len < 1e-6) continue;
      d.divideScalar(len);
      nA.fromBufferAttribute(norm, u);
      const dot = nA.dot(d);
      if (dot > 0) accum[u] = (accum[u] ?? 0) + dot;
      deg[u] = (deg[u] ?? 0) + 1;

      nA.fromBufferAttribute(norm, v);
      const dotV = nA.dot(d.negate());
      if (dotV > 0) accum[v] = (accum[v] ?? 0) + dotV;
      deg[v] = (deg[v] ?? 0) + 1;
    }
  }

  for (let i = 0; i < count; i++) {
    const avgConcavity = (deg[i] ?? 0) > 0 ? (accum[i] ?? 0) / deg[i]! : 0;
    const shade = THREE.MathUtils.clamp(0.78 - avgConcavity * 0.48, 0.34, 0.80);
    ao[i * 3] = shade;
    ao[i * 3 + 1] = shade;
    ao[i * 3 + 2] = shade;
  }
  return ao;
}

function createDeformedSiblingMesh(source: THREE.Mesh, geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
  let overlay: THREE.Mesh;
  const srcSkinned = source as THREE.SkinnedMesh;
  if (srcSkinned.isSkinnedMesh && srcSkinned.skeleton) {
    const sk = new THREE.SkinnedMesh(geometry, material);
    sk.bind(srcSkinned.skeleton, srcSkinned.bindMatrix);
    sk.bindMode = srcSkinned.bindMode;
    overlay = sk;
  } else {
    overlay = new THREE.Mesh(geometry, material);
  }
  overlay.name = `__AnatomyOverlay_${source.name}`;
  overlay.userData.__anatomyDebug = true;
  overlay.morphTargetInfluences = source.morphTargetInfluences;
  overlay.morphTargetDictionary = source.morphTargetDictionary;
  overlay.castShadow = false;
  overlay.receiveShadow = false;
  overlay.frustumCulled = false;
  overlay.matrixAutoUpdate = false;
  return overlay;
}

/**
 * Manages non-destructive temporary material swaps, wireframe/heatmap overlays,
 * clipping planes, and visibility overrides inside Morphora's Developer Anatomy View.
 * Never mutates original materials or original BufferGeometries.
 */
export class DebugMaterialManager {
  private originals = new Map<THREE.Mesh, OriginalMeshState>();
  private tempMaterials = new Set<THREE.Material>();
  private debugGroup: THREE.Group;
  private overlays = new Map<THREE.Mesh, DebugMeshEntry>();
  private baryCache = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
  private aoCache = new WeakMap<THREE.BufferGeometry, Float32Array>();
  private clipPlanes: THREE.Plane[] = [];
  private origLocalClipping = false;
  private renderer: THREE.WebGLRenderer;
  private characterRoot: THREE.Object3D;

  constructor(renderer: THREE.WebGLRenderer, characterRoot: THREE.Object3D, parentGroup: THREE.Group) {
    this.renderer = renderer;
    this.characterRoot = characterRoot;
    this.origLocalClipping = renderer.localClippingEnabled;
    this.debugGroup = new THREE.Group();
    this.debugGroup.name = '__AnatomyDebugMaterialsGroup';
    this.debugGroup.userData.__anatomyDebug = true;
    parentGroup.add(this.debugGroup);
    this.snapshotOriginals();
  }

  private snapshotOriginals(): void {
    const meshes = collectCharacterMeshes(this.characterRoot);
    for (const mesh of meshes) {
      if (!this.originals.has(mesh)) {
        this.originals.set(mesh, {
          material: mesh.material,
          visible: mesh.visible,
          castShadow: mesh.castShadow,
          receiveShadow: mesh.receiveShadow,
          renderOrder: mesh.renderOrder,
        });
      }
    }
  }

  setCharacterRoot(characterRoot: THREE.Object3D): void {
    this.restoreMaterials();
    this.clearOverlays();
    this.originals.clear();
    this.characterRoot = characterRoot;
    this.snapshotOriginals();
  }

  setClippingPlanes(planes: THREE.Plane[]): void {
    this.clipPlanes = planes;
    this.renderer.localClippingEnabled = planes.length > 0 || this.origLocalClipping;
    for (const mat of this.tempMaterials) {
      mat.clippingPlanes = planes;
      mat.needsUpdate = true;
    }
    // If no temp materials exist (original mode + clipping), apply to cloned copies
  }

  private clearTempMaterials(): void {
    for (const mat of this.tempMaterials) {
      mat.dispose();
    }
    this.tempMaterials.clear();
  }

  private clearOverlays(): void {
    for (const entry of this.overlays.values()) {
      this.debugGroup.remove(entry.overlayMesh);
      entry.material.dispose();
      // Do not dispose cached barycentric geometry here; disposed in dispose()
      if (entry.kind !== 'wireframe') {
        entry.geometry.dispose();
      }
    }
    this.overlays.clear();
  }

  restoreMaterials(): void {
    for (const [mesh, state] of this.originals.entries()) {
      mesh.material = state.material;
      mesh.visible = state.visible;
      mesh.castShadow = state.castShadow;
      mesh.receiveShadow = state.receiveShadow;
      mesh.renderOrder = state.renderOrder;
    }
    this.clearTempMaterials();
    this.clearOverlays();
  }

  applyMode(params: {
    mode: VisualizationMode;
    hiddenMeshes: Record<string, boolean>;
    categoryVisibility: Record<MeshCategory, boolean>;
    clayAOEnabled: boolean;
    wireframeStyle: WireframeStyle;
    wireframeThickness: number;
    wireframeOpacity: number;
    wireframeFrontOnly: boolean;
    wireframeShowHiddenEdges: boolean;
    xrayOpacity: XRayOpacityMap;
    normalDisplayMode: NormalDisplayMode;
    heatmapColors?: Map<THREE.Mesh, Float32Array>;
    heatmapShaded?: boolean;
    selectedMeshName?: string | null;
    clipPlanes: THREE.Plane[];
  }): void {
    this.snapshotOriginals();
    this.restoreMaterials();
    this.clipPlanes = params.clipPlanes;
    this.renderer.localClippingEnabled = params.clipPlanes.length > 0 || this.origLocalClipping;

    const meshes = collectCharacterMeshes(this.characterRoot);
    const { mode } = params;

    for (const mesh of meshes) {
      const cat = categorizeMesh(mesh);
      const userVisible = !params.hiddenMeshes[mesh.name] && params.categoryVisibility[cat] !== false;
      const orig = this.originals.get(mesh);
      if (!orig) continue;

      if (!userVisible || !orig.visible) {
        mesh.visible = false;
        continue;
      }

      // If original mode and clipping planes are active, clone material non-destructively so clip works without mutating original
      if (mode === 'original') {
        if (params.clipPlanes.length > 0) {
          const origMats = Array.isArray(orig.material) ? orig.material : [orig.material];
          const clones = origMats.map((m) => {
            const c = m.clone();
            c.clippingPlanes = params.clipPlanes;
            c.side = THREE.DoubleSide;
            this.tempMaterials.add(c);
            return c;
          });
          mesh.material = Array.isArray(orig.material) ? clones : clones[0]!;
        }
        continue;
      }

      if (mode === 'clay') {
        if (params.clayAOEnabled) {
          let ao = this.aoCache.get(mesh.geometry);
          if (!ao) {
            ao = computeSimpleVertexAO(mesh.geometry);
            this.aoCache.set(mesh.geometry, ao);
          }
          const geo = buildDebugColorGeometry(mesh.geometry, ao);
          const mat = new THREE.MeshStandardMaterial({
            color: '#f2f2f4',
            roughness: 0.94,
            metalness: 0.0,
            envMapIntensity: 0,
            side: params.clipPlanes.length > 0 ? THREE.DoubleSide : THREE.FrontSide,
            clippingPlanes: params.clipPlanes,
          });
          mat.onBeforeCompile = (shader) => {
            shader.vertexShader = 'attribute vec3 aDebugColor; varying vec3 vClayAO;\n' +
              shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvClayAO = aDebugColor;');
            shader.fragmentShader = 'varying vec3 vClayAO;\n' +
              shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vClayAO;');
          };
          mat.customProgramCacheKey = () => 'anatomy-clay-ao';
          const overlay = createDeformedSiblingMesh(mesh, geo, mat);
          this.debugGroup.add(overlay);
          this.overlays.set(mesh, { sourceMesh: mesh, overlayMesh: overlay, geometry: geo, material: mat, kind: 'clay' });
          mesh.visible = false;
        } else {
          const mat = new THREE.MeshStandardMaterial({
            color: '#c6c6ca',
            roughness: 0.94,
            metalness: 0.0,
            envMapIntensity: 0,
            side: params.clipPlanes.length > 0 ? THREE.DoubleSide : THREE.FrontSide,
            clippingPlanes: params.clipPlanes,
          });
          this.tempMaterials.add(mat);
          mesh.material = mat;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
        }
        continue;
      }

      if (mode === 'wireframe') {
        let baryGeo = this.baryCache.get(mesh.geometry);
        if (!baryGeo) {
          baryGeo = buildBarycentricGeometry(mesh.geometry);
          this.baryCache.set(mesh.geometry, baryGeo);
        }
        const wireOnly = params.wireframeStyle === 'wireframeOnly';
        const mat = new THREE.ShaderMaterial({
          vertexShader: BARY_WIRE_VERT,
          fragmentShader: BARY_WIRE_FRAG,
          transparent: wireOnly,
          depthWrite: !wireOnly,
          depthTest: wireOnly && params.wireframeShowHiddenEdges ? false : true,
          side: params.wireframeFrontOnly && !params.wireframeShowHiddenEdges ? THREE.FrontSide : THREE.DoubleSide,
          clipping: params.clipPlanes.length > 0,
          clippingPlanes: params.clipPlanes,
          uniforms: {
            uLineColor: { value: new THREE.Color(wireOnly ? '#b5a2f4' : '#9275e8') },
            uFillColor: { value: new THREE.Color('#272936') },
            uThickness: { value: params.wireframeThickness },
            uOpacity: { value: params.wireframeOpacity },
            uWireOnly: { value: wireOnly ? 1.0 : 0.0 },
          },
        });
        const overlay = createDeformedSiblingMesh(mesh, baryGeo, mat);
        if (wireOnly) overlay.renderOrder = 10;
        this.debugGroup.add(overlay);
        this.overlays.set(mesh, { sourceMesh: mesh, overlayMesh: overlay, geometry: baryGeo, material: mat, kind: 'wireframe' });
        mesh.visible = false;
        continue;
      }

      if (mode === 'skeleton') {
        // Semi-transparent muted shell so skeleton is unmistakable
        const mat = new THREE.MeshStandardMaterial({
          color: '#6b6f85',
          roughness: 0.9,
          metalness: 0,
          envMapIntensity: 0,
          transparent: true,
          opacity: 0.34,
          depthWrite: false,
          side: THREE.FrontSide,
          clippingPlanes: params.clipPlanes,
        });
        this.tempMaterials.add(mat);
        mesh.material = mat;
        mesh.renderOrder = 2;
        mesh.castShadow = false;
        continue;
      }

      if (mode === 'xray') {
        let opacity = params.xrayOpacity.body;
        let color = '#a9b4d0';
        let order = 5;
        if (cat === 'eyes') {
          opacity = params.xrayOpacity.eyes;
          color = '#9de8ff';
          order = 4;
        } else if (cat === 'hair') {
          opacity = params.xrayOpacity.hair;
          color = '#b5a2f4';
          order = 8;
        } else if (cat === 'accessories') {
          opacity = params.xrayOpacity.accessories;
          color = '#f0c47a';
          order = 9;
        } else if (isClothingCategory(cat)) {
          opacity = params.xrayOpacity.clothing;
          color = cat === 'shorts' || cat === 'trousers' ? '#6ec1e4' : '#d2a2f4';
          order = 7;
        }
        const isOpaque = opacity >= 0.99;
        const mat = new THREE.MeshStandardMaterial({
          color,
          roughness: 0.72,
          metalness: 0.0,
          envMapIntensity: 0.15,
          transparent: !isOpaque,
          opacity,
          depthWrite: isOpaque,
          side: THREE.FrontSide,
          clippingPlanes: params.clipPlanes,
        });
        this.tempMaterials.add(mat);
        mesh.material = mat;
        mesh.renderOrder = order;
        mesh.castShadow = false;
        continue;
      }

      if (mode === 'normals') {
        if (params.normalDisplayMode === 'facing') {
          const mat = new THREE.ShaderMaterial({
            vertexShader: FACING_VERT,
            fragmentShader: FACING_FRAG,
            side: THREE.DoubleSide,
            clipping: params.clipPlanes.length > 0,
            clippingPlanes: params.clipPlanes,
          });
          this.tempMaterials.add(mat);
          mesh.material = mat;
        } else if ((params.normalDisplayMode === 'inverted' || params.normalDisplayMode === 'degenerate') && params.heatmapColors?.has(mesh)) {
          const colors = params.heatmapColors.get(mesh)!;
          const geo = buildDebugColorGeometry(mesh.geometry, colors);
          const mat = new THREE.ShaderMaterial({
            vertexShader: VERTEX_HEATMAP_VERT,
            fragmentShader: VERTEX_HEATMAP_FRAG,
            side: THREE.DoubleSide,
            clipping: params.clipPlanes.length > 0,
            clippingPlanes: params.clipPlanes,
            uniforms: { uShadedMix: { value: 0.5 }, uOpacity: { value: 1.0 } },
          });
          const overlay = createDeformedSiblingMesh(mesh, geo, mat);
          this.debugGroup.add(overlay);
          this.overlays.set(mesh, { sourceMesh: mesh, overlayMesh: overlay, geometry: geo, material: mat, kind: 'normals' });
          mesh.visible = false;
        } else {
          const mat = new THREE.MeshNormalMaterial({
            side: params.clipPlanes.length > 0 ? THREE.DoubleSide : THREE.FrontSide,
            clippingPlanes: params.clipPlanes,
          });
          this.tempMaterials.add(mat);
          mesh.material = mat;
        }
        continue;
      }

      // Per-vertex heatmap modes: weights, regions, symmetry, clothing, deformation, morphDisplacement
      const vColors = params.heatmapColors?.get(mesh);
      if (vColors) {
        const geo = buildDebugColorGeometry(mesh.geometry, vColors);
        const isClothingFocus = mode === 'clothing' && cat === 'body';
        const mat = new THREE.ShaderMaterial({
          vertexShader: VERTEX_HEATMAP_VERT,
          fragmentShader: VERTEX_HEATMAP_FRAG,
          transparent: isClothingFocus,
          depthWrite: !isClothingFocus,
          side: params.clipPlanes.length > 0 || isClothingCategory(cat) ? THREE.DoubleSide : THREE.FrontSide,
          clipping: params.clipPlanes.length > 0,
          clippingPlanes: params.clipPlanes,
          uniforms: {
            uShadedMix: { value: params.heatmapShaded === false ? 0.0 : 0.42 },
            uOpacity: { value: isClothingFocus ? 0.65 : 1.0 },
          },
        });
        const overlay = createDeformedSiblingMesh(mesh, geo, mat);
        overlay.renderOrder = isClothingFocus ? 2 : 5;
        this.debugGroup.add(overlay);
        this.overlays.set(mesh, { sourceMesh: mesh, overlayMesh: overlay, geometry: geo, material: mat, kind: mode });
        mesh.visible = false;
      } else {
        // Unmapped / background mesh in heatmap mode -> subtle dark grey
        const mat = new THREE.MeshStandardMaterial({
          color: mode === 'clothing' && cat === 'body' ? '#7a7e8f' : '#323542',
          roughness: 0.9,
          metalness: 0,
          envMapIntensity: 0,
          transparent: mode === 'clothing' && cat === 'body',
          opacity: mode === 'clothing' && cat === 'body' ? 0.72 : 1,
          side: THREE.FrontSide,
          clippingPlanes: params.clipPlanes,
        });
        this.tempMaterials.add(mat);
        mesh.material = mat;
      }
    }
  }

  /**
   * Syncs overlay mesh world matrices each frame to match source meshes (important for rigid hair/attachments).
   */
  syncTransforms(parentWorldInverse: THREE.Matrix4): void {
    for (const entry of this.overlays.values()) {
      const src = entry.sourceMesh;
      entry.overlayMesh.morphTargetInfluences = src.morphTargetInfluences;
      src.updateWorldMatrix(true, false);
      entry.overlayMesh.matrix.multiplyMatrices(parentWorldInverse, src.matrixWorld);
      entry.overlayMesh.matrixWorldNeedsUpdate = true;
    }
  }

  getOverlayMeshes(): THREE.Mesh[] {
    return Array.from(this.overlays.values()).map((e) => e.overlayMesh);
  }

  /**
   * Invalidates cached barycentric wireframe and vertex AO buffers for `geometry`
   * (e.g., after sculpt deformation ends so AO/overlays recompute cleanly).
   */
  invalidateGeometry(geometry: THREE.BufferGeometry): void {
    const cachedBary = this.baryCache.get(geometry);
    if (cachedBary) {
      cachedBary.dispose();
      this.baryCache.delete(geometry);
    }
    this.aoCache.delete(geometry);
  }

  /**
   * Fast in-place synchronization of overlay vertex positions & normals during interactive sculpting
   * without reallocating GPU buffers or shaders.
   */
  syncEditedPositions(sourceMesh: THREE.Mesh): void {
    const entry = this.overlays.get(sourceMesh);
    if (!entry) return;
    const srcPos = sourceMesh.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    const srcNorm = sourceMesh.geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
    if (!srcPos) return;

    const dstPos = entry.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    const dstNorm = entry.geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
    if (!dstPos) return;

    if (entry.kind === 'wireframe') {
      const indices = getTriangleIndices(sourceMesh.geometry);
      const count = Math.min(indices.length, dstPos.count);
      const srcPArr = srcPos.array as Float32Array;
      const dstPArr = dstPos.array as Float32Array;
      for (let i = 0; i < count; i++) {
        const vi = indices[i]!;
        dstPArr[i * 3] = srcPArr[vi * 3]!;
        dstPArr[i * 3 + 1] = srcPArr[vi * 3 + 1]!;
        dstPArr[i * 3 + 2] = srcPArr[vi * 3 + 2]!;
      }
      dstPos.needsUpdate = true;
      if (srcNorm && dstNorm) {
        const srcNArr = srcNorm.array as Float32Array;
        const dstNArr = dstNorm.array as Float32Array;
        for (let i = 0; i < count; i++) {
          const vi = indices[i]!;
          dstNArr[i * 3] = srcNArr[vi * 3]!;
          dstNArr[i * 3 + 1] = srcNArr[vi * 3 + 1]!;
          dstNArr[i * 3 + 2] = srcNArr[vi * 3 + 2]!;
        }
        dstNorm.needsUpdate = true;
      }
    } else if (dstPos.count === srcPos.count) {
      (dstPos.array as Float32Array).set(srcPos.array as Float32Array);
      dstPos.needsUpdate = true;
      if (srcNorm && dstNorm && dstNorm.count === srcNorm.count) {
        (dstNorm.array as Float32Array).set(srcNorm.array as Float32Array);
        dstNorm.needsUpdate = true;
      }
    }
    entry.geometry.computeBoundingBox();
    entry.geometry.computeBoundingSphere();
  }

  dispose(): void {
    this.restoreMaterials();
    this.renderer.localClippingEnabled = this.origLocalClipping;
    this.debugGroup.removeFromParent();
    // Note: baryCache entries are disposed when the manager is torn down
    for (const mesh of this.originals.keys()) {
      const cached = this.baryCache.get(mesh.geometry);
      if (cached) {
        cached.dispose();
        this.baryCache.delete(mesh.geometry);
      }
    }
    this.originals.clear();
  }
}

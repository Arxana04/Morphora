import {portraitAnatomy} from '@character-studio/character-assembler';
import {perform, profileFor} from '@character-studio/rigging';
import React, { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { CharacterInstance } from '@character-studio/character-assembler';
import type { OrbitControls } from '@react-three/drei';
import { computeAnatomicalRegionColors } from './anatomicalRegions';
import { analyzeGarmentClearance } from './ClothingClearanceAnalyzer';
import { CrossSectionInspector } from './CrossSectionInspector';
import { DebugMaterialManager } from './DebugMaterialManager';
import {
  applyDebugPose,
  captureBoneSnapshot,
  computeDeformationAnalysis,
  restoreBoneSnapshot,
  type BonePoseSnapshot,
} from './DeformationInspector';
import {
  collectCharacterMeshes,
  evaluateDeformedMesh,
  findPrimaryBodyMesh,
  isClothingCategory,
  type DeformedMeshData,
} from './deformedMesh';
import { exportCanvasPng, exportSixAngleOrthographicSheet } from './DiagnosticReportExporter';
import { computeLandmarks, LandmarkOverlay } from './LandmarkOverlay';
import {
  computeAllMeasurements,
  ProportionGuidesOverlay,
  verifyCoordinateConventions,
} from './MeasurementEngine';
import {
  analyzeMeshDiagnostics,
  buildDiagnosticFaceColors,
  buildNormalVectorSegments,
  collectMeshStats,
} from './MeshDiagnostics';
import { SkeletonOverlay } from './SkeletonOverlay';
import { auditSkinWeights, buildSkinWeightColors, weightToHeatmapColor } from './SkinWeightVisualizer';
import { analyzeSymmetry } from './SymmetryAnalyzer';
import type {
  AnatomyCameraAngle,
  AnatomyFocusPreset,
  MeshDiagnosticIssue,
  MorphTargetInfo,
  ScreenLabel,
} from './types';
import { useAnatomyStore } from './useAnatomyStore';
import { useMotion } from '../runtime/alexMotion';
import { useCreatorStore } from '../store/useCreatorStore';

export interface AnatomyControllerProps {
  instance: CharacterInstance | null;
  characterMount: React.RefObject<THREE.Group | null>;
  controlsRef: React.RefObject<React.ComponentRef<typeof OrbitControls> | null>;
  suppressAnimeOutline: (suppress: boolean) => void;
  setCameraProjection: (projection: 'perspective' | 'orthographic') => void;
  cameraProjection: 'perspective' | 'orthographic';
}

function traceEdgeLoopSegments(data: DeformedMeshData, startVert: number, rootInv: THREE.Matrix4): Float32Array {
  const { indices, positions } = data;
  const adj = new Map<number, Set<number>>();
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t]!, b = indices[t + 1]!, c = indices[t + 2]!;
    for (const [u, v] of [[a, b], [b, c], [c, a]] as Array<[number, number]>) {
      if (!adj.has(u)) adj.set(u, new Set());
      if (!adj.has(v)) adj.set(v, new Set());
      adj.get(u)!.add(v);
      adj.get(v)!.add(u);
    }
  }
  const startNbrs = Array.from(adj.get(startVert) ?? []);
  if (startNbrs.length === 0) return new Float32Array(0);

  const visited = new Set<number>([startVert]);
  const segs: number[] = [];
  const vp = (i: number) =>
    new THREE.Vector3(positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!);

  const walk = (prevStart: number, curStart: number) => {
    let prev = prevStart;
    let cur = curStart;
    segs.push(...vp(prev).applyMatrix4(rootInv).toArray(), ...vp(cur).applyMatrix4(rootInv).toArray());
    visited.add(cur);
    for (let step = 0; step < 64; step++) {
      const dir = vp(cur).sub(vp(prev)).normalize();
      const nbrs = Array.from(adj.get(cur) ?? []).filter((nb) => nb !== prev);
      let best = -1;
      let bestDot = 0.55; // follow reasonably straight topological flow
      for (const nb of nbrs) {
        if (visited.has(nb) && nb !== startVert) continue;
        const cand = vp(nb).sub(vp(cur)).normalize();
        const d = dir.dot(cand);
        if (d > bestDot) {
          bestDot = d;
          best = nb;
        }
      }
      if (best === -1) break;
      segs.push(...vp(cur).applyMatrix4(rootInv).toArray(), ...vp(best).applyMatrix4(rootInv).toArray());
      if (best === startVert) break;
      visited.add(best);
      prev = cur;
      cur = best;
    }
  };

  walk(startVert, startNbrs[0]!);
  if (startNbrs.length > 1) {
    // Walk roughly opposite direction from start vertex
    const d0 = vp(startNbrs[0]!).sub(vp(startVert)).normalize();
    let opp = -1;
    let minDot = 0.2;
    for (let i = 1; i < startNbrs.length; i++) {
      const di = vp(startNbrs[i]!).sub(vp(startVert)).normalize();
      const d = d0.dot(di);
      if (d < minDot) {
        minDot = d;
        opp = startNbrs[i]!;
      }
    }
    if (opp >= 0) walk(startVert, opp);
  }

  return new Float32Array(segs);
}

function buildMorphDisplacementColors(current: DeformedMeshData, baseline: DeformedMeshData): Float32Array {
  const n = Math.min(current.vertexCount, baseline.vertexCount);
  const colors = new Float32Array(n * 3);
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const d = Math.hypot(
      current.positions[i * 3]! - baseline.positions[i * 3]!,
      current.positions[i * 3 + 1]! - baseline.positions[i * 3 + 1]!,
      current.positions[i * 3 + 2]! - baseline.positions[i * 3 + 2]!,
    );
    // 0mm = dark blue -> 35mm+ = red
    weightToHeatmapColor(Math.min(1, d / 0.035), c);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  return colors;
}

function buildIssueHighlightGeometry(issues: MeshDiagnosticIssue[], meshByName: Map<string, DeformedMeshData>, rootInv: THREE.Matrix4): {
  edgeSegs: Float32Array;
  pointVerts: Float32Array;
} {
  const eArr: number[] = [];
  const pArr: number[] = [];
  const v = new THREE.Vector3();

  for (const issue of issues) {
    if (issue.intentionalCandidate) continue;
    const dm = meshByName.get(issue.meshName);
    if (!dm) continue;
    for (const [a, b] of issue.edgePairs.slice(0, 120)) {
      if (a * 3 + 2 >= dm.positions.length || b * 3 + 2 >= dm.positions.length) continue;
      v.set(dm.positions[a * 3]!, dm.positions[a * 3 + 1]!, dm.positions[a * 3 + 2]!).applyMatrix4(rootInv);
      eArr.push(v.x, v.y, v.z);
      v.set(dm.positions[b * 3]!, dm.positions[b * 3 + 1]!, dm.positions[b * 3 + 2]!).applyMatrix4(rootInv);
      eArr.push(v.x, v.y, v.z);
    }
    for (const vi of issue.vertexIndices.slice(0, 150)) {
      if (vi * 3 + 2 >= dm.positions.length) continue;
      v.set(dm.positions[vi * 3]!, dm.positions[vi * 3 + 1]!, dm.positions[vi * 3 + 2]!).applyMatrix4(rootInv);
      pArr.push(v.x, v.y, v.z);
    }
    for (const fi of issue.faceIndices.slice(0, 60)) {
      const i0 = dm.indices[fi * 3]!;
      const i1 = dm.indices[fi * 3 + 1]!;
      const i2 = dm.indices[fi * 3 + 2]!;
      if (i2 * 3 + 2 >= dm.positions.length) continue;
      const p0 = v.set(dm.positions[i0 * 3]!, dm.positions[i0 * 3 + 1]!, dm.positions[i0 * 3 + 2]!).applyMatrix4(rootInv).toArray();
      const p1 = v.set(dm.positions[i1 * 3]!, dm.positions[i1 * 3 + 1]!, dm.positions[i1 * 3 + 2]!).applyMatrix4(rootInv).toArray();
      const p2 = v.set(dm.positions[i2 * 3]!, dm.positions[i2 * 3 + 1]!, dm.positions[i2 * 3 + 2]!).applyMatrix4(rootInv).toArray();
      eArr.push(...p0, ...p1, ...p1, ...p2, ...p2, ...p0);
    }
  }
  return {
    edgeSegs: new Float32Array(eArr),
    pointVerts: new Float32Array(pArr),
  };
}

export const AnatomyController: React.FC<AnatomyControllerProps> = ({
  instance,
  characterMount,
  controlsRef,
  suppressAnimeOutline,
  setCameraProjection,
  cameraProjection,
}) => {
  const { gl, scene, camera, size } = useThree();
  const overlayRootRef = useRef<THREE.Group | null>(null);
  const materialMgrRef = useRef<DebugMaterialManager | null>(null);
  const skeletonRef = useRef<SkeletonOverlay | null>(null);
  const landmarksRef = useRef<LandmarkOverlay | null>(null);
  const guidesRef = useRef<ProportionGuidesOverlay | null>(null);
  const crossSectionRef = useRef<CrossSectionInspector | null>(null);
  const normalsGroupRef = useRef<THREE.Group | null>(null);
  const wireframeVertsRef = useRef<THREE.Points | null>(null);
  const edgeLoopRef = useRef<THREE.LineSegments | null>(null);
  const issueGroupRef = useRef<THREE.Group | null>(null);

  const origPoseRef = useRef<BonePoseSnapshot | null>(null);
  const origMorphsRef = useRef<Map<THREE.Mesh, number[]>>(new Map());
  const origVisibleRef = useRef<Map<THREE.Mesh, boolean>>(new Map());
  const origMotionRef = useRef<{ clip: string; playing: boolean; fraction: number; speed: number } | null>(null);
  const origCameraRef = useRef<{
    pos: THREE.Vector3;
    target: THREE.Vector3;
    fov: number;
    zoom: number;
    projection: 'perspective' | 'orthographic';
    resetCount: number;
  } | null>(null);

  const refMeshCacheRef = useRef<Map<THREE.Mesh, DeformedMeshData>>(new Map());
  const cachedDeformedRef = useRef<DeformedMeshData[]>([]);
  const lastCamActionNonceRef = useRef<number>(0);
  const lastDiagNonceRef = useRef<number>(0);
  const lastSymNonceRef = useRef<number>(0);
  const lastClothNonceRef = useRef<number>(0);
  const lastDeformNonceRef = useRef<number>(0);
  const lastMeasNonceRef = useRef<number>(0);
  const lastStepNonceRef = useRef<number>(0);
  const lastStyleKeyRef = useRef<string>('');
  const labelTimerRef = useRef<number>(0);
  const raycasterRef = useRef(new THREE.Raycaster());
  const invMatRef = useRef(new THREE.Matrix4());
  const lastClipPlaneRef = useRef<THREE.Plane[]>([]);

  // Reactive selectors only for lighting override inside R3F tree
  const crossSectionEnabled = useAnatomyStore((s) => s.crossSectionEnabled);
  const clayLightAzimuth = useAnatomyStore((s) => s.clayLightAzimuth);
  const clayLightElevation = useAnatomyStore((s) => s.clayLightElevation);
  const clayLightIntensity = useAnatomyStore((s) => s.clayLightIntensity);
  const cameraFov = useAnatomyStore((s) => s.cameraFov);
  const cameraLockRotation = useAnatomyStore((s) => s.cameraLockRotation);
  const cameraAutoRotate = useAnatomyStore((s) => s.cameraAutoRotate);
  const cameraAutoRotateSpeed = useAnatomyStore((s) => s.cameraAutoRotateSpeed);
  const review = useRef(false);
  const debugPose = useAnatomyStore((s) => s.debugPose);
  const morphValuesSnapshot = useAnatomyStore((s) => s.morphValuesSnapshot);
  const isolatedMorph = useAnatomyStore((s) => s.isolatedMorph);
  const morphCompareBaseline = useAnatomyStore((s) => s.morphCompareBaseline);
  const playbackSpeed = useAnatomyStore((s) => s.playbackSpeed);
  const stepFramesNonce = useAnatomyStore((s) => s.stepFramesNonce);
  const stepDirection = useAnatomyStore((s) => s.stepDirection);

  // Save initial camera state ONCE when Anatomy View mounts, restore on unmount
  useEffect(() => {
    const ctrl = controlsRef.current;
    const rotation = ctrl && { enableRotate: ctrl.enableRotate, autoRotate: ctrl.autoRotate, autoRotateSpeed: ctrl.autoRotateSpeed };
    origCameraRef.current = {
      pos: camera.position.clone(),
      target: ctrl ? ctrl.target.clone() : new THREE.Vector3(0, 0.9, 0),
      fov: (camera as THREE.PerspectiveCamera).isPerspectiveCamera
        ? (camera as THREE.PerspectiveCamera).fov
        : 38,
      zoom: (camera as THREE.OrthographicCamera).isOrthographicCamera
        ? (camera as THREE.OrthographicCamera).zoom
        : 240,
      projection: cameraProjection,
      resetCount: useCreatorStore.getState().preferencesResetCount,
    };
    const mState = useMotion.getState();
    origMotionRef.current = { clip: mState.clip, playing: mState.playing, fraction: mState.fraction, speed: mState.speed };

    return () => {
      suppressAnimeOutline(false);
      if (origCameraRef.current) {
        const orig = origCameraRef.current;
        if (useCreatorStore.getState().preferencesResetCount === orig.resetCount) {
          useCreatorStore.getState().setCameraProjection(orig.projection, { persist: false });
        }
        camera.position.copy(orig.pos);
        if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera) {
          (camera as THREE.PerspectiveCamera).fov = orig.fov;
          (camera as THREE.PerspectiveCamera).updateProjectionMatrix();
        } else {
          (camera as THREE.OrthographicCamera).zoom = orig.zoom;
          (camera as THREE.OrthographicCamera).updateProjectionMatrix();
        }
        if (controlsRef.current) {
          controlsRef.current.target.copy(orig.target);
          controlsRef.current.autoRotate = false;
          controlsRef.current.update();
          if (rotation) Object.assign(controlsRef.current, rotation);
        }
      }
      if (origMotionRef.current) {
        useMotion.setState({
          clip: origMotionRef.current.clip,
          playing: origMotionRef.current.playing,
          seek: origMotionRef.current.fraction,
          speed: origMotionRef.current.speed,
        });
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Initialize / rebind overlay managers when the live character instance changes
  useEffect(() => {
    const mount = characterMount.current;
    if (!mount || !instance) return;

    const overlayRoot = new THREE.Group();
    overlayRoot.name = '__AnatomyOverlaysRoot';
    overlayRoot.userData.__anatomyDebug = true;
    mount.add(overlayRoot);
    overlayRootRef.current = overlayRoot;

    // Capture untouched bone pose, visibility & morph values for temporary debug overrides
    origPoseRef.current = captureBoneSnapshot(instance.allBones);
    const origMorphs = new Map<THREE.Mesh, number[]>();
    const origVisible = new Map<THREE.Mesh, boolean>();
    const meshes = collectCharacterMeshes(instance.object3D);
    for (const m of meshes) {
      if (m.morphTargetInfluences) origMorphs.set(m, [...m.morphTargetInfluences]);
      origVisible.set(m, m.visible);
    }
    origMorphsRef.current = origMorphs;
    origVisibleRef.current = origVisible;

    // Build neutral reference cache for deformation/stretch/morph comparisons
    const refCache = new Map<THREE.Mesh, DeformedMeshData>();
    for (const m of meshes) {
      refCache.set(m, evaluateDeformedMesh(m));
    }
    refMeshCacheRef.current = refCache;

    // Build managers
    const matMgr = new DebugMaterialManager(gl, instance.object3D, overlayRoot);
    materialMgrRef.current = matMgr;
    skeletonRef.current = new SkeletonOverlay(overlayRoot, instance.object3D, instance.allBones);
    landmarksRef.current = new LandmarkOverlay(overlayRoot);
    guidesRef.current = new ProportionGuidesOverlay(overlayRoot);
    crossSectionRef.current = new CrossSectionInspector(overlayRoot);

    const nGroup = new THREE.Group();
    nGroup.name = '__AnatomyNormals';
    nGroup.userData.__anatomyDebug = true;
    overlayRoot.add(nGroup);
    normalsGroupRef.current = nGroup;

    const iGroup = new THREE.Group();
    iGroup.name = '__AnatomyIssues';
    iGroup.userData.__anatomyDebug = true;
    overlayRoot.add(iGroup);
    issueGroupRef.current = iGroup;

    const eLoop = new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: '#45f0ff', depthTest: false, transparent: true, opacity: 0.95 }),
    );
    eLoop.renderOrder = 46;
    overlayRoot.add(eLoop);
    edgeLoopRef.current = eLoop;

    const wVerts = new THREE.Points(
      new THREE.BufferGeometry(),
      new THREE.PointsMaterial({ color: '#ffd166', size: 3.5, sizeAttenuation: false, depthTest: true }),
    );
    wVerts.renderOrder = 45;
    overlayRoot.add(wVerts);
    wireframeVertsRef.current = wVerts;

    // Populate initial metadata: bones, meshes, morph targets, measurements, coordinates, landmarks
    const deformed = meshes.map((m) => evaluateDeformedMesh(m));
    cachedDeformedRef.current = deformed;
    const primaryBody = deformed.find((d) => d.category === 'body') ?? deformed[0] ?? null;

    const morphMap = new Map<string, MorphTargetInfo>();
    for (const m of meshes) {
      if (!m.morphTargetDictionary || !m.morphTargetInfluences) continue;
      const posMorphs = m.geometry.morphAttributes.position;
      const basePos = m.geometry.getAttribute('position');
      for (const [mName, idx] of Object.entries(m.morphTargetDictionary)) {
        const deltaAttr = posMorphs?.[idx];
        let affected = 0;
        if (deltaAttr && basePos) {
          for (let v = 0; v < deltaAttr.count; v++) {
            const dx = deltaAttr.getX(v), dy = deltaAttr.getY(v), dz = deltaAttr.getZ(v);
            if (dx * dx + dy * dy + dz * dz > 1e-10) affected++;
          }
        }
        const curVal = m.morphTargetInfluences[idx] ?? 0;
        const existing = morphMap.get(mName);
        if (existing) {
          if (!existing.meshes.includes(m.name)) existing.meshes.push(m.name);
          existing.affectedVertexCount = Math.max(existing.affectedVertexCount, affected);
        } else {
          morphMap.set(mName, {
            name: mName,
            meshes: [m.name],
            affectedVertexCount: affected,
            currentValue: curVal,
            defaultValue: curVal,
            minValue: 0,
            maxValue: 1,
            isCorrective: /^(raise|bend|armhole|sleeveFold|hipBreak|swing|turn|hoodClearance)/.test(mName),
          });
        }
      }
    }

    const morphSnap: Record<string, number> = {};
    for (const mt of morphMap.values()) morphSnap[mt.name] = mt.currentValue;

    const meshStats = deformed.map((d) => collectMeshStats(d));
    const bones = skeletonRef.current.getBoneInfos();
    const landmarks = primaryBody ? computeLandmarks(primaryBody, instance.boneMap) : [];
    const fullBounds = new THREE.Box3();
    for (const dm of deformed) fullBounds.union(dm.bounds);
    const measurements = primaryBody ? computeAllMeasurements(primaryBody, instance.boneMap, fullBounds) : [];
    const coordinateReport = primaryBody ? verifyCoordinateConventions(primaryBody, instance.boneMap) : null;
    const initialWeightAudit = primaryBody ? auditSkinWeights(primaryBody.mesh) : null;

    useAnatomyStore.getState().set({
      debugPose: 'original',
      crossSectionEnabled: false,
      crossSectionMetrics: null,
      diagnosticsIssues: [],
      symmetryResult: null,
      clothingReports: [],
      selectedGarmentMesh: null,
      deformationDiagnostics: [],
      bones,
      meshStats,
      selectedMeshName: primaryBody?.name ?? null,
      selectedWeightBone: instance.boneMap.UpperChest?.name ?? instance.boneMap.Hips?.name ?? instance.allBones[0]?.name ?? null,
      weightAudit: initialWeightAudit,
      landmarks,
      measurements,
      coordinateReport,
      morphTargets: Array.from(morphMap.values()).sort((a, b) => a.name.localeCompare(b.name)),
      morphValuesSnapshot: morphSnap,
      isolatedMorph: null,
      morphCompareBaseline: false,
      drawCallsSnapshot: gl.info.render.calls,
      crossSectionOffset: primaryBody ? Number(((primaryBody.bounds.max.y - primaryBody.bounds.min.y) * 0.62).toFixed(3)) : 1.0,
    });
    lastStyleKeyRef.current = '';

    // Cleanup on unmount or character swap
    return () => {
      if(review.current){instance.pose(undefined);review.current=false;}
      if (origPoseRef.current) restoreBoneSnapshot(origPoseRef.current);
      for (const [m, vals] of origMorphsRef.current.entries()) {
        if (m.morphTargetInfluences) {
          for (let i = 0; i < vals.length; i++) m.morphTargetInfluences[i] = vals[i]!;
        }
      }
      matMgr.dispose();
      for (const [mesh, visible] of origVisible) mesh.visible = visible;
      skeletonRef.current?.dispose();
      landmarksRef.current?.dispose();
      guidesRef.current?.dispose();
      crossSectionRef.current?.dispose();
      eLoop.geometry.dispose();
      (eLoop.material as THREE.Material).dispose();
      wVerts.geometry.dispose();
      (wVerts.material as THREE.Material).dispose();
      while (nGroup.children.length > 0) {
        const c = nGroup.children[0] as THREE.LineSegments;
        nGroup.remove(c);
        c.geometry?.dispose();
        (c.material as THREE.Material)?.dispose();
      }
      while (iGroup.children.length > 0) {
        const c = iGroup.children[0] as THREE.Object3D;
        iGroup.remove(c);
        (c as THREE.LineSegments).geometry?.dispose();
        ((c as THREE.LineSegments).material as THREE.Material)?.dispose();
      }
      overlayRoot.removeFromParent();
      materialMgrRef.current = null;
      skeletonRef.current = null;
      landmarksRef.current = null;
      guidesRef.current = null;
      crossSectionRef.current = null;
      suppressAnimeOutline(false);
    };
  }, [instance, characterMount, gl, suppressAnimeOutline]);

  // Apply FOV, lock rotation, auto-rotate directly on active camera & OrbitControls
  useEffect(() => {
    if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera) {
      (camera as THREE.PerspectiveCamera).fov = cameraFov;
      (camera as THREE.PerspectiveCamera).updateProjectionMatrix();
    }
  }, [camera, cameraFov]);

  useEffect(() => {
    const ctrl = controlsRef.current;
    if (!ctrl) return;
    ctrl.enableRotate = !cameraLockRotation;
    ctrl.autoRotate = cameraAutoRotate;
    ctrl.autoRotateSpeed = cameraAutoRotateSpeed;
    ctrl.update();
  }, [controlsRef, cameraLockRotation, cameraAutoRotate, cameraAutoRotateSpeed]);

  // Apply playback speed to Alex motion store
  useEffect(() => {
    useMotion.setState({ speed: playbackSpeed });
  }, [playbackSpeed]);

  // Frame-by-frame stepping
  useEffect(() => {
    if (stepFramesNonce === lastStepNonceRef.current) return;
    lastStepNonceRef.current = stepFramesNonce;
    const m = useMotion.getState();
    if (!m.clip) return;
    const next = Math.min(0.999, Math.max(0, m.fraction + stepDirection * (1 / 30)));
    useMotion.setState({ playing: false, seek: next });
  }, [stepFramesNonce, stepDirection]);

  // Apply temporary debug pose overrides safely
  useEffect(() => {
    if (!instance || !origPoseRef.current) return;
    if (debugPose !== 'original') {
      useMotion.setState({ playing: false });
      applyDebugPose(debugPose, instance.boneMap, origPoseRef.current);
      // Force live re-measurement
      useAnatomyStore.getState().set({
        measurementRefreshNonce: useAnatomyStore.getState().measurementRefreshNonce + 1,
      });
    } else {
      restoreBoneSnapshot(origPoseRef.current);
      useAnatomyStore.getState().set({
        measurementRefreshNonce: useAnatomyStore.getState().measurementRefreshNonce + 1,
      });
    }
    lastStyleKeyRef.current = '';
  }, [debugPose, instance]);

  // Apply morph target overrides / isolation / baseline before-after comparison
  useEffect(() => {
    if (!instance) return;
    const meshes = collectCharacterMeshes(instance.object3D);
    for (const m of meshes) {
      if (!m.morphTargetDictionary || !m.morphTargetInfluences) continue;
      for (const [mName, idx] of Object.entries(m.morphTargetDictionary)) {
        if (morphCompareBaseline) {
          m.morphTargetInfluences[idx] = origMorphsRef.current.get(m)?.[idx] ?? 0;
        } else if (isolatedMorph) {
          m.morphTargetInfluences[idx] = mName === isolatedMorph ? (morphValuesSnapshot[mName] ?? 0) : 0;
        } else if (mName in morphValuesSnapshot) {
          m.morphTargetInfluences[idx] = morphValuesSnapshot[mName]!;
        }
      }
    }
    lastStyleKeyRef.current = '';
  }, [instance, morphValuesSnapshot, isolatedMorph, morphCompareBaseline]);

  // Pointer picking in viewport for selecting bones (Skeleton mode) or vertices (Weights/Wireframe)
  useEffect(() => {
    const dom = gl.domElement;
    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 || !instance) return;
      const rect = dom.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycasterRef.current.setFromCamera(ndc, camera);
      const state = useAnatomyStore.getState();

      // 1. Bone joint picking when skeleton overlay or skeleton mode is visible
      if (state.showSkeletonOverlay || state.mode === 'skeleton') {
        const boneHits = raycasterRef.current.intersectObjects(skeletonRef.current?.getPickableMeshes() ?? [], false);
        if (boneHits.length > 0) {
          const boneName = boneHits[0]!.object.userData.__boneName as string | undefined;
          if (boneName) {
            state.set({ selectedBoneName: boneName, selectedWeightBone: boneName });
            return;
          }
        }
      }

      // 2. Vertex picking in Skin Weights or Wireframe mode
      if (state.mode === 'weights' || (state.mode === 'wireframe' && state.wireframeShowVertices)) {
        const meshes = collectCharacterMeshes(instance.object3D).filter((m) => m.visible || (materialMgrRef.current?.getOverlayMeshes().length ?? 0) > 0);
        const bodyMesh = meshes.find((m) => m.name === state.selectedMeshName) ?? findPrimaryBodyMesh(instance.object3D);
        if (!bodyMesh) return;
        const dm = evaluateDeformedMesh(bodyMesh);
        // Ray-to-vertex nearest hit (reliable for skinned meshes without GPU readback)
        const ray = raycasterRef.current.ray;
        const p = new THREE.Vector3();
        let bestVert = -1;
        let bestDist = 0.018;
        let bestDepth = Infinity;
        for (let i = 0; i < dm.vertexCount; i++) {
          p.set(dm.positions[i * 3]!, dm.positions[i * 3 + 1]!, dm.positions[i * 3 + 2]!);
          const dRay = ray.distanceToPoint(p);
          if (dRay < bestDist) {
            const depth = p.distanceTo(camera.position);
            if (depth < bestDepth) {
              bestDepth = depth;
              bestDist = dRay;
              bestVert = i;
            }
          }
        }
        if (bestVert >= 0) {
          if (state.mode === 'weights') {
            state.set({ inspectedVertexIndex: bestVert });
          } else {
            state.set({ wireframeEdgeLoopVertex: bestVert });
          }
        }
      }
    };
    dom.addEventListener('pointerdown', onPointerDown);
    return () => dom.removeEventListener('pointerdown', onPointerDown);
  }, [gl, camera, instance]);

  const mode = useAnatomyStore((s) => s.mode);
  // Suppress anime outline hulls whenever we aren't in original mode or cross-section clipping is active
  useEffect(() => {
    suppressAnimeOutline(mode !== 'original' || crossSectionEnabled);
  }, [instance, mode, crossSectionEnabled, suppressAnimeOutline]);

  // Main frame loop: sync overlays, handle on-demand analyses & camera presets
  useFrame((_, delta) => {
    if (!instance || !materialMgrRef.current || !characterMount.current) return;
    const state = useAnatomyStore.getState();

    let reviewPose: string | undefined;
    const syncReview = () => instance.object3D.traverse(node => {
      if (node instanceof THREE.SkinnedMesh) materialMgrRef.current?.syncEditedPositions(node);
    });
    if(state.activeTab==='animation' && state.reviewCue && state.debugPose==='original' && !useMotion.getState().clip){
      const t=Math.min(2.6,state.reviewTime+(state.reviewPlaying?delta*state.playbackSpeed:0));
      const id=instance.config.body.assetId;
      const expression=state.reviewCue==='friendlyWave'?'cheerfulSmile':state.reviewCue==='tilt'?'curious':'softSmile';
      const pose=perform({gesture:state.reviewCue,expression,intensity:.9},t,t,'rest',1,1,id,instance.rig);
      instance.pose(pose);
      reviewPose = state.reviewCue + '/' + t;
      syncReview();
      review.current=true;
      const mesh=findPrimaryBodyMesh(instance.object3D);
      const corrections=Object.fromEntries(Object.entries(mesh?.morphTargetDictionary??{}).filter(([key])=>/elbow|raise|bend|cheek/.test(key)).map(([key,i])=>[key,mesh?.morphTargetInfluences?.[i]]));
      const appearance=instance.config.appearance;
      const eyelids=instance.face.eyeDiagnostics;
      const anatomy=portraitAnatomy(id,instance.config.slots.head?.assetId??'original',appearance.faceDesign,appearance.alexEyes==='composed', { ...pose.face, eyeCloseLeft: eyelids.eyeCloseLeft, eyeCloseRight: eyelids.eyeCloseRight });
      const report=JSON.stringify({owner:state.reviewCue,profile:profileFor(id)??'unsupported',face:pose.face,eyelids,corrections,anatomy,jaw:instance.boneMap.Jaw?.getWorldPosition(new THREE.Vector3()).toArray()},(_,v)=>typeof v==='number'?Number(v.toFixed(3)):v,2);
      if(report!==state.reviewReport || t!==state.reviewTime)state.set({reviewReport:report,reviewTime:t,reviewPlaying:t<2.6&&state.reviewPlaying});
    }else if(review.current){
      instance.pose(undefined);
      syncReview();
      review.current=false;
      state.set({reviewCue:'',reviewTime:0,reviewPlaying:false,reviewReport:''});
    }
    // Keep debug pose applied cleanly when selected (prevents drift from animation/rest)
    if (state.debugPose !== 'original' && origPoseRef.current) {
      applyDebugPose(state.debugPose, instance.boneMap, origPoseRef.current);
    }

    // Recompute parent inverse matrix once per frame
    characterMount.current.updateWorldMatrix(true, false);
    invMatRef.current.copy(characterMount.current.matrixWorld).invert();

    // 1. Camera actions (orthographic angles, 12 focus presets, issue focus, screenshots, 6-angle export)
    if (state.cameraAction && state.cameraAction.nonce !== lastCamActionNonceRef.current) {
      lastCamActionNonceRef.current = state.cameraAction.nonce;
      const act = state.cameraAction;
      const ctrl = controlsRef.current;
      const box = instance.getBoundingBox();
      const center = box.getCenter(new THREE.Vector3());
      const height = Math.max(0.5, box.max.y - box.min.y);
      const dist = Math.max(2.6, height * 1.85);

      const moveTo = (pos: THREE.Vector3, target: THREE.Vector3, orthoZoom?: number) => {
        camera.position.copy(pos);
        if (ctrl) {
          ctrl.target.copy(target);
          ctrl.update();
        } else {
          camera.lookAt(target);
        }
        if ((camera as THREE.OrthographicCamera).isOrthographicCamera && orthoZoom) {
          (camera as THREE.OrthographicCamera).zoom = orthoZoom;
          (camera as THREE.OrthographicCamera).updateProjectionMatrix();
        }
      };

      if (act.kind === 'angle') {
        const angleMap: Record<AnatomyCameraAngle, [number, number, number]> = {
          front: [0, 0, dist],
          back: [0, 0, -dist],
          left: [dist, 0, 0],
          right: [-dist, 0, 0],
          top: [0, dist, 0.05],
          bottom: [0, -dist, 0.05],
          frontThreeQuarter: [dist * 0.65, height * 0.08, dist * 0.72],
          rearThreeQuarter: [-dist * 0.65, height * 0.08, -dist * 0.72],
        };
        const off = angleMap[act.angle];
        moveTo(
          new THREE.Vector3(center.x + off[0], center.y + off[1], center.z + off[2]),
          center.clone(),
          Math.min(size.width, size.height) / (height * 1.18),
        );
      } else if (act.kind === 'focus') {
        const bp = (name: keyof CharacterInstance['boneMap']) =>
          instance.boneMap[name]?.getWorldPosition(new THREE.Vector3());
        const focusMap: Record<AnatomyFocusPreset, () => { t: THREE.Vector3; d: number; side?: number }> = {
          head: () => ({ t: (bp('Head') ?? new THREE.Vector3(0, height * 0.9, 0)).add(new THREE.Vector3(0, 0.06, 0)), d: 0.62 }),
          face: () => ({ t: (bp('Head') ?? new THREE.Vector3(0, height * 0.9, 0)).add(new THREE.Vector3(0, 0.065, 0.04)), d: 0.44 }),
          jaw: () => ({ t: (bp('Jaw') ?? new THREE.Vector3(0, height * 0.87, 0.02)), d: 0.36 }),
          ears: () => ({ t: (bp('Head') ?? new THREE.Vector3(0, height * 0.9, 0)).add(new THREE.Vector3(0.06, 0.05, 0)), d: 0.38, side: 1 }),
          neck: () => ({ t: bp('Neck') ?? new THREE.Vector3(0, height * 0.84, 0), d: 0.45 }),
          shoulders: () => ({ t: (bp('UpperChest') ?? new THREE.Vector3(0, height * 0.77, 0)).add(new THREE.Vector3(0, 0.06, 0)), d: 0.78 }),
          chest: () => ({ t: bp('Chest') ?? new THREE.Vector3(0, height * 0.71, 0), d: 0.78 }),
          waist: () => ({ t: bp('Spine') ?? new THREE.Vector3(0, height * 0.60, 0), d: 0.78 }),
          hips: () => ({ t: bp('Hips') ?? new THREE.Vector3(0, height * 0.52, 0), d: 0.82 }),
          hands: () => ({ t: bp('LeftHand') ?? new THREE.Vector3(0.25, height * 0.5, 0), d: 0.42 }),
          knees: () => ({ t: (bp('LeftLowerLeg') ?? new THREE.Vector3(0, height * 0.28, 0)).setX(0), d: 0.65 }),
          feet: () => ({ t: new THREE.Vector3(0, 0.08, 0.05), d: 0.58 }),
        };
        const spec = focusMap[act.preset]();
        const pos = spec.side
          ? new THREE.Vector3(spec.t.x + spec.d, spec.t.y + 0.02, spec.t.z)
          : new THREE.Vector3(spec.t.x, spec.t.y + 0.02, spec.t.z + spec.d);
        moveTo(pos, spec.t, Math.min(size.width, size.height) / (spec.d * 0.9));
      } else if (act.kind === 'point') {
        const target = new THREE.Vector3(...act.point);
        moveTo(new THREE.Vector3(target.x + act.distance * 0.35, target.y + act.distance * 0.2, target.z + act.distance), target);
      } else if (act.kind === 'reset') {
        moveTo(new THREE.Vector3(0, center.y + 0.06, dist), center.clone());
      } else if (act.kind === 'screenshot') {
        const prevOverlayVis = overlayRootRef.current?.visible ?? true;
        if (!act.includeOverlays && overlayRootRef.current) overlayRootRef.current.visible = false;
        const safeName = instance.config.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'character';
        exportCanvasPng(gl, scene, camera, `${safeName}_anatomy.png`);
        if (!act.includeOverlays && overlayRootRef.current) overlayRootRef.current.visible = prevOverlayVis;
      } else if (act.kind === 'sixAngle') {
        const prevOverlayVis = overlayRootRef.current?.visible ?? true;
        if (!act.includeOverlays && overlayRootRef.current) overlayRootRef.current.visible = false;
        const safeName = instance.config.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'character';
        exportSixAngleOrthographicSheet({ gl, scene, bounds: box, filename: `${safeName}_6angle_ortho.png` });
        if (!act.includeOverlays && overlayRootRef.current) overlayRootRef.current.visible = prevOverlayVis;
      }
    }

    // 2. Refresh live deformed mesh measurements / landmarks when requested
    if (state.measurementRefreshNonce !== lastMeasNonceRef.current) {
      lastMeasNonceRef.current = state.measurementRefreshNonce;
      const meshes = collectCharacterMeshes(instance.object3D);
      const deformed = meshes.map((m) => evaluateDeformedMesh(m));
      cachedDeformedRef.current = deformed;
      const primaryBody = deformed.find((d) => d.category === 'body') ?? deformed[0] ?? null;
      if (primaryBody) {
        const fullBounds = new THREE.Box3();
        for (const dm of deformed) fullBounds.union(dm.bounds);
        state.set({
          landmarks: computeLandmarks(primaryBody, instance.boneMap),
          measurements: computeAllMeasurements(primaryBody, instance.boneMap, fullBounds),
          coordinateReport: verifyCoordinateConventions(primaryBody, instance.boneMap),
          bones: skeletonRef.current?.getBoneInfos() ?? [],
          drawCallsSnapshot: gl.info.render.calls,
        });
      }
    }

    // 3. On-demand Mesh Quality Diagnostics
    if (state.diagnosticsNonce !== lastDiagNonceRef.current) {
      lastDiagNonceRef.current = state.diagnosticsNonce;
      const meshes = collectCharacterMeshes(instance.object3D);
      const deformed = meshes.map((m) => evaluateDeformedMesh(m));
      cachedDeformedRef.current = deformed;
      const targetMeshName = state.selectedMeshName;
      const list = targetMeshName ? deformed.filter((d) => d.name === targetMeshName) : deformed;
      const allIssues: MeshDiagnosticIssue[] = [];
      for (const dm of list) {
        const res = analyzeMeshDiagnostics(dm, { hardEdgeAngleDeg: state.hardEdgeAngleDeg });
        allIssues.push(...res.issues);
      }
      state.set({
        diagnosticsIssues: allIssues,
        meshStats: deformed.map((d) => collectMeshStats(d)),
        drawCallsSnapshot: gl.info.render.calls,
      });
      lastStyleKeyRef.current = '';
    }

    // 4. On-demand Symmetry analysis
    if (state.symmetryNonce !== lastSymNonceRef.current) {
      lastSymNonceRef.current = state.symmetryNonce;
      const meshes = collectCharacterMeshes(instance.object3D);
      const deformed = meshes.map((m) => evaluateDeformedMesh(m));
      cachedDeformedRef.current = deformed;
      const body = deformed.find((d) => d.category === 'body') ?? deformed[0];
      if (body) {
        const { result } = analyzeSymmetry({
          body,
          allMeshes: deformed,
          boneMap: instance.boneMap,
          toleranceMm: state.symmetryToleranceMm,
          evaluatedPose: state.debugPose === 'original' && !useMotion.getState().clip ? 'neutral' : 'current',
        });
        state.set({ symmetryResult: result });
      }
      lastStyleKeyRef.current = '';
    }

    // 5. On-demand Clothing Clearance analysis
    if (state.clothingNonce !== lastClothNonceRef.current) {
      lastClothNonceRef.current = state.clothingNonce;
      const meshes = collectCharacterMeshes(instance.object3D);
      const deformed = meshes.map((m) => evaluateDeformedMesh(m));
      cachedDeformedRef.current = deformed;
      const body = deformed.find((d) => d.category === 'body');
      const garments = deformed.filter(
        (d) =>
          (isClothingCategory(d.category) || d.category === 'hair') &&
          origVisibleRef.current.get(d.mesh) !== false &&
          !state.hiddenMeshes[d.name] &&
          state.categoryVisibility[d.category] !== false,
      );
      if (body) {
        const { reports } = analyzeGarmentClearance({
          body,
          garments,
          boneMap: instance.boneMap,
          thresholds: state.clothingThresholds,
        });
        state.set({
          clothingReports: reports,
          selectedGarmentMesh: state.selectedGarmentMesh ?? reports[0]?.garmentName ?? null,
        });
      }
      lastStyleKeyRef.current = '';
    }

    // 6. On-demand Deformation analysis
    if (state.deformationNonce !== lastDeformNonceRef.current) {
      lastDeformNonceRef.current = state.deformationNonce;
      const primaryBodyMesh = findPrimaryBodyMesh(instance.object3D);
      if (primaryBodyMesh) {
        const current = evaluateDeformedMesh(primaryBodyMesh);
        const ref = refMeshCacheRef.current.get(primaryBodyMesh) ?? evaluateDeformedMesh(primaryBodyMesh, { ignoreSkinning: false });
        const { diagnostics } = computeDeformationAnalysis({
          current,
          reference: ref,
          boneMap: instance.boneMap,
          mode: state.deformationHeatmapType,
        });
        state.set({ deformationDiagnostics: diagnostics });
      }
      lastStyleKeyRef.current = '';
    }

    // 7. Build style key to avoid recreating materials/overlays unnecessarily
    const styleKey = JSON.stringify({
      m: state.mode,
      reviewPose: state.crossSectionEnabled ||
        (state.mode === 'wireframe' && (state.wireframeShowVertices || state.wireframeEdgeLoopVertex !== null)) ||
        ['deformation','clothing','normals','symmetry','morphDisplacement'].includes(state.mode)
          ? reviewPose : undefined,
      h: state.hiddenMeshes,
      cv: state.categoryVisibility,
      ao: state.clayAOEnabled,
      ws: state.wireframeStyle,
      wt: state.wireframeThickness,
      wo: state.wireframeOpacity,
      wfo: state.wireframeFrontOnly,
      wh: state.wireframeShowHiddenEdges,
      wv: state.wireframeShowVertices,
      wvs: state.wireframeVertexSize,
      wel: state.wireframeEdgeLoopVertex,
      xo: state.xrayOpacity,
      nm: state.normalDisplayMode,
      vn: state.showVertexNormals,
      fn: state.showFaceNormals,
      he: state.showHardEdges,
      ha: state.hardEdgeAngleDeg,
      nl: state.normalLength,
      swm: state.skinWeightMode,
      swb: state.selectedWeightBone,
      selB: state.selectedBoneName,
      selR: state.selectedRegion,
      selM: state.selectedMeshName,
      symT: state.symmetryToleranceMm,
      ct: state.clothingThresholds,
      selG: state.selectedGarmentMesh,
      csE: state.crossSectionEnabled,
      csO: state.crossSectionOrientation,
      csOff: state.crossSectionOffset,
      csP: state.crossSectionPitchDeg,
      csY: state.crossSectionYawDeg,
      csInv: state.crossSectionInvert,
      csOut: state.crossSectionShowOutline,
      pg: state.showProportionGuides,
      pgh: state.guideHeadUnits,
      pgc: state.guideShowCenterline,
      pghl: state.guideShowHorizontalLines,
      pgs: state.guideShowSymmetryPlane,
      pgg: state.guideShowGroundPlane,
      pggr: state.guideShowGrid,
      pgsp: state.guideGridSpacingCm,
      si: state.showIssueHighlights,
      siid: state.selectedIssueId,
      dp: state.debugPose,
      dh: state.deformationHeatmapType,
      mv: state.morphValuesSnapshot,
      im: state.isolatedMorph,
      mcb: state.morphCompareBaseline,
      lm: state.showLandmarks,
      lmj: state.showLandmarkJoints,
      lms: state.showLandmarkSurface,
      lmn: state.landmarks.length,
    });

    if (styleKey !== lastStyleKeyRef.current) {
      lastStyleKeyRef.current = styleKey;
      const meshes = collectCharacterMeshes(instance.object3D);
      const deformed = meshes.map((m) => evaluateDeformedMesh(m));
      cachedDeformedRef.current = deformed;
      const primaryBody = deformed.find((d) => d.category === 'body') ?? deformed[0] ?? null;

      // Cross-section clipping plane & outline
      const csRes = crossSectionRef.current?.update({
        enabled: state.crossSectionEnabled,
        orientation: state.crossSectionOrientation,
        offset: state.crossSectionOffset,
        pitchDeg: state.crossSectionPitchDeg,
        yawDeg: state.crossSectionYawDeg,
        invert: state.crossSectionInvert,
        showOutline: state.crossSectionShowOutline,
        deformedMeshes: deformed.filter((d) => !state.hiddenMeshes[d.name] && state.categoryVisibility[d.category] !== false),
      });
      const clipPlanes = csRes?.plane ? [csRes.plane] : [];
      lastClipPlaneRef.current = clipPlanes;
      if (state.crossSectionEnabled && csRes?.metrics) {
        state.set({ crossSectionMetrics: csRes.metrics });
      } else if (!state.crossSectionEnabled && state.crossSectionMetrics) {
        state.set({ crossSectionMetrics: null });
      }

      // Compute heatmap colors for active mode
      let heatmapColors: Map<THREE.Mesh, Float32Array> | undefined;
      if (state.mode === 'weights' || (state.mode === 'skeleton' && state.selectedBoneName)) {
        heatmapColors = new Map();
        const boneName = state.mode === 'skeleton' ? state.selectedBoneName : state.selectedWeightBone;
        for (const m of meshes) {
          const isTarget = state.mode === 'skeleton' || !state.selectedMeshName || m.name === state.selectedMeshName;
          if (!isTarget) continue;
          const audit = m.name === state.weightAudit?.meshName ? state.weightAudit : auditSkinWeights(m);
          heatmapColors.set(m, buildSkinWeightColors(m, state.mode === 'skeleton' ? 'boneInfluence' : state.skinWeightMode, boneName, audit));
        }
      } else if (state.mode === 'regions') {
        heatmapColors = new Map();
        const bonePos = new Map<string, THREE.Vector3>();
        for (const b of instance.allBones) bonePos.set(b.name, b.getWorldPosition(new THREE.Vector3()));
        for (const dm of deformed) {
          const { colors } = computeAnatomicalRegionColors(dm, bonePos, state.selectedRegion);
          heatmapColors.set(dm.mesh, colors);
        }
      } else if (state.mode === 'normals' && (state.normalDisplayMode === 'inverted' || state.normalDisplayMode === 'degenerate')) {
        heatmapColors = new Map();
        for (const dm of deformed) {
          const res = analyzeMeshDiagnostics(dm, { skipSelfIntersection: true, hardEdgeAngleDeg: state.hardEdgeAngleDeg });
          const mask = state.normalDisplayMode === 'inverted' ? res.invertedFaceMask : res.degenerateFaceMask;
          heatmapColors.set(dm.mesh, buildDiagnosticFaceColors(dm, mask, state.normalDisplayMode === 'inverted' ? '#ff3b5c' : '#ffaa00'));
        }
      } else if (state.mode === 'symmetry' && primaryBody) {
        heatmapColors = new Map();
        const { heatmapColors: symCols } = analyzeSymmetry({
          body: primaryBody,
          allMeshes: deformed,
          boneMap: instance.boneMap,
          toleranceMm: state.symmetryToleranceMm,
          evaluatedPose: state.debugPose === 'original' && !useMotion.getState().clip ? 'neutral' : 'current',
        });
        heatmapColors.set(primaryBody.mesh, symCols);
      } else if (state.mode === 'clothing' && primaryBody) {
        const garments = deformed.filter(
          (d) =>
            (isClothingCategory(d.category) || d.category === 'hair') &&
            origVisibleRef.current.get(d.mesh) !== false &&
            !state.hiddenMeshes[d.name] &&
            state.categoryVisibility[d.category] !== false,
        );
        const { heatmapByMesh, reports } = analyzeGarmentClearance({
          body: primaryBody,
          garments,
          boneMap: instance.boneMap,
          thresholds: state.clothingThresholds,
        });
        heatmapColors = heatmapByMesh;
        state.set({ clothingReports: reports });
      } else if (state.mode === 'deformation' && primaryBody) {
        heatmapColors = new Map();
        const ref = refMeshCacheRef.current.get(primaryBody.mesh);
        if (ref) {
          const { colors } = computeDeformationAnalysis({
            current: primaryBody,
            reference: ref,
            boneMap: instance.boneMap,
            mode: state.deformationHeatmapType,
          });
          heatmapColors.set(primaryBody.mesh, colors);
        }
      } else if (state.mode === 'morphDisplacement') {
        heatmapColors = new Map();
        for (const dm of deformed) {
          if (!dm.mesh.morphTargetInfluences) continue;
          const baseline = evaluateDeformedMesh(dm.mesh, { ignoreMorphs: true });
          heatmapColors.set(dm.mesh, buildMorphDisplacementColors(dm, baseline));
        }
      }

      // Apply mode non-destructively (skeleton + selected bone uses heatmap + ghost body)
      const effectiveMode =
        state.mode === 'skeleton' && state.selectedBoneName ? 'weights' : state.mode;
      materialMgrRef.current.applyMode({
        mode: effectiveMode,
        hiddenMeshes: state.hiddenMeshes,
        categoryVisibility: state.categoryVisibility,
        clayAOEnabled: state.clayAOEnabled,
        wireframeStyle: state.wireframeStyle,
        wireframeThickness: state.wireframeThickness,
        wireframeOpacity: state.wireframeOpacity,
        wireframeFrontOnly: state.wireframeFrontOnly,
        wireframeShowHiddenEdges: state.wireframeShowHiddenEdges,
        xrayOpacity: state.xrayOpacity,
        normalDisplayMode: state.normalDisplayMode,
        heatmapColors,
        heatmapShaded: state.mode !== 'weights' && state.mode !== 'clothing',
        selectedMeshName: state.selectedMeshName,
        clipPlanes,
      });

      // Normal vector / hard-edge lines
      const nGroup = normalsGroupRef.current;
      if (nGroup) {
        while (nGroup.children.length > 0) {
          const c = nGroup.children[0] as THREE.LineSegments;
          nGroup.remove(c);
          c.geometry?.dispose();
          (c.material as THREE.Material)?.dispose();
        }
        if (state.showVertexNormals || state.showFaceNormals || state.showHardEdges) {
          const targetMeshes = state.selectedMeshName
            ? deformed.filter((d) => d.name === state.selectedMeshName)
            : primaryBody ? [primaryBody] : [];
          for (const dm of targetMeshes) {
            const { vertexNormalSegs, faceNormalSegs, hardEdgeSegs } = buildNormalVectorSegments(dm, invMatRef.current, {
              vertexNormals: state.showVertexNormals,
              faceNormals: state.showFaceNormals,
              hardEdges: state.showHardEdges,
              hardEdgeAngleDeg: state.hardEdgeAngleDeg,
              length: state.normalLength,
            });
            const addLines = (arr: Float32Array, color: string) => {
              if (arr.length === 0) return;
              const geo = new THREE.BufferGeometry();
              geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
              const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9 });
              const ls = new THREE.LineSegments(geo, mat);
              ls.renderOrder = 30;
              nGroup.add(ls);
            };
            addLines(vertexNormalSegs, '#45d1f0');
            addLines(faceNormalSegs, '#ffbd59');
            addLines(hardEdgeSegs, '#ff4d6d');
          }
        }
      }

      // Wireframe vertex points & topological edge-loop highlight
      if (wireframeVertsRef.current) {
        const showPts = state.mode === 'wireframe' && state.wireframeShowVertices;
        wireframeVertsRef.current.visible = showPts;
        if (showPts && primaryBody) {
          const target = deformed.find((d) => d.name === state.selectedMeshName) ?? primaryBody;
          const localArr = new Float32Array(target.positions.length);
          const v = new THREE.Vector3();
          for (let i = 0; i < target.vertexCount; i++) {
            v.set(target.positions[i * 3]!, target.positions[i * 3 + 1]!, target.positions[i * 3 + 2]!).applyMatrix4(invMatRef.current);
            localArr[i * 3] = v.x; localArr[i * 3 + 1] = v.y; localArr[i * 3 + 2] = v.z;
          }
          wireframeVertsRef.current.geometry.dispose();
          const pGeo = new THREE.BufferGeometry();
          pGeo.setAttribute('position', new THREE.BufferAttribute(localArr, 3));
          wireframeVertsRef.current.geometry = pGeo;
          (wireframeVertsRef.current.material as THREE.PointsMaterial).size = state.wireframeVertexSize;
        }
      }
      if (edgeLoopRef.current) {
        const loopV = state.wireframeEdgeLoopVertex;
        edgeLoopRef.current.visible = state.mode === 'wireframe' && loopV !== null;
        if (state.mode === 'wireframe' && loopV !== null && primaryBody) {
          const target = deformed.find((d) => d.name === state.selectedMeshName) ?? primaryBody;
          const segs = traceEdgeLoopSegments(target, loopV, invMatRef.current);
          edgeLoopRef.current.geometry.dispose();
          const eGeo = new THREE.BufferGeometry();
          eGeo.setAttribute('position', new THREE.BufferAttribute(segs, 3));
          edgeLoopRef.current.geometry = eGeo;
        }
      }

      // Issue highlights
      const iGroup = issueGroupRef.current;
      if (iGroup) {
        while (iGroup.children.length > 0) {
          const c = iGroup.children[0] as THREE.Object3D;
          iGroup.remove(c);
          (c as THREE.LineSegments).geometry?.dispose();
          ((c as THREE.LineSegments).material as THREE.Material)?.dispose();
        }
        if (state.showIssueHighlights && state.diagnosticsIssues.length > 0) {
          const map = new Map(deformed.map((d) => [d.name, d]));
          const activeIssues = state.selectedIssueId
            ? state.diagnosticsIssues.filter((i) => i.id === state.selectedIssueId)
            : state.diagnosticsIssues;
          const { edgeSegs, pointVerts } = buildIssueHighlightGeometry(activeIssues, map, invMatRef.current);
          if (edgeSegs.length > 0) {
            const eg = new THREE.BufferGeometry();
            eg.setAttribute('position', new THREE.BufferAttribute(edgeSegs, 3));
            const ls = new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ color: '#ff4d6d', depthTest: false, transparent: true, opacity: 0.95 }));
            ls.renderOrder = 48;
            iGroup.add(ls);
          }
          if (pointVerts.length > 0) {
            const pg = new THREE.BufferGeometry();
            pg.setAttribute('position', new THREE.BufferAttribute(pointVerts, 3));
            const pts = new THREE.Points(pg, new THREE.PointsMaterial({ color: '#ffb703', size: 6, sizeAttenuation: false, depthTest: false }));
            pts.renderOrder = 49;
            iGroup.add(pts);
          }
        }
      }

      // Landmarks & Proportion guides
      landmarksRef.current?.update(
        state.landmarks,
        state.showLandmarks,
        state.showLandmarkJoints,
        state.showLandmarkSurface,
      );
      guidesRef.current?.update({
        visible: state.showProportionGuides,
        heightM: primaryBody ? primaryBody.bounds.max.y - primaryBody.bounds.min.y : instance.config.body.height,
        headUnits: state.guideHeadUnits,
        showCenterline: state.guideShowCenterline,
        showHorizontalLines: state.guideShowHorizontalLines,
        showSymmetryPlane: state.guideShowSymmetryPlane,
        showGroundPlane: state.guideShowGroundPlane,
        showGrid: state.guideShowGrid,
        gridSpacingCm: state.guideGridSpacingCm,
        boneMap: instance.boneMap,
      });
    }

    // 8. Sync transforms for overlay meshes & live skeleton every frame (follows animations!)
    materialMgrRef.current.syncTransforms(invMatRef.current);
    skeletonRef.current?.update({
      visible: state.showSkeletonOverlay || state.mode === 'skeleton' || state.mode === 'xray',
      opacity: state.mode === 'xray' ? state.xrayOpacity.skeleton : 0.95,
      showAxes: state.showBoneAxes,
      showBindPoseGhost: state.showBindPoseGhost,
      depthTest: state.skeletonDepthTest,
      selectedBoneName: state.selectedBoneName,
    });

    // 9. Project 2D screen labels (throttled ~15Hz for crisp smooth perf)
    labelTimerRef.current += delta;
    if (labelTimerRef.current >= 0.065) {
      labelTimerRef.current = 0;
      const labels: ScreenLabel[] = [];
      if (state.showBoneNames && (state.showSkeletonOverlay || state.mode === 'skeleton' || state.mode === 'xray')) {
        labels.push(...(skeletonRef.current?.projectLabels(camera, size.width, size.height, state.selectedBoneName) ?? []));
      }
      if (state.showLandmarks && state.showLandmarkLabels) {
        labels.push(...(landmarksRef.current?.projectLabels(camera, size.width, size.height, state.showLandmarkJoints, state.showLandmarkSurface) ?? []));
      }
      const prevLen = state.screenLabels.length;
      if (labels.length > 0 || prevLen > 0) {
        state.set({ screenLabels: labels });
      }
    }
  });

  // Compute neutral clay directional light position from azimuth & elevation
  const azRad = THREE.MathUtils.degToRad(clayLightAzimuth);
  const elRad = THREE.MathUtils.degToRad(clayLightElevation);
  const clayPos: [number, number, number] = [
    Math.cos(elRad) * Math.sin(azRad) * 4,
    Math.sin(elRad) * 4 + 1.0,
    Math.cos(elRad) * Math.cos(azRad) * 4,
  ];

  return (
    <>
      {mode === 'clay' && (
        <>
          <ambientLight intensity={0.42} color="#ffffff" />
          <directionalLight position={clayPos} intensity={clayLightIntensity} color="#ffffff" />
        </>
      )}
    </>
  );
};

export default AnatomyController;

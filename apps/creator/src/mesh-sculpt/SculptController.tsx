import {applySculptSnapshotToInstance} from './applyAppliedSculpt';
import React, { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { CharacterInstance } from '@character-studio/character-assembler';
import { analyzeGarmentClearance } from '../anatomy/ClothingClearanceAnalyzer';
import { DebugMaterialManager } from '../anatomy/DebugMaterialManager';
import { applyDebugPose, captureBoneSnapshot, restoreBoneSnapshot, type BonePoseSnapshot } from '../anatomy/DeformationInspector';
import {
  categorizeMesh,
  collectCharacterMeshes,
  evaluateDeformedMesh,
  isClothingCategory,
} from '../anatomy/deformedMesh';
import { SkeletonOverlay } from '../anatomy/SkeletonOverlay';
import type { MeshCategory } from '../anatomy/types';
import { useMotion } from '../runtime/alexMotion';
import { useCreatorStore } from '../store/useCreatorStore';
import { SculptSession } from './SculptSession';
import { useSculptStore } from './useSculptStore';
import type { SculptCameraAngle } from './types';

export interface SculptControllerProps {
  instance: CharacterInstance | null;
  characterMount: React.RefObject<THREE.Group | null>;
  controlsRef: React.RefObject<React.ComponentRef<typeof OrbitControls> | null>;
  suppressAnimeOutline: (suppress: boolean) => void;
  setCameraProjection: (projection: 'perspective' | 'orthographic') => void;
  cameraProjection: 'perspective' | 'orthographic';
  onViewportSelectionOverlay?: (overlay: {
    box: { x0: number; y0: number; x1: number; y1: number } | null;
    lasso: Array<[number, number]>;
  }) => void;
}

function buildCursorRingGeometry(segments = 48): THREE.BufferGeometry {
  const pts: number[] = [];
  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * Math.PI * 2;
    const a1 = ((i + 1) / segments) * Math.PI * 2;
    pts.push(Math.cos(a0), Math.sin(a0), 0, Math.cos(a1), Math.sin(a1), 0);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return geo;
}

export const SculptController: React.FC<SculptControllerProps> = ({
  instance,
  characterMount,
  controlsRef,
  suppressAnimeOutline,
  setCameraProjection,
  cameraProjection,
  onViewportSelectionOverlay,
}) => {
  const { gl, camera, size } = useThree();

  const sessionRef = useRef<SculptSession | null>(null);
  const overlayRootRef = useRef<THREE.Group | null>(null);
  const materialMgrRef = useRef<DebugMaterialManager | null>(null);
  const skeletonRef = useRef<SkeletonOverlay | null>(null);
  const cursorPrimaryRef = useRef<THREE.LineSegments | null>(null);
  const cursorInnerRef = useRef<THREE.LineSegments | null>(null);
  const cursorMirrorRef = useRef<THREE.LineSegments | null>(null);
  const selectionPointsRef = useRef<THREE.Points | null>(null);
  const wireOverlayMeshRef = useRef<THREE.Mesh | null>(null);
  const jointPreviewGroupRef = useRef<THREE.Group | null>(null);
  const beforeCompareMeshRef = useRef<THREE.Mesh | null>(null);
  const measureLineRef = useRef<THREE.Line | null>(null);

  const origPoseRef = useRef<BonePoseSnapshot | null>(null);
  const origCameraRef = useRef<{
    pos: THREE.Vector3;
    target: THREE.Vector3;
    fov: number;
    zoom: number;
    projection: 'perspective' | 'orthographic';
    resetCount: number;
  } | null>(null);
  const origMotionRef = useRef<{ clip: string; playing: boolean; fraction: number } | null>(null);

  const lastCamCmdNonceRef = useRef(0);
  const lastAppliedRevisionRef = useRef(0);
  const lastStyleKeyRef = useRef('');
  const raycasterRef = useRef(new THREE.Raycaster());
  const invMountRef = useRef(new THREE.Matrix4());

  // Pointer stroke state
  const pointerStateRef = useRef<{
    mode: 'none' | 'sculpt' | 'boxSelect' | 'lassoSelect';
    lastClientX: number;
    lastClientY: number;
    lastHitWorld: THREE.Vector3;
    startClientX: number;
    startClientY: number;
    lassoPts: Array<[number, number]>;
    lastMeasureA: THREE.Vector3 | null;
  }>({
    mode: 'none',
    lastClientX: 0,
    lastClientY: 0,
    lastHitWorld: new THREE.Vector3(),
    startClientX: 0,
    startClientY: 0,
    lassoPts: [],
    lastMeasureA: null,
  });

  // Save camera & motion state once on mount, restore on unmount
  useEffect(() => {
    const ctrl = controlsRef.current;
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
    const m = useMotion.getState();
    origMotionRef.current = { clip: m.clip, playing: m.playing, fraction: m.fraction };
    useMotion.setState({ clip: '', playing: false, seek: 0 });

    return () => {
      suppressAnimeOutline(false);
      if (origCameraRef.current) {
        const o = origCameraRef.current;
        if (useCreatorStore.getState().preferencesResetCount === o.resetCount) {
          useCreatorStore.getState().setCameraProjection(o.projection, { persist: false });
        }
        camera.position.copy(o.pos);
        if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera) {
          (camera as THREE.PerspectiveCamera).fov = o.fov;
          (camera as THREE.PerspectiveCamera).updateProjectionMatrix();
        } else {
          (camera as THREE.OrthographicCamera).zoom = o.zoom;
          (camera as THREE.OrthographicCamera).updateProjectionMatrix();
        }
        if (controlsRef.current) {
          controlsRef.current.target.copy(o.target);
          controlsRef.current.enabled = true;
          controlsRef.current.enableRotate = true;
          controlsRef.current.update();
        }
      }
      if (origMotionRef.current) {
        useMotion.setState({
          clip: origMotionRef.current.clip,
          playing: origMotionRef.current.playing,
          seek: origMotionRef.current.fraction,
        });
      }
      useSculptStore.getState().set({
        session: null,
        vertexCount: 0,
        selectedVertexCount: 0,
        revision: 1,
        validationReport: null,
        rigStatus: null,
        garmentFitStatus: null,
        hasUnsavedChanges: false,
        statusBanner: null,
        beforeAfterMode: 'off',
        unsavedExitModalOpen: false,
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const candidate = useSculptStore(s=>s.candidate);
  // Initialize SculptSession & 3D overlays for the active character instance
  useEffect(() => {
    const mount = characterMount.current;
    if (!mount || !instance) return;

    const existingApplied = useSculptStore.getState().appliedByCharacter[instance.config.characterId] ?? null;
    const previousPose = captureBoneSnapshot(instance.allBones);
    let session: SculptSession;
    try {
      session = new SculptSession(instance, candidate ?? existingApplied);
    } catch (error) {
      useSculptStore.getState().set({ statusBanner: String(error) });
      return;
    }
    sessionRef.current = session;
    session.mask.updateAutoProtection(useSculptStore.getState().maskProtection, instance.allBones, instance.boneMap);

    origPoseRef.current = captureBoneSnapshot(instance.allBones);

    const overlayRoot = new THREE.Group();
    overlayRoot.name = '__SculptOverlaysRoot';
    overlayRoot.userData.__anatomyDebug = true;
    mount.add(overlayRoot);
    overlayRootRef.current = overlayRoot;

    const matMgr = new DebugMaterialManager(gl, instance.object3D, overlayRoot);
    materialMgrRef.current = matMgr;

    const skelOverlay = new SkeletonOverlay(overlayRoot, instance.object3D, instance.allBones);
    skeletonRef.current = skelOverlay;

    const ringGeo = buildCursorRingGeometry(48);
    const cursorPrimary = new THREE.LineSegments(
      ringGeo,
      new THREE.LineBasicMaterial({ color: '#b5a2f4', depthTest: false, transparent: true, opacity: 0.95 }),
    );
    cursorPrimary.visible = false;
    cursorPrimary.renderOrder = 60;
    overlayRoot.add(cursorPrimary);
    cursorPrimaryRef.current = cursorPrimary;

    const cursorInner = new THREE.LineSegments(
      ringGeo,
      new THREE.LineBasicMaterial({ color: '#f1f1f5', depthTest: false, transparent: true, opacity: 0.5 }),
    );
    cursorInner.visible = false;
    cursorInner.renderOrder = 60;
    overlayRoot.add(cursorInner);
    cursorInnerRef.current = cursorInner;

    const cursorMirror = new THREE.LineSegments(
      ringGeo,
      new THREE.LineBasicMaterial({ color: '#45d1f0', depthTest: false, transparent: true, opacity: 0.7 }),
    );
    cursorMirror.visible = false;
    cursorMirror.renderOrder = 60;
    overlayRoot.add(cursorMirror);
    cursorMirrorRef.current = cursorMirror;

    const selPts = new THREE.Points(
      new THREE.BufferGeometry(),
      new THREE.PointsMaterial({ color: '#ffd166', size: 6.5, sizeAttenuation: false, depthTest: false }),
    );
    selPts.renderOrder = 58;
    overlayRoot.add(selPts);
    selectionPointsRef.current = selPts;

    const jpGroup = new THREE.Group();
    jpGroup.name = '__SculptJointPreview';
    jpGroup.renderOrder = 55;
    overlayRoot.add(jpGroup);
    jointPreviewGroupRef.current = jpGroup;

    const mLine = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: '#45f0ff', depthTest: false }),
    );
    mLine.visible = false;
    mLine.renderOrder = 62;
    overlayRoot.add(mLine);
    measureLineRef.current = mLine;

    // Wireframe overlay sibling (for overlaying wireframe on Clay / Solid / Textured)
    const wireMat = new THREE.MeshBasicMaterial({
      color: '#b5a2f4',
      wireframe: true,
      transparent: true,
      opacity: 0.32,
      depthTest: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const bMesh = session.bodyMesh;
    let wireMesh: THREE.Mesh;
    if ((bMesh as THREE.SkinnedMesh).isSkinnedMesh && (bMesh as THREE.SkinnedMesh).skeleton) {
      const sk = new THREE.SkinnedMesh(bMesh.geometry, wireMat);
      sk.bind((bMesh as THREE.SkinnedMesh).skeleton, (bMesh as THREE.SkinnedMesh).bindMatrix);
      sk.bindMode = (bMesh as THREE.SkinnedMesh).bindMode;
      wireMesh = sk;
    } else {
      wireMesh = new THREE.Mesh(bMesh.geometry, wireMat);
    }
    wireMesh.visible = false;
    wireMesh.frustumCulled = false;
    wireMesh.renderOrder = 15;
    wireMesh.userData.__anatomyDebug = true;
    overlayRoot.add(wireMesh);
    wireOverlayMeshRef.current = wireMesh;

    // Before/After comparison mesh (shares skeleton, holds reference geometry)
    const cmpGeo = session.geometry.sourceGeometry.clone();
    const cmpMat = new THREE.MeshStandardMaterial({
      color: '#9fb0d0',
      roughness: 0.86,
      metalness: 0,
      envMapIntensity: 0.25,
      transparent: true,
      opacity: 0.85,
    });
    let cmpMesh: THREE.Mesh;
    if ((bMesh as THREE.SkinnedMesh).isSkinnedMesh && (bMesh as THREE.SkinnedMesh).skeleton) {
      const sk = new THREE.SkinnedMesh(cmpGeo, cmpMat);
      sk.bind((bMesh as THREE.SkinnedMesh).skeleton, (bMesh as THREE.SkinnedMesh).bindMatrix);
      sk.bindMode = (bMesh as THREE.SkinnedMesh).bindMode;
      cmpMesh = sk;
    } else {
      cmpMesh = new THREE.Mesh(cmpGeo, cmpMat);
    }
    cmpMesh.visible = false;
    cmpMesh.frustumCulled = false;
    cmpMesh.userData.__anatomyDebug = true;
    overlayRoot.add(cmpMesh);
    beforeCompareMeshRef.current = cmpMesh;

    useSculptStore.getState().syncFromSession(session);
    lastAppliedRevisionRef.current = 0;
    lastStyleKeyRef.current = '';

    return () => {
      const st = useSculptStore.getState();
      // Only discard if exiting without applying (applied snapshot is already recorded in appliedByCharacter)
      const appliedSnap = st.appliedByCharacter[instance.config.characterId];
      session.dispose(!appliedSnap);
      if(candidate)applySculptSnapshotToInstance(instance,appliedSnap??null);
      restoreBoneSnapshot(previousPose);

      matMgr.dispose();
      skelOverlay.dispose();
      ringGeo.dispose();
      (cursorPrimary.material as THREE.Material).dispose();
      (cursorInner.material as THREE.Material).dispose();
      (cursorMirror.material as THREE.Material).dispose();
      selPts.geometry.dispose();
      (selPts.material as THREE.Material).dispose();
      wireMat.dispose();
      cmpGeo.dispose();
      cmpMat.dispose();
      mLine.geometry.dispose();
      (mLine.material as THREE.Material).dispose();
      overlayRoot.removeFromParent();
      sessionRef.current = null;
      materialMgrRef.current = null;
      skeletonRef.current = null;
      useSculptStore.getState().set({ session: null });
    };
  }, [instance, characterMount, gl, candidate]);
  useEffect(()=>()=>useSculptStore.getState().set({candidate:undefined}),[instance]);

  // Camera near plane & lock
  const viewportMode = useSculptStore((s) => s.viewportMode);
  const cameraLocked = useSculptStore((s) => s.cameraLocked);
  const cameraNearPlane = useSculptStore((s) => s.cameraNearPlane);
  useEffect(() => {
    const initialNear = camera.near;
    camera.near = cameraNearPlane;
    camera.updateProjectionMatrix();
    return () => {
      camera.near = initialNear;
      camera.updateProjectionMatrix();
    };
  }, [camera, cameraNearPlane]);

  useEffect(() => {
    const ctrl = controlsRef.current;
    if (ctrl) {
      const initialRotate = ctrl.enableRotate;
      ctrl.enableRotate = !cameraLocked;
      ctrl.update();
      return () => {
        ctrl.enableRotate = initialRotate;
        ctrl.update();
      };
    }
  }, [controlsRef, cameraLocked]);

  // Test Pose & Animation Validation
  const testPose = useSculptStore((s) => s.testPose);
  const testAnimClip = useSculptStore((s) => s.testAnimClip);
  const testAnimPlaying = useSculptStore((s) => s.testAnimPlaying);
  const testAnimSpeed = useSculptStore((s) => s.testAnimSpeed);
  const testAnimSeek = useSculptStore((s) => s.testAnimSeek);

  useEffect(() => {
    if (!instance || !origPoseRef.current) return;
    if (testAnimClip) {
      useMotion.setState({
        clip: testAnimClip,
        playing: testAnimPlaying,
        speed: testAnimSpeed,
        seek: testAnimSeek,
      });
    } else {
      useMotion.setState({ clip: '', playing: false, seek: 0 });
      const corrections = sessionRef.current?.rigAdaptation.getAppliedCorrections();
      for (const [bone, pose] of origPoseRef.current) {
        const original = instance.bodyReference?.locals.get(bone);
        if (original)
          pose.pos.setFromMatrixPosition(original).add(new THREE.Vector3(...(corrections?.[bone.name] ?? [0, 0, 0])));
      }
      if (testPose !== 'original') {
        applyDebugPose(testPose, instance.boneMap, origPoseRef.current);
      } else {
        restoreBoneSnapshot(origPoseRef.current);
      }
    }
  }, [instance, testPose, testAnimClip, testAnimPlaying, testAnimSpeed, testAnimSeek]);

  // Pointer event handlers for Sculpting, Selection, and Brush Cursor
  useEffect(() => {
    const dom = gl.domElement;

    const getNdc = (clientX: number, clientY: number) => {
      const rect = dom.getBoundingClientRect();
      return {
        x: ((clientX - rect.left) / rect.width) * 2 - 1,
        y: -((clientY - rect.top) / rect.height) * 2 + 1,
        px: clientX - rect.left,
        py: clientY - rect.top,
      };
    };

    const raycastBody = (clientX: number, clientY: number) => {
      const session = sessionRef.current;
      if (!session) return null;
      const ndc = getNdc(clientX, clientY);
      raycasterRef.current.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), camera);
      const st = useSculptStore.getState();
      return session.selection.pickAtRay(raycasterRef.current.ray, session.revisionMgr.getRevision(), {
        allowBackFacing: !st.brush.frontFacingOnly || st.viewportMode === 'xray',
      });
    };

    const updateCursorVisual = (hit: ReturnType<typeof raycastBody>) => {
      const session = sessionRef.current;
      const st = useSculptStore.getState();
      const c1 = cursorPrimaryRef.current;
      const c2 = cursorInnerRef.current;
      const c3 = cursorMirrorRef.current;
      if (!c1 || !c2 || !c3 || !session || !characterMount.current) return;

      const isBrushTool = st.activeTool !== 'select' && st.activeTool !== 'measure';
      if (!hit || !isBrushTool) {
        c1.visible = false;
        c2.visible = false;
        c3.visible = false;
        return;
      }

      const mountInv = invMountRef.current.copy(characterMount.current.matrixWorld).invert();
      const localPt = hit.hitPoint.clone().applyMatrix4(mountInv);
      const localN = hit.hitNormal.clone().transformDirection(mountInv).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), localN);
      const rWorld = st.brush.radius * session.geometry.getCharacterScale();

      c1.position.copy(localPt).addScaledVector(localN, 0.0015);
      c1.quaternion.copy(q);
      c1.scale.setScalar(rWorld);
      c1.visible = true;

      c2.position.copy(c1.position);
      c2.quaternion.copy(q);
      c2.scale.setScalar(rWorld * Math.max(0.15, st.brush.hardness || 0.35));
      c2.visible = true;

      if (st.symmetry.enabled) {
        const mPt = new THREE.Vector3(-hit.hitPoint.x, hit.hitPoint.y, hit.hitPoint.z).applyMatrix4(mountInv);
        const mN = new THREE.Vector3(-hit.hitNormal.x, hit.hitNormal.y, hit.hitNormal.z).transformDirection(mountInv).normalize();
        c3.position.copy(mPt).addScaledVector(mN, 0.0015);
        c3.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), mN);
        c3.scale.setScalar(rWorld);
        c3.visible = true;
      } else {
        c3.visible = false;
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 || e.altKey) return;
      const session = sessionRef.current;
      if (!session) return;
      const st = useSculptStore.getState();

      // Prevent sculpting while testing an animated pose — only sculpt in neutral editing pose
      if (st.testPose !== 'original' || st.testAnimClip) {
        useSculptStore.getState().set({
          statusBanner: 'Returned to neutral editing pose before sculpting.',
          testPose: 'original',
          testAnimClip: '',
          testAnimPlaying: false,
        });
        return;
      }

      const ndc = getNdc(e.clientX, e.clientY);

      if (st.activeTool === 'measure') {
        const hit = raycastBody(e.clientX, e.clientY);
        if (!hit) return;
        const pState = pointerStateRef.current;
        if (!pState.lastMeasureA || st.measureReadout.pointB) {
          pState.lastMeasureA = hit.hitPoint.clone();
          st.set({
            measureReadout: {
              pointA: [hit.hitPoint.x, hit.hitPoint.y, hit.hitPoint.z],
              pointB: null,
              distanceMm: null,
              surfaceDisplacementMm: null,
            },
          });
        } else {
          const distMm = Number((pState.lastMeasureA.distanceTo(hit.hitPoint) * 1000).toFixed(2));
          const orig = session.geometry.originalBindPositions;
          const curr = session.geometry.resolvedBindPositions;
          const vi = hit.nearestVertex;
          const dispMm = Number(
            (
              Math.hypot(curr[vi * 3]! - orig[vi * 3]!, curr[vi * 3 + 1]! - orig[vi * 3 + 1]!, curr[vi * 3 + 2]! - orig[vi * 3 + 2]!) *
              session.geometry.getCharacterScale() *
              1000
            ).toFixed(2),
          );
          st.set({
            measureReadout: {
              pointA: [pState.lastMeasureA.x, pState.lastMeasureA.y, pState.lastMeasureA.z],
              pointB: [hit.hitPoint.x, hit.hitPoint.y, hit.hitPoint.z],
              distanceMm: distMm,
              surfaceDisplacementMm: dispMm,
            },
          });
        }
        return;
      }

      if (st.activeTool === 'select') {
        if (st.selectionMode === 'box' || st.selectionMode === 'lasso') {
          if (controlsRef.current) controlsRef.current.enabled = false;
          pointerStateRef.current.mode = st.selectionMode === 'box' ? 'boxSelect' : 'lassoSelect';
          pointerStateRef.current.startClientX = ndc.px;
          pointerStateRef.current.startClientY = ndc.py;
          pointerStateRef.current.lastClientX = ndc.px;
          pointerStateRef.current.lastClientY = ndc.py;
          pointerStateRef.current.lassoPts = [[ndc.px, ndc.py]];
          onViewportSelectionOverlay?.({
            box: st.selectionMode === 'box' ? { x0: ndc.px, y0: ndc.py, x1: ndc.px, y1: ndc.py } : null,
            lasso: st.selectionMode === 'lasso' ? [[ndc.px, ndc.py]] : [],
          });
          return;
        }

        const hit = raycastBody(e.clientX, e.clientY);
        if (!hit) {
          if (!e.shiftKey) {
            session.selection.clear();
            st.syncFromSession(session);
          }
          return;
        }
        const additive = e.shiftKey;
        if (st.selectionMode === 'connected') {
          session.selection.selectConnectedShell(hit.nearestVertex, additive);
        } else if (st.selectionMode === 'edge') {
          session.selection.selectRawVertices(hit.nearestEdge, additive);
        } else if (st.selectionMode === 'face') {
          const t = hit.triangleIndex;
          const idx = session.geometry.indices;
          session.selection.selectRawVertices([idx[t * 3]!, idx[t * 3 + 1]!, idx[t * 3 + 2]!], additive);
        } else if (st.selectionMode === 'brush') {
          const worldPos = session.geometry.computeWorldSpacePositions();
          const rWorld = st.brush.radius * session.geometry.getCharacterScale();
          const nearby = session.geometry.collectLogicalVerticesWithinRadius(
            hit.nearestVertex,
            hit.hitPoint,
            rWorld,
            worldPos,
            st.brush.connectedOnly,
          );
          const rawList = nearby.flatMap((n) => session.geometry.logicalToRaw[n.logicalId] ?? []);
          if (e.ctrlKey || e.metaKey) session.selection.deselectRawVertices(rawList);
          else session.selection.selectRawVertices(rawList, additive || true);
        } else {
          session.selection.selectRawVertices([hit.nearestVertex], additive);
        }
        st.syncFromSession(session);
        return;
      }

      // Sculpting brush stroke
      const hit = raycastBody(e.clientX, e.clientY);
      if (!hit) return; // Clicked background -> allow normal OrbitControls!

      // Lock OrbitControls during sculpt stroke so stroke never rotates character
      if (controlsRef.current) controlsRef.current.enabled = false;
      const started = session.beginBrushStroke(
        st.activeTool,
        hit.hitPoint,
        hit.hitNormal,
        hit.nearestVertex,
        st.brush,
      );
      if (!started) {
        if (controlsRef.current && !st.cameraLocked) controlsRef.current.enabled = true;
        return;
      }

      pointerStateRef.current.mode = 'sculpt';
      pointerStateRef.current.lastClientX = e.clientX;
      pointerStateRef.current.lastClientY = e.clientY;
      pointerStateRef.current.lastHitWorld.copy(hit.hitPoint);

      // Apply initial stamp for non-grab tools
      if (st.activeTool !== 'grab' && st.activeTool !== 'move') {
        const camDir = new THREE.Vector3();
        camera.getWorldDirection(camDir);
        const t0 = performance.now();
        session.stepBrushStroke(
          hit.hitPoint,
          hit.hitNormal,
          hit.nearestVertex,
          new THREE.Vector3(),
          camDir,
          e.pressure > 0 ? e.pressure : 1.0,
          st.brush,
          st.symmetry,
          st.restoreTarget,
        );
        st.set({ lastStrokeMs: Number((performance.now() - t0).toFixed(2)) });
        st.syncFromSession(session);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const session = sessionRef.current;
      if (!session) return;
      const st = useSculptStore.getState();
      const pState = pointerStateRef.current;
      const ndc = getNdc(e.clientX, e.clientY);

      if (pState.mode === 'boxSelect') {
        pState.lastClientX = ndc.px;
        pState.lastClientY = ndc.py;
        onViewportSelectionOverlay?.({
          box: {
            x0: pState.startClientX,
            y0: pState.startClientY,
            x1: ndc.px,
            y1: ndc.py,
          },
          lasso: [],
        });
        return;
      }

      if (pState.mode === 'lassoSelect') {
        const last = pState.lassoPts[pState.lassoPts.length - 1];
        if (!last || Math.hypot(ndc.px - last[0], ndc.py - last[1]) > 5) {
          pState.lassoPts.push([ndc.px, ndc.py]);
          onViewportSelectionOverlay?.({ box: null, lasso: [...pState.lassoPts] });
        }
        return;
      }

      if (pState.mode === 'sculpt') {
        const camDir = new THREE.Vector3();
        camera.getWorldDirection(camDir);
        const t0 = performance.now();

        if (st.activeTool === 'grab') {
          // Project pointer onto view-plane passing through lastHitWorld for smooth drag even off-mesh
          const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(camDir, pState.lastHitWorld);
          raycasterRef.current.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), camera);
          const curWorld = new THREE.Vector3();
          if (raycasterRef.current.ray.intersectPlane(plane, curWorld)) {
            const dragDelta = curWorld.clone().sub(pState.lastHitWorld);
            session.stepBrushStroke(
              curWorld,
              camDir.clone().negate(),
              0,
              dragDelta,
              camDir,
              e.pressure > 0 ? e.pressure : 1.0,
              st.brush,
              st.symmetry,
              st.restoreTarget,
            );
            pState.lastHitWorld.copy(curWorld);
            st.set({ lastStrokeMs: Number((performance.now() - t0).toFixed(2)) });
            st.syncFromSession(session);
          }
          return;
        }

        const hit = raycastBody(e.clientX, e.clientY);
        updateCursorVisual(hit);
        if (!hit) return;

        // Distance-based stroke sampling for frame-rate independence
        const rWorld = Math.max(0.004, st.brush.radius * session.geometry.getCharacterScale());
        const stepDist = Math.max(0.002, st.brush.spacing * rWorld);
        const moveVec = hit.hitPoint.clone().sub(pState.lastHitWorld);
        const dist = moveVec.length();

        if (st.activeTool === 'move') {
          session.stepBrushStroke(
            hit.hitPoint,
            hit.hitNormal,
            hit.nearestVertex,
            moveVec,
            camDir,
            e.pressure > 0 ? e.pressure : 1.0,
            st.brush,
            st.symmetry,
            st.restoreTarget,
          );
          pState.lastHitWorld.copy(hit.hitPoint);
        } else if (dist >= stepDist) {
          const steps = Math.min(8, Math.floor(dist / stepDist));
          const pt = new THREE.Vector3();
          for (let s = 1; s <= steps; s++) {
            pt.lerpVectors(pState.lastHitWorld, hit.hitPoint, s / steps);
            session.stepBrushStroke(
              pt,
              hit.hitNormal,
              hit.nearestVertex,
              moveVec.clone().divideScalar(steps),
              camDir,
              e.pressure > 0 ? e.pressure : 1.0,
              st.brush,
              st.symmetry,
              st.restoreTarget,
            );
          }
          pState.lastHitWorld.copy(hit.hitPoint);
        }
        st.set({ lastStrokeMs: Number((performance.now() - t0).toFixed(2)) });
        st.syncFromSession(session);
        return;
      }

      // Hover cursor preview
      const hit = raycastBody(e.clientX, e.clientY);
      updateCursorVisual(hit);
    };

    const onPointerUp = (e: PointerEvent) => {
      const session = sessionRef.current;
      const st = useSculptStore.getState();
      const pState = pointerStateRef.current;
      const rect = dom.getBoundingClientRect();

      if (pState.mode === 'boxSelect' && session) {
        const toNdc = (px: number, py: number): [number, number] => [
          (px / rect.width) * 2 - 1,
          -(py / rect.height) * 2 + 1,
        ];
        const [x0, y0] = toNdc(pState.startClientX, pState.startClientY);
        const [x1, y1] = toNdc(pState.lastClientX, pState.lastClientY);
        session.selection.selectInScreenBox(
          camera,
          Math.min(x0, x1),
          Math.max(x0, x1),
          Math.min(y0, y1),
          Math.max(y0, y1),
          {
            additive: e.shiftKey,
            subtract: e.ctrlKey || e.metaKey,
            throughSelect: st.viewportMode === 'xray',
            revision: session.revisionMgr.getRevision(),
          },
        );
        st.syncFromSession(session);
      } else if (pState.mode === 'lassoSelect' && session && pState.lassoPts.length >= 3) {
        const polyNdc = pState.lassoPts.map(([px, py]): [number, number] => [
          (px / rect.width) * 2 - 1,
          -(py / rect.height) * 2 + 1,
        ]);
        session.selection.selectInScreenLasso(camera, polyNdc, {
          additive: e.shiftKey,
          subtract: e.ctrlKey || e.metaKey,
          throughSelect: st.viewportMode === 'xray',
          revision: session.revisionMgr.getRevision(),
        });
        st.syncFromSession(session);
      } else if (pState.mode === 'sculpt' && session) {
        session.endBrushStroke();
        // Refresh Clay AO cache on stroke completion so ambient occlusion reflects sculpted cavities
        materialMgrRef.current?.invalidateGeometry(session.geometry.editableGeometry);
        lastStyleKeyRef.current = '';
        if (st.garmentFitMode === 'live') {
          void session.fitGarments('live').then(() => {
            if (sessionRef.current === session) st.syncFromSession(session);
          });
        }
        st.syncFromSession(session);
      }

      pState.mode = 'none';
      pState.lassoPts = [];
      onViewportSelectionOverlay?.({ box: null, lasso: [] });
      if (controlsRef.current) {
        controlsRef.current.enabled = true;
      }
    };

    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [gl, camera, controlsRef, characterMount, onViewportSelectionOverlay]);

  // Main synchronization loop: material modes, revision sync, before/after split, selection points, joint preview, camera cmds
  useFrame(() => {
    const session = sessionRef.current;
    const matMgr = materialMgrRef.current;
    const mount = characterMount.current;
    if (!session || !matMgr || !mount || !instance) return;

    const st = useSculptStore.getState();
    mount.updateWorldMatrix(true, false);
    invMountRef.current.copy(mount.matrixWorld).invert();

    // 1. Sync edited geometry into DebugMaterialManager overlays on every revision change
    const curRev = session.revisionMgr.getRevision();
    if (curRev !== lastAppliedRevisionRef.current) {
      lastAppliedRevisionRef.current = curRev;
      matMgr.syncEditedPositions(session.bodyMesh);
      if (wireOverlayMeshRef.current) {
        wireOverlayMeshRef.current.geometry = session.bodyMesh.geometry;
      }
    }

    // 2. Suppress anime outlines whenever not showing textured/original skin or split comparison
    const isTextured =
      (st.keepOriginalSkin || st.viewportMode === 'textured') &&
      st.viewportMode !== 'wireframe' &&
      st.viewportMode !== 'xray' &&
      st.beforeAfterMode === 'off';
    suppressAnimeOutline(!isTextured);

    // 3. Camera commands
    if (st.cameraCommand && st.cameraCommand.nonce !== lastCamCmdNonceRef.current) {
      lastCamCmdNonceRef.current = st.cameraCommand.nonce;
      const cmd = st.cameraCommand;
      const ctrl = controlsRef.current;
      const box = instance.getBoundingBox();
      const center = box.getCenter(new THREE.Vector3());
      const height = Math.max(0.5, box.max.y - box.min.y);
      const dist = Math.max(2.6, height * 1.85);

      const moveCam = (pos: THREE.Vector3, target: THREE.Vector3, orthoZoom?: number) => {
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

      if (cmd.kind === 'angle' && cmd.angle) {
        const angleMap: Record<SculptCameraAngle, [number, number, number]> = {
          front: [0, 0, dist],
          back: [0, 0, -dist],
          left: [dist, 0, 0],
          right: [-dist, 0, 0],
          top: [0, dist, 0.05],
          bottom: [0, -dist, 0.05],
          frontThreeQuarter: [dist * 0.65, height * 0.08, dist * 0.72],
          rearThreeQuarter: [-dist * 0.65, height * 0.08, -dist * 0.72],
        };
        const off = angleMap[cmd.angle];
        moveCam(
          new THREE.Vector3(center.x + off[0], center.y + off[1], center.z + off[2]),
          center.clone(),
          Math.min(size.width, size.height) / (height * 1.18),
        );
      } else if (cmd.kind === 'focusSelected') {
        const cent = session.selection.getSelectionCentroid('character');
        if (cent) {
          const t = new THREE.Vector3(cent[0], cent[1], cent[2]);
          moveCam(new THREE.Vector3(t.x + 0.12, t.y + 0.08, t.z + 0.55), t);
        }
      } else if (cmd.kind === 'frameCharacter' || cmd.kind === 'reset') {
        moveCam(new THREE.Vector3(0, center.y + 0.06, dist), center.clone());
      } else if (cmd.kind === 'bookmark' && cmd.bookmark) {
        setCameraProjection(cmd.bookmark.projection);
        moveCam(new THREE.Vector3(...cmd.bookmark.position), new THREE.Vector3(...cmd.bookmark.target), cmd.bookmark.zoom);
      }
    }

    // 4. Compute visibility map (hide hair/garments/footwear/accessories non-destructively)
    const hiddenMeshes: Record<string, boolean> = {};
    const categoryVisibility: Record<MeshCategory, boolean> = {
      body: true,
      shirt: !st.hideUpperClothing,
      hoodie: !st.hideUpperClothing,
      jacket: !st.hideUpperClothing,
      trousers: !st.hideLowerClothing,
      shorts: !st.hideLowerClothing,
      footwear: !st.hideFootwear,
      hair: !st.hideHair,
      accessories: !st.hideAccessories,
      eyes: true,
      other: true,
    };

    if (st.viewportMode === 'clothing') {
      if (st.clothingPreviewStyle === 'bodyUnder') {
        categoryVisibility.shirt = false;
        categoryVisibility.hoodie = false;
        categoryVisibility.jacket = false;
        categoryVisibility.trousers = false;
        categoryVisibility.shorts = false;
      } else if (st.clothingPreviewStyle === 'isolated' && st.isolatedGarmentName) {
        for (const m of collectCharacterMeshes(instance.object3D)) {
          if (m !== session.bodyMesh && m.name !== st.isolatedGarmentName) {
            hiddenMeshes[m.name] = true;
          }
        }
      }
    }

    // 5. Before / After Split Clipping & Comparison Mesh
    const clipPlanes: THREE.Plane[] = [];
    const cmpMesh = beforeCompareMeshRef.current;
    if (cmpMesh) {
      if (st.beforeAfterMode === 'off') {
        cmpMesh.visible = false;
      } else {
        const refBuf =
          st.beforeAfterMode === 'sessionStart'
            ? session.geometry.sessionStartBindPositions
            : session.geometry.originalBindPositions;
        const cmpPos = cmpMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
        (cmpPos.array as Float32Array).set(refBuf);
        cmpPos.needsUpdate = true;
        cmpMesh.geometry.computeVertexNormals();
        session.bodyMesh.updateWorldMatrix(true, false);
        cmpMesh.matrix.multiplyMatrices(invMountRef.current, session.bodyMesh.matrixWorld);
        cmpMesh.matrixAutoUpdate = false;
        cmpMesh.matrixWorldNeedsUpdate = true;
        cmpMesh.morphTargetInfluences = session.bodyMesh.morphTargetInfluences;

        if (st.beforeAfterMode === 'split') {
          const splitX = (st.beforeAfterSplitRatio - 0.5) * 0.7;
          clipPlanes.push(new THREE.Plane(new THREE.Vector3(1, 0, 0), -splitX));
          const cmpMat = cmpMesh.material as THREE.MeshStandardMaterial;
          cmpMat.clippingPlanes = [new THREE.Plane(new THREE.Vector3(-1, 0, 0), splitX)];
          cmpMat.opacity = 1;
          cmpMat.transparent = false;
          cmpMat.needsUpdate = true;
          cmpMesh.visible = true;
        } else {
          // Overlay reference ghost at identical camera/pose
          const cmpMat = cmpMesh.material as THREE.MeshStandardMaterial;
          cmpMat.clippingPlanes = [];
          cmpMat.transparent = true;
          cmpMat.opacity = 0.42;
          cmpMat.needsUpdate = true;
          cmpMesh.visible = true;
        }
      }
    }

    // 6. Apply DebugMaterialManager mode when style key changes
    const styleKey = JSON.stringify([
      curRev,
      st.viewportMode,
      st.keepOriginalSkin,
      st.clothingPreviewStyle,
      st.isolatedGarmentName,
      st.wireframeOpacity,
      st.hideHair,
      st.hideUpperClothing,
      st.hideLowerClothing,
      st.hideFootwear,
      st.hideAccessories,
      st.showMaskOverlay,
      st.showSymmetryOverlay,
      st.beforeAfterMode,
      st.beforeAfterSplitRatio,
    ]);

    if (styleKey !== lastStyleKeyRef.current) {
      lastStyleKeyRef.current = styleKey;
      const heatmapColors = new Map<THREE.Mesh, Float32Array>();
      let mode: Parameters<DebugMaterialManager['applyMode']>[0]['mode'];
      let clayAO = true;
      let wireStyle: 'overSolid' | 'wireframeOnly' = 'overSolid';

      const xrayOpacity = {
        body: 0.32,
        skeleton: 1.0,
        clothing: 0.5,
        hair: 0.45,
        accessories: 0.75,
        eyes: 0.85,
      };

      if (st.showSymmetryOverlay) {
        mode = 'symmetry';
        heatmapColors.set(session.bodyMesh, session.symmetry.buildSymmetryErrorColors());
      } else if (st.keepOriginalSkin && (st.viewportMode === 'clay' || st.viewportMode === 'solid')) {
        mode = 'original';
      } else if (st.viewportMode === 'clay') {
        mode = 'clay';
        clayAO = true;
        // Tint masked regions if any mask exists
        const effMask = session.mask.getEffectiveMask();
        let hasMask = false;
        for (let i = 0; i < effMask.length; i++) {
          if (effMask[i]! > 0.02) { hasMask = true; break; }
        }
        if (st.showMaskOverlay && hasMask) {
          mode = 'regions';
          heatmapColors.set(session.bodyMesh, session.mask.buildMaskOverlayColors());
        }
      } else if (st.viewportMode === 'solid') {
        mode = 'clay';
        clayAO = false;
      } else if (st.viewportMode === 'wireframe') {
        mode = 'wireframe';
        wireStyle = st.wireframeOpacity > 0.95 ? 'wireframeOnly' : 'overSolid';
      } else if (st.viewportMode === 'xray') {
        mode = 'xray';
      } else if (st.viewportMode === 'clothing') {
        if (st.clothingPreviewStyle === 'transparent') {
          mode = 'xray';
          xrayOpacity.body = 1.0;
          xrayOpacity.clothing = 0.38;
        } else if (st.clothingPreviewStyle === 'wireframe') {
          mode = 'wireframe';
        } else if (st.clothingPreviewStyle === 'clearance' || st.clothingPreviewStyle === 'collision') {
          mode = 'clothing';
          const meshes = collectCharacterMeshes(instance.object3D);
          const bodyData = evaluateDeformedMesh(session.bodyMesh);
          const garments = meshes
            .filter((m) => m !== session.bodyMesh && isClothingCategory(categorizeMesh(m)) && m.visible)
            .map((m) => evaluateDeformedMesh(m));
          const { heatmapByMesh } = analyzeGarmentClearance({
            body: bodyData,
            garments,
            boneMap: instance.boneMap,
            thresholds: { tightMm: 2, snugMm: 5, regularMm: 15, looseMm: 30 },
          });
          for (const [gm, col] of heatmapByMesh.entries()) {
            heatmapColors.set(gm, col);
          }
        } else {
          mode = 'original';
        }
      } else {
        mode = 'original';
      }

      matMgr.applyMode({
        mode,
        hiddenMeshes,
        categoryVisibility,
        clayAOEnabled: clayAO,
        wireframeStyle: wireStyle,
        wireframeThickness: 1.1,
        wireframeOpacity: st.wireframeOpacity,
        wireframeFrontOnly: false,
        wireframeShowHiddenEdges: false,
        xrayOpacity,
        normalDisplayMode: 'shaded',
        heatmapColors,
        heatmapShaded: true,
        clipPlanes,
      });
    }

    matMgr.syncTransforms(invMountRef.current);

    // Optional wireframe overlay on top of Clay / Solid / Textured
    if (wireOverlayMeshRef.current) {
      wireOverlayMeshRef.current.visible = st.wireframeOverlay && st.viewportMode !== 'wireframe';
      if (wireOverlayMeshRef.current.visible) {
        session.bodyMesh.updateWorldMatrix(true, false);
        wireOverlayMeshRef.current.matrix.multiplyMatrices(invMountRef.current, session.bodyMesh.matrixWorld);
        wireOverlayMeshRef.current.matrixAutoUpdate = false;
        wireOverlayMeshRef.current.matrixWorldNeedsUpdate = true;
        wireOverlayMeshRef.current.morphTargetInfluences = session.bodyMesh.morphTargetInfluences;
      }
    }

    // 7. Skeleton overlay in X-Ray mode
    skeletonRef.current?.update({
      visible: st.viewportMode === 'xray' || st.showXRaySkeleton,
      opacity: 0.95,
      showAxes: false,
      depthTest: false,
      selectedBoneName: st.selectedWeightBone,
      showBindPoseGhost: false,
    });

    // 8. Selection vertex points highlight
    if (selectionPointsRef.current) {
      const selIndices = session.selection.getSelectedVertexIndices();
      if (selIndices.length > 0 && (st.activeTool === 'select' || st.activeTool === 'vertexEdit' || st.activeTool === 'proportional' || st.wireframeShowVertices)) {
        const worldPos = session.geometry.computeWorldSpacePositions();
        const pts = new Float32Array(selIndices.length * 3);
        const v = new THREE.Vector3();
        for (let k = 0; k < selIndices.length; k++) {
          const vi = selIndices[k]!;
          v.set(worldPos[vi * 3]!, worldPos[vi * 3 + 1]!, worldPos[vi * 3 + 2]!).applyMatrix4(invMountRef.current);
          pts[k * 3] = v.x;
          pts[k * 3 + 1] = v.y;
          pts[k * 3 + 2] = v.z;
        }
        selectionPointsRef.current.geometry.setAttribute('position', new THREE.BufferAttribute(pts, 3));
        selectionPointsRef.current.visible = true;
      } else {
        selectionPointsRef.current.visible = false;
      }
    }

    // 9. Joint Preview markers (original vs proposed structural joints)
    if (jointPreviewGroupRef.current) {
      const jg = jointPreviewGroupRef.current;
      while (jg.children.length > 0) {
        const c = jg.children[0] as THREE.Mesh;
        jg.remove(c);
        c.geometry?.dispose();
        (c.material as THREE.Material)?.dispose();
      }
      const proposals = st.rigStatus?.proposals ?? [];
      if (st.showJointPreview && proposals.length > 0) {
        for (const p of proposals) {
          const origP = new THREE.Vector3(...p.originalWorldPos).applyMatrix4(invMountRef.current);
          const propP = new THREE.Vector3(...p.proposedWorldPos).applyMatrix4(invMountRef.current);

          const mOrig = new THREE.Mesh(
            new THREE.SphereGeometry(0.011, 10, 8),
            new THREE.MeshBasicMaterial({ color: '#45d1f0', depthTest: false }),
          );
          mOrig.position.copy(origP);
          jg.add(mOrig);

          const mProp = new THREE.Mesh(
            new THREE.SphereGeometry(0.013, 10, 8),
            new THREE.MeshBasicMaterial({ color: '#f5b342', depthTest: false }),
          );
          mProp.position.copy(propP);
          jg.add(mProp);
        }
      }
    }

    // 10. Measure caliper line
    if (measureLineRef.current) {
      const mr = st.measureReadout;
      if (mr.pointA && mr.pointB) {
        const a = new THREE.Vector3(...mr.pointA).applyMatrix4(invMountRef.current);
        const b = new THREE.Vector3(...mr.pointB).applyMatrix4(invMountRef.current);
        measureLineRef.current.geometry.setFromPoints([a, b]);
        measureLineRef.current.visible = true;
      } else {
        measureLineRef.current.visible = false;
      }
    }
  });

  return (
    <>
      {(viewportMode === 'clay' || viewportMode === 'solid') && (
        <>
          <ambientLight intensity={0.44} color="#ffffff" />
          <directionalLight position={[2.2, 3.6, 3.0]} intensity={1.38} color="#ffffff" />
          <directionalLight position={[-2.0, 1.4, -2.0]} intensity={0.28} color="#dfe4ff" />
        </>
      )}
    </>
  );
};

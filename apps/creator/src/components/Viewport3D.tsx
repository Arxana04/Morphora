import { sculptBob } from '../animeModels/bobBrush';
import {HeadView,useHeadView} from '../head/HeadView';
import {evaluateHead,restoreHead} from '@character-studio/character-assembler';
import { HairPanel } from './HairPanel';
import { previewMotion, useMotion } from '../runtime/alexMotion';
import { illustrate } from '../runtime/illustrateCharacter';
import { inspectionModes, type FaceMode } from '../runtime/anime';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import {
  Environment,
  Grid,
  Lightformer,
  OrbitControls,
  OrthographicCamera,
  PerspectiveCamera,
} from '@react-three/drei';
import * as THREE from 'three';
import type { CharacterInstance } from '@character-studio/character-assembler';
import {
  CameraViewPreset,
  LightingPreset,
  useCreatorStore,
} from '../store/useCreatorStore';
import { getCreatorAssembler } from '../runtime/runtimeBridge';
import {
  Bookmark,
  Box,
  Camera,
  Eye,
  Grid3X3,
  Maximize2,
  Minimize2,
  RotateCcw,
  Share2,
  Skull,
  Sun,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

const LIGHTING_PRESETS: Record<
  LightingPreset,
  {
    label: string;
    ambientIntensity: number;
    ambientColor: string;
    keyColor: string;
    keyIntensity: number;
    keyPos: [number, number, number];
    fillColor: string;
    fillIntensity: number;
    rimColor: string;
    rimIntensity: number;
    envIntensity: number;
  }
> = {
  neutralStudio: {
    label: 'Neutral Studio',
    ambientIntensity: 0.52,
    ambientColor: '#e8eaf4',
    keyColor: '#fff9f2',
    keyIntensity: 1.65,
    keyPos: [2.6, 4.2, 3.2],
    fillColor: '#d0dcff',
    fillIntensity: 0.92,
    rimColor: '#b5a2f4',
    rimIntensity: 0.95,
    envIntensity: 0.55,
  },
  outdoorDaylight: {
    label: 'Outdoor Daylight',
    ambientIntensity: 0.65,
    ambientColor: '#d9ecff',
    keyColor: '#fff6e0',
    keyIntensity: 2.8,
    keyPos: [3.8, 5.5, 2.8],
    fillColor: '#99c2ff',
    fillIntensity: 1.0,
    rimColor: '#e8f1ff',
    rimIntensity: 0.8,
    envIntensity: 0.8,
  },
  warmIndoor: {
    label: 'Warm Indoor',
    ambientIntensity: 0.4,
    ambientColor: '#ffdcb8',
    keyColor: '#ffc88a',
    keyIntensity: 2.0,
    keyPos: [2.0, 3.3, 2.5],
    fillColor: '#b8a8d8',
    fillIntensity: 0.65,
    rimColor: '#ffad70',
    rimIntensity: 0.9,
    envIntensity: 0.5,
  },
  nighttime: {
    label: 'Nighttime',
    ambientIntensity: 0.22,
    ambientColor: '#4c5f8f',
    keyColor: '#9ab7ff',
    keyIntensity: 1.45,
    keyPos: [-2.2, 3.8, 2.6],
    fillColor: '#2c3658',
    fillIntensity: 0.55,
    rimColor: '#9275e8',
    rimIntensity: 1.6,
    envIntensity: 0.35,
  },
};

function computeCameraTargetAndPosition(
  preset: CameraViewPreset,
  instance: CharacterInstance | null,
): { position: THREE.Vector3; target: THREE.Vector3 } {
  const height = instance?.config.body.height ?? 1.75;
  const centerY = height * 0.52;

  if (preset === 'face') {
    const headBone = instance?.boneMap.Head;
    const headPos = new THREE.Vector3(0, height * 0.89, 0);
    if (headBone) {
      headBone.getWorldPosition(headPos);
      headPos.y += 0.06;
    }
    return {
      target: headPos.clone(),
      position: new THREE.Vector3(headPos.x, headPos.y + 0.02, headPos.z + 0.56),
    };
  }

  if (preset === 'upperBody') {
    const target = new THREE.Vector3(0, height * 0.72, 0);
    return {
      target,
      position: new THREE.Vector3(0, height * 0.74, 1.35),
    };
  }

  const cast = instance?.config.body.assetId.startsWith('cast_');
  const dist = Math.max(2.75, height * (cast ? 2.12 : 1.85));
  const target = new THREE.Vector3(0, centerY, 0);

  switch (preset) {
    case 'left':
      return { target, position: new THREE.Vector3(-dist, centerY + 0.06, 0) };
    case 'right':
      return { target, position: new THREE.Vector3(dist, centerY + 0.06, 0) };
    case 'back':
      return { target, position: new THREE.Vector3(0, centerY + 0.06, -dist) };
    case 'threeQuarterLeft':
      return {
        target,
        position: new THREE.Vector3(-dist * 0.68, centerY + 0.12, dist * 0.73),
      };
    case 'threeQuarterRight':
      return {
        target,
        position: new THREE.Vector3(dist * 0.68, centerY + 0.12, dist * 0.73),
      };
    case 'top':
      return { target, position: new THREE.Vector3(0, height + dist * 0.85, 0.25) };
    case 'fullBody':
    case 'fit':
    case 'reset':
    case 'front':
    default:
      return { target, position: new THREE.Vector3(0, centerY + 0.06, dist) };
  }
}

interface CharacterSceneProps {
  faceMode: FaceMode;
  instanceRef: React.MutableRefObject<CharacterInstance | null>;
  controlsRef: React.MutableRefObject<React.ComponentRef<typeof OrbitControls> | null>;
  devAnatomyEnabled?: boolean;
  devAnatomyClay?: boolean;
  devAnatomyController?: React.ComponentType<import('../anatomy/AnatomyController').AnatomyControllerProps> | null;
  devSculptEnabled?: boolean;
  devSculptClay?: boolean;
  devSculptController?: React.ComponentType<import('../mesh-sculpt/SculptController').SculptControllerProps> | null;
  onSculptOverlayChange?: (overlay: {
    box: { x0: number; y0: number; x1: number; y1: number } | null;
    lasso: Array<[number, number]>;
  }) => void;
  activeInstance: CharacterInstance | null;
  onDevInstanceChange?: (inst: CharacterInstance | null) => void;
}

const isIllustratedBody = (id: string) =>
  id === 'cast_female_sakura_body' ||
  id === 'body_male_alex_v2' || id === 'body_female_anya_v2';

const CharacterScene: React.FC<CharacterSceneProps> = (props) => {
  const {
    instanceRef,
    controlsRef,
    faceMode,
    devAnatomyEnabled,
    devAnatomyClay,
    devSculptEnabled,
    devSculptClay,
    devSculptController: DevSculptController,
    onSculptOverlayChange,
    activeInstance,
    onDevInstanceChange,
  } = props;
  const DevAnatomyController = import.meta.env.DEV ? props.devAnatomyController : null;
  const { gl, camera } = useThree();
  const characterMountRef = useRef<THREE.Group>(null);
  const skeletonHelperRef = useRef<THREE.SkeletonHelper | null>(null);

  const editingHead = useCreatorStore(s=>s.selectedCategory==='face');
  const config = useCreatorStore((s) => s.config);
  const wireframe = useCreatorStore((s) => s.wireframe);
  const showSkeleton = useCreatorStore((s) => s.showSkeleton);
  const showGrid = useCreatorStore((s) => s.showGrid);
  const gridColor = useCreatorStore((s) => s.gridColor);
  const whiteRoom = useCreatorStore((s) => s.viewportBackground === '#ffffff');
  // Keep the grid visible when white lines and a white room are selected together.
  const [cellColor, sectionColor] =
    gridColor === 'black' ? ['#191a20', '#000000'] :
    whiteRoom ? ['#cbd0da', '#8992a4'] :
    gridColor === 'white' ? ['#ffffff', '#ffffff'] :
    ['#262936', '#3a3f54'];
  const showShadows = useCreatorStore((s) => s.showShadows);
  const lightingPreset = useCreatorStore((s) => s.lightingPreset);
  const cameraRequest = useCreatorStore((s) => s.cameraRequest);
  const cameraProjection = useCreatorStore((s) => s.cameraProjection);
  const setLoadingState = useCreatorStore((s) => s.setLoadingState);
  const setErrorMessage = useCreatorStore((s) => s.setErrorMessage);
  const setCapabilities = useCreatorStore((s) => s.setCapabilities);
  const setRenderStats = useCreatorStore((s) => s.setRenderStats);

  // Smooth camera transition target
  const transitionRef = useRef<{
    active: boolean;
    desiredPos: THREE.Vector3;
    desiredTarget: THREE.Vector3;
  }>({
    active: false,
    desiredPos: new THREE.Vector3(0, 0.95, 2.6),
    desiredTarget: new THREE.Vector3(0, 0.9, 0),
  });

  // Load or update character cleanly through ModularCharacterAssembler (never procedural!)
  const motion = useRef<ReturnType<typeof previewMotion> | null>(null);
  const anime = useRef<ReturnType<typeof illustrate> | null>(null);
  const suppressOutlineRef = useRef(false);
  const suppressAnimeOutline = React.useCallback((suppress: boolean) => {
    suppressOutlineRef.current = suppress;
  }, []);
  const setCameraProjection = useCreatorStore((s) => s.setCameraProjection);
  useEffect(() => () => { motion.current?.dispose(); motion.current = null; anime.current?.dispose(); anime.current = null; }, []);
  const loadedBodyKeyRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function syncCharacter() {
      const bodyKey = (config.body.assetId.startsWith('cast_') ? (config.appearance.eyeStyle ?? 'original') : '') + `${config.gender}:${config.body.assetId}@${config.body.assetVersion}:${JSON.stringify(config.slots)}`;
      try {
        const assembler = await getCreatorAssembler();
        const existing = assembler.getInstance();

        if (existing && loadedBodyKeyRef.current === bodyKey) {
          if(existing.config.head!==undefined || config.head!==undefined){
            const {head:oldHead,...oldBody}=existing.config;
            const {head:nextHead,...nextBody}=config;
            if(JSON.stringify(oldBody)===JSON.stringify(nextBody)){
              if(cancelled)return;
              existing.config.head=structuredClone(config.head);
              evaluateHead(existing.object3D,config);
              return;
            }
            restoreHead(existing.object3D);
          }
          // Fast incremental updates without reloading GLB
          for (const [k, v] of Object.entries(config.body.morphs)) {
            assembler.setMorph(k, v);
          }
          assembler.setProportions(config.body.proportions);
          assembler.setHeight(config.body.height);
          assembler.setSkinTone(config.appearance.skinTone);
          existing.face.setEyeStyle(config.appearance.eyeStyle);
          existing.setWireframe(useCreatorStore.getState().wireframe);

          // Sync config reference on instance
          Object.assign(existing.config, structuredClone(config));
          if (import.meta.env.DEV && !devSculptEnabled) {
            const [{ useSculptStore }, { applySculptSnapshotToInstance }] = await Promise.all([
              import('../mesh-sculpt/useSculptStore'),
              import('../mesh-sculpt/applyAppliedSculpt'),
            ]);
            const snap = useSculptStore.getState().appliedByCharacter[config.characterId];
            if (snap) applySculptSnapshotToInstance(existing, snap);
          }
          if(!cancelled && !devSculptEnabled) evaluateHead(existing.object3D,config);
          if (!cancelled) {
            const stats = existing.getStats();
            setRenderStats(stats);
          }
          return;
        }

        setLoadingState(true, 0.25);
        const inst = await assembler.loadCharacter(config);
        if (cancelled) return;

        if (import.meta.env.DEV && !devSculptEnabled) {
          const [{ useSculptStore }, { applySculptSnapshotToInstance }] = await Promise.all([
            import('../mesh-sculpt/useSculptStore'),
            import('../mesh-sculpt/applyAppliedSculpt'),
          ]);
          const snap = useSculptStore.getState().appliedByCharacter[config.characterId];
          if (snap) {
            restoreHead(inst.object3D);
            applySculptSnapshotToInstance(inst,snap);
            evaluateHead(inst.object3D,config);
          }
        }

        if (!loadedBodyKeyRef.current && config.body.assetId.startsWith('cast_')) {
          const { position, target } = computeCameraTargetAndPosition('fullBody', inst);
          transitionRef.current = { active:true, desiredPos:position, desiredTarget:target };
        }
        loadedBodyKeyRef.current = bodyKey;
        instanceRef.current = inst;
        if (import.meta.env.DEV && onDevInstanceChange) onDevInstanceChange(inst);
        inst.hair.wind = inst.hair.preview;

        if (characterMountRef.current) {
          motion.current?.dispose();
          motion.current = null;
          anime.current?.dispose();
          anime.current = null;
          characterMountRef.current.clear();
          characterMountRef.current.add(inst.object3D, inst.hair.debug);
          if (config.body.assetId === 'body_male_alex_v2') {
            motion.current = previewMotion(inst.object3D, setErrorMessage);
          }
          if (isIllustratedBody(config.body.assetId)) {
            anime.current = illustrate(inst.object3D, characterMountRef.current);
            inst.face.attachMaterials();
          }
        }

        // Character casts shadows onto the ground plane, without self-shadow artifacts on the anime face
        inst.object3D.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.isMesh) {
            mesh.castShadow = true;
            mesh.receiveShadow = false;
          }
        });
        inst.setWireframe(useCreatorStore.getState().wireframe);

        setCapabilities(inst.capabilities);
        setRenderStats(inst.getStats());
        setErrorMessage(null);
      } catch (err) {
        if ((err as Error)?.name === 'AbortError' || cancelled) return;
        setErrorMessage(err instanceof Error ? err.message : String(err));
      } finally {
        if (!cancelled) setLoadingState(false, 1);
      }
    }

    syncCharacter();
    return () => {
      cancelled = true;
    };
  }, [config, instanceRef, setCapabilities, setErrorMessage, setLoadingState, setRenderStats]);

  // Wireframe toggle
  useEffect(() => {
    instanceRef.current?.setWireframe(wireframe);
  }, [wireframe, instanceRef]);

  // SkeletonHelper toggle
  useEffect(() => {
    const mount = characterMountRef.current;
    const inst = instanceRef.current;
    if (skeletonHelperRef.current && mount) {
      mount.remove(skeletonHelperRef.current);
      skeletonHelperRef.current.dispose();
      skeletonHelperRef.current = null;
    }
    if (showSkeleton && inst && mount && inst.allBones.length > 0) {
      const helper = new THREE.SkeletonHelper(inst.object3D);
      helper.name = 'EditorSkeletonHelper';
      mount.add(helper);
      skeletonHelperRef.current = helper;
    }
  }, [showSkeleton, config.gender, config.body.assetId, instanceRef]);

  // Trigger camera transitions on preset button click
  useEffect(() => {
    const { position, target } = computeCameraTargetAndPosition(
      cameraRequest.preset,
      instanceRef.current,
    );
    if(cameraRequest.preset==='face'&&useHeadView.getState().side)position.copy(target).add(new THREE.Vector3(.56,.02,0));
    transitionRef.current = {
      active: true,
      desiredPos: position,
      desiredTarget: target,
    };
  }, [cameraRequest, instanceRef]);

  // FPS & draw call telemetry accumulator (throttled to ~2.5Hz)
  const perfRef = useRef({ frames: 0, elapsed: 0 });

  useFrame((_, delta) => {
    if (!devSculptEnabled) {
      motion.current?.update(delta);
      instanceRef.current?.face.update(delta);
      instanceRef.current?.hair.update(delta, _.camera.position.length());
    } else if (useMotion.getState().clip) {
      motion.current?.update(delta);
    }
    const closure = instanceRef.current?.face.closure;
    if (closure) anime.current?.eyes?.update(closure.x, closure.y, config.appearance.sakuraEyes);
    anime.current?.inspect(faceMode);
    anime.current?.update(_.size.width, _.size.height, delta, wireframe || (import.meta.env.DEV && suppressOutlineRef.current));
    // Camera preset smooth lerp
    if (transitionRef.current.active && controlsRef.current) {
      const alpha = Math.min(1, delta * 9);
      camera.position.lerp(transitionRef.current.desiredPos, alpha);
      controlsRef.current.target.lerp(transitionRef.current.desiredTarget, alpha);
      controlsRef.current.update();

      if (
        camera.position.distanceTo(transitionRef.current.desiredPos) < 0.005 &&
        controlsRef.current.target.distanceTo(transitionRef.current.desiredTarget) < 0.005
      ) {
        camera.position.copy(transitionRef.current.desiredPos);
        controlsRef.current.target.copy(transitionRef.current.desiredTarget);
        controlsRef.current.update();
        transitionRef.current.active = false;
      }
    }

    // Periodic render stats update
    perfRef.current.frames += 1;
    perfRef.current.elapsed += delta;
    if (perfRef.current.elapsed >= 0.4) {
      const fps = Math.round(perfRef.current.frames / perfRef.current.elapsed);
      const instStats = instanceRef.current?.getStats();
      setRenderStats({
        fps,
        drawCalls: gl.info.render.calls,
        triangles: instStats?.triangles ?? gl.info.render.triangles,
        meshes: instStats?.meshes ?? 0,
        materials: instStats?.materials ?? 0,
        bones: instStats?.bones ?? 0,
        estimatedTextureBytes: instStats?.estimatedTextureBytes ?? 0,
      });
      perfRef.current.frames = 0;
      perfRef.current.elapsed = 0;
    }
  });

  const lightCfg = LIGHTING_PRESETS[lightingPreset];

  return (
    <>
      {editingHead&&!devSculptEnabled&&<HeadView instance={instanceRef.current}/>}
      {cameraProjection === 'perspective' ? (
        <PerspectiveCamera makeDefault position={[0, 0.96, 3.25]} fov={38} near={0.05} far={100} />
      ) : (
        <OrthographicCamera makeDefault position={[0, 0.96, 4.5]} zoom={240} near={0.05} far={100} />
      )}

      <OrbitControls
        ref={controlsRef}
        makeDefault
        enableDamping
        dampingFactor={0.08}
        enablePan
        enableZoom={false}
        minDistance={0.18}
        maxDistance={12}
        target={[0, 0.9, 0]}
        onStart={() => {
          // Cancel automatic camera transition as soon as user orbits/pans/zooms
          transitionRef.current.active = false;
        }}
      />

      {/* Local GPU Environment (no external network HDRI fetch); disabled in Solid Clay View */}
      {!(devAnatomyClay || devSculptClay) && (
        <>
          <Environment resolution={128} frames={1} environmentIntensity={lightCfg.envIntensity}>
            <Lightformer
              form="rect"
              intensity={2.2}
              color="#ffffff"
              position={[0, 4, 3]}
              scale={[6, 3, 1]}
              rotation={[Math.PI / 4, 0, 0]}
            />
            <Lightformer
              form="rect"
              intensity={1.1}
              color="#b5a2f4"
              position={[-4, 2, -2]}
              scale={[4, 4, 1]}
              rotation={[0, Math.PI / 2, 0]}
            />
            <Lightformer
              form="rect"
              intensity={0.9}
              color="#dbe7ff"
              position={[4, 2, 0]}
              scale={[4, 4, 1]}
              rotation={[0, -Math.PI / 2, 0]}
            />
          </Environment>

          {/* Studio 3-Point Lighting Rig */}
          <ambientLight intensity={lightCfg.ambientIntensity} color={lightCfg.ambientColor} />
          <directionalLight
            position={lightCfg.keyPos}
            intensity={lightCfg.keyIntensity}
            color={lightCfg.keyColor}
            castShadow={showShadows}
            shadow-mapSize={[1024, 1024]}
            shadow-bias={-0.0005}
            shadow-camera-near={0.5}
            shadow-camera-far={15}
            shadow-camera-left={-2}
            shadow-camera-right={2}
            shadow-camera-top={2.8}
            shadow-camera-bottom={-0.5}
          />
          <directionalLight
            position={[-3, 1.8, 2.2]}
            intensity={lightCfg.fillIntensity}
            color={lightCfg.fillColor}
          />
          <directionalLight
            position={[0, 0.9, 3.2]}
            intensity={0.22}
            color="#fff9f5"
          />
          <directionalLight
            position={[0.4, 2.5, -3.2]}
            intensity={lightCfg.rimIntensity}
            color={lightCfg.rimColor}
          />
        </>
      )}

      {/* Ground Plane + Grid */}
      {showShadows && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.001, 0]} receiveShadow>
          <circleGeometry args={[6, 48]} />
          <shadowMaterial opacity={0.34} />
        </mesh>
      )}

      {showGrid && (
        <Grid
          key={`ground-grid-${cellColor}`}
          args={[10, 10]}
          cellSize={0.25}
          cellThickness={0.5}
          cellColor={cellColor}
          sectionSize={1}
          sectionThickness={1}
          sectionColor={sectionColor}
          fadeDistance={9}
          fadeStrength={1.5}
          position={[0, 0, 0]}
        />
      )}

      {/* Character Mount Root */}
      <group ref={characterMountRef} name="CharacterViewportMount" onPointerDown={import.meta.env.DEV && config.body.assetId === 'cast_female_sakura_body' ? sculptBob : undefined} />

      {/* Developer-only Anatomy View 3D Controller */}
      {import.meta.env.DEV && devAnatomyEnabled && !devSculptEnabled && DevAnatomyController && (
        <DevAnatomyController
          instance={activeInstance}
          characterMount={characterMountRef}
          controlsRef={controlsRef}
          suppressAnimeOutline={suppressAnimeOutline}
          setCameraProjection={setCameraProjection}
          cameraProjection={cameraProjection}
        />
      )}

      {/* Developer-only Mesh Sculpt 3D Controller */}
      {import.meta.env.DEV && devSculptEnabled && DevSculptController && (
        <DevSculptController
          instance={activeInstance}
          characterMount={characterMountRef}
          controlsRef={controlsRef}
          suppressAnimeOutline={suppressAnimeOutline}
          setCameraProjection={setCameraProjection}
          cameraProjection={cameraProjection}
          onViewportSelectionOverlay={onSculptOverlayChange}
        />
      )}
    </>
  );
};

export function StudioCanvas({ children, camera }: React.PropsWithChildren<Pick<React.ComponentProps<typeof Canvas>, 'camera'>>) {
  const dpr = useCreatorStore((s) => s.dpr);
  return (
    <Canvas shadows dpr={dpr} camera={camera}
      gl={{ antialias: true, preserveDrawingBuffer: true, toneMapping: THREE.ACESFilmicToneMapping }}>
      {children}
    </Canvas>
  );
}

interface Viewport3DProps {
  onQuickSave?: () => void;
  onQuickExport?: () => void;
  devAnatomyEnabled?: boolean;
  devAnatomyClay?: boolean;
  onToggleDevAnatomy?: () => void;
  devSculptEnabled?: boolean;
  devSculptClay?: boolean;
  onToggleDevSculpt?: () => void;
  onDevInstanceChange?: (inst: CharacterInstance | null) => void;
}

export const Viewport3D: React.FC<Viewport3DProps> = ({
  onQuickSave,
  onQuickExport,
  devAnatomyEnabled,
  devAnatomyClay,
  onToggleDevAnatomy,
  devSculptEnabled,
  devSculptClay,
  onToggleDevSculpt,
  onDevInstanceChange,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const instanceRef = useRef<CharacterInstance | null>(null);
  const [devActiveInst, setDevActiveInst] = useState<CharacterInstance | null>(null);
  const [devViewportMods, setDevViewportMods] = useState<null | {
    Controller: React.ComponentType<import('../anatomy/AnatomyController').AnatomyControllerProps>;
    Labels: React.ComponentType;
  }>(null);
  const [devSculptMods, setDevSculptMods] = useState<null | {
    Controller: React.ComponentType<import('../mesh-sculpt/SculptController').SculptControllerProps>;
    Overlay: React.ComponentType<{
      selectionOverlay: {
        box: { x0: number; y0: number; x1: number; y1: number } | null;
        lasso: Array<[number, number]>;
      };
    }>;
  }>(null);
  const [sculptSelectionOverlay, setSculptSelectionOverlay] = useState<{
    box: { x0: number; y0: number; x1: number; y1: number } | null;
    lasso: Array<[number, number]>;
  }>({ box: null, lasso: [] });
  const handleDevInst = React.useCallback((inst: CharacterInstance | null) => {
    setDevActiveInst(inst);
    onDevInstanceChange?.(inst);
  }, [onDevInstanceChange]);

  useEffect(() => {
    if (!import.meta.env.DEV || !devAnatomyEnabled || devViewportMods) return;
    let cancelled = false;
    void Promise.all([
      import('../anatomy/AnatomyController'),
      import('../anatomy/AnatomyLabelsOverlay'),
    ]).then(([ctrlMod, lblMod]) => {
      if (!cancelled) {
        setDevViewportMods({
          Controller: ctrlMod.AnatomyController,
          Labels: lblMod.AnatomyLabelsOverlay,
        });
      }
    });
    return () => { cancelled = true; };
  }, [devAnatomyEnabled, devViewportMods]);

  useEffect(() => {
    if (!import.meta.env.DEV || !devSculptEnabled || devSculptMods) return;
    let cancelled = false;
    void Promise.all([
      import('../mesh-sculpt/SculptController'),
      import('../mesh-sculpt/SculptViewportOverlay'),
    ]).then(([ctrlMod, ovMod]) => {
      if (!cancelled) {
        setDevSculptMods({
          Controller: ctrlMod.SculptController,
          Overlay: ovMod.SculptViewportOverlay,
        });
      }
    });
    return () => { cancelled = true; };
  }, [devSculptEnabled, devSculptMods]);
  const controlsRef = useRef<React.ComponentRef<typeof OrbitControls> | null>(null);
  const bodyId = useCreatorStore((s) => s.config.body.assetId);
  const inspectionLabel = bodyId === 'body_female_anya_v2' ? 'Anya shading inspection' : 'Alex shading inspection';
  const [faceMode,setFaceMode]=useState<FaceMode>('Composite');
  useEffect(() => setFaceMode('Composite'), [bodyId]);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const cameraProjection = useCreatorStore((s) => s.cameraProjection);
  const setCameraProjection = useCreatorStore((s) => s.setCameraProjection);
  const triggerCameraPreset = useCreatorStore((s) => s.triggerCameraPreset);
  const lightingPreset = useCreatorStore((s) => s.lightingPreset);
  const setLightingPreset = useCreatorStore((s) => s.setLightingPreset);
  const wireframe = useCreatorStore((s) => s.wireframe);
  const setWireframe = useCreatorStore((s) => s.setWireframe);
  const showSkeleton = useCreatorStore((s) => s.showSkeleton);
  const setShowSkeleton = useCreatorStore((s) => s.setShowSkeleton);
  const showGrid = useCreatorStore((s) => s.showGrid);
  const setShowGrid = useCreatorStore((s) => s.setShowGrid);
  const gridColor = useCreatorStore((s) => s.gridColor);
  const setGridColor = useCreatorStore((s) => s.setGridColor);
  const showShadows = useCreatorStore((s) => s.showShadows);
  const setShowShadows = useCreatorStore((s) => s.setShowShadows);
  const viewportBackground = useCreatorStore((s) => s.viewportBackground);
  const setViewportBackground = useCreatorStore((s) => s.setViewportBackground);
  const previousRoom = useRef('#101116');
  const isWhiteRoom = viewportBackground === '#ffffff';
  const isLoadingCharacter = useCreatorStore((s) => s.isLoadingCharacter);
  const errorMessage = useCreatorStore((s) => s.errorMessage);
  const setErrorMessage = useCreatorStore((s) => s.setErrorMessage);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Trackpad & wheel ergonomics:
  // - Two-finger slide (wheel without ctrlKey) pans camera & target without zooming
  // - Pinch-to-zoom (wheel with ctrlKey on macOS trackpads) zooms smoothly toward target
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const applyZoom = (factor: number) => {
      const ctrl = controlsRef.current;
      if (!ctrl) return;
      const cam = ctrl.object;
      if ((cam as THREE.PerspectiveCamera).isPerspectiveCamera) {
        const offset = cam.position.clone().sub(ctrl.target);
        const dist = offset.length();
        const nextDist = Math.min(12, Math.max(0.18, dist * factor));
        offset.setLength(nextDist);
        cam.position.copy(ctrl.target).add(offset);
      } else {
        const ortho = cam as THREE.OrthographicCamera;
        ortho.zoom = Math.min(2000, Math.max(40, ortho.zoom / factor));
        ortho.updateProjectionMatrix();
      }
      ctrl.update();
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const ctrl = controlsRef.current;
      if (!ctrl) return;

      if (e.ctrlKey || e.metaKey) {
        // Pinch-to-zoom (or Ctrl/Cmd + wheel)
        const zoomFactor = Math.exp(e.deltaY * 0.008);
        applyZoom(zoomFactor);
      } else {
        // Two-finger slide -> Pan without zooming
        const cam = ctrl.object;
        const dist = cam.position.distanceTo(ctrl.target);
        const panScale = Math.max(0.0008, dist * 0.0014);

        const right = new THREE.Vector3();
        const up = new THREE.Vector3();
        cam.updateMatrixWorld();
        right.setFromMatrixColumn(cam.matrixWorld, 0);
        up.setFromMatrixColumn(cam.matrixWorld, 1);

        const panOffset = new THREE.Vector3()
          .addScaledVector(right, e.deltaX * panScale)
          .addScaledVector(up, -e.deltaY * panScale);

        cam.position.add(panOffset);
        ctrl.target.add(panOffset);
        ctrl.update();
      }
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const stepZoom = (factor: number) => {
    const ctrl = controlsRef.current;
    if (!ctrl) return;
    const cam = ctrl.object;
    if ((cam as THREE.PerspectiveCamera).isPerspectiveCamera) {
      const offset = cam.position.clone().sub(ctrl.target);
      const nextDist = Math.min(12, Math.max(0.18, offset.length() * factor));
      offset.setLength(nextDist);
      cam.position.copy(ctrl.target).add(offset);
    } else {
      const ortho = cam as THREE.OrthographicCamera;
      ortho.zoom = Math.min(2000, Math.max(40, ortho.zoom / factor));
      ortho.updateProjectionMatrix();
    }
    ctrl.update();
  };

  const toggleFullscreen = async () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      await containerRef.current.requestFullscreen().catch(() => {});
    } else {
      await document.exitFullscreen().catch(() => {});
    }
  };

  const cameraPresets: Array<{ id: CameraViewPreset; label: string }> = useMemo(
    () => [
      { id: 'front', label: 'Front' },
      { id: 'left', label: 'Left' },
      { id: 'right', label: 'Right' },
      { id: 'back', label: 'Back' },
      { id: 'threeQuarterLeft', label: '3/4 L' },
      { id: 'threeQuarterRight', label: '3/4 R' },
      { id: 'top', label: 'Top' },
    ],
    [],
  );

  const focusPresets: Array<{ id: CameraViewPreset; label: string }> = useMemo(
    () => [
      { id: 'fullBody', label: 'Full' },
      { id: 'upperBody', label: 'Upper' },
      { id: 'face', label: 'Face' },
      { id: 'fit', label: 'Fit' },
    ],
    [],
  );

  return (
    <div className="flex-1 h-full flex flex-col bg-[#101116] px-3 pt-2.5 pb-1.5 min-w-0 select-none">
      <div
        ref={containerRef}
        data-testid="viewport-container"
        className="relative flex-1 min-h-0 rounded-xl border border-[#30333E] overflow-hidden"
        style={{ backgroundColor: viewportBackground }}
      >
        <StudioCanvas>
          <color attach="background" args={[viewportBackground]} />
          <CharacterScene
            faceMode={faceMode}
            instanceRef={instanceRef}
            controlsRef={controlsRef}
            devAnatomyEnabled={devAnatomyEnabled}
            devAnatomyClay={devAnatomyClay}
            {...(import.meta.env.DEV && { devAnatomyController: devViewportMods?.Controller ?? null })}
            devSculptEnabled={devSculptEnabled}
            devSculptClay={devSculptClay}
            devSculptController={devSculptMods?.Controller ?? null}
            onSculptOverlayChange={setSculptSelectionOverlay}
            activeInstance={devActiveInst}
            onDevInstanceChange={import.meta.env.DEV ? handleDevInst : undefined}
          />
        </StudioCanvas>

        {import.meta.env.DEV && devAnatomyEnabled && !devSculptEnabled && devViewportMods && <devViewportMods.Labels />}
        {import.meta.env.DEV && devSculptEnabled && devSculptMods && (
          <devSculptMods.Overlay selectionOverlay={sculptSelectionOverlay} />
        )}

        {/* Top Viewport Controls Overlay */}
        <div className="pointer-events-none absolute top-2.5 left-2.5 right-2.5 flex flex-wrap items-start justify-between gap-2">
          {/* Camera Angle & Focus Presets */}
          <div className="pointer-events-auto flex flex-wrap items-center gap-1 rounded border border-[#30333E] bg-[#171920]/90 px-1.5 py-1 backdrop-blur-sm">
            <span className="px-1 text-[10px] font-medium uppercase tracking-wider text-[#9296A5] flex items-center gap-1">
              <Camera className="w-3 h-3 text-[#9275E8]" /> View
            </span>
            {cameraPresets.map((p) => (
              <button
                key={p.id}
                type="button"
                data-testid={`cam-preset-${p.id}`}
                onClick={() => triggerCameraPreset(p.id)}
                className="px-1.5 py-0.5 text-[11px] rounded text-[#F1F1F5] hover:bg-[#30333E] transition-colors cursor-pointer"
              >
                {p.label}
              </button>
            ))}
            <span className="h-3.5 w-px bg-[#30333E] mx-0.5" />
            {focusPresets.map((p) => (
              <button
                key={p.id}
                type="button"
                data-testid={`cam-focus-${p.id}`}
                onClick={() => triggerCameraPreset(p.id)}
                className="px-1.5 py-0.5 text-[11px] rounded text-[#B5A2F4] hover:bg-[#9275E8]/20 transition-colors cursor-pointer"
              >
                {p.label}
              </button>
            ))}
            <button
              type="button"
              title="Zoom In"
              data-testid="cam-zoom-in"
              onClick={() => stepZoom(0.78)}
              className="p-1 rounded text-[#9296A5] hover:text-[#F1F1F5] hover:bg-[#30333E] cursor-pointer"
            >
              <ZoomIn className="w-3 h-3" />
            </button>
            <button
              type="button"
              title="Zoom Out"
              data-testid="cam-zoom-out"
              onClick={() => stepZoom(1.28)}
              className="p-1 rounded text-[#9296A5] hover:text-[#F1F1F5] hover:bg-[#30333E] cursor-pointer"
            >
              <ZoomOut className="w-3 h-3" />
            </button>
            <button
              type="button"
              title="Reset Camera"
              data-testid="cam-reset"
              onClick={() => triggerCameraPreset('reset')}
              className="p-1 rounded text-[#9296A5] hover:text-[#F1F1F5] hover:bg-[#30333E] cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          </div>

          {/* Right Side: Inspection Tools + Floating Share & Save Quick Actions */}
          <div className="pointer-events-auto flex flex-col items-start gap-1.5">
            <div className="flex items-center gap-1.5">
              <div className="flex items-center gap-1 rounded border border-[#30333E] bg-[#171920]/90 px-1.5 py-1 backdrop-blur-sm">
                <button
                  type="button"
                  data-testid="toggle-projection"
                  onClick={() =>
                    setCameraProjection(
                      cameraProjection === 'perspective' ? 'orthographic' : 'perspective',
                    )
                  }
                  className="px-2 py-0.5 text-[11px] rounded border border-[#30333E] text-[#F1F1F5] hover:border-[#9275E8] cursor-pointer"
                  title="Switch Perspective / Orthographic Camera"
                >
                  {cameraProjection === 'perspective' ? 'Persp' : 'Ortho'}
                </button>

              <div className="flex items-center gap-1 pl-1">
                <Sun className="w-3 h-3 text-[#9296A5]" />
                <select
                  aria-label="Lighting preset"
                  data-testid="lighting-preset-select"
                  value={lightingPreset}
                  onChange={(e) => setLightingPreset(e.target.value as LightingPreset)}
                  className="bg-[#1D2029] text-[11px] text-[#F1F1F5] border border-[#30333E] rounded px-1.5 py-0.5 focus:outline-none focus:border-[#9275E8]"
                >
                  {Object.entries(LIGHTING_PRESETS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>

              <span className="h-3.5 w-px bg-[#30333E] mx-0.5" />

              {import.meta.env.DEV && isIllustratedBody(bodyId) && (
                <select aria-label={inspectionLabel} title={inspectionLabel} value={faceMode}
                  onChange={e=>setFaceMode(e.target.value as FaceMode)}
                  className="max-w-28 bg-[#1D2029] text-[11px] text-[#F1F1F5] border border-[#30333E] rounded px-1 py-0.5">
                  {inspectionModes.map(mode=><option key={mode}>{mode}</option>)}
                </select>
              )}
              <button
                type="button"
                data-testid="toggle-wireframe"
                onClick={() => setWireframe(!wireframe)}
                className={`px-1.5 py-0.5 text-[11px] rounded flex items-center gap-1 cursor-pointer ${
                  wireframe
                    ? 'bg-[#9275E8] text-[#101116] font-medium'
                    : 'text-[#9296A5] hover:text-[#F1F1F5] hover:bg-[#30333E]'
                }`}
                title="Toggle Wireframe Mode"
              >
                <Box className="w-3 h-3" /> Wire
              </button>

              <button
                type="button"
                data-testid="toggle-skeleton"
                onClick={() => setShowSkeleton(!showSkeleton)}
                className={`px-1.5 py-0.5 text-[11px] rounded flex items-center gap-1 cursor-pointer ${
                  showSkeleton
                    ? 'bg-[#9275E8] text-[#101116] font-medium'
                    : 'text-[#9296A5] hover:text-[#F1F1F5] hover:bg-[#30333E]'
                }`}
                title="Toggle Rig Skeleton Visualization"
              >
                <Skull className="w-3 h-3" /> Rig
              </button>

              <button
                type="button"
                data-testid="toggle-grid"
                onClick={() => setShowGrid(!showGrid)}
                className={`p-1 rounded cursor-pointer ${
                  showGrid
                    ? 'text-[#B5A2F4] bg-[#9275E8]/15'
                    : 'text-[#9296A5] hover:text-[#F1F1F5]'
                }`}
                title="Toggle Ground Grid"
              >
                <Grid3X3 className="w-3.5 h-3.5" />
              </button>

              {showGrid && (
                <div className="flex items-center gap-0.5 border border-[#30333E] rounded p-0.5 bg-[#101116]">
                  <button
                    type="button"
                    data-testid="grid-color-black"
                    aria-pressed={gridColor === 'black'}
                    onClick={() => setGridColor(gridColor === 'black' ? 'default' : 'black')}
                    title="Set Ground Grid Color to Black (click again for default)"
                    className={`px-1 py-0.5 text-[10px] rounded leading-none cursor-pointer ${
                      gridColor === 'black'
                        ? 'bg-[#000000] text-[#F1F1F5] border border-[#9275E8]'
                        : 'text-[#9296A5] hover:text-[#F1F1F5]'
                    }`}
                  >
                    B
                  </button>
                  <button
                    type="button"
                    data-testid="grid-color-white"
                    onClick={() => setGridColor(gridColor === 'white' ? 'default' : 'white')}
                    aria-pressed={gridColor === 'white'}
                    title="White grid lines (click again for default)"
                    className={`px-1 py-0.5 text-[10px] rounded leading-none cursor-pointer ${
                      gridColor === 'white'
                        ? 'bg-[#ffffff] text-[#101116] font-semibold'
                        : 'text-[#9296A5] hover:text-[#F1F1F5]'
                    }`}
                  >
                    W
                  </button>
                </div>
              )}

              <button
                type="button"
                data-testid="toggle-shadows"
                onClick={() => setShowShadows(!showShadows)}
                className={`p-1 rounded cursor-pointer ${
                  showShadows
                    ? 'text-[#B5A2F4] bg-[#9275E8]/15'
                    : 'text-[#9296A5] hover:text-[#F1F1F5]'
                }`}
                title="Toggle Shadows"
              >
                <Eye className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                data-testid="toggle-fullscreen"
                onClick={toggleFullscreen}
                className="p-1 rounded text-[#9296A5] hover:text-[#F1F1F5] hover:bg-[#30333E] cursor-pointer"
                title="Fullscreen Viewport"
              >
                {isFullscreen ? (
                  <Minimize2 className="w-3.5 h-3.5" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            {(onQuickExport || onQuickSave) && (
              <div className="flex items-center gap-1 rounded-full border border-[#30333E] bg-[#171920]/90 px-1.5 py-1 backdrop-blur-sm">
                {onQuickExport && (
                  <button
                    type="button"
                    onClick={onQuickExport}
                    title="Export Character"
                    className="p-1 rounded-full text-[#F1F1F5] hover:bg-[#30333E] cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                  </button>
                )}
                {onQuickSave && (
                  <button
                    type="button"
                    onClick={onQuickSave}
                    title="Save Character Bookmark"
                    className="p-1 rounded-full text-[#F1F1F5] hover:bg-[#30333E] cursor-pointer"
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
            </div>

            {import.meta.env.DEV && onToggleDevAnatomy && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  data-testid="btn-dev-view"
                  aria-pressed={Boolean(devAnatomyEnabled)}
                  onClick={onToggleDevAnatomy}
                  title="Toggle Developer Anatomy View (Shift+A)"
                  className={`flex items-center gap-1.5 rounded border px-2.5 py-1 text-[11px] font-medium backdrop-blur-sm transition-colors cursor-pointer ${
                    devAnatomyEnabled
                      ? 'border-[#B5A2F4] bg-[#9275E8] text-[#101116]'
                      : 'border-[#30333E] bg-[#171920]/90 text-[#B5A2F4] hover:border-[#9275E8] hover:text-[#F1F1F5]'
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${devAnatomyEnabled ? 'bg-[#101116]' : 'bg-[#9275E8]'}`} />
                  <span>Dev View</span>
                </button>
                {onToggleDevSculpt && (
                  <button
                    type="button"
                    data-testid="btn-mesh-sculpt"
                    aria-pressed={Boolean(devSculptEnabled)}
                    onClick={onToggleDevSculpt}
                    title="Toggle Mesh Sculpt Engine (Shift+S)"
                    className={`flex items-center gap-1.5 rounded border px-2.5 py-1 text-[11px] font-medium backdrop-blur-sm transition-colors cursor-pointer ${
                      devSculptEnabled
                        ? 'border-[#B5A2F4] bg-[#9275E8] text-[#101116]'
                        : 'border-[#30333E] bg-[#171920]/90 text-[#B5A2F4] hover:border-[#9275E8] hover:text-[#F1F1F5]'
                    }`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${devSculptEnabled ? 'bg-[#101116]' : 'bg-[#9275E8]'}`} />
                    <span>Mesh Sculpt</span>
                  </button>
                )}
              </div>
            )}
            <button
              type="button"
              data-testid="btn-white-room"
              aria-pressed={isWhiteRoom}
              onClick={() => {
                if (!isWhiteRoom) previousRoom.current = viewportBackground;
                setViewportBackground(isWhiteRoom ? previousRoom.current : '#ffffff');
              }}
              className={`pointer-events-auto flex items-center gap-1.5 rounded border px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors ${
                isWhiteRoom
                  ? 'border-[#9275E8] bg-white text-[#101116]'
                  : 'border-[#30333E] bg-[#171920]/90 text-[#F1F1F5] hover:border-[#9275E8]'
              }`}
            >
              <span className="h-2 w-2 rounded-full border border-[#9296A5] bg-white" />
              White room
            </button>
          </div>
        </div>

        {!isLoadingCharacter && instanceRef.current && (
          <div key={instanceRef.current.object3D.uuid} className="absolute bottom-3 right-3 flex max-h-[75%] flex-col items-end gap-2 overflow-y-auto">
            <HairPanel hair={instanceRef.current.hair} />
            <BlinkPanel face={instanceRef.current.face} />
          </div>
        )}

        {/* Loading Indicator */}
        {isLoadingCharacter && (
          <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded border border-[#30333E] bg-[#171920]/95 px-3 py-1.5 text-xs text-[#F1F1F5]">
            <span className="h-2 w-2 rounded-full bg-[#9275E8] animate-pulse" />
            Loading character assets...
          </div>
        )}

        {/* Error Alert Banner */}
        {errorMessage && (
          <div
            data-testid="viewport-error"
            className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2 rounded border border-red-500/50 bg-[#1D2029]/95 px-3 py-2 text-xs text-red-200"
          >
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              className="text-red-300 hover:text-white underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}
      </div>

      {/* 360° Viewport Caption */}
      <div className="pt-1.5 flex items-center justify-center gap-1.5 text-[11px] text-[#9296A5]">
        <RotateCcw className="w-3 h-3 text-[#9275E8]" />
        <span>360° viewport</span>
      </div>
    </div>
  );
};

function BlinkPanel({ face }: { face: CharacterInstance['face'] }) {
  const [automatic, setAutomatic] = useState(face.automatic);
  const [speed, setSpeed] = useState(1);
  const [lid, setLid] = useState(0);
  return (
    <details className="rounded-lg border border-[#393B49] bg-[#171920]/95 text-xs text-[#F1F1F5] shadow-lg">
      <summary className="cursor-pointer px-3 py-2">Facial animation</summary>
      <div className="grid w-60 gap-3 px-3 pb-3">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={automatic} onChange={e => setAutomatic(face.automatic = e.target.checked)} />
          Automatic blinking
        </label>
        <div className="flex gap-1">
          {(['both', 'left', 'right'] as const).map((side, i) => (
            <button key={side} type="button" className="grow rounded bg-[#343646] py-2 hover:bg-[#58478C]"
              onClick={() => face.blink(side)}>{['Blink now', 'Left eye', 'Right eye'][i]}</button>
          ))}
        </div>
        <label>Blink speed · {speed.toFixed(2)}×
          <input className="block w-full" type="range" min=".25" max="2" step=".05" value={speed}
            onChange={e => { setSpeed(+e.target.value); face.duration = .2 / +e.target.value; }} />
        </label>
        <label>Eyelid closure · {Math.round(lid * 100)}%
          <input className="block w-full" type="range" min="0" max="1" step=".01" value={lid}
            onChange={e => setLid(face.manual.left = face.manual.right = +e.target.value)} />
        </label>
        <button type="button" className="text-[#BCA6FF]" onClick={() => {
          face.reset(); face.duration = .2; face.automatic = true;
          setSpeed(1); setAutomatic(true); setLid(0);
        }}>Reset facial animation</button>
      </div>
    </details>
  );
}

import { selectedStudioConfig, pickerBodies } from '../store/newStudioConfig';
import { BEAST_BODY, beastZoom } from '../nonHuman/beastView';
import { ninjaCardPose } from '../aniguard/idle';
import {CharacterDialogue} from '../presence/CharacterDialogue';
import {director,useDialogue} from '../presence/director';
import { usePictureModel } from '../pictureModel/session';
import { updateMovingHair } from '@character-studio/character-exporter';
import { ATTACK } from '../aniguard/attack';
import { useStudioWheel } from './useStudioWheel';
import {createHeadView} from '../runtime/headView';
import { Appearance } from './StudioTheme';
import { PoseHandles } from './PoseHandles';
import { isIllustratedBody, ViewportBar } from './ViewportBar';
import { sprintSpeed, previewMotion, useMotion, tapAttack } from '../runtime/alexMotion';
import { illustrateWithoutBakedInk } from '@character-studio/material-system';
import { type FaceMode } from '../runtime/anime';
import { tintHairInk, tintCropInk } from '../runtime/hairInk';
import { realize } from '../runtime/realistic';
import React, { useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { registerViewport } from '../agent/viewportHandle';
import { propManager } from '../runtime/props';
import { afterMotion, beforeMotion, usePosing } from '../runtime/posing';
import { bindTissue, moveTissue } from '../runtime/tissueView';
import { ReferenceOverlay } from './ReferenceOverlay';
import {
  Grid,
  OrbitControls,
  OrthographicCamera,
  PerspectiveCamera,
} from '@react-three/drei';
import * as THREE from 'three';
import type { CharacterInstance } from '@character-studio/character-assembler';
import { outfitSignature } from '@character-studio/character-assembler';
import type { CharacterLook } from '@character-studio/shared-types';
import {
  CameraViewPreset,
  useCreatorStore,
} from '../store/useCreatorStore';
import { getCreatorAssembler, getCreatorRuntime, adoptPreview } from '../runtime/runtimeBridge';
import { keepWholePixels } from '../runtime/wholePixels';

import { StudioLights } from './StudioLights';
import { RealisticStage } from './RealisticStage';

function computeCameraTargetAndPosition(
  preset: CameraViewPreset,
  instance: CharacterInstance | null,
  castHeight?: number,
): { position: THREE.Vector3; target: THREE.Vector3 } {
  const height = castHeight ?? instance?.config.body.height ?? 1.75;
  const centerY = height * 0.52;

  if (preset === 'face' || preset === 'hair') {
    const headBone = instance?.boneMap.Head;
    const headPos = new THREE.Vector3(0, height * (castHeight ? 0.875 : 0.89), 0);
    if (headBone) {
      headBone.getWorldPosition(headPos);
      headPos.y += 0.06;
    }
    const hair = preset === 'hair';
    if (hair) headPos.y += height * 0.025;
    const distance = castHeight ? height * 0.41 : 0.56;
    return {
      target: headPos.clone(),
      position: new THREE.Vector3(headPos.x, headPos.y + 0.02, headPos.z + distance * (hair ? 1.42 : 1)),
    };
  }

  if (preset === 'upperBody') {
    const target = new THREE.Vector3(0, height * 0.715, 0);
    return {
      target,
      position: new THREE.Vector3(0, target.y + 0.03, height * 1.08),
    };
  }

  const dist = Math.max(2.75, height * 1.85);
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

interface CastSubject {
  root: THREE.Group;
  height: number;
  content: React.ReactNode;
  dense?: boolean;
}

interface CharacterSceneProps {
  cardPreview?: keyof typeof pickerBodies;
  onAssembled: () => void;
  cast?: CastSubject;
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
  background: string;
}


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
    background,
  } = props;
  const DevAnatomyController = import.meta.env.DEV ? props.devAnatomyController : null;
  const { gl, camera, scene } = useThree();
  const castRoot = props.cast?.root;
  const castHeight = props.cast?.height;
  const getThree = useThree((state) => state.get);
  const characterMountRef = useRef<THREE.Group>(null);
  const skeletonHelperRef = useRef<THREE.SkeletonHelper | null>(null);

  const savedConfig = useCreatorStore((s) => s.config);
  const cardPose = useRef<ReturnType<typeof ninjaCardPose> | null>(null);
  const preview = React.useMemo(() => props.cardPreview ? selectedStudioConfig(props.cardPreview, pickerBodies[props.cardPreview], '2.0.0') : null, [props.cardPreview]);
  const config = preview ?? savedConfig;
  const wireframe = useCreatorStore((s) => s.wireframe);
  const showSkeleton = useCreatorStore((s) => s.showSkeleton);
  const showGrid = useCreatorStore((s) => s.showGrid);
  const gridColor = useCreatorStore((s) => s.gridColor);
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
    desiredZoom?: number;
  }>({
    active: false,
    desiredPos: new THREE.Vector3(0, 0.95, 2.6),
    desiredTarget: new THREE.Vector3(0, 0.9, 0),
  });

  // Expose the live renderer to agent tools (screenshots) without React plumbing.
  useEffect(
    () =>
      props.cardPreview ? undefined : registerViewport({
        gl,
        scene,
        camera: () => getThree().camera,
        isCameraMoving: () => transitionRef.current.active,
        controls: () => controlsRef.current,
      }),
    [gl, scene, getThree, props.cardPreview],
  );
  const previewAssembler = useRef<Awaited<ReturnType<typeof getCreatorAssembler>> | null>(null);
  useEffect(() => () => previewAssembler.current?.dispose(), []);
  useEffect(() => {
    if (props.cardPreview) return;
    return () => { propManager.bind(null, null); bindTissue(null); };
  }, [props.cardPreview]);

  // Load or update character cleanly through ModularCharacterAssembler (never procedural!)
  const motion = useRef<ReturnType<typeof previewMotion> | null>(null);
  const headPreview = useRef<ReturnType<typeof createHeadView> | null>(null);
  const anime = useRef<ReturnType<typeof illustrateWithoutBakedInk> | ReturnType<typeof realize> | null>(null);
  const mountedLook = useRef<CharacterLook>('anime');
  const applyLook = React.useCallback((look: CharacterLook, instance: CharacterInstance) => {
    const mount = characterMountRef.current;
    if (!mount) return;
    anime.current?.dispose();
    // Both looks chain the existing blink and gaze hook on skin materials.
    anime.current = look === 'realistic' ? realize(instance.object3D) : illustrateWithoutBakedInk(instance.object3D, mount);
    mountedLook.current = look;
    tintHairInk(mount, instance.config.appearance.hairDesign);
    if(instance.config.appearance.universalHairDesign)tintCropInk(mount,instance.config.appearance.universalHairDesign);
  }, []);
  const realistic = config.appearance.look === 'realistic';
  const suppressOutlineRef = useRef(false);
  // Outlines and shading are made per mesh, so held objects need them when they arrive and leave.
  useEffect(() => {
    const attached = (props: { id: string; placement: string }[]) => props.filter((p) => p.placement !== 'ground').map((p) => p.id).join();
    let known = attached(propManager.list());
    return propManager.subscribe((props) => {
      const now = attached(props);
      if (now === known) return;
      known = now;
      if (instanceRef.current) applyLook(useCreatorStore.getState().config.appearance.look ?? 'anime', instanceRef.current);
    });
  }, [applyLook]);
  const suppressAnimeOutline = React.useCallback((suppress: boolean) => {
    suppressOutlineRef.current = suppress;
  }, []);
  const setCameraProjection = useCreatorStore((s) => s.setCameraProjection);
  useEffect(() => () => { motion.current?.dispose(); motion.current = null; headPreview.current?.restore(); headPreview.current = null; anime.current?.dispose(); anime.current = null; }, []);
  const loadedBodyKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (castRoot) return;
    let cancelled = false;

    async function syncCharacter() {
      const bodyKey = `${config.gender}:${config.body.assetId}@${config.body.assetVersion}:${config.appearance.alexEyes ?? 'original'}:${config.appearance.hairDesign ? 'designed' : config.appearance.universalHairDesign ? 'universal' : 'asset'}:${outfitSignature(config.appearance.outfitDesign)}:${JSON.stringify(config.slots)}`;
      try {
        if (preview && !previewAssembler.current) {
          const runtime = await getCreatorRuntime();
          if (cancelled) return;
          previewAssembler.current = runtime.createAssembler();
        }
        const promoted = !preview && previewAssembler.current;
        if (promoted) {
          adoptPreview(promoted);
          previewAssembler.current = null;
        }
        const assembler = previewAssembler.current ?? await getCreatorAssembler();
        if (cancelled) return;
        const existing = assembler.getInstance();

        if (existing && existing === instanceRef.current && loadedBodyKeyRef.current === bodyKey) {
          if (promoted) {
            cardPose.current?.restore();
            propManager.bind(characterMountRef.current, existing.boneMap, existing.rig);
            bindTissue(existing.object3D, scene);
            setCapabilities(existing.capabilities);
            if (import.meta.env.DEV) onDevInstanceChange?.(existing);
          }
          // Fast incremental updates without reloading GLB
          const shape = ({ body }: typeof config) => JSON.stringify([body.morphs, body.proportions, body.height]);
          if (shape(config) !== shape(existing.config)) motion.current?.reshape();
          for (const [k, v] of Object.entries(config.body.morphs)) {
            assembler.setMorph(k, v);
          }
          assembler.setProportions(config.body.proportions);
          assembler.setHeight(config.body.height);
          assembler.setSkinTone(config.appearance.skinTone);
          assembler.setFaceDesign(config.appearance.faceDesign);
          if (config.appearance.outfitDesign) assembler.setOutfitDesign(config.appearance.outfitDesign);
          if (config.appearance.hairDesign) {
            assembler.setHairDesign(config.appearance.hairDesign);
            if (characterMountRef.current) tintHairInk(characterMountRef.current, config.appearance.hairDesign);
            // Measuring the body takes longer than a frame, so wait for a slider to rest.
            setTimeout(() => { if (!cancelled) assembler.refitHair(); }, 150);
          } else if (config.appearance.universalHairDesign) {
            assembler.setUniversalHairDesign(config.appearance.universalHairDesign);
            if(characterMountRef.current)tintCropInk(characterMountRef.current,config.appearance.universalHairDesign);
            setTimeout(() => { if (!cancelled) assembler.refitHair(); }, 150);
          } else {
            assembler.setAuthoredHairEdit(config.appearance.authoredHairEdit ?? null);
          }
          const look = config.appearance.look ?? 'anime';
          if (look !== mountedLook.current) applyLook(look, existing);
          existing.setWireframe(useCreatorStore.getState().wireframe);

          // Sync config reference on instance
          delete existing.config.pose;
          delete existing.config.poseClip;
          Object.assign(existing.config, structuredClone(config));
          if (import.meta.env.DEV && !devSculptEnabled) {
            const [{ useSculptStore }, { applySculptSnapshotToInstance }] = await Promise.all([
              import('../mesh-sculpt/useSculptStore'),
              import('../mesh-sculpt/applyAppliedSculpt'),
            ]);
            if (cancelled) return;
            const snap = useSculptStore.getState().appliedByCharacter[config.characterId];
            if (!applySculptSnapshotToInstance(existing, snap) && snap)
              useSculptStore.getState().set({ statusBanner: 'Sculpt incompatible with this body or preset.' });
          }
          if (!cancelled) {
            const stats = existing.getStats();
            setRenderStats(stats);
          }
          return;
        }

        // Invalidate before yielding. A quick A → B → A must supersede B's
        // assembly, even while A is still mounted and visible.
        loadedBodyKeyRef.current = null;
        if (!preview) setLoadingState(true, 0.25);
        const sculpt = import.meta.env.DEV && !devSculptEnabled ? await Promise.all([
          import('../mesh-sculpt/useSculptStore'),
          import('../mesh-sculpt/applyAppliedSculpt'),
        ]) : null;
        if (cancelled) return;
        const inst = await assembler.loadCharacter(config);
        if (cancelled) return;

        // loadCharacter detaches the previous meshes. Commit the new rig and
        // its outlines in this same turn, without another asynchronous gap.
        if (sculpt) {
          const [{ useSculptStore }, { applySculptSnapshotToInstance }] = sculpt;
          const snap = useSculptStore.getState().appliedByCharacter[config.characterId];
          if (!applySculptSnapshotToInstance(inst, snap) && snap)
            useSculptStore.getState().set({ statusBanner: 'Sculpt incompatible with this body or preset.' });
        }

        loadedBodyKeyRef.current = bodyKey;
        instanceRef.current = inst;
        if (config.body.assetId === BEAST_BODY) {
          const { position, target } = computeCameraTargetAndPosition('fit', inst);
          transitionRef.current = { active: true, desiredPos: position, desiredTarget: target, desiredZoom: beastZoom(getThree().size, config.body.height) };
        }
        if (director.phase !== 'SELECTION_IDLE') {
          const missing = ['head','rightUpperArm','rightLowerArm','rightHand'].filter(id=>!inst.rig?.joints.has(id));
          for (const [key,supported] of Object.entries(inst.face.performanceSupport)) if(!supported)missing.push(key);
          if(missing.length)console.warn('Limited character performance',config.body.assetId,missing);
        }
        if (!preview && import.meta.env.DEV && onDevInstanceChange) onDevInstanceChange(inst);
        inst.hair.wind = inst.hair.preview;

        if (characterMountRef.current) {
          motion.current?.dispose();
          motion.current = null;
          headPreview.current?.restore(); headPreview.current = null; anime.current?.dispose();
          anime.current = null;
          characterMountRef.current.clear();
          characterMountRef.current.add(inst.object3D, inst.hair.debug);
          if (!preview) {
            propManager.bind(characterMountRef.current, inst.boneMap, inst.rig);
            bindTissue(inst.object3D, scene);
          }
          if (isIllustratedBody(config.body.assetId)) {
            motion.current = previewMotion(inst.object3D, setErrorMessage);
            headPreview.current = createHeadView(inst.object3D, characterMountRef.current);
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
        applyLook(config.appearance.look ?? 'anime', inst);
        inst.setWireframe(useCreatorStore.getState().wireframe);

        getThree().invalidate();
        props.onAssembled();
        if (preview) return;
        setCapabilities(inst.capabilities);
        setRenderStats(inst.getStats());
        setErrorMessage(null);
      } catch (err) {
        if ((err as Error)?.name === 'AbortError' || cancelled) return;
        setErrorMessage(err instanceof Error ? err.message : String(err));
      } finally {
        if (!cancelled && !preview) setLoadingState(false, 1);
      }
    }

    syncCharacter();
    return () => {
      cancelled = true;
    };
  }, [castRoot, config, instanceRef, setCapabilities, setErrorMessage, setLoadingState, setRenderStats]);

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
    const skeletonRoot = castRoot ?? (inst?.allBones.length ? inst.object3D : null);
    if (showSkeleton && skeletonRoot && mount) {
      const helper = new THREE.SkeletonHelper(skeletonRoot);
      helper.name = 'EditorSkeletonHelper';
      mount.add(helper);
      skeletonHelperRef.current = helper;
    }
  }, [castRoot, showSkeleton, config.gender, config.body.assetId, instanceRef]);

  const wasCard = useRef(props.cardPreview);
  const entrance = useRef(director.intro && !director.reduced);
  // Trigger camera transitions on preset button click
  useEffect(() => {
    entrance.current = !!wasCard.current && !props.cardPreview && director.intro && !director.reduced;
    wasCard.current = props.cardPreview;
    const { position, target } = computeCameraTargetAndPosition(
      props.cardPreview ? 'front' : cameraRequest.preset,
      instanceRef.current,
      preview?.body.height ?? castHeight,
    );
    const height = castHeight ?? instanceRef.current?.config.body.height ?? 1.75;
    const faceSpan = castHeight ? height * 0.28 : 0.39;
    const spans: Partial<Record<CameraViewPreset, number>> = {
      face: faceSpan, hair: faceSpan * 1.42, upperBody: height * 0.74, fullBody: height * 1.23,
      // Cast members and tall characters can be taller than the fixed zoom shows.
      ...(castHeight || height > 2 ? { fit: height * 1.23, reset: height * 1.23 } : {}),
    };
    const span = spans[cameraRequest.preset];
    const wholeBeast =
      !castHeight &&
      instanceRef.current?.config.body.assetId === BEAST_BODY &&
      ['fit', 'reset', 'fullBody'].includes(cameraRequest.preset);
    transitionRef.current = {
      active: true,
      desiredPos: position,
      desiredTarget: target,
      // Orthographic framing depends on zoom, independent of camera distance.
      desiredZoom: wholeBeast
        ? beastZoom(getThree().size, height)
        : span ? Math.min(2000, getThree().size.height / span) : 240,
    };
  }, [cameraRequest, instanceRef, castHeight, getThree, props.cardPreview]);

  const posing = usePosing((s) => s.open);
  const sparring = useMotion(s => s.clip === ATTACK);
  useEffect(() => {
    if (!sparring) return;
    const prior = camera.position.clone();
    const target = controlsRef.current?.target.clone() ?? new THREE.Vector3(0,0.9,0);
    transitionRef.current = {
      active: true,
      desiredPos: new THREE.Vector3(-2.25,1.03,2.96),
      desiredTarget: new THREE.Vector3(0,0.84,0.44),
    };
    return () => {
      transitionRef.current = {active:true,desiredPos:prior,desiredTarget:target};
    };
  }, [sparring, camera, controlsRef]);

  // FPS & draw call telemetry accumulator (throttled to ~2.5Hz)

  const eyeTarget = useRef(new THREE.Vector3());
  const perfRef = useRef({ frames: 0, elapsed: 0 });

  useFrame((_, delta) => {
    const instance = instanceRef.current;
    cardPose.current?.restore();
    if (cardPose.current?.root !== instance?.object3D) cardPose.current = null;
    if (!props.cardPreview) propManager.tick(delta);
    if (!props.cardPreview) beforeMotion(instance);
    if (props.cardPreview) {
      if (!instance || instance.config.body.assetId !== pickerBodies[props.cardPreview]) return;
      instance.pose(undefined);
      cardPose.current ??= ninjaCardPose(instance.object3D);
      cardPose.current.overlay(0);
    } else if (!devSculptEnabled) {
      motion.current?.update(delta);
      const state = useCreatorStore.getState();
      const blocked = !!(castRoot || state.config.pose || state.config.poseClip ||
        useMotion.getState().clip || usePosing.getState().open || devAnatomyEnabled);
      const presencePose = instance && !document.hidden && !state.isLoadingCharacter
        ? director.tick(Math.min(delta, 0.25), blocked, instance.config.body.assetId, instance.rig) : undefined;
      const head = instance?.boneMap.Head;
      // Follow the camera in head space. Preserve intentional glances away from it.
      if (head && presencePose) {
        const local = head.worldToLocal(eyeTarget.current.copy(camera.position));
        if (local.z > 0.1) {
          const face = presencePose.face;
          const contact = director.personality.contact;
          const x = THREE.MathUtils.clamp(Math.atan2(local.x, local.z), -0.26, 0.26);
          const y = THREE.MathUtils.clamp(Math.atan2(local.y - 0.07, local.z), -0.18, 0.18);
          face.lookX = THREE.MathUtils.clamp((face.lookX ?? 0) + contact * x * 1.8, -1, 1);
          if (Math.abs(face.lookY ?? 0) < 0.05) face.lookY = contact * y * 2;
        }
      }
      afterMotion(instance, delta, false, presencePose);
      if (cardPose.current) {
        if (!director.intro || director.reduced || blocked || director.clock >= 0.55) cardPose.current = null;
        else cardPose.current.overlay(director.clock);
      }
      instance?.face.update(delta);
      if (instance) updateMovingHair(instance.hair, instance.object3D, delta, _.camera.position.length(), sprintSpeed(instance.object3D));
      moveTissue(delta);
    } else {
      if (useMotion.getState().clip) motion.current?.update(delta);
      afterMotion(instance, delta, true);
    }
    const studio = useCreatorStore.getState();
    const view = studio.selectedCategory === 'face' ? studio.headView : 'Color';
    headPreview.current?.inspect(view);
    anime.current?.inspect(view === 'Clay' ? 'Neutral' : faceMode);
    anime.current?.update(_.size.width, _.size.height, delta, wireframe || view !== 'Color' || (import.meta.env.DEV && suppressOutlineRef.current));
    // Camera preset smooth lerp
    if (transitionRef.current.active && controlsRef.current) {
      // The opening move shares normal studio controls. Orbit, wheel and presets
      // interrupt it immediately, even while the character is still speaking.
      const entering = props.cardPreview || (entrance.current && director.clock < 1.05 && director.intro);
      if (entering && (props.cardPreview || !director.reduced)) {
        const { desiredPos, desiredTarget, desiredZoom } = transitionRef.current;
        const remaining = props.cardPreview ? 1 : 1 - THREE.MathUtils.smoothstep(director.clock, 0, 1.05);
        camera.position.copy(desiredPos);
        camera.position.x -= remaining * 0.68;
        // Fill the card with the full silhouette, leaving room for the hair and feet.
        const cardHeight = config.body.height * 1.09;
        const cardDistance = cardHeight / (2 * Math.tan(THREE.MathUtils.degToRad(19)));
        camera.position.y += remaining * 0.04;
        camera.position.z = THREE.MathUtils.lerp(desiredPos.z, cardDistance, remaining);
        if (camera instanceof THREE.OrthographicCamera) {
          camera.zoom = THREE.MathUtils.lerp(desiredZoom ?? 240, _.size.height / cardHeight, remaining);
          camera.updateProjectionMatrix();
        }
        controlsRef.current.target.copy(desiredTarget);
        controlsRef.current.target.y -= remaining * 0.065;
        controlsRef.current.update();
        return;
      }
      entrance.current = false;
      const alpha = 1 - Math.exp(-9 * Math.min(delta, 0.05));
      const zoom = transitionRef.current.desiredZoom;
      let zoomDone = true;
      if (camera instanceof THREE.OrthographicCamera && zoom !== undefined) {
        camera.zoom = THREE.MathUtils.lerp(camera.zoom, zoom, alpha);
        zoomDone = Math.abs(camera.zoom - zoom) < 1;
        if (zoomDone) camera.zoom = zoom;
        camera.updateProjectionMatrix();
      }
      camera.position.lerp(transitionRef.current.desiredPos, alpha);
      controlsRef.current.target.lerp(transitionRef.current.desiredTarget, alpha);
      controlsRef.current.update();

      if (
        zoomDone && camera.position.distanceTo(transitionRef.current.desiredPos) < 0.005 &&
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



  return (
    <>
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
          entrance.current = false;
          // Cancel automatic camera transition as soon as user orbits/pans/zooms
          transitionRef.current.active = false;
        }}
      />

      {/* Local GPU Environment (no external network HDRI fetch); disabled in Solid Clay View */}
      {!(devAnatomyClay || devSculptClay) && (
        realistic
          ? <RealisticStage preset={lightingPreset} showShadows={showShadows} background={background} />
          : <StudioLights preset={lightingPreset} showShadows={showShadows} />
      )}

      {/* Ground Plane + Grid */}
      {showShadows && !realistic && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.001, 0]} receiveShadow>
          <circleGeometry args={[6, 48]} />
          <shadowMaterial opacity={0.34} />
        </mesh>
      )}

      {showGrid && !props.cardPreview && (
        <Grid
          key={`ground-grid-${gridColor}`}
          args={[10, 10]}
          cellSize={0.25}
          cellThickness={0.5}
          cellColor={gridColor === 'white' ? '#c8cddc' : gridColor === 'black' ? '#191a20' : '#262936'}
          sectionSize={1}
          sectionThickness={1}
          sectionColor={gridColor === 'white' ? '#ffffff' : gridColor === 'black' ? '#000000' : '#3a3f54'}
          fadeDistance={9}
          fadeStrength={1.5}
          position={[0, 0, 0]}
        />
      )}

      {/* Character Mount Root */}
      <group ref={characterMountRef} name="CharacterViewportMount">{props.cast?.content}</group>

      {posing && !props.cast && !devAnatomyEnabled && !devSculptEnabled && <PoseHandles />}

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

interface Viewport3DProps {
  /** Keep the assembled actor available for export without drawing behind the workshop. */
  covered?: boolean;
  cardPreview?: keyof typeof pickerBodies;
  cast?: CastSubject;
  /** Export button for hosts that have no export of their own. */
  onQuickExport?: () => void;
  devAnatomyEnabled?: boolean;
  devAnatomyClay?: boolean;
  onToggleDevAnatomy?: () => void;
  devSculptEnabled?: boolean;
  devSculptClay?: boolean;
  onToggleDevSculpt?: () => void;
  onDevInstanceChange?: (inst: CharacterInstance | null) => void;
}

const PictureModelStage = React.lazy(() => import('../pictureModel/PictureModelStage').then((m) => ({ default: m.PictureModelStage })));
const PuppetStage = React.lazy(() => import('../puppet/PuppetStage').then((m) => ({ default: m.PuppetStage })));

export const Viewport3D: React.FC<Viewport3DProps> = ({
  cast,
  cardPreview,
  covered,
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
  const [assembled, setAssembled] = useState(false);
  const puppetOpen = useCreatorStore((s) => s.selectedCategory === 'puppet');
  const pictureModelOpen = usePictureModel((s) => s.open && s.mode === 'model'), creating = useCreatorStore((s) => s.selectedCategory === 'imageTo3d');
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
  const attacking = useMotion(s => s.clip === ATTACK);
  const phase = useMotion(s => s.phase);
  const hits = useMotion(s => s.hits);
  const press = useRef<{x:number;y:number;id:number} | null>(null);
  const bodyId = useCreatorStore((s) => s.config.body.assetId);
  const [faceMode,setFaceMode]=useState<FaceMode>('Composite');
  useEffect(() => setFaceMode('Composite'), [bodyId]);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const { light } = React.useContext(Appearance);
  const background = useCreatorStore((s) => s.viewportBackground);
  const viewportBackground = cardPreview ? (light ? '#ffffff' : '#1c172a')
    : light && background === '#0A0910' ? '#eeebf7' : background;
  const dpr = useCreatorStore((s) => s.dpr);
  const meeting=useDialogue(s=>s.intro);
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

  useStudioWheel(containerRef, controlsRef);

  const stepZoom = (factor: number) => {
    const ctrl = controlsRef.current;
    if (!ctrl) return;
    ctrl.dispatchEvent({ type: 'start', target: ctrl });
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

  return (
    <div data-assembled={assembled} className="human-viewport flex-1 h-full flex flex-col min-w-0 select-none">
      <div
        ref={containerRef}
        data-testid="viewport-container"
        className="relative flex flex-1 min-h-0 flex-col rounded-2xl border border-white/[0.06] overflow-hidden shadow-[0_30px_80px_-40px_rgba(124,92,255,0.45)]"
        style={{ backgroundColor: viewportBackground }}
      >
        {!cardPreview && <ViewportBar cast={!!cast} onExport={onQuickExport} zoom={stepZoom} fullscreen={isFullscreen} onFullscreen={() => void toggleFullscreen()} faceMode={faceMode} onFaceMode={setFaceMode}>
          {import.meta.env.DEV && onToggleDevAnatomy && (
            <>
              {([['btn-dev-view', 'Dev View', 'Toggle Developer Anatomy View (Shift+A)', devAnatomyEnabled, onToggleDevAnatomy], ['btn-mesh-sculpt', 'Mesh Sculpt', 'Toggle Mesh Sculpt Engine (Shift+S)', devSculptEnabled, onToggleDevSculpt]] as const).map(([id, label, title, on, toggle]) => toggle && (
                <button key={id} type="button" data-testid={id} aria-pressed={Boolean(on)} title={title} onClick={toggle}
                  className="ml-0.5 whitespace-nowrap rounded border border-[var(--line)] px-1.5 py-0.5 text-[11px] text-[var(--accent)] hover:border-[var(--accent)] aria-pressed:bg-[#7C5CFF] aria-pressed:text-white cursor-pointer">{label}</button>
              ))}
            </>
          )}
        </ViewportBar>}
        <div className="relative min-h-0 flex-1">
        <CharacterDialogue/>
        <Canvas
          frameloop={covered ? 'never' : cardPreview ? 'demand' : 'always'}
          resize={{ offsetSize: true }}
          onPointerDownCapture={e => {
            if (attacking && e.isPrimary && e.button === 0) press.current = {x:e.clientX,y:e.clientY,id:e.pointerId};
          }}
          onPointerCancelCapture={() => { press.current=null; }}
          onPointerUpCapture={e => {
            const down = press.current;
            press.current = null;
            if (attacking && down?.id === e.pointerId && Math.hypot(e.clientX-down.x,e.clientY-down.y)<6) tapAttack();
          }}
          shadows
          dpr={cardPreview ? 3 : cast?.dense ? Math.min(1, dpr) : dpr}
          gl={{ antialias: true, preserveDrawingBuffer: true, toneMapping: THREE.ACESFilmicToneMapping }}
          onCreated={({ gl }) => keepWholePixels(gl)}
        >
          <color attach="background" args={[viewportBackground]} />
          <CharacterScene
            onAssembled={() => setAssembled(true)}
            cardPreview={cardPreview}
            cast={cast}
            faceMode={faceMode}
            background={viewportBackground}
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
        </Canvas>
        {!cardPreview && <>
        {attacking && bodyId === 'body_male_alex_v2' && (
          <div className="absolute bottom-3 left-3 z-10 flex items-center gap-3 rounded-xl border border-white/15 bg-[#14121fee] px-3 py-2 text-xs text-white">
            <span data-testid="attack-status">{phase} · {hits} {hits === 1 ? 'hit' : 'hits'}</span>
            <button className="cursor-pointer rounded-lg bg-[#704ada] px-5 py-2 font-semibold hover:bg-[#805aee]" data-testid="attack-tap" onClick={tapAttack}>Attack</button>
          </div>
        )}
        <div aria-hidden="true" className="viewport-atmosphere pointer-events-none absolute inset-0" />

        {import.meta.env.DEV && devAnatomyEnabled && !devSculptEnabled && devViewportMods && <devViewportMods.Labels />}
        {import.meta.env.DEV && devSculptEnabled && devSculptMods && (
          <devSculptMods.Overlay selectionOverlay={sculptSelectionOverlay} />
        )}

        <ReferenceOverlay />
        {!covered && !cast && creating && pictureModelOpen && <React.Suspense fallback={null}><PictureModelStage /></React.Suspense>}
        {!covered && !cast && puppetOpen && <React.Suspense fallback={null}><PuppetStage /></React.Suspense>}
        {/* Loading Indicator */}
        {!meeting && !cast && isLoadingCharacter && (
          <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded border border-[#2A2638] bg-[#110F18]/95 px-3 py-1.5 text-xs text-[#F5F3FB]">
            <span className="h-2 w-2 rounded-full bg-[#7C5CFF] animate-pulse" />
            Loading character assets...
          </div>
        )}

        {/* Error Alert Banner */}
        {!cast && errorMessage && (
          <div
            role="alert"
            data-testid="viewport-error"
            className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2 rounded border border-red-500/50 bg-[#1A1724]/95 px-3 py-2 text-xs text-red-200"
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
        </>}
        </div>
      </div>

    </div>
  );
};

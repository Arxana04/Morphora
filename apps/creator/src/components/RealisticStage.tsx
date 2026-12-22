import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { groundContact } from '../runtime/realistic';
import { useCreatorStore, type LightingPreset } from '../store/useCreatorStore';

type Rgb = [number, number, number];
interface Panel {
  at: Rgb;
  size: [number, number];
  color: string;
  power: number;
}
interface Setup {
  /** Linear radiance of the surroundings, straight up, level and down. */
  sky: Rgb;
  level: Rgb;
  floor: Rgb;
  panels: Panel[];
  ambient: number;
  exposure: number;
  key: { color: string; power: number; at: Rgb };
  fill: { color: string; power: number; at: Rgb };
  top: { color: string; power: number };
  rim: { color: string; power: number };
}

/** Each preset is one consistent scene: the panels reflect where the lights shine from. */
export const REALISTIC_LIGHTING: Record<LightingPreset, Setup> = {
  neutralStudio: {
    sky: [0.5, 0.52, 0.58], level: [0.2, 0.2, 0.23], floor: [0.13, 0.12, 0.12],
    panels: [
      { at: [2.6, 3.2, 3.4], size: [2.4, 2.8], color: '#fff3e6', power: 9 },
      { at: [-4, 1.8, 1.8], size: [1.4, 3.2], color: '#dbe6ff', power: 3 },
      { at: [-1.6, 2.6, -4], size: [0.9, 3.4], color: '#e6e0ff', power: 7 },
    ],
    ambient: 0.4, exposure: 1.2,
    key: { color: '#fff0e2', power: 3.6, at: [2.9, 3.1, 2.5] },
    fill: { color: '#cfdcff', power: 0.45, at: [-3, 1.9, 2.6] },
    top: { color: '#f2f3ff', power: 0.55 },
    rim: { color: '#d9d2ff', power: 2.6 },
  },
  outdoorDaylight: {
    sky: [0.42, 0.72, 1.35], level: [0.72, 0.8, 0.92], floor: [0.28, 0.25, 0.2],
    panels: [{ at: [3.4, 4.6, 2.6], size: [1.1, 1.1], color: '#fff1d6', power: 40 }],
    ambient: 0.8, exposure: 0.92,
    key: { color: '#fff0d4', power: 4.3, at: [2.9, 4.1, 2.5] },
    fill: { color: '#a9cbff', power: 0.55, at: [-3, 2.4, 2.2] },
    top: { color: '#bcd8ff', power: 1 },
    rim: { color: '#e8f1ff', power: 1.6 },
  },
  warmIndoor: {
    sky: [0.3, 0.21, 0.14], level: [0.22, 0.15, 0.1], floor: [0.14, 0.085, 0.05],
    panels: [
      { at: [2.4, 2.3, 2.6], size: [1.3, 1.3], color: '#ffb469', power: 13 },
      { at: [-4, 1.7, 0.6], size: [1.8, 2.2], color: '#8fa7d6', power: 2.2 },
      { at: [1.5, 2, -4], size: [1.6, 1.6], color: '#ff9c52', power: 6 },
    ],
    ambient: 0.85, exposure: 1.12,
    key: { color: '#ffd8b0', power: 3, at: [2.3, 2.7, 2.7] },
    fill: { color: '#a9b4dc', power: 0.55, at: [-3, 1.6, 2.2] },
    top: { color: '#ffd9b0', power: 0.5 },
    rim: { color: '#ffa765', power: 2.2 },
  },
  nighttime: {
    sky: [0.035, 0.055, 0.13], level: [0.03, 0.042, 0.09], floor: [0.018, 0.02, 0.035],
    panels: [
      { at: [-2.4, 3.6, 2.8], size: [1.5, 1.9], color: '#a9c4ff', power: 6 },
      { at: [3.8, 1.6, -1.8], size: [0.8, 2.8], color: '#8a63ff', power: 8 },
      { at: [3.4, 0.9, 2.4], size: [0.6, 0.6], color: '#ffb27a', power: 4 },
    ],
    ambient: 1.1, exposure: 1.2,
    key: { color: '#c6d6ff', power: 2.9, at: [-2.1, 3.3, 2.7] },
    fill: { color: '#ffb98a', power: 0.5, at: [3, 1.1, 2.4] },
    top: { color: '#8fa6e8', power: 0.35 },
    rim: { color: '#9a80ff', power: 2.5 },
  },
};

/** Renders the preset's surroundings into a prefiltered environment. The caller disposes the target. */
export function bakeEnvironment(gl: THREE.WebGLRenderer, setup: Setup) {
  const room = new THREE.Scene();
  const sky = new THREE.SphereGeometry(8, 32, 24);
  const position = sky.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  const c = new THREE.Vector3(),
    level = new THREE.Vector3(...setup.level);
  for (let i = 0; i < position.count; i++) {
    const h = position.getY(i) / 8;
    c.copy(level).lerp(new THREE.Vector3(...(h > 0 ? setup.sky : setup.floor)), THREE.MathUtils.smoothstep(Math.abs(h), 0, 0.75));
    c.toArray(colors, i * 3);
  }
  sky.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const materials = [new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, toneMapped: false })];
  room.add(new THREE.Mesh(sky, materials[0]));
  const plane = new THREE.PlaneGeometry(1, 1);
  for (const panel of setup.panels) {
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false });
    material.color.set(panel.color).multiplyScalar(panel.power);
    materials.push(material);
    const mesh = new THREE.Mesh(plane, material);
    mesh.position.set(...panel.at);
    mesh.scale.set(...panel.size, 1);
    mesh.lookAt(0, 1.2, 0);
    room.add(mesh);
  }
  const generator = new THREE.PMREMGenerator(gl);
  const target = generator.fromScene(room, 0.012, 0.1, 20, { size: 256, position: new THREE.Vector3(0, 1.3, 0) });
  generator.dispose();
  sky.dispose();
  plane.dispose();
  for (const material of materials) material.dispose();
  return target;
}

const shadow = {
  'shadow-mapSize': [2048, 2048] as [number, number],
  'shadow-camera-near': 0.5,
  'shadow-camera-far': 12,
  'shadow-camera-left': -1.35,
  'shadow-camera-right': 1.35,
  'shadow-camera-top': 1.35,
  'shadow-camera-bottom': -1.35,
  'shadow-normalBias': 0.012,
  'shadow-bias': -0.0004,
};

/** A pool of light that fades into the backdrop, so feet and contact shadows have something to rest on. */
function makeFloor(background: string) {
  const geometry = new THREE.RingGeometry(0, 2.6, 64, 24);
  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 4).fill(1);
  for (let i = 0; i < position.count; i++) {
    const r = Math.hypot(position.getX(i), position.getY(i)) / 2.6;
    colors[i * 4 + 3] = (1 - THREE.MathUtils.smoothstep(r, 0.08, 1)) ** 1.5;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4));
  const material = new THREE.MeshStandardMaterial({
    color: new THREE.Color(background).lerp(new THREE.Color('#8d8791'), 0.07),
    vertexColors: true, transparent: true, depthWrite: false, roughness: 0.62,
  });
  return { geometry, material: groundContact(material) };
}

/** Close-ups shade most of the screen. If two seconds in a row run below 52 fps, render fewer pixels until the look is switched. */
function useSteadyFrames() {
  const gl = useThree((state) => state.gl);
  const setDpr = useThree((state) => state.setDpr);
  const window = useRef({ frames: 0, time: 0, slow: 0 });
  useEffect(() => () => setDpr(useCreatorStore.getState().dpr), [setDpr]);
  useFrame((_, delta) => {
    const w = window.current;
    // Loading and hidden tabs cause single long frames that say nothing about shading cost.
    if (delta > 0.12) return;
    w.frames++;
    w.time += delta;
    if (w.time < 1) return;
    w.slow = w.frames / w.time < 52 ? w.slow + 1 : 0;
    w.frames = w.time = 0;
    if (w.slow < 2 || gl.getPixelRatio() <= 1.25) return;
    w.slow = 0;
    setDpr(Math.max(1.25, gl.getPixelRatio() * 0.8));
  });
}

export function RealisticStage({ preset = 'neutralStudio', showShadows = true, background = '#0A0910' }: {
  preset?: LightingPreset;
  showShadows?: boolean;
  background?: string;
}) {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const setup = REALISTIC_LIGHTING[preset];
  const floor = useMemo(() => makeFloor(background), [background]);
  useEffect(() => () => {
    floor.geometry.dispose();
    floor.material.dispose();
  }, [floor]);

  useLayoutEffect(() => {
    const { toneMapping, toneMappingExposure } = gl;
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    const { onAfterRender } = scene;
    // Strand tips use alpha-to-coverage, which also leaves alpha below one in the
    // canvas. Make the frame opaque again so nothing behind the page adds light.
    scene.onAfterRender = (renderer, ...rest) => {
      onAfterRender.call(scene, renderer, ...rest);
      const context = renderer.getContext();
      if (renderer.getRenderTarget() || !('clearBufferfv' in context)) return;
      context.colorMask(false, false, false, true);
      context.clearBufferfv(context.COLOR, 0, [0, 0, 0, 1]);
      context.colorMask(true, true, true, true);
    };
    return () => {
      scene.onAfterRender = onAfterRender;
      gl.toneMapping = toneMapping;
      gl.toneMappingExposure = toneMappingExposure;
    };
  }, [gl, scene]);
  useLayoutEffect(() => {
    gl.toneMappingExposure = setup.exposure * 0.66;
    const target = bakeEnvironment(gl, setup);
    const { environment, environmentIntensity } = scene;
    scene.environment = target.texture;
    scene.environmentIntensity = setup.ambient;
    return () => {
      if (scene.environment === target.texture) {
        scene.environment = environment;
        scene.environmentIntensity = environmentIntensity;
      }
      target.dispose();
    };
  }, [gl, scene, setup]);

  useSteadyFrames();

  // Lights aim at chest height, where the shadow frusta are centred.
  useEffect(() => {
    const aim = scene.getObjectByName('RealisticLightTarget');
    if (!aim) return;
    scene.traverse((node) => {
      if (node instanceof THREE.DirectionalLight && node.userData.realistic) node.target = aim;
    });
  }, [scene]);

  return (
    <>
      <object3D name="RealisticLightTarget" position={[0, 0.95, 0]} />
      <directionalLight userData={{ realistic: true }} position={setup.key.at} color={setup.key.color} intensity={setup.key.power}
        castShadow={showShadows} shadow-radius={4.5} {...shadow} />
      <directionalLight userData={{ realistic: true }} position={setup.fill.at} color={setup.fill.color} intensity={setup.fill.power}
        castShadow={showShadows} shadow-radius={9} {...shadow} shadow-mapSize={[1024, 1024]} />
      {/* Overhead light: soft contact shadows under the chin, hair and feet. */}
      <directionalLight userData={{ realistic: true }} position={[0.15, 5, 0.5]} color={setup.top.color} intensity={setup.top.power}
        castShadow={showShadows} shadow-radius={11} {...shadow} shadow-mapSize={[1024, 1024]} />
      <directionalLight userData={{ realistic: true }} position={[-1.3, 2.8, -3.2]} color={setup.rim.color} intensity={setup.rim.power}
        castShadow={showShadows} shadow-radius={5} {...shadow} shadow-mapSize={[1024, 1024]} />
      <mesh geometry={floor.geometry} material={floor.material} rotation-x={-Math.PI / 2} position-y={-0.002} receiveShadow renderOrder={-1} />
    </>
  );
}

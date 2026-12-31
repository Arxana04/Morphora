import React, { useLayoutEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import type { LightingPreset } from '../store/useCreatorStore';

export const LIGHTING_PRESETS: Record<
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
    rimColor: '#B4A2FF',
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
    rimColor: '#7C5CFF',
    rimIntensity: 1.6,
    envIntensity: 0.35,
  },
};

export function StudioLights({preset = 'neutralStudio', showShadows = true}: {
  preset?: LightingPreset;
  showShadows?: boolean;
}) {
  const lightCfg = LIGHTING_PRESETS[preset];
  const scene = useThree((state) => state.scene);
  // three.js filters the environment once and frees that copy when its texture is
  // disposed. It only listens for that if the texture is still at version 0 when first
  // used, so reset it right before the first frame: Environment may redraw until then.
  // Environment also disposes only its render target, never the texture.
  const drawn = useRef(false);
  useFrame(() => {
    if (drawn.current || !scene.environment) return;
    drawn.current = true;
    (scene.environment as { pmremVersion: number }).pmremVersion = 0;
  });
  useLayoutEffect(() => {
    const { environment } = scene;
    return () => environment?.dispose();
  }, [scene]);
  return (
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
          color="#B4A2FF"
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
  );
}

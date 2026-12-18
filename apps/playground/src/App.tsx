import { resolveAssetUrl } from '@character-studio/shared-types';
import React, { useEffect, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Environment, Grid, Lightformer, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  exportCharacterGlb,
  importCharacterConfigJson,
  validateExportedGlb,
} from '@character-studio/character-exporter';
import { FacialAnimation, HairAnimation, spawnCharacter, type SpawnedCharacter } from '@character-studio/character-runtime';
import { setWireframeMode } from '@character-studio/material-system';
import type { CharacterConfig } from '@character-studio/shared-types';
import {
  Box,
  CheckCircle2,
  FileUp,
  RefreshCw,
  RotateCw,
  Skull,
} from 'lucide-react';

interface SceneInspection {
  label: string;
  dimensions: [number, number, number];
  meshCount: number;
  materialNames: string[];
  boneCount: number;
  morphTargets: Record<string, number>;
}

function inspectObject3D(label: string, obj: THREE.Object3D): SceneInspection {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  const size = new THREE.Vector3();
  box.getSize(size);

  let meshCount = 0;
  let boneCount = 0;
  const matNames = new Set<string>();
  const morphTargets: Record<string, number> = {};

  obj.traverse((child) => {
    if ((child as THREE.Bone).isBone) boneCount++;
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    meshCount++;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (m) matNames.add(m.name || m.type);
    }
    if (mesh.morphTargetDictionary && mesh.morphTargetInfluences) {
      for (const [k, idx] of Object.entries(mesh.morphTargetDictionary)) {
        const val = mesh.morphTargetInfluences[idx];
        if (typeof val === 'number') {
          morphTargets[k] = Number(val.toFixed(3));
        }
      }
    }
  });

  return {
    label,
    dimensions: [
      Number(size.x.toFixed(3)),
      Number(size.y.toFixed(3)),
      Number(size.z.toFixed(3)),
    ],
    meshCount,
    materialNames: Array.from(matNames),
    boneCount,
    morphTargets,
  };
}

interface PlaygroundSceneProps {
  runtimeChar: SpawnedCharacter | null;
  exportedScene: THREE.Object3D | null;
  turntable: boolean;
  wireframe: boolean;
  showSkeleton: boolean;
}

const PlaygroundScene: React.FC<PlaygroundSceneProps> = ({
  runtimeChar,
  exportedScene,
  turntable,
  wireframe,
  showSkeleton,
}) => {
  const leftGroupRef = useRef<THREE.Group>(null);
  const exportedHair = useRef<HairAnimation | null>(null);
  const exportedFace = useRef<FacialAnimation | null>(null);
  useEffect(() => {
    if (!exportedScene) return;
    const face = new FacialAnimation(exportedScene);
    exportedFace.current = face;
    const hair = new HairAnimation(exportedScene);
    exportedHair.current = hair;
    return () => { face.dispose(); hair.dispose(); exportedHair.current = null; exportedFace.current = null; };
  }, [exportedScene]);
  const rightGroupRef = useRef<THREE.Group>(null);

  useEffect(() => {
    const group = leftGroupRef.current;
    if (!group) return;
    group.clear();
    if (runtimeChar) {
      group.add(runtimeChar.object3D);
      if (showSkeleton) {
        group.add(new THREE.SkeletonHelper(runtimeChar.object3D));
      }
    }
  }, [runtimeChar, showSkeleton]);

  useEffect(() => {
    const group = rightGroupRef.current;
    if (!group) return;
    group.clear();
    if (exportedScene) {
      group.add(exportedScene);
      if (showSkeleton) {
        group.add(new THREE.SkeletonHelper(exportedScene));
      }
    }
  }, [exportedScene, showSkeleton]);

  useEffect(() => {
    if (runtimeChar) runtimeChar.setWireframe(wireframe);
    if (exportedScene) setWireframeMode(exportedScene, wireframe);
  }, [wireframe, runtimeChar, exportedScene]);

  useFrame((_, delta) => {
    runtimeChar?.face.update(delta);
    exportedFace.current?.update(delta);
    runtimeChar?.hair.update(delta);
    exportedHair.current?.update(delta);
    if (!turntable) return;
    if (leftGroupRef.current) leftGroupRef.current.rotation.y += delta * 0.65;
    if (rightGroupRef.current) rightGroupRef.current.rotation.y += delta * 0.65;
  });

  return (
    <>
      <OrbitControls makeDefault target={[0, 0.9, 0]} minDistance={0.5} maxDistance={10} />

      <Environment resolution={128} frames={1} environmentIntensity={0.6}>
        <Lightformer form="rect" intensity={2} position={[0, 4, 3]} scale={[6, 3, 1]} />
        <Lightformer form="rect" intensity={1} color="#B4A2FF" position={[-4, 2, -2]} scale={[4, 4, 1]} />
      </Environment>

      <ambientLight intensity={0.45} />
      <directionalLight position={[2.8, 4.5, 3.2]} intensity={2.1} castShadow />
      <directionalLight position={[-3, 2, 2]} intensity={0.8} color="#c9d7ff" />
      <directionalLight position={[0, 2.5, -3]} intensity={1.0} color="#B4A2FF" />

      <Grid
        args={[10, 10]}
        cellSize={0.25}
        cellColor="#262936"
        sectionSize={1}
        sectionColor="#3a3f54"
        fadeDistance={10}
      />

      {/* Left: Reconstructed from CharacterConfig via @character-studio/character-runtime */}
      <group ref={leftGroupRef} position={[-0.85, 0, 0]} name="RuntimeCharacterSlot" />

      {/* Right: Exported GLB imported into a fresh Object3D */}
      <group ref={rightGroupRef} position={[0.85, 0, 0]} name="ExportedGlbSlot" />
    </>
  );
};

export const App: React.FC = () => {
  const [configText, setConfigText] = useState('');
  const [runtimeChar, setRuntimeChar] = useState<SpawnedCharacter | null>(null);
  const [exportedScene, setExportedScene] = useState<THREE.Object3D | null>(null);
  const [runtimeInspection, setRuntimeInspection] = useState<SceneInspection | null>(null);
  const [exportedInspection, setExportedInspection] = useState<SceneInspection | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string>('Initializing runtime...');
  const [turntable, setTurntable] = useState(false);
  const [wireframe, setWireframe] = useState(false);
  const [showSkeleton, setShowSkeleton] = useState(false);

  const spawnAndCompare = async (cfg: CharacterConfig) => {
    setError(null);
    setStatus('Spawning character via @character-studio/character-runtime...');
    try {
      const spawned = await spawnCharacter({
        config: cfg,
        position: [0, 0, 0],
      });
      setRuntimeChar((prev) => {
        prev?.dispose();
        return spawned;
      });
      setRuntimeInspection(inspectObject3D('Runtime Reconstructed', spawned.object3D));

      setStatus('Exporting clean GLB & validating round-trip...');
      const exported = await exportCharacterGlb(spawned);
      const report = await validateExportedGlb(exported.buffer);
      if (!report.valid) {
        throw new Error(`GLB validation failed: ${report.errors.join(', ')}`);
      }

      const loader = new GLTFLoader();
      const gltf = await new Promise<GLTF>((resolve, reject) => {
        loader.parse(exported.buffer, '', resolve, reject);
      });
      setExportedScene(gltf.scene);
      setExportedInspection(inspectObject3D('Exported GLB', gltf.scene));
      setStatus(
        `Verified: Runtime vs Exported GLB (${(exported.byteLength / 1024).toFixed(1)} KB)`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setStatus('Verification failed');
    }
  };

  useEffect(() => {
    let cancelled = false;
    async function boot() {
      try {
        const res = await fetch(resolveAssetUrl('/presets/default_protagonist.json'));
        const text = await res.text();
        if (cancelled) return;
        setConfigText(text);
        const cfg = importCharacterConfigJson(text);
        await spawnAndCompare(cfg);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      }
    }
    void boot();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleLoadJson = async () => {
    try {
      const cfg = importCharacterConfigJson(configText);
      await spawnAndCompare(cfg);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleGlbUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const report = await validateExportedGlb(buf);
      if (!report.valid) {
        throw new Error(`Invalid GLB: ${report.errors.join(', ')}`);
      }
      const loader = new GLTFLoader();
      const gltf = await new Promise<GLTF>((resolve, reject) => {
        loader.parse(buf, '', resolve, reject);
      });
      setExportedScene(gltf.scene);
      setExportedInspection(inspectObject3D(`Uploaded GLB (${file.name})`, gltf.scene));
      setStatus(`Loaded external GLB: ${file.name}`);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0A0910] text-[#F5F3FB]">
      <header className="h-11 shrink-0 border-b border-[#2A2638] bg-[#110F18] px-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="text-xs font-semibold tracking-wide">
            CHARACTER PLAYGROUND — RUNTIME VERIFICATION
          </span>
          <span className="text-[11px] text-[#A19CB5]">
            Left: Runtime Config Reconstruction • Right: Exported GLB Asset
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="pg-turntable-btn"
            onClick={() => setTurntable((v) => !v)}
            className={`px-2 py-1 rounded text-xs border flex items-center gap-1.5 cursor-pointer ${
              turntable
                ? 'bg-[#7C5CFF] text-[#0A0910] border-[#7C5CFF] font-medium'
                : 'border-[#2A2638] text-[#F5F3FB] hover:border-[#7C5CFF]'
            }`}
          >
            <RotateCw className="w-3.5 h-3.5" /> 360° Turntable
          </button>
          <button
            type="button"
            onClick={() => setWireframe((v) => !v)}
            className={`px-2 py-1 rounded text-xs border flex items-center gap-1.5 cursor-pointer ${
              wireframe
                ? 'bg-[#7C5CFF] text-[#0A0910] border-[#7C5CFF] font-medium'
                : 'border-[#2A2638] text-[#F5F3FB] hover:border-[#7C5CFF]'
            }`}
          >
            <Box className="w-3.5 h-3.5" /> Wireframe
          </button>
          <button
            type="button"
            onClick={() => setShowSkeleton((v) => !v)}
            className={`px-2 py-1 rounded text-xs border flex items-center gap-1.5 cursor-pointer ${
              showSkeleton
                ? 'bg-[#7C5CFF] text-[#0A0910] border-[#7C5CFF] font-medium'
                : 'border-[#2A2638] text-[#F5F3FB] hover:border-[#7C5CFF]'
            }`}
          >
            <Skull className="w-3.5 h-3.5" /> Skeleton
          </button>
        </div>
      </header>

      <div className="flex-1 min-h-0 flex">
        {/* 3D Side-by-Side Viewport */}
        <div className="flex-1 relative">
          <Canvas shadows camera={{ position: [0, 1.02, 3.85], fov: 40 }}>
            <color attach="background" args={['#0A0910']} />
            <PlaygroundScene
              runtimeChar={runtimeChar}
              exportedScene={exportedScene}
              turntable={turntable}
              wireframe={wireframe}
              showSkeleton={showSkeleton}
            />
          </Canvas>

          <div
            data-testid="pg-status"
            className="absolute bottom-3 left-3 rounded border border-[#2A2638] bg-[#110F18]/90 px-3 py-1.5 text-xs flex items-center gap-2"
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-[#7C5CFF]" />
            <span>{status}</span>
          </div>

          {error && (
            <div className="absolute top-3 left-3 right-3 rounded border border-red-500/40 bg-red-950/80 px-3 py-2 text-xs text-red-200">
              {error}
            </div>
          )}
        </div>

        {/* Comparison & Config Inspector */}
        <aside className="w-96 shrink-0 border-l border-[#2A2638] bg-[#110F18] p-3 overflow-y-auto space-y-4">
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#A19CB5]">
                Character Config JSON
              </h2>
              <button
                type="button"
                data-testid="pg-spawn-btn"
                onClick={() => void handleLoadJson()}
                className="px-2.5 py-1 rounded bg-[#7C5CFF] hover:bg-[#B4A2FF] text-[#0A0910] text-xs font-medium flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" /> Spawn & Compare
              </button>
            </div>
            <textarea
              data-testid="pg-config-textarea"
              value={configText}
              onChange={(e) => setConfigText(e.target.value)}
              rows={8}
              className="w-full rounded border border-[#2A2638] bg-[#0A0910] p-2 font-mono text-[10px] text-[#F5F3FB] focus:outline-none focus:border-[#7C5CFF]"
            />
            <label className="w-full py-1.5 rounded border border-[#2A2638] bg-[#1A1724] hover:border-[#7C5CFF] text-xs text-[#F5F3FB] flex items-center justify-center gap-1.5 cursor-pointer">
              <FileUp className="w-3.5 h-3.5 text-[#7C5CFF]" /> Load Custom .glb for Right Slot
              <input type="file" accept=".glb" onChange={handleGlbUpload} className="hidden" />
            </label>
          </section>

          {/* Side-by-Side Comparison Metrics */}
          <section data-testid="pg-comparison-panel" className="space-y-2 border-t border-[#2A2638] pt-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#A19CB5]">
              Runtime vs Exported Comparison
            </h2>

            {[runtimeInspection, exportedInspection].map((info, idx) =>
              info ? (
                <div
                  key={idx}
                  data-testid={idx === 0 ? 'pg-runtime-metrics' : 'pg-exported-metrics'}
                  className="rounded border border-[#2A2638] bg-[#1A1724] p-2.5 space-y-1.5 text-[11px]"
                >
                  <div className="font-semibold text-[#B4A2FF]">{info.label}</div>
                  <div className="grid grid-cols-2 gap-1 font-mono text-[10px] text-[#A19CB5]">
                    <div>
                      W×H×D:{' '}
                      <span className="text-[#F5F3FB]">
                        {info.dimensions.join(' × ')} m
                      </span>
                    </div>
                    <div>
                      Bones: <span className="text-[#F5F3FB]">{info.boneCount}</span>
                    </div>
                    <div>
                      Meshes: <span className="text-[#F5F3FB]">{info.meshCount}</span>
                    </div>
                    <div>
                      Materials:{' '}
                      <span className="text-[#F5F3FB]">{info.materialNames.length}</span>
                    </div>
                  </div>
                  <div className="text-[10px] text-[#A19CB5]">
                    Mats:{' '}
                    <span className="font-mono text-[#F5F3FB]">
                      {info.materialNames.join(', ')}
                    </span>
                  </div>
                  <div className="text-[10px] text-[#A19CB5]">
                    Morphs:{' '}
                    <span className="font-mono text-[#F5F3FB]">
                      {Object.entries(info.morphTargets)
                        .map(([k, v]) => `${k}=${v}`)
                        .join(', ') || 'None'}
                    </span>
                  </div>
                </div>
              ) : null,
            )}
          </section>
        </aside>
      </div>
    </div>
  );
};

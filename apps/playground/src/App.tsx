import { resolveAssetUrl, migrateMaleBodyV1ToV2 } from '@character-studio/shared-types';
import React, { useEffect, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Environment, Grid, Lightformer, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { Morphora, type PortableCharacter } from '@character-studio/character-runtime';
import { exportCharacterGlb, importCharacterConfigJson } from '@character-studio/character-exporter';
import {
  FacialAnimation,
  HairAnimation,
  spawnCharacter,
  type SpawnedCharacter,
} from '@character-studio/character-runtime';
import { mountStudioEffects, setWireframeMode } from '@character-studio/material-system';
import { SECURITY_LIMITS, type CharacterConfig } from '@character-studio/shared-types';
import { Box, CheckCircle2, FileUp, RefreshCw, RotateCw, Skull } from 'lucide-react';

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
    dimensions: [Number(size.x.toFixed(3)), Number(size.y.toFixed(3)), Number(size.z.toFixed(3))],
    meshCount,
    materialNames: Array.from(matNames),
    boneCount,
    morphTargets,
  };
}

const views = {
  Front: 0,
  Back: Math.PI,
  Left: Math.PI / 2,
  Right: -Math.PI / 2,
  '¾ L': Math.PI / 4,
  '¾ R': -Math.PI / 4,
  Face: 0,
};
type View = keyof typeof views;
type Slot = 'Pair' | 'Original' | 'Imported';
interface PlaygroundSceneProps {
  actor: PortableCharacter | null;
  slot: Slot;
  view: View;
  effects: boolean;
  environment: boolean;
  grid: boolean;

  runtimeChar: SpawnedCharacter | null;
  exportedScene: THREE.Object3D | null;
  turntable: boolean;
  wireframe: boolean;
  showSkeleton: boolean;
}

const PlaygroundScene: React.FC<PlaygroundSceneProps> = ({
  runtimeChar,
  actor,
  slot,
  view,
  effects,
  environment,
  grid,
  exportedScene,
  turntable,
  wireframe,
  showSkeleton,
}) => {
  const leftGroupRef = useRef<THREE.Group>(null);
  const exportedHair = useRef<HairAnimation | null>(null);
  const exportedFace = useRef<FacialAnimation | null>(null);
  const shading = useRef<ReturnType<typeof mountStudioEffects>[]>([]);
  const rightGroupRef = useRef<THREE.Group>(null);

  useEffect(() => {
    const group = leftGroupRef.current;
    if (!group) return;
    group.clear();
    if (runtimeChar) {
      group.add(runtimeChar.object3D);
      if (showSkeleton) {
        const helper = new THREE.SkeletonHelper(runtimeChar.object3D);
        group.add(helper);
        return () => {
          group.remove(helper);
          helper.dispose();
        };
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
        const helper = new THREE.SkeletonHelper(exportedScene);
        group.add(helper);
        return () => {
          group.remove(helper);
          helper.dispose();
        };
      }
    }
  }, [exportedScene, showSkeleton]);

  useEffect(() => {
    const left = leftGroupRef.current;
    const right = rightGroupRef.current;
    if (!left || !right) return;
    if (exportedScene && effects) {
      exportedFace.current = new FacialAnimation(exportedScene, '', Math.random,
        actor?.meshes.some(mesh => mesh.userData.blinkComposed === true));
      exportedHair.current = new HairAnimation(exportedScene);
    }
    if (!wireframe) {
      if (runtimeChar) shading.current.push(mountStudioEffects(runtimeChar.object3D, left));
      if (exportedScene) shading.current.push(mountStudioEffects(exportedScene, right));
    }
    return () => {
      for (const effect of shading.current) effect.dispose();
      shading.current = [];
      exportedFace.current?.dispose();
      exportedHair.current?.dispose();
      exportedFace.current = null;
      exportedHair.current = null;
    };
  }, [runtimeChar, exportedScene, actor, effects, wireframe, showSkeleton]);

  useEffect(() => {
    if (runtimeChar) runtimeChar.setWireframe(wireframe);
    if (exportedScene) setWireframeMode(exportedScene, wireframe);
  }, [wireframe, runtimeChar, exportedScene]);

  useEffect(() => {
    if (!effects) {
      runtimeChar?.face.reset();
      runtimeChar?.hair.reset();
    }
  }, [runtimeChar, effects]);
  useEffect(() => {
    for (const ref of [leftGroupRef, rightGroupRef]) if (ref.current) ref.current.rotation.y = -views[view];
  }, [view, turntable]);
  const faceY = (actor?.metadata?.body.height ?? 1.65) * 0.895;
  useFrame((_, delta) => {
    actor?.update(delta);
    if (effects) runtimeChar?.face.update(delta);
    exportedFace.current?.update(delta);
    if (effects) runtimeChar?.hair.update(delta);
    exportedHair.current?.update(delta);
    for (const effect of shading.current) effect.update(delta);
    if (!turntable) return;
    if (leftGroupRef.current) leftGroupRef.current.rotation.y += delta * 0.65;
    if (rightGroupRef.current) rightGroupRef.current.rotation.y += delta * 0.65;
  });

  return (
    <>
      <OrbitControls
        key={view}
        makeDefault
        target={[0, view === 'Face' ? faceY : 0.9, 0]}
        minDistance={0.35}
        maxDistance={10}
      />

      {environment && (
        <Environment resolution={128} frames={1} environmentIntensity={0.6}>
          <Lightformer form="rect" intensity={2} position={[0, 4, 3]} scale={[6, 3, 1]} />
          <Lightformer form="rect" intensity={1} color="#B4A2FF" position={[-4, 2, -2]} scale={[4, 4, 1]} />
        </Environment>
      )}

      <ambientLight intensity={0.45} />
      <directionalLight position={[2.8, 4.5, 3.2]} intensity={2.1} castShadow />
      <directionalLight position={[-3, 2, 2]} intensity={0.8} color="#c9d7ff" />
      <directionalLight position={[0, 2.5, -3]} intensity={1.0} color="#B4A2FF" />

      {grid && (
        <Grid
          args={[10, 10]}
          cellSize={0.25}
          cellColor="#262936"
          sectionSize={1}
          sectionColor="#3a3f54"
          fadeDistance={10}
        />
      )}

      {/* Left: Reconstructed from CharacterConfig via @character-studio/character-runtime */}
      <group
        ref={leftGroupRef}
        visible={slot !== 'Imported'}
        position={[slot === 'Pair' ? -0.85 : 0, 0, 0]}
        name="RuntimeCharacterSlot"
      />

      {/* Right: Exported GLB imported into a fresh Object3D */}
      <group
        ref={rightGroupRef}
        visible={slot !== 'Original'}
        position={[slot === 'Pair' ? 0.85 : 0, 0, 0]}
        name="ExportedGlbSlot"
      />
    </>
  );
};

export const App: React.FC = () => {
  const [configText, setConfigText] = useState('');
  const [runtimeChar, setRuntimeChar] = useState<SpawnedCharacter | null>(null);
  const [actor, setActor] = useState<PortableCharacter | null>(null);
  const exportedScene = actor?.object3D ?? null;
  const [slot, setSlot] = useState<Slot>('Pair');
  const [view, setView] = useState<View>('Front');
  const [effects, setEffects] = useState(false);
  const [environment, setEnvironment] = useState(true);
  const [grid, setGrid] = useState(true);
  const [clip, setClip] = useState('');
  const generation = useRef(0);
  useEffect(
    () => () => {
      actor?.dispose();
    },
    [actor],
  );
  useEffect(
    () => () => {
      runtimeChar?.dispose();
    },
    [runtimeChar],
  );
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );

  const [runtimeInspection, setRuntimeInspection] = useState<SceneInspection | null>(null);
  const [exportedInspection, setExportedInspection] = useState<SceneInspection | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string>('Initializing runtime...');
  const [turntable, setTurntable] = useState(false);
  const [wireframe, setWireframe] = useState(false);
  const [showSkeleton, setShowSkeleton] = useState(false);

  const spawnAndCompare = async (cfg: CharacterConfig) => {
    setError(null);
    const ticket = ++generation.current;
    let pending: SpawnedCharacter | undefined;
    setStatus('Spawning character via @character-studio/character-runtime...');
    try {
      const spawned = await spawnCharacter({
        config: cfg,
        position: [0, 0, 0],
      });
      pending = spawned;
      if (ticket !== generation.current) return;
      setStatus('Validating portable GLB...');
      const exported = await exportCharacterGlb(spawned, { mode: 'review' });
      const loaded = await Morphora.load({ glb: exported.buffer, manifest: exported.manifest });
      if (ticket !== generation.current) {
        loaded.dispose();
        return;
      }
      setRuntimeChar(spawned);
      pending = undefined;
      setActor(loaded);
      setClip(loaded.animations[0]?.name ?? '');
      setSlot('Pair');
      setView('Front');
      setRuntimeInspection(inspectObject3D('Runtime Reconstructed', spawned.object3D));
      setExportedInspection(inspectObject3D('Exported GLB', loaded.object3D));
      setStatus(`Verified: Runtime vs Exported GLB (${(exported.byteLength / 1024).toFixed(1)} KB)`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setStatus('Verification failed');
    } finally {
      pending?.dispose();
    }
  };

  useEffect(() => {
    let cancelled = false;
    async function boot() {
      try {
        const res = await fetch(resolveAssetUrl('/presets/default_protagonist.json'));
        const text = await res.text();
        if (cancelled) return;
        const cfg = importCharacterConfigJson(text);
        setConfigText(JSON.stringify(cfg, null, 2));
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
      let cfg = importCharacterConfigJson(configText);
      if (cfg.body.assetId === 'body_male_alex') {
        const copy = migrateMaleBodyV1ToV2(cfg);
        if (!copy.migrated || !window.confirm('Convert this legacy configuration to Alex V2? The fit may change.')) return;
        cfg = copy.config;
        setConfigText(JSON.stringify(cfg, null, 2));
      }
      await spawnAndCompare(cfg);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleGlbUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!files.length) return;
    const ticket = ++generation.current;
    try {
      const file = files.find((f) => /\.glb$/i.test(f.name)),
        manifest = files.find((f) => /\.json$/i.test(f.name));
      if (
        !file ||
        files.length !== (manifest ? 2 : 1) ||
        file.size > SECURITY_LIMITS.maxGlbBytes ||
        (manifest && manifest.size > SECURITY_LIMITS.maxJsonBytes)
      )
        throw Error('Choose one GLB and optionally its matching manifest.json within the size limits.');
      const loaded = await Morphora.load(
        manifest ? { glb: await file.arrayBuffer(), manifest: JSON.parse(await manifest.text()) } : file,
      );
      if (ticket !== generation.current) {
        loaded.dispose();
        return;
      }
      setActor(loaded);
      setClip(loaded.animations[0]?.name ?? '');
      setSlot('Imported');
      setExportedInspection(inspectObject3D(file.name, loaded.object3D));
      setStatus(`Loaded external GLB · ${file.name} · independent input`);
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
          <Canvas
            shadows
            key={view}
            camera={{
              position:
                view === 'Face' ? [0, (actor?.metadata?.body.height ?? 1.65) * 0.895, 0.68] : [0, 0.9, 3.85],
              fov: 40,
            }}
          >
            <color attach="background" args={['#0A0910']} />
            <PlaygroundScene
              actor={actor}
              slot={slot}
              view={view}
              effects={effects}
              environment={environment}
              grid={grid}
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
              <FileUp className="w-3.5 h-3.5 text-[#7C5CFF]" /> Load GLB + optional manifest.json
              <input type="file" multiple accept=".glb,.json" onChange={handleGlbUpload} className="hidden" />
            </label>
          </section>

          <section className="space-y-3 text-xs">
            <h2 className="uppercase tracking-wider text-[#A19CB5]">Standard GLB · Free orbit</h2>
            <div className="flex gap-1">
              {(['Pair', 'Original', 'Imported'] as const).map((s) => (
                <button
                  key={s}
                  aria-pressed={slot === s}
                  className="rounded px-3 py-1 bg-[#2A2638] aria-pressed:bg-[#7255C8]"
                  onClick={() => {
                    setSlot(s);
                    if (s === 'Pair' && view === 'Face') setView('Front');
                  }}
                >
                  {s}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-1">
              {(Object.keys(views) as View[]).map((v) => (
                <button
                  className="rounded px-2 py-1 bg-[#2A2638] aria-pressed:bg-[#7255C8]"
                  key={v}
                  aria-pressed={view === v}
                  onClick={() => {
                    setTurntable(false);
                    setView(v);
                    if (v === 'Face' && slot === 'Pair') setSlot('Imported');
                  }}
                >
                  {v}
                </button>
              ))}
            </div>
            <div className="flex gap-3">
              <label>
                <input type="checkbox" checked={environment} onChange={() => setEnvironment(!environment)} />{' '}
                Environment
              </label>
              <label>
                <input type="checkbox" checked={grid} onChange={() => setGrid(!grid)} /> Grid
              </label>
              <label>
                <input type="checkbox" checked={effects} onChange={() => setEffects(!effects)} /> Hair + blink
              </label>
            </div>
            <p className="text-[#B7BAC9]">
              Switch Original and Imported for a matched camera. Compare at rest with effects off. Playback
              affects Imported only.
            </p>
            {actor && (
              <>
                <div className="flex gap-2 items-center">
                  <select
                    aria-label="Animation"
                    className="bg-[#2A2638] w-32 p-1 rounded"
                    value={clip}
                    disabled={!clip}
                    onChange={(e) => setClip(e.target.value)}
                  >
                    {!clip && <option>No clips</option>}
                    {actor.animations.map((a) => (
                      <option key={a.name} value={a.name}>
                        {a.name} · {a.duration.toFixed(2)}s · {a.tracks.length} tracks
                      </option>
                    ))}
                  </select>
                  <button disabled={!clip} onClick={() => actor.play(clip)}>
                    Play
                  </button>
                  <button disabled={!clip} onClick={() => actor.pause()}>
                    Pause
                  </button>
                  <button disabled={!clip} onClick={() => actor.resume()}>
                    Resume
                  </button>
                  <button onClick={() => actor.resetPose()}>Reset pose</button>
                </div>
                <details>
                  <summary>Runtime validation · {actor.validationReport.issues.numWarnings} warnings</summary>
                  <pre className="whitespace-pre-wrap break-all text-[10px]">
                    {JSON.stringify(actor.validationReport, null, 2)}
                  </pre>
                </details>
                <details>
                  <summary>Imported morphs and materials</summary>
                  {actor.meshes.map((m) => (
                    <div key={m.uuid} className="mt-2 break-all">
                      {m.name} ·{' '}
                      {[m.material]
                        .flat()
                        .map((mat) => mat.name)
                        .join(', ')}
                      {Object.entries(m.morphTargetDictionary ?? {}).map(([name, i]) => (
                        <div key={name}>
                          {name} · {m.morphTargetInfluences?.[i]?.toFixed(4)}
                        </div>
                      ))}
                    </div>
                  ))}
                </details>
              </>
            )}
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
                      W×H×D: <span className="text-[#F5F3FB]">{info.dimensions.join(' × ')} m</span>
                    </div>
                    <div>
                      Bones: <span className="text-[#F5F3FB]">{info.boneCount}</span>
                    </div>
                    <div>
                      Meshes: <span className="text-[#F5F3FB]">{info.meshCount}</span>
                    </div>
                    <div>
                      Materials: <span className="text-[#F5F3FB]">{info.materialNames.length}</span>
                    </div>
                  </div>
                  <div className="text-[10px] text-[#A19CB5]">
                    Mats: <span className="font-mono text-[#F5F3FB]">{info.materialNames.join(', ')}</span>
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

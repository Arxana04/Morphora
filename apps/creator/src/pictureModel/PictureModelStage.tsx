import React from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { usePictureModel } from './session';
import { smoothEdges } from './toGlb';
import { keepWholePixels } from '../runtime/wholePixels';

interface Shown { root: T.Group; clips: T.AnimationClip[]; height: number; rest: Map<T.Object3D, [T.Vector3, T.Quaternion]> }

function Actor({ shown }: { shown: Shown }) {
  const motion = usePictureModel((s) => s.motion), mixer = React.useRef<T.AnimationMixer>(undefined);
  React.useEffect(() => {
    const clip = shown.clips.find((c) => c.name === motion);
    if (!clip) return;
    const player = new T.AnimationMixer(shown.root); player.clipAction(clip).play(); mixer.current = player;
    return () => { mixer.current = undefined; player.stopAllAction(); player.uncacheRoot(shown.root); for (const [bone, [at, turn]] of shown.rest) { bone.position.copy(at); bone.quaternion.copy(turn); } };
  }, [shown, motion]);
  useFrame((_, seconds) => {
    mixer.current?.update(Math.min(0.1, seconds));
    const { face } = usePictureModel.getState();
    // The blink of a movement stays unless an eye is held further shut by hand.
    shown.root.traverse((o) => {
      const names = o instanceof T.Mesh ? o.morphTargetDictionary : undefined;
      if (names) for (const [name, i] of Object.entries(names)) { const held = face[name as keyof typeof face] ?? 0, list = (o as T.Mesh).morphTargetInfluences!; list[i] = mixer.current && name.startsWith('blink') ? Math.max(list[i]!, held) : held; }
    });
  });
  return <primitive object={shown.root} />;
}

/** Turns the camera to the side that was chosen. */
function Sides({ height }: { height: number }) {
  const view = usePictureModel((s) => s.view), { camera, controls } = useThree();
  React.useEffect(() => {
    const a = (view.turn * Math.PI) / 180, far = 2.15 * height;
    camera.position.set(far * Math.sin(a), 0.5 * height, far * Math.cos(a)); camera.lookAt(0, 0.5 * height, 0);
    const c = controls as unknown as { target: T.Vector3; update(): void } | null; if (c) { c.target.set(0, 0.5 * height, 0); c.update(); }
  }, [view, camera, controls, height]);
  return null;
}

/** Shows the finished file over the 3D view. */
export const PictureModelStage: React.FC = () => {
  const { bytes, open } = usePictureModel(), [shown, setShown] = React.useState<Shown | null>(null);
  React.useEffect(() => {
    if (!bytes || !open) return;
    let gone = false, made: T.Group | undefined;
    void new GLTFLoader().parseAsync(bytes.slice(0), '').then(({ scene, animations }) => {
      if (gone) return;
      made = scene; const rest: Shown['rest'] = new Map();
      scene.traverse((o) => { o.frustumCulled = false; if (o instanceof T.Bone) rest.set(o, [o.position.clone(), o.quaternion.clone()]); if (o instanceof T.Mesh) { const m = o.material as T.Material; m.toneMapped = false; if (m.alphaTest > 0) smoothEdges(m); } });
      const height = new T.Box3().setFromObject(scene).max.y;
      setShown({ root: scene, clips: animations, height, rest }); usePictureModel.setState({ motions: animations.map((c) => c.name) });
    }).catch((e: unknown) => usePictureModel.setState({ open: false, error: e instanceof Error ? e.message : String(e) }));
    return () => { gone = true; setShown(null); made?.traverse((o) => { if (o instanceof T.Mesh) { o.geometry.dispose(); const m = o.material as T.MeshBasicMaterial; m.map?.dispose(); m.dispose(); } }); };
  }, [bytes, open]);
  if (!bytes || !open) return null;
  return (
    <div data-testid="picture-model-stage" data-ready={!!shown} className="absolute inset-0 z-20 bg-[#E9E7EF]">
      {shown ? (
        <Canvas flat gl={{ alpha: false }} dpr={[1, 2]} camera={{ fov: 32, near: 0.01, far: 50 }} onCreated={({ gl }) => keepWholePixels(gl)}>
          <color attach="background" args={['#E9E7EF']} />
          <Actor shown={shown} />
          <mesh rotation-x={-Math.PI / 2} position-y={-0.002}><circleGeometry args={[0.42 * shown.height, 64]} /><meshBasicMaterial color="#D3CFDF" toneMapped={false} /></mesh>
          <OrbitControls makeDefault enableDamping minDistance={0.25 * shown.height} maxDistance={6 * shown.height} />
          <Sides height={shown.height} />
        </Canvas>
      ) : <p role="status" className="absolute inset-0 grid place-items-center text-xs text-[#4A4658]">Opening the model…</p>}
    </div>
  );
};

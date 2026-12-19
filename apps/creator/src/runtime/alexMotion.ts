import { bindDynamicGarments } from '@character-studio/cloth-engine';
import { upperFitDrivers } from './upperFit';
import { create } from 'zustand';
import { AnimationMixer, AnimationClip, Object3D, Mesh, Texture } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const useMotion = create<{
  clip: string;
  playing: boolean;
  fraction: number;
  seek: number | null;
  speed: number;
}>(() => ({ clip: '', playing: false, fraction: 0, seek: null, speed: 1 }));

let clips: Promise<AnimationClip[]> | undefined;
async function loadClips() {
  const data = await new GLTFLoader().loadAsync(
    '/assets/alex-preview/articulation-r1/Alex-motion.glb',
  );
  data.scene.traverse((obj) => {
    if (!(obj instanceof Mesh)) return;
    obj.geometry.dispose();
    for (const m of [obj.material].flat()) {
      for (const value of Object.values(m))
        if (value instanceof Texture) value.dispose();
      m.dispose();
    }
  });
  return data.animations;
}

export function previewMotion(root: Object3D, fail: (error: string) => void) {
  const mixer = new AnimationMixer(root);
  const fit = upperFitDrivers(root);
  const garments = bindDynamicGarments(root);
  let current = '',
    pending = false,
    available: AnimationClip[] | undefined,
    disposed = false,
    elapsed = 0;
  return {
    update(dt: number) {
      const { clip, playing, seek, speed } = useMotion.getState();
      if (!clip && !current) { fit(); return; }
      if (!available) {
        if (!pending) {
          pending = true;
          (clips ??= loadClips())
            .then((result) => {
              available = result;
            })
            .catch((error) => {
              clips = undefined;
              pending = false;
              if (!disposed) {
                useMotion.setState({ clip: '', playing: false });
                fail(String(error));
              }
            });
        }
        return;
      }
      const anim = available.find((c) => c.name === clip);
      if (current !== clip) {
        mixer.stopAllAction();
        current = clip;
        if (anim) mixer.clipAction(anim).play();
      }
      if (!anim) { fit(); garments?.update(); return; }
      if (seek !== null) {
        mixer.setTime(Math.min(0.99999, seek) * anim.duration);
        useMotion.setState({ seek: null, fraction: seek });
      } else if (playing) {
        mixer.update(dt * speed);
        elapsed += dt;
        if (elapsed > 0.065) {
          elapsed = 0;
          useMotion.setState({
            fraction: mixer.clipAction(anim).time / anim.duration,
          });
        }
      }
      fit();
      garments?.update();
    },
    dispose() {
      garments?.dispose();
      disposed = true;
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
      fit();
    },
  };
}

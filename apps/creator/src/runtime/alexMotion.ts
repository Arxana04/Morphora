import { resolveAssetUrl, sha256, type Dependency } from '@character-studio/shared-types';
import { disposeObjectMaterialsAndGeometries } from '@character-studio/asset-loader';
import { upperFitDrivers } from './upperFit';
import { create } from 'zustand';
import { AnimationMixer, AnimationClip, Object3D } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const useMotion = create<{
  clip: string;
  playing: boolean;
  fraction: number;
  seek: number | null;
  speed: number;
}>(() => ({ clip: '', playing: false, fraction: 0, seek: null, speed: 1 }));

let clips: Promise<AnimationClip[]> | undefined;
const revision = 'a433c7d4cc1d44f71d264cf131f8cecba9540049bfbb067839ab0ca76808481a';
const motion: Dependency = {
  id: 'alex-motion',
  version: '2.0.0',
  slot: 'motion',
  source: 'creator-dev/Alex-motion.glb',
  rig: 'humanoid_v1',
  topology: 'glb-sha256:' + revision,
  approval: 'review',
  sha256: '240e9d0db01d7afca487fa5e6bea20af05d9b96f8be678aae9e3271383dccd3d',
};
async function loadClips() {
  const res = await fetch(resolveAssetUrl('/assets/alex-preview/Alex-motion.glb'));
  if (!res.ok) throw Error('Missing motion library');
  const bytes = await res.arrayBuffer();
  if ((await sha256(bytes)) !== motion.sha256)
    throw Error('Motion revision changed. Verify compatibility first.');
  const data = await new GLTFLoader().parseAsync(bytes, '');
  disposeObjectMaterialsAndGeometries(data.scene, { disposeGeometries: true, disposeTextures: true });
  return data.animations;
}
export async function motionFor(body: Dependency) {
  if (body.id !== 'body_male_alex_v2') return undefined;
  if (body.sha256 !== revision) throw Error('Motion incompatible with body revision');
  return { asset: motion, clips: await (clips ??= loadClips()) };
}

export function previewMotion(root: Object3D, fail: (error: string) => void) {
  const mixer = new AnimationMixer(root);
  const fit = upperFitDrivers(root);
  let current = '',
    pending = false,
    available: AnimationClip[] | undefined,
    disposed = false,
    elapsed = 0;
  return {
    update(dt: number) {
      const { clip, playing, seek, speed } = useMotion.getState();
      if (!clip && !current) {
        fit();
        return;
      }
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
      if (!anim) {
        fit();
        return;
      }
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
    },
    dispose() {
      disposed = true;
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
    },
  };
}

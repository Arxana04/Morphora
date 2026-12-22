import { ATTACK, createAttack, type Phase } from '../aniguard/attack';
import { isNinja, NINJA_IDLE, ninjaIdle, NINJA_JUMP, ninjaJump, ninjaSprint } from '../aniguard/ninja';
import { bakeCloth } from '../aniguard/cloth';
import { solveVideo, VIDEO, type Frame } from '../aniguard/motion';
import { resolveAssetUrl, sha256, type Dependency } from '@character-studio/shared-types';
import { upperFitDrivers } from './upperFit';
import { retargetSoma, type SomaMotion } from '@character-studio/motion-retarget';
import { create } from 'zustand';
import { AnimationMixer, AnimationClip, Object3D, Quaternion, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const GENERATED = 'Generated_Motion';
export interface GeneratedMotion {
  motion: SomaMotion;
  label: string;
  inPlace: boolean;
  loop: boolean;
}

export const useMotion = create<{
  generated: GeneratedMotion | null;
  taps: number;
  phase: Phase;
  hits: number;
  frames: Frame[] | null;
  review: string;
  clip: string;
  playing: boolean;
  fraction: number;
  seek: number | null;
  speed: number;
}>(() => ({ generated: null, taps: 0, phase: 'Ready', hits: 0, frames: null, review: '', clip: '', playing: false, fraction: 0, seek: null, speed: 1 }));

export function tapAttack() {
  useMotion.setState(s => ({clip: ATTACK, taps: s.taps + 1, playing:true, fraction:0, seek:null}));
}

// Update both controlled sliders immediately. Waiting for a render frame
// can let a second range event restore the previous playback position.
export function seekMotion(fraction: number) {
  useMotion.setState({ fraction, seek: fraction, playing: false });
}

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
  return parseMotionClips(bytes);
}

// The library contains a second dressed character. Only decode the animation
// channels and their target nodes, leaving the embedded meshes and textures out.
export async function parseMotionClips(bytes: ArrayBuffer) {
  const loader = new GLTFLoader();
  loader.register((parser) => ({
    name: 'MorphoraMotionOnly',
    beforeRoot() {
      parser.json.scenes = [{ nodes: [] }];
      parser.json.scene = 0;
      return null;
    },
  }));
  return (await loader.parseAsync(bytes, '')).animations;
}
// Return independent tracks so preview retargeting never mutates the export library.
export async function clonePreviewClips() {
  try {
    return (await (clips ??= loadClips())).map((clip) => clip.clone());
  } catch (error) {
    clips = undefined;
    throw error;
  }
}
export async function motionFor(body: Dependency) {
  if (body.id !== 'body_male_alex_v2') return undefined;
  if (body.sha256 !== revision) throw Error('Motion incompatible with body revision');
  return { asset: motion, clips: await (clips ??= loadClips()) };
}

// Anya's humerus is vertical in bone space, while Alex's lower-arm
// offset angles outward. Transfer the swing, leaving room for the sleeves.
export function anyaPreviewClips(source: AnimationClip[]) {
  return source.map((original) => {
    const clip = original.clone();
    for (const track of clip.tracks) {
      if (!/^(Left|Right)UpperArm\.quaternion$/.test(track.name)) continue;
      const side = track.name.startsWith('Left') ? 1 : -1;
      const clearance = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), side * 0.16);
      const q = new Quaternion();
      for (let i = 0; i < track.values.length; i += 4) {
        q.fromArray(track.values, i).multiply(clearance).normalize().toArray(track.values, i);
      }
    }
    return clip;
  });
}

const ninja = new WeakMap<Object3D, AnimationClip>();
const baked = new WeakMap<Object3D, { clip: AnimationClip; from: Frame[] | GeneratedMotion }>();
export function activeMotion(root: Object3D) {
  const state = useMotion.getState();
  if (isNinja(state.clip)) {
    const ready = ninja.get(root);
    if (ready?.name !== state.clip) throw Error('Wait for ninja motion to finish loading.');
    return ready;
  }
  if (state.clip !== VIDEO && state.clip !== GENERATED) return;
  const ready = baked.get(root);
  if (!ready || ready.from !== (state.clip === VIDEO ? state.frames : state.generated))
    throw Error('Wait for the motion to finish processing.');
  return ready.clip;
}
export function previewMotion(root: Object3D, fail: (error: string) => void) {
  // Start fetching while the user is choosing an outfit. Retry on demand.
  const warm = (clips ??= loadClips());
  void warm.catch(() => {
    if (clips === warm) clips = undefined;
  });
  const mixer = new AnimationMixer(root);
  const fit = upperFitDrivers(root);
  let attack: ReturnType<typeof createAttack> | undefined;
  let lastTick = 0;
  function clearAttack() {
    if (!attack) return;
    attack.dispose();
    attack = undefined;
    useMotion.setState({phase:'Ready',hits:0,taps:0});
  }
  let source: Frame[] | GeneratedMotion | null = null;
  let custom: AnimationClip | undefined;
  let customId = '';
  let release: (() => void) | undefined;
  let current = '',
    pending = false,
    available: AnimationClip[] | undefined,
    disposed = false,
    elapsed = 0,
    resume = 0;
  // Clips and cloth are fitted to one body shape. Let go of both and hand back the rest pose.
  function drop() {
    mixer.stopAllAction();
    release?.();
    release = undefined;
    baked.delete(root);
    ninja.delete(root);
    if (custom) mixer.uncacheClip(custom);
    custom = undefined;
    current = '';
  }
  return {
    /** Call before the body changes shape. The motion is fitted again once edits pause. */
    reshape() {
      if (attack || !useMotion.getState().clip) return;
      if (current || custom) drop();
      resume = performance.now() + 200;
    },
    update(dt: number) {
      const { clip, playing, seek, speed, frames, generated } = useMotion.getState();
      const wanted = clip === GENERATED ? generated : frames;
      if (source !== wanted || (custom && clip !== customId)) {
        if (custom) drop();
        source = wanted;
        if (clip === VIDEO || clip === GENERATED) current = '';
      }
      if (performance.now() < resume && clip) return;
      if (clip === ATTACK) {
        if (!root.getObjectByName('AlexBody')) {
          useMotion.setState({clip:'',taps:0,playing:false});
          return;
        }
        const now = performance.now();
        if (!attack) {
          mixer.stopAllAction();
          current = '';
          attack = createAttack(root);
          lastTick = now;
        }
        const state = useMotion.getState();
        for (let i=0; i<state.taps; i++) attack.cycle.tap();
        attack.update(playing ? (now-lastTick)/1000 : 0);
        lastTick = now;
        const {phase,hits}=attack.cycle;
        if (state.phase !== phase || state.hits !== hits || state.taps)
          useMotion.setState({phase,hits,taps:0});
        fit();
        return;
      }
      clearAttack();
      if (!clip && !current) {
        fit();
        return;
      }
      if (!available && clip !== VIDEO && clip !== GENERATED) {
        if (!pending) {
          pending = true;
          (clips ??= loadClips())
            .then((result) => {
              if (!disposed)
                available = root.getObjectByName('AnyaBody') ? anyaPreviewClips(result) : result;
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
      if (isNinja(clip) && available && !custom) {
        mixer.stopAllAction();
        current = '';
        if (root.getObjectByName('AnyaBody')) {
          useMotion.setState({ clip: '', playing: false });
          return;
        }
        try {
          const action = clip === NINJA_IDLE ? ninjaIdle(root) : (clip === NINJA_JUMP ? ninjaJump : ninjaSprint)(available, root);
          if (clip !== NINJA_IDLE) release = bakeCloth(root, action);
          customId = clip;
          custom = action;
          // Reuse the first cloth weights at the seam of this cyclic motion.
          for (const track of action.tracks) {
            if (!track.name.endsWith('.morphTargetInfluences')) continue;
            const width = track.getValueSize();
            track.values.copyWithin(track.values.length - width, 0, width);
          }
          ninja.set(root, action);
        } catch (error) {
          useMotion.setState({ clip: '', playing: false });
          fail(String(error));
          return;
        }
      }
      if (clip === VIDEO && frames && !custom) {
        mixer.stopAllAction();
        try {
          const solved = solveVideo(root, frames);
          release = bakeCloth(root, solved.clip);
          customId = clip;
          custom = solved.clip;
          baked.set(root, { clip: custom, from: frames });
          useMotion.setState({
            review: [
              'AniGuard · In-place motion.',
              solved.estimated ? solved.estimated + ' frames with estimated arm motion.' : '',
              solved.sliding ? 'Possible foot sliding. Check the timeline.' : '',
            ].join(' '),
          });
        } catch (error) {
          current = '';
          useMotion.setState({ frames: null, clip: '', playing: false, review: String(error) });
          return;
        }
      }
      if (clip === GENERATED && generated && !custom) {
        mixer.stopAllAction();
        try {
          const made = retargetSoma(root, generated.motion, { name: GENERATED, inPlace: generated.inPlace, loop: generated.loop });
          release = bakeCloth(root, made);
          customId = clip;
          custom = made;
          baked.set(root, { clip: made, from: generated });
        } catch (error) {
          current = '';
          useMotion.setState({ generated: null, clip: '', playing: false });
          fail(String(error));
          return;
        }
      }
      const anim = clip === VIDEO || clip === GENERATED || isNinja(clip) ? custom : available?.find((c) => c.name === clip);
      if (current !== clip) {
        mixer.stopAllAction();
        current = clip;
        if (anim) {
          mixer.clipAction(anim).play();
          // A wardrobe change rebuilds the mixer even on a paused frame.
          mixer.setTime(Math.min(0.99999, useMotion.getState().fraction) * anim.duration);
        }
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
      clearAttack();
      disposed = true;
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
      release?.();
      ninja.delete(root);
      baked.delete(root);
    },
  };
}

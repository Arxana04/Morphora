import { capturePose, idles, idleTransition, isIdle, type IdleId } from '../aniguard/idle';
import { ATTACK, createAttack, type Phase } from '../aniguard/attack';
import {
  isSprint,
  SPRINT_START,
  SPRINT_STOP,
  NINJA_SPRINT,
  isNinja,
  NINJA_IDLE,
  ninjaIdle,
  NINJA_JUMP,
  ninjaJump,
  ninjaSprint,
} from '../aniguard/ninja';
import { bakeCloth } from '../aniguard/cloth';
import { solveVideo, VIDEO, type Frame } from '../aniguard/motion';
import { resolveAssetUrl, sha256, type Dependency, isAdultTemplate } from '@character-studio/shared-types';
import { upperFitDrivers } from './upperFit';
import { retargetSoma, type SomaMotion } from '@character-studio/motion-retarget';
import { create } from 'zustand';
import { LoopOnce, AnimationMixer, AnimationClip, Object3D, Quaternion, Vector3 } from 'three';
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
  idleExports?: IdleId[];
  rootMotion?: boolean;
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
  useMotion.setState((s) => ({
    clip: ATTACK,
    taps: s.taps + 1,
    playing: true,
    fraction: 0,
    seek: null,
  }));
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

/** Bodies whose upper arm hangs straight down in bone space. */
const clearsArms = (root: Object3D) => ['AnyaBody', 'AdultFemale', 'AdultMale'].some((name) => root.getObjectByName(name));

/** The same clips the studio plays on Anya, so her GLB is not left without motion. */
export async function adaptedFor(body: Dependency) {
  return body.id === 'body_female_anya_v2' || isAdultTemplate(body.id) ? anyaPreviewClips(await clonePreviewClips()) : undefined;
}

const idleSets = new WeakMap<Object3D, AnimationClip[]>();
export function selectedIdles(root: Object3D) {
  const { clip, idleExports } = useMotion.getState();
  if (!isIdle(clip)) return;
  const selected = idleExports?.length ? idleExports : [clip];
  const motions = idleSets.get(root)?.filter((c) => selected.some((id) => id === c.name));
  if (!motions?.length) throw Error('Wait for the idle preview to load.');
  return motions;
}
const ninja = new WeakMap<Object3D, AnimationClip>();
const baked = new WeakMap<Object3D, { clip: AnimationClip; from: Frame[] | GeneratedMotion }>();
export function sprintSpeed(root: Object3D) {
  const { clip, playing, speed, fraction } = useMotion.getState();
  const meta = ninja.get(root)?.userData.sprint as { speed: number } | undefined;
  if (!isSprint(clip) || !playing || !meta) return 0;
  const u = fraction * fraction * (3 - 2 * fraction);
  return speed * meta.speed * (clip === SPRINT_START ? u : clip === SPRINT_STOP ? 1 - u : 1);
}
export function activeMotion(root: Object3D) {
  const state = useMotion.getState();
  if (isNinja(state.clip)) {
    const ready = ninja.get(root);
    if (ready?.name !== state.clip) throw Error('Wait for ninja motion to finish loading.');
    if (state.rootMotion && ready.name === NINJA_SPRINT) {
      const moving = ready.clone();
      const track = moving.tracks.find((t) => t.name === 'Hips.position')!;
      const metadata = moving.userData.sprint as { speed: number; rootMotion: string };
      metadata.rootMotion = 'forward';
      track.times.forEach((time, i) => {
        track.values[i * 3 + 2] = time * metadata.speed;
      });
      return moving;
    }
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
    useMotion.setState({ phase: 'Ready', hits: 0, taps: 0 });
  }
  let source: Frame[] | GeneratedMotion | null = null;
  let custom: AnimationClip | undefined;
  let afterStop: string = NINJA_IDLE;
  let stopPhase = 0;
  let prior: ReturnType<typeof capturePose> | undefined;
  let bridge: AnimationClip | undefined;
  let destination = '';
  function clearBridge() {
    if (!bridge) return;
    mixer.clipAction(bridge).stop();
    mixer.uncacheClip(bridge);
    bridge = undefined;
  }
  function beginBridge(target: string, goal = capturePose(root)) {
    if (!prior) return;
    bridge = idleTransition(root, prior, goal);
    prior = undefined;
    destination = target;
    const action = mixer.clipAction(bridge).setLoop(LoopOnce, 1).play();
    action.clampWhenFinished = true;
    mixer.setTime(0);
  }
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
      if (bridge) {
        if (clip === destination && seek === null) {
          if (playing) mixer.update(dt * speed);
          fit();
          if (!mixer.clipAction(bridge).paused) return;
        }
        clearBridge();
        if (attack) lastTick = performance.now();
      }
      // Route direct idle/stride changes through the same one-shot clips
      // as the explicit controls. Seeking still addresses the loop itself.
      if (playing && isIdle(customId) && clip === NINJA_SPRINT) {
        useMotion.setState({ clip: SPRINT_START, seek: 0, fraction: 0 });
        return;
      }
      if (playing && customId === NINJA_SPRINT && isIdle(clip)) {
        afterStop = clip;
        useMotion.setState({ clip: SPRINT_STOP, seek: 0, fraction: 0 });
        return;
      }
      if (source !== wanted || (custom && clip !== customId)) {
        if (custom) {
          if (
            playing &&
            ((customId === SPRINT_STOP && isIdle(clip)) ||
              (isIdle(customId) &&
                (isIdle(clip) ||
                  clip === NINJA_JUMP ||
                  clip === SPRINT_START ||
                  clip === ATTACK ||
                  /^Jutsu(?:_|$)/.test(clip))))
          )
            prior = capturePose(root);
          if (clip === SPRINT_STOP)
            stopPhase =
              customId === NINJA_SPRINT ? mixer.clipAction(custom).time / custom.duration : 0;
          mixer.stopAllAction();
          if (!(isIdle(customId) && isIdle(clip))) {
            release?.();
            release = undefined;
            idleSets.delete(root);
          }
          baked.delete(root);
          ninja.delete(root);
          current = '';
        }
        if (custom) mixer.uncacheClip(custom);
        source = wanted;
        custom = undefined;
        customId = '';
        if (clip === VIDEO || clip === GENERATED) current = '';
      }
      if (performance.now() < resume && clip) return;
      if (clip === ATTACK) {
        if (!root.getObjectByName('AlexBody')) {
          useMotion.setState({ clip: '', taps: 0, playing: false });
          return;
        }
        const now = performance.now();
        if (!attack) {
          mixer.stopAllAction();
          current = '';
          attack = createAttack(root);
          if (prior) {
            beginBridge(clip);
            useMotion.setState({ seek: null });
            return;
          }
          lastTick = now;
        }
        const state = useMotion.getState();
        for (let i = 0; i < state.taps; i++) attack.cycle.tap();
        attack.update(playing ? (now - lastTick) / 1000 : 0);
        lastTick = now;
        const { phase, hits } = attack.cycle;
        if (state.phase !== phase || state.hits !== hits || state.taps)
          useMotion.setState({ phase, hits, taps: 0 });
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
                available = clearsArms(root) ? anyaPreviewClips(result) : result;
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
        if (clearsArms(root) && !isSprint(clip) && !isIdle(clip)) {
          useMotion.setState({ clip: '', playing: false });
          return;
        }
        try {
          if (isIdle(clip) && !idleSets.has(root)) {
            const set = idles.map((id) => ninjaIdle(root, id));
            release = bakeCloth(root, set[0]!, set.slice(1));
            idleSets.set(root, set);
          }
          const action = isIdle(clip)
            ? idleSets.get(root)!.find((c) => c.name === clip)!
            : clip === NINJA_JUMP
              ? ninjaJump(available, root)
              : ninjaSprint(available, root, clip, false, stopPhase);
          if (!isIdle(clip)) release = bakeCloth(root, action);
          customId = clip;
          custom = action;
          // Reuse the first cloth weights at the seam of this cyclic motion.
          for (const track of action.tracks) {
            if (
              clip === SPRINT_START ||
              clip === SPRINT_STOP ||
              !track.name.endsWith('.morphTargetInfluences')
            )
              continue;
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
          if (prior) {
            const target = mixer.clipAction(anim).play();
            mixer.setTime(0);
            const goal = capturePose(root);
            target.stop();
            beginBridge(clip, goal);
            current = '';
            useMotion.setState({ seek: null });
            return;
          }
          const action = mixer.clipAction(anim);
          if (clip === SPRINT_START || clip === SPRINT_STOP) {
            action.setLoop(LoopOnce, 1);
            action.clampWhenFinished = true;
          }
          action.play();
          // A wardrobe change rebuilds the mixer even on a paused frame.
          mixer.setTime(Math.min(0.99999, useMotion.getState().fraction) * anim.duration);
        }
      }
      if (!anim) {
        prior = undefined;
        fit();
        return;
      }
      if (seek !== null) {
        mixer.setTime(Math.min(0.99999, seek) * anim.duration);
        useMotion.setState({ seek: null, fraction: seek });
      } else if (playing) {
        mixer.update(dt * speed);
        if ((clip === SPRINT_START || clip === SPRINT_STOP) && mixer.clipAction(anim).paused) {
          useMotion.setState({
            clip: clip === SPRINT_START ? NINJA_SPRINT : afterStop,
            fraction: 0,
            seek: 0,
          });
          return;
        }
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
      clearBridge();
      idleSets.delete(root);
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

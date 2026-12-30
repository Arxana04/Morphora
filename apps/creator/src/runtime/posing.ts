import { create } from 'zustand';
import * as THREE from 'three';
import type { CharacterInstance } from '@character-studio/character-assembler';
import { limbs, poseAnimation, samplePoseClip, type Limb } from '@character-studio/rigging';
import {
  anatomyJoints, blendFace, bodyPose, editPose, resolveExpression, type ExpressionId, faceChannels, handJoints, isRestPose, jointIds, MAX_POSE_KEYS, poseSchema, restPose,
  type BodyPoseId, type CharacterPose, type FaceChannel, type Motion, type PoseClip, type PosePatch,
} from '@character-studio/shared-types';
import { useCreatorStore } from '../store/useCreatorStore';
import { useMotion } from './alexMotion';
import { propManager } from './props';

export const POSE_CLIP = 'Custom_Animation';
export const HELD_POSE = 'Held_Pose';
/** Keys closer than this are the same key. */
const SAME_KEY = 0.012;
const isFinger = (id: string) => /\d$/.test(id);
/** Clips drive the body. Fingers and the face stay with the pose. */
const clipOwns = (id: string) => !isFinger(id);

export interface Finding { id: string; label: string; ok: boolean; detail: string }
export interface MovementCheck { running: boolean; done: number; total: number; now: string; findings: Finding[] }

export const usePosing = create<{
  /** The Pose section is open, so joints can be picked in the viewport. */
  open: boolean;
  tab: 'body' | 'hands' | 'face';
  joint: string | null;
  tool: 'rotate' | 'move';
  /** Both sides follow every edit. */
  symmetry: boolean;
  /** Pose under the pointer. It is saved when the drag ends. */
  live: CharacterPose | null;
  playing: boolean;
  /** Share of the animation's length. */
  time: number;
  suspended: number;
  check: MovementCheck | null;
}>(() => ({ open: false, tab: 'body', joint: null, tool: 'rotate', symmetry: false, live: null, playing: false, time: 0, suspended: 0, check: null }));

const studio = () => useCreatorStore.getState();
let active: CharacterInstance | null = null;
export const posedCharacter = () => active;

/** What the character should be doing right now, before any drag or check. */
export function savedPose(): CharacterPose {
  const { pose, poseClip } = studio().config;
  return poseClip ? samplePoseClip(poseClip, usePosing.getState().time, active?.rig ?? undefined) : (pose ?? restPose());
}
export const currentPose = (): CharacterPose => usePosing.getState().live ?? savedPose();

const other = (id: string) => (/^left/.test(id) ? id.replace(/^left/, 'right') : id.replace(/^right/, 'left'));
const otherChannel = (id: string) => (/Left$/.test(id) ? id.replace(/Left$/, 'Right') : id.replace(/Right$/, 'Left'));

/** Mirrors an edit onto the other side of the body. */
function bothSides(patch: PosePatch): PosePatch {
  const joints = { ...patch.joints }, face = { ...patch.face };
  for (const [id, a] of Object.entries(patch.joints ?? {})) if (other(id) !== id) joints[other(id)] = a && { ...a };
  for (const [id, v] of Object.entries(patch.face ?? {})) if (otherChannel(id) !== id) face[otherChannel(id)] = v;
  return { ...patch, joints, face };
}

// Commit only the target to history. Preview intermediate frames over the
// current body pose so a running clip never rewinds during a face transition.
let transition:{from:CharacterPose['face']; last:CharacterPose['face']; elapsed:number}|undefined;
export function wearExpression(id:ExpressionId,intensity=1,animate=true){
  const from=transition?.last??currentPose().face;
  const clear=Object.fromEntries(Object.keys(faceChannels).map(k=>[k,null]));
  patchPose({face:{...clear,...resolveExpression(id,intensity)}},'expression:'+id,{symmetry:false});
  if(animate)transition={from,last:from,elapsed:0};
}

export function patchPose(patch: PosePatch, key: string, options: { live?: boolean; symmetry?: boolean } = {}): string[] {
  if(patch.face)transition=undefined;
  // A clip owns the body. Editing the body takes it back.
  if (useMotion.getState().clip && (patch.move || Object.keys(patch.joints ?? {}).some(clipOwns)))
    useMotion.setState({ clip: '', playing: false, taps: 0, seek: 0, fraction: 0 });
  const { pose, warnings } = editPose(currentPose(), (options.symmetry ?? usePosing.getState().symmetry) ? bothSides(patch) : patch);
  if (options.live) usePosing.setState({ live: pose });
  else setPose(pose, key);
  return warnings;
}

/** Saves a whole pose. With an animation open, it becomes the key at the playhead. */
export function setPose(pose: CharacterPose, key: string): void {
  usePosing.setState({ live: null, playing: false });
  const { config, setPosing } = studio(), clip = config.poseClip;
  if (!clip) return setPosing({ pose: isRestPose(pose) ? undefined : pose }, key);
  const time = Math.round(usePosing.getState().time * 1000) / 1000;
  const keys = clip.keys.filter((k) => Math.abs(k.time - time) > SAME_KEY);
  if (keys.length >= MAX_POSE_KEYS) return studio().setErrorMessage(`An animation holds up to ${MAX_POSE_KEYS} keys.`);
  keys.push({ time, pose });
  setClip({ ...clip, keys }, key);
}
export function commitLive(key: string): void {
  const { live } = usePosing.getState();
  if (live) setPose(live, key);
}

export function setClip(clip: PoseClip | undefined, key: string, coalesceMs?: number): void {
  if (clip) clip = { ...clip, keys: [...clip.keys].sort((a, b) => a.time - b.time) };
  // The still pose follows the first key, for places that show no motion.
  const first = clip?.keys[0]?.pose;
  studio().setPosing({ poseClip: clip, ...(clip && { pose: isRestPose(first) ? undefined : first }) }, key, coalesceMs);
}
export function startAnimation(): void {
  const pose = savedPose();
  usePosing.setState({ time: 0, playing: false });
  setClip({ version: 1, duration: 1.5, loop: true, keys: [{ time: 0, pose }] }, 'clip:start');
}
export function removeAnimation(): void {
  const pose = savedPose();
  usePosing.setState({ playing: false, time: 0 });
  studio().setPosing({ poseClip: undefined, pose: isRestPose(pose) ? undefined : pose }, 'clip:remove');
}
export function seekPose(time: number): void {
  usePosing.setState({ time: THREE.MathUtils.clamp(time, 0, 1), playing: false, live: null });
}
export function playPoses(playing = !usePosing.getState().playing): void {
  if (playing) {
    if (!studio().config.poseClip) return;
    useMotion.setState({ clip: '', playing: false, taps: 0, seek: 0, fraction: 0 });
    const { time } = usePosing.getState();
    usePosing.setState({ live: null, ...(time >= 1 && { time: 0 }) });
  }
  usePosing.setState({ playing });
}
export const keyAt = (clip: PoseClip | undefined, time: number) => clip?.keys.findIndex((k) => Math.abs(k.time - time) <= SAME_KEY) ?? -1;

/** Puts a hand or foot at a world position. */
export function reachFor(limb: Limb, target: THREE.Vector3, options: { live?: boolean } = {}): number {
  const rig = active?.rig;
  if (!rig) throw new Error('This character has no pose rig.');
  const pose = currentPose();
  rig.apply(pose);
  patchPose({ joints: rig.reach(limb, target, pose) }, 'reach:' + limb, { ...options, symmetry: false });
  rig.apply(currentPose());
  const end = rig.joints.get(limbs[limb][2])!.bone;
  end.updateWorldMatrix(true, false);
  return new THREE.Vector3().setFromMatrixPosition(end.matrixWorld).distanceTo(target);
}

/** Pulls a joint toward a world position: hands and feet bend their limb, the hips move the body, the rest turn the joint above. */
export function dragJoint(id: string, target: THREE.Vector3): void {
  const rig = active?.rig;
  if (!rig) return;
  if (Object.hasOwn(limbs, id)) return void reachFor(id as Limb, target, { live: true });
  const joint = rig.joints.get(id)!, pose = currentPose();
  if (id === 'hips') {
    const at = joint.bone.parent!.worldToLocal(target.clone()).sub(rig.home()!);
    return void patchPose({ move: at.toArray() }, 'move', { live: true, symmetry: false });
  }
  const above = joint.parent;
  if (!above) return;
  rig.apply(pose);
  const from = rig.pivot(id);
  if (from.distanceTo(rig.pivot(above)) > 0.01) patchPose({ joints: { [above]: rig.aim(above, from, target, rig.angles(above, pose)) } }, 'drag', { live: true });
}

/** Pictures never catch a blink: pauses blinking and lets one that has started finish. */
export async function pauseBlinking(): Promise<() => void> {
  const face = active?.face;
  if (!face?.automatic) return () => {};
  face.automatic = false;
  await new Promise((resolve) => setTimeout(resolve, face.duration * 1300 + 60));
  return () => { face.automatic = true; };
}

/** A pose from the library. A hand that holds something keeps its grip. */
export function libraryPose(id: BodyPoseId, from: CharacterPose | undefined = currentPose()): CharacterPose {
  const pose = bodyPose(id, from);
  for (const side of ['left', 'right'] as const) if (propManager.holds(side)) Object.assign(pose.joints, handJoints(side, 'grip'));
  return pose;
}

let sweep: CharacterPose | null = null;
let posed = false, clipped = false, fingers = false;

/** Before the motion mixer runs. A clip must start from the resting skeleton and remembers it. */
export function beforeMotion(instance: CharacterInstance | null): void {
  if (instance !== active) { transition=undefined; active = instance; posed = clipped = fingers = false; }
  const clip = !!useMotion.getState().clip;
  if (instance?.rig && clip && !clipped && posed) instance.pose(undefined);
  clipped = clip;
}

export function afterMotion(instance: CharacterInstance | null, delta: number, blocked: boolean, presence?: CharacterPose): void {
  if (!instance?.rig && !instance?.face.anatomy) return;
  const state = usePosing.getState(), { poseClip } = studio().config;
  if (state.playing && poseClip && !blocked && !state.suspended && !sweep) {
    const time = state.time + delta / poseClip.duration;
    usePosing.setState(time < 1 ? { time } : poseClip.loop ? { time: time % 1 } : { time: 1, playing: false });
  }
  let pose = blocked || state.suspended ? undefined : (sweep ?? presence ?? currentPose());
  if(transition&&pose&&!sweep&&!presence){
    transition.elapsed+=delta;
    const t=Math.min(1,transition.elapsed/.22);
    transition.last=blendFace(transition.from,pose.face,t*t*(3-2*t));
    pose={...pose,face:transition.last};
    if(t===1)transition=undefined;
  }
  const rest = isRestPose(pose);
  if (rest && !posed) return;
  // A check needs the body even while a clip is selected.
  instance.pose(rest ? undefined : pose, clipped && !sweep ? clipOwns : undefined);
  // Fingers that left the pose go back around whatever they hold.
  const held = !rest && Object.keys(pose!.joints).some(isFinger);
  if (fingers && !held) propManager.closeHands();
  fingers = held;
  posed = !rest;
}

/** The hand-made animation, or the held pose, ready for a GLB. */
export function posedMotion(instance: CharacterInstance): THREE.AnimationClip | undefined {
  const { pose, poseClip } = instance.config;
  if (!instance.rig || (!poseClip && isRestPose(pose))) return;
  return poseAnimation(instance.rig, poseClip ?? pose!, poseClip ? POSE_CLIP : HELD_POSE);
}
/** Adds the held fingers and face to a clip that only moves the body. */
export function withHands(instance: CharacterInstance, clip: THREE.AnimationClip): THREE.AnimationClip {
  const held = posedMotion(instance);
  if (!held) return clip;
  const names = new Set(clip.tracks.map((t) => t.name)), copy = clip.clone();
  for (const track of held.tracks) {
    const node = track.name.split('.')[0]!;
    if (names.has(track.name) || !(/^[LR](Thumb|Index|Middle|Ring|Little)\d$/.test(node) || /^(Jaw|LeftEye|RightEye)$/.test(node))) continue;
    const size = track.getValueSize(), first = Array.from(track.values.slice(0, size));
    const Track = track.constructor as new (name: string, times: number[], values: number[]) => THREE.KeyframeTrack;
    copy.tracks.push(new Track(track.name, [0, clip.duration], [...first, ...first]));
  }
  copy.userData = clip.userData;
  return copy;
}

// ---- Movement check --------------------------------------------------------

const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/** Share of a small face picture that changed, in percent. */
function facePicture(instance: CharacterInstance, view: { gl: THREE.WebGLRenderer; scene: THREE.Scene }) {
  const size = 160, target = new THREE.WebGLRenderTarget(size, size), camera = new THREE.PerspectiveCamera(24, 1, 0.05, 10);
  const head = new THREE.Vector3().setFromMatrixPosition(instance.boneMap.Head!.matrixWorld);
  camera.position.set(head.x, head.y + 0.07, head.z + 0.62);
  camera.lookAt(head.x, head.y + 0.07, head.z);
  return {
    take() {
      const before = view.gl.getRenderTarget(), pixels = new Uint8Array(size * size * 4);
      view.gl.setRenderTarget(target);
      view.gl.render(view.scene, camera);
      view.gl.readRenderTargetPixels(target, 0, 0, size, size, pixels);
      view.gl.setRenderTarget(before);
      return pixels;
    },
    dispose: () => target.dispose(),
  };
}
function changed(a: Uint8Array, b: Uint8Array): number {
  let n = 0;
  for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i]! - b[i]!) + Math.abs(a[i + 1]! - b[i + 1]!) + Math.abs(a[i + 2]! - b[i + 2]!) > 24) n++;
  return (400 * n) / a.length;
}

/** Skinned points that hang on a bone or anything below it. */
function followers(instance: CharacterInstance, bone: THREE.Object3D) {
  const below = new Set<THREE.Object3D>();
  bone.traverse((node) => below.add(node));
  const found: { mesh: THREE.SkinnedMesh; index: number }[] = [];
  instance.object3D.traverseVisible((node) => {
    const mesh = node as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    const { skinIndex, skinWeight } = mesh.geometry.attributes, slots = new Set(mesh.skeleton.bones.flatMap((b, i) => (below.has(b) ? [i] : [])));
    if (!skinIndex || !skinWeight || !slots.size) return;
    const step = Math.max(1, Math.floor(skinIndex.count / 6000));
    for (let i = 0; i < skinIndex.count; i += step) {
      let weight = 0;
      for (let k = 0; k < 4; k++) if (slots.has(skinIndex.getComponent(i, k))) weight += skinWeight.getComponent(i, k);
      if (weight > 0.6) found.push({ mesh, index: i });
    }
  });
  // Neighbors in a mesh move alike, so take points from all over it.
  return found.filter((_, i) => i % Math.ceil(found.length / 60) === 0);
}

let stop = false;
export const stopCheck = () => { stop = true; };

/**
 * Moves every joint to both ends of its range and every face control to its limits,
 * and measures that the skin and the picture really follow.
 */
export async function runMovementCheck(view: { gl: THREE.WebGLRenderer; scene: THREE.Scene }, options: { fast?: boolean } = {}): Promise<Finding[]> {
  const instance = active, rig = instance?.rig;
  if (!instance || !rig) throw new Error('The movement check needs the Alex V2 or Anya V2 body.');
  if (usePosing.getState().check?.running) throw new Error('A movement check is already running.');
  const motion = useMotion.getState();
  useMotion.setState({ clip: '', playing: false, taps: 0, seek: 0, fraction: 0 });
  const blinking = instance.face.automatic, findings: Finding[] = [];
  const total = jointIds.length + Object.keys(faceChannels).length;
  const report = (now: string, running = true) => usePosing.setState({ check: { running, done: findings.length, total, now, findings: [...findings] } });
  const hold = async (pose: CharacterPose, frames: number) => {
    sweep = pose;
    for (let i = 0; i < frames; i++) await frame();
    instance.object3D.updateMatrixWorld(true);
  };
  const rest = restPose(), frames = options.fast ? 1 : 7;
  const gone = () => stop || active !== instance;
  stop = false;
  usePosing.setState({ playing: false, live: null });
  instance.face.automatic = false;
  let camera: ReturnType<typeof facePicture> | undefined;
  try {
    report('Resting pose');
    await hold(rest, 4);
    const p = new THREE.Vector3();
    const at = (spots: ReturnType<typeof followers>) => spots.map(({ mesh, index }) => mesh.getVertexPosition(index, p).applyMatrix4(mesh.matrixWorld).clone());
    for (const id of jointIds) {
      if (gone()) break;
      const spec = anatomyJoints[id]!, joint = rig.joints.get(id), label = (/^left/.test(id) ? 'Left ' : /^right/.test(id) ? 'Right ' : '') + (/^(left|right)/.test(id) ? spec.label.toLowerCase() : spec.label);
      report(label);
      if (!joint) { findings.push({ id, label, ok: false, detail: 'This skeleton has no such joint.' }); continue; }
      const spots = followers(instance, joint.bone);
      await hold(rest, 1);
      const start = at(spots), problems: string[] = [];
      let far = 0;
      for (const [motionId, { label: name, range }] of Object.entries(spec.motions)) for (const angle of range) {
        if (Math.abs(angle - rig.angles(id)[motionId as Motion]) < 1) continue;
        const wanted = { [motionId]: angle };
        await hold({ ...rest, joints: { [id]: wanted } }, frames);
        const now = at(spots), read = rig.read(id, joint.bone.quaternion, rig.angles(id, { joints: { [id]: wanted } }));
        const aim = rig.quaternion(id, rig.angles(id, { joints: { [id]: wanted } }));
        const turned = Math.max(rig.quaternion(id, read).angleTo(joint.bone.quaternion), aim.angleTo(joint.bone.quaternion));
        if (turned > 0.02) problems.push(`${name.toLowerCase()} ends ${Math.round(THREE.MathUtils.radToDeg(turned))}° off`);
        if (now.some((v) => !Number.isFinite(v.x + v.y + v.z))) problems.push(`${name.toLowerCase()} breaks the mesh`);
        const moved = Math.max(0, ...now.map((v, i) => v.distanceTo(start[i]!)));
        far = Math.max(far, moved);
        if (moved < 0.0005) problems.push(`the skin does not follow "${name.toLowerCase()}"`);
      }
      if (!spots.length) problems.push('no skin hangs on this joint');
      findings.push({ id, label, ok: !problems.length, detail: problems.join(', ') || `skin follows up to ${(far * 100).toFixed(1)} cm` });
    }
    await hold(rest, 3);
    camera = facePicture(instance, view);
    for (const [key, { label, range }] of Object.entries(faceChannels) as [FaceChannel, (typeof faceChannels)[FaceChannel]][]) {
      if (gone()) break;
      report('Face: ' + label.toLowerCase());
      // The tongue only shows in an open mouth.
      const face = key === 'tongue' ? { jawOpen: 0.7, mouthOpen: 1 } : {};
      await hold({ ...rest, face }, 2);
      const before = camera.take();
      let least = Infinity;
      for (const value of range) {
        if (!value) continue;
        await hold({ ...rest, face: { ...face, [key]: value } }, frames + 1);
        least = Math.min(least, changed(before, camera.take()));
      }
      findings.push({ id: key, label: 'Face: ' + label.toLowerCase(), ok: least > 0.04, detail: least > 0.04 ? `changes ${least.toFixed(1)}% of the face picture` : 'nothing visible moves' });
    }
  } finally {
    camera?.dispose();
    sweep = null;
    instance.face.automatic = blinking;
    if (motion.clip) useMotion.setState({ clip: motion.clip, playing: motion.playing, fraction: 0, seek: 0 });
    report('', false);
  }
  return findings;
}

// ---- The user's own pose library -------------------------------------------

const LIBRARY = 'morphora.poses';
export interface SavedPose { id: string; name: string; pose: CharacterPose }
const stored = (): SavedPose[] => {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(LIBRARY) ?? '[]');
    return Array.isArray(list) ? list.filter((p): p is SavedPose => typeof p?.id === 'string' && typeof p.name === 'string' && poseSchema.safeParse(p.pose).success) : [];
  } catch {
    return [];
  }
};
export const usePoseLibrary = create<{ poses: SavedPose[] }>(() => ({ poses: stored() }));
function keep(poses: SavedPose[]): void {
  usePoseLibrary.setState({ poses });
  try { localStorage.setItem(LIBRARY, JSON.stringify(poses)); } catch { /* This session only */ }
}
export const savePoseAs = (name: string) =>
  keep([...usePoseLibrary.getState().poses, { id: crypto.randomUUID(), name: name.trim().slice(0, 40) || 'My pose', pose: structuredClone(currentPose()) }].slice(-60));
export const deletePose = (id: string) => keep(usePoseLibrary.getState().poses.filter((p) => p.id !== id));

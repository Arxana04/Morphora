// Imported 3D props (Image → 3D results, agent imports, user GLBs).
// Props attach to humanoid_v1 sockets or stand beside the character. They are
// session-only: never written into the CharacterConfig, so saved characters
// stay reproducible from registry assets alone.
import * as THREE from 'three';
import { parseUntrustedGlb, type UntrustedModel } from '@character-studio/asset-loader';
import { resolveSocketParent, type HumanoidBoneName, type PoseRig } from '@character-studio/rigging';
import { handJoints, sanitizeDisplayText } from '@character-studio/shared-types';
import type { PropPlacement, PropSummary } from '../store/useCreatorStore';

export const PROP_PLACEMENTS: ReadonlyArray<{ id: PropPlacement; label: string; socket: string | null; defaultSize: number }> = [
  { id: 'ground', label: 'Beside character', socket: null, defaultSize: 0.8 },
  { id: 'hand_r', label: 'Right hand', socket: 'socket_hand_r', defaultSize: 0.45 },
  { id: 'hand_l', label: 'Left hand', socket: 'socket_hand_l', defaultSize: 0.45 },
  { id: 'back', label: 'Back', socket: 'socket_back', defaultSize: 0.9 },
  { id: 'head_top', label: 'Head', socket: 'socket_head_top', defaultSize: 0.3 },
  { id: 'hips_r', label: 'Right hip', socket: 'socket_hips_r', defaultSize: 0.3 },
  { id: 'hips_l', label: 'Left hip', socket: 'socket_hips_l', defaultSize: 0.3 },
];

export const MAX_PROPS = 8;
export const MIN_PROP_SIZE = 0.02;
export const MAX_PROP_SIZE = 3;

/** Center of the closed right fist, from the wrist. The left one mirrors it. */
const FIST = new THREE.Vector3(0.026, -0.07, 0);
/** Turn of each joint around X and Z in a fist, in radians. */
const FINGER = [[0, 0.95], [0, 1.35], [0, 1.05]] as const;
const THUMB = [[0.45, 0.75], [0.6, 0.35], [0.5, 0.2]] as const;

interface PropEntry extends PropSummary {
  model: UntrustedModel;
  container: THREE.Group;
  pivot: THREE.Group;
  rawSize: number;
  mixer: THREE.AnimationMixer | null;
  clips: THREE.AnimationClip[];
  /** The chosen grip, or undefined to decide by the shape. */
  hold: number | undefined;
}

const placementInfo = (placement: PropPlacement) =>
  PROP_PLACEMENTS.find((p) => p.id === placement) ?? PROP_PLACEMENTS[0]!;

export function isPropPlacement(value: unknown): value is PropPlacement {
  return PROP_PLACEMENTS.some((p) => p.id === value);
}

export class PropManager {
  private readonly entries = new Map<string, PropEntry>();
  private mount: THREE.Object3D | null = null;
  private rig: PoseRig | null = null;
  private readonly open = new WeakMap<THREE.Object3D, THREE.Quaternion>();
  private boneMap: Partial<Record<HumanoidBoneName, THREE.Bone>> = {};
  private readonly listeners = new Set<(props: PropSummary[]) => void>();
  private counter = 0;

  subscribe(listener: (props: PropSummary[]) => void): () => void {
    this.listeners.add(listener);
    listener(this.list());
    return () => this.listeners.delete(listener);
  }

  /** Call whenever the viewport mounts a (new) character instance. */
  bind(mount: THREE.Object3D | null, boneMap: Partial<Record<HumanoidBoneName, THREE.Bone>> | null, rig: PoseRig | null = null): void {
    this.mount = mount;
    this.rig = rig;
    this.boneMap = boneMap ?? {};
    for (const entry of this.entries.values()) this.place(entry);
  }

  list(): PropSummary[] {
    return [...this.entries.values()].map(({ id, name, placement, size, triangles, source, animated, playing, rotation, offset, grip }) => ({
      id,
      name,
      placement,
      size,
      triangles,
      source,
      animated,
      playing,
      rotation: [...rotation],
      offset: [...offset],
      grip,
    }));
  }

  async add(
    buffer: ArrayBuffer,
    options: { name: string; placement?: PropPlacement; size?: number; rotation?: number[]; offset?: number[]; grip?: number; source: PropSummary['source'] },
  ): Promise<PropSummary> {
    if (this.entries.size >= MAX_PROPS) {
      throw new Error(`You can import up to ${MAX_PROPS} models. Remove one first.`);
    }
    const name = sanitizeDisplayText(options.name).slice(0, 80) || 'Imported model';
    const model = await parseUntrustedGlb(buffer, { label: name });

    const pivot = new THREE.Group();
    pivot.add(model.scene);
    const box = new THREE.Box3().setFromObject(model.scene);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const rawSize = Math.max(size.x, size.y, size.z);
    if (!Number.isFinite(rawSize) || rawSize <= 0) {
      model.dispose();
      throw new Error(`"${name}" has no visible geometry.`);
    }
    // Remember the centre and base so placement can re-anchor the pivot.
    pivot.userData.center = center;
    pivot.userData.minY = box.min.y;
    pivot.userData.size = size;

    model.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        // Animated vertices can leave the bounds measured in the first pose.
        if (model.animations.length) mesh.frustumCulled = false;
      }
    });

    const placement = options.placement && isPropPlacement(options.placement) ? options.placement : 'ground';
    const container = new THREE.Group();
    const id = `prop_${Date.now().toString(36)}_${(this.counter++).toString(36)}`;
    container.name = `Prop_${id}`;
    container.add(pivot);

    const clips = isolateAnimations(model.scene, model.animations, id);
    const mixer = clips.length ? new THREE.AnimationMixer(model.scene) : null;
    if (mixer) mixer.clipAction(clips[0]!).play();

    const entry: PropEntry = {
      id,
      name,
      placement,
      size: clampSize(options.size ?? placementInfo(placement).defaultSize),
      triangles: model.triangleCount,
      source: options.source,
      model,
      container,
      pivot,
      rawSize,
      mixer,
      clips,
      animated: clips.length > 0,
      playing: clips.length > 0,
      rotation: turn(options.rotation),
      offset: shift(options.offset),
      grip: null,
      hold: hold(options.grip),
    };
    this.entries.set(id, entry);
    this.place(entry);
    this.emit();
    return this.summary(entry);
  }

  /** Advances animated models. Call once per rendered frame. */
  tick(dt: number): void {
    for (const entry of this.entries.values()) if (entry.playing) entry.mixer?.update(dt);
  }

  /** Animations of the models attached to the character's bones, for GLB export. */
  attachedClips(): THREE.AnimationClip[] {
    return [...this.entries.values()].flatMap((entry) => (entry.container.parent === this.mount ? [] : entry.clips.slice(0, 1)));
  }

  update(id: string, patch: { placement?: PropPlacement; size?: number; playing?: boolean; rotation?: number[]; offset?: number[]; grip?: number }): PropSummary {
    const entry = this.entries.get(id);
    if (!entry) throw new Error(`No imported model with id "${id}".`);
    if (patch.placement !== undefined) {
      if (!isPropPlacement(patch.placement)) throw new Error(`Unknown placement "${String(patch.placement)}".`);
      entry.placement = patch.placement;
    }
    if (patch.size !== undefined) {
      if (!Number.isFinite(patch.size)) throw new Error('Size must be a finite number of meters.');
      entry.size = clampSize(patch.size);
    }
    if (patch.rotation !== undefined) entry.rotation = turn(patch.rotation);
    if (patch.offset !== undefined) entry.offset = shift(patch.offset);
    if (patch.grip !== undefined) entry.hold = hold(patch.grip);
    if (patch.playing !== undefined) {
      if (!entry.animated) throw new Error(`"${entry.name}" has no animation.`);
      entry.playing = patch.playing;
    }
    this.place(entry);
    this.emit();
    return this.summary(entry);
  }

  remove(id: string): boolean {
    const entry = this.entries.get(id);
    if (!entry) return false;
    entry.mixer?.stopAllAction();
    entry.mixer?.uncacheRoot(entry.model.scene);
    entry.container.removeFromParent();
    entry.model.dispose();
    this.entries.delete(id);
    this.closeHands();
    for (const other of this.entries.values()) if (other.placement === 'ground') this.place(other);
    this.emit();
    return true;
  }

  clear(): void {
    for (const id of [...this.entries.keys()]) this.remove(id);
  }

  private summary(entry: PropEntry): PropSummary {
    return this.list().find((p) => p.id === entry.id)!;
  }

  private emit(): void {
    const snapshot = this.list();
    for (const listener of this.listeners) listener(snapshot);
  }

  private place(entry: PropEntry): void {
    entry.container.removeFromParent();
    entry.grip = null;
    entry.pivot.quaternion.identity();
    const info = placementInfo(entry.placement);
    const center = entry.pivot.userData.center as THREE.Vector3;
    const minY = entry.pivot.userData.minY as number;

    let parent: THREE.Object3D | null = null;
    if (info.socket) {
      const socket = resolveSocketParent(this.boneMap, info.socket);
      if (socket) {
        parent = socket.bone;
        entry.container.position.copy(socket.offset);
        entry.pivot.position.set(-center.x, -center.y, -center.z);
        const size = entry.pivot.userData.size as THREE.Vector3, lengths = size.toArray().sort((a, b) => b - a);
        const inHand = entry.placement === 'hand_r' || entry.placement === 'hand_l';
        if (inHand && (entry.hold !== undefined || lengths[0]! > 2.5 * lengths[1]!)) this.lay(entry, center, size);
      }
    }
    if (!parent) {
      parent = this.mount;
      const groundIndex = [...this.entries.values()].filter((e) => e.placement === 'ground').indexOf(entry);
      const slot = Math.max(0, groundIndex);
      const side = slot % 2 === 0 ? 1 : -1;
      entry.container.position.set(side * (0.75 + Math.floor(slot / 2) * 0.7), 0, 0);
      entry.pivot.position.set(-center.x, -minY, -center.z);
    }
    if (!parent) return;

    parent.add(entry.container);
    parent.updateWorldMatrix(true, false);
    const parentScale = new THREE.Vector3();
    parent.getWorldScale(parentScale);
    const inherited = Math.max(1e-6, Math.abs(parentScale.x));
    entry.container.scale.setScalar(entry.size / (entry.rawSize * inherited));
    // Applied after the anchor, so 0 keeps the plain placement.
    entry.container.rotation.set(...(entry.rotation.map(THREE.MathUtils.degToRad) as [number, number, number]));
    entry.container.position.add(new THREE.Vector3(...entry.offset).divideScalar(inherited));
    this.closeHands();
  }

  /** Lays the longest axis through the fist, tip forward. */
  private lay(entry: PropEntry, center: THREE.Vector3, size: THREE.Vector3): void {
    const lengths = size.toArray(), long = lengths.indexOf(Math.max(...lengths));
    // The wider of the other two, such as a blade, lies in the plane of the knuckles.
    const [wide, thin] = [0, 1, 2].filter((a) => a !== long).sort((a, b) => lengths[b]! - lengths[a]!) as [number, number];
    const axis = (i: number) => new THREE.Vector3().setComponent(i, 1), rows = [axis(0), axis(0), axis(0)];
    rows[long] = axis(2);
    rows[wide] = axis(1);
    rows[thin] = axis(0);
    const turned = new THREE.Matrix4().makeBasis(rows[0]!, rows[1]!, rows[2]!);
    if (turned.determinant() < 0) {
      rows[thin]!.negate();
      turned.makeBasis(rows[0]!, rows[1]!, rows[2]!);
    }
    entry.grip = entry.hold ?? 0.5;
    const held = center.clone().setComponent(long, center.getComponent(long) + (entry.grip - 0.5) * lengths[long]!);
    entry.pivot.quaternion.setFromRotationMatrix(turned);
    entry.pivot.position.copy(held).applyQuaternion(entry.pivot.quaternion).negate();
    const fist = this.rig?.fist(entry.placement === 'hand_r' ? 'right' : 'left');
    if (fist) {
      // This hand does not line up with its bone. Hold the object where the fingers close.
      const turn = entry.pivot.quaternion.clone();
      entry.pivot.quaternion.premultiply(fist.turn);
      entry.pivot.position.applyQuaternion(turn.invert()).applyQuaternion(entry.pivot.quaternion);
      entry.container.position.copy(fist.center);
    } else entry.container.position.set(entry.placement === 'hand_r' ? FIST.x : -FIST.x, FIST.y, FIST.z);
  }

  /** Whether this hand is closed around an object. */
  holds(side: 'left' | 'right'): boolean {
    return [...this.entries.values()].some((e) => e.placement === (side === 'right' ? 'hand_r' : 'hand_l') && e.grip !== null);
  }

  /** Curls the fingers of every hand that holds something and opens the others. */
  closeHands(): void {
    for (const [side, placement, bone] of [['R', 'hand_r', 'RightHand'], ['L', 'hand_l', 'LeftHand']] as const) {
      const closed = [...this.entries.values()].some((e) => e.placement === placement && e.grip !== null), sign = side === 'R' ? 1 : -1;
      this.boneMap[bone]?.traverse((node) => {
        const [, finger, joint] = new RegExp(`^${side}(Thumb|Index|Middle|Ring|Little)([012])$`).exec(node.name) ?? [];
        if (!finger) return;
        // Clips never move fingers, so the pose set here stays.
        const id = (side === 'R' ? 'right' : 'left') + finger + joint;
        if (this.rig?.joints.has(id)) return this.rig.turn(id, closed ? handJoints(side === 'R' ? 'right' : 'left', 'grip')[id] : undefined);
        const rest = this.open.get(node) ?? node.quaternion.clone();
        this.open.set(node, rest);
        node.quaternion.copy(rest);
        if (!closed) return;
        const [x, z] = (finger === 'Thumb' ? THUMB : FINGER)[Number(joint)]!;
        node.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(x, 0, z * sign)));
      });
    }
  }
}

/**
 * Gives every node of an imported model a private name and points its tracks
 * there. A model with its own "Hips" must never steal the character's motion.
 */
function isolateAnimations(scene: THREE.Object3D, animations: THREE.AnimationClip[], id: string): THREE.AnimationClip[] {
  const names = new Map<string, string>();
  let n = 0;
  scene.traverse((node) => {
    const own = `${id}_n${n++}`;
    // glTF tracks address nodes by name; the loader already made names unique.
    if (node.name && !names.has(node.name)) names.set(node.name, own);
    names.set(node.uuid, own);
    node.name = own;
  });
  return animations.flatMap((clip, index) => {
    const tracks = clip.tracks.flatMap((track) => {
      const { nodeName } = THREE.PropertyBinding.parseTrackName(track.name);
      const target = names.get(nodeName);
      if (!target) return [];
      const copy = track.clone();
      copy.name = target + track.name.slice(nodeName.length);
      return [copy];
    });
    return tracks.length && clip.duration > 0 ? [new THREE.AnimationClip(`${id}_clip${index}`, clip.duration, tracks)] : [];
  });
}

type Triple = [number, number, number];
function triple(value: number[] | undefined, name: string): Triple {
  if (value === undefined) return [0, 0, 0];
  if (!Array.isArray(value) || value.length !== 3 || !value.every(Number.isFinite)) throw new Error(`"${name}" must be three numbers.`);
  return [...value] as Triple;
}
const turn = (value: number[] | undefined) => triple(value, 'rotation').map((v) => v % 360) as Triple;
const shift = (value: number[] | undefined) => triple(value, 'offset').map((v) => Math.min(1, Math.max(-1, v))) as Triple;

function hold(value: number | undefined): number | undefined {
  if (value !== undefined && !(value >= 0 && value <= 1)) throw new Error('"grip" must be from 0 to 1.');
  return value;
}

function clampSize(size: number): number {
  return Math.min(MAX_PROP_SIZE, Math.max(MIN_PROP_SIZE, size));
}

/** One manager per studio tab. */
export const propManager = new PropManager();

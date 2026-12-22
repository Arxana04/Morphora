// Imported 3D props (Image → 3D results, agent imports, user GLBs).
// Props attach to humanoid_v1 sockets or stand beside the character. They are
// session-only: never written into the CharacterConfig, so saved characters
// stay reproducible from registry assets alone.
import * as THREE from 'three';
import { parseUntrustedGlb, type UntrustedModel } from '@character-studio/asset-loader';
import { resolveSocketParent, type HumanoidBoneName } from '@character-studio/rigging';
import { sanitizeDisplayText } from '@character-studio/shared-types';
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

interface PropEntry extends PropSummary {
  model: UntrustedModel;
  container: THREE.Group;
  pivot: THREE.Group;
  rawSize: number;
  mixer: THREE.AnimationMixer | null;
  clips: THREE.AnimationClip[];
}

const placementInfo = (placement: PropPlacement) =>
  PROP_PLACEMENTS.find((p) => p.id === placement) ?? PROP_PLACEMENTS[0]!;

export function isPropPlacement(value: unknown): value is PropPlacement {
  return PROP_PLACEMENTS.some((p) => p.id === value);
}

export class PropManager {
  private readonly entries = new Map<string, PropEntry>();
  private mount: THREE.Object3D | null = null;
  private boneMap: Partial<Record<HumanoidBoneName, THREE.Bone>> = {};
  private readonly listeners = new Set<(props: PropSummary[]) => void>();
  private counter = 0;

  subscribe(listener: (props: PropSummary[]) => void): () => void {
    this.listeners.add(listener);
    listener(this.list());
    return () => this.listeners.delete(listener);
  }

  /** Call whenever the viewport mounts a (new) character instance. */
  bind(mount: THREE.Object3D | null, boneMap: Partial<Record<HumanoidBoneName, THREE.Bone>> | null): void {
    this.mount = mount;
    this.boneMap = boneMap ?? {};
    for (const entry of this.entries.values()) this.place(entry);
  }

  list(): PropSummary[] {
    return [...this.entries.values()].map(({ id, name, placement, size, triangles, source, animated, playing }) => ({
      id,
      name,
      placement,
      size,
      triangles,
      source,
      animated,
      playing,
    }));
  }

  async add(
    buffer: ArrayBuffer,
    options: { name: string; placement?: PropPlacement; size?: number; source: PropSummary['source'] },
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

  update(id: string, patch: { placement?: PropPlacement; size?: number; playing?: boolean }): PropSummary {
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

function clampSize(size: number): number {
  return Math.min(MAX_PROP_SIZE, Math.max(MIN_PROP_SIZE, size));
}

/** One manager per studio tab. */
export const propManager = new PropManager();

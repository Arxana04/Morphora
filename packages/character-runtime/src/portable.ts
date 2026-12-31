import { clone } from 'three/addons/utils/SkeletonUtils.js';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { disposeObjectMaterialsAndGeometries } from '@character-studio/asset-loader';
import { upperFitDrivers, bindPoseCorrectives } from '@character-studio/character-assembler';
import { readCharacter, type CharacterSource } from './importer.js';

type Loaded = Awaited<ReturnType<typeof readCharacter>>;
function release(root: T.Object3D) {
  root.removeFromParent();
  const skeletons = new Set<T.Skeleton>(),
    images = new Set<ImageBitmap>();
  root.traverse((o) => {
    if (o instanceof T.SkinnedMesh) skeletons.add(o.skeleton);
    if (o instanceof T.Mesh)
      for (const m of [o.material].flat())
        for (const t of Object.values(m)) if (t instanceof T.Texture && t.image?.close) images.add(t.image);
  });
  for (const s of skeletons) s.dispose();
  for (const image of images) image.close();
  disposeObjectMaterialsAndGeometries(root, { disposeGeometries: true, disposeTextures: true });
}

export function validateClips(root: T.Object3D, clips: T.AnimationClip[]) {
  const names = new Set<string>(),
    rootMotion: string[] = [];
  for (const clip of clips) {
    if (
      !clip.tracks.length ||
      !clip.name ||
      names.has(clip.name) ||
      !Number.isFinite(clip.duration) ||
      clip.duration <= 0
    )
      throw Error('Invalid or duplicate clip ' + clip.name);
    names.add(clip.name);
    const tracks = new Set<string>();
    for (const track of clip.tracks) {
      const path = T.PropertyBinding.parseTrackName(track.name);
      const target = T.PropertyBinding.findNode(root, path.nodeName);
      if (
        !(target instanceof T.Object3D) ||
        tracks.has(track.name) ||
        !(path.propertyName in target) ||
        !track.validate()
      )
        throw Error('Invalid animation binding ' + track.name);
      tracks.add(track.name);
      const step = track.getValueSize();
      const width =
        path.propertyName === 'morphTargetInfluences'
          ? (target as T.Mesh).morphTargetInfluences?.length
          : path.propertyName === 'quaternion'
            ? 4
            : ['position', 'scale'].includes(path.propertyName)
              ? 3
              : undefined;
      if (step !== width || path.objectName || path.propertyIndex !== undefined)
        throw Error('Unsupported animation target ' + track.name);
      if (path.propertyName === 'position' && !(target.parent instanceof T.Bone)) rootMotion.push(clip.name);
      for (let i = 0; i < track.times.length; i++) {
        const time = track.times[i]!;
        if (!Number.isFinite(time) || time < 0 || time > clip.duration || (i && time <= track.times[i - 1]!))
          throw Error('Invalid animation timing');
        const j = i * step;
        if (
          path.propertyName === 'quaternion' &&
          Math.abs(new T.Quaternion().fromArray(track.values, j).length() - 1) > 0.0001
        )
          throw Error('Non-unit animation quaternion');
        for (let k = j; k < j + step; k++) {
          const v = track.values[k]!;
          if (!Number.isFinite(v) || (path.propertyName === 'scale' && (v <= 0 || v > 100)))
            throw Error('Invalid animation value');
        }
      }
    }
  }
  return rootMotion;
}

function reconstruct(object3D: T.Group, animations: T.AnimationClip[], data: Loaded, shared = false) {
  const { metadata, report } = data;
  const meshes: T.Mesh[] = [],
    materials = new Set<T.Material>(),
    boneMap = new Map<string, T.Bone>();
  const attachments = new Map<string, T.Object3D>(),
    morphTargets = new Map<string, T.Mesh[]>();
  const poses = new Map<T.Bone, T.Matrix4>(),
    defaults = new Map<T.Mesh, number[]>();
  const sockets = new Map<string, T.Object3D>();
  object3D.traverse((o) => {
    if (o instanceof T.Bone) {
      if (!o.name || boneMap.has(o.name)) throw Error('Ambiguous bone ' + o.name);
      boneMap.set(o.name, o);
      poses.set(o, o.matrix.clone());
    }
    if (typeof o.userData.morphoraSlot === 'string') attachments.set(o.userData.morphoraSlot, o);
    if (o.name.startsWith('Attachment_')) sockets.set(o.name, o);
    if (!(o instanceof T.Mesh)) return;
    meshes.push(o);
    for (const mat of [o.material].flat()) materials.add(mat);
    for (const name of Object.keys(o.morphTargetDictionary ?? {})) {
      if (!morphTargets.has(name)) morphTargets.set(name, []);
      morphTargets.get(name)!.push(o);
    }
    if (o.morphTargetInfluences) defaults.set(o, [...o.morphTargetInfluences]);
    if (
      o instanceof T.SkinnedMesh &&
      o.skeleton.boneInverses.some((m) => !Number.isFinite(m.determinant()) || !m.determinant())
    )
      throw Error('Singular inverse bind matrix');
  });
  const skin = meshes.find((m): m is T.SkinnedMesh => m instanceof T.SkinnedMesh);
  if (!skin || !boneMap.size) throw Error('Unsupported rig. Expected a skinned skeleton.');
  const skeleton = skin.skeleton;
  for (const [alias, name] of Object.entries(metadata?.rig.bones ?? {})) {
    const bone = boneMap.get(name);
    if (!bone) throw Error('Missing joint ' + name);
    boneMap.set(alias, bone);
  }
  if (metadata) {
    if (
      !attachments.has('body') ||
      metadata.animations.join('\n') !== animations.map((a) => a.name).join('\n')
    )
      throw Error('Missing body or animation mismatch');
    if (
      metadata.rendering.faceMask &&
      !meshes.some((m) => m.geometry.hasAttribute(metadata.rendering.faceMask!.toLowerCase()))
    )
      throw Error('Missing face mask');
    for (const a of metadata.assets) {
      if (a.slot !== 'motion' && !attachments.has(a.slot)) throw Error('Missing component ' + a.slot);
      if (a.fit && (a.fit.body !== metadata.body.revision || a.fit.rig !== metadata.rig.id))
        throw Error('Incompatible garment ' + a.slot);
      if (a.slot.endsWith('Clothing') && !a.fit) report.warnings.push('No fitting data for ' + a.slot);
    }
    if (
      metadata.sculpt &&
      !meshes.some(
        (m) =>
          m instanceof T.SkinnedMesh &&
          m.userData.component === 'body' &&
          m.geometry.getAttribute('position').count === metadata.sculpt!.vertexCount,
      )
    )
      throw Error('Sculpt topology mismatch');
  }
  for (const mesh of meshes) {
    const slot = mesh.userData.component;
    if (typeof slot === 'string') attachments.set(slot, mesh);
  }
  if (metadata) bindPoseCorrectives(object3D);
  if (metadata?.required.includes('animation') && !animations.length)
    throw Error('Missing required animation');
  if (metadata?.required.includes('morphs') && !morphTargets.size) throw Error('Missing required morphs');
  const rootMotion = validateClips(object3D, animations);
  const mixer = new T.AnimationMixer(object3D);
  const corrective = metadata ? upperFitDrivers(object3D) : undefined;
  let current: T.AnimationAction | undefined,
    paused = false,
    disposed = false;
  function live() {
    if (disposed) throw Error('Character disposed');
  }
  function action(name: string) {
    live();
    const clip = animations.find((c) => c.name === name);
    if (!clip) throw Error('No such animation: ' + name);
    return mixer.clipAction(clip);
  }
  function stop() {
    live();
    mixer.stopAllAction();
    current = undefined;
    paused = false;
  }
  function resetPose() {
    stop();
    for (const [bone, rest] of poses) rest.decompose(bone.position, bone.quaternion, bone.scale);
    for (const [mesh, values] of defaults)
      for (let i = 0; i < values.length; i++) mesh.morphTargetInfluences![i] = values[i]!;
    object3D.updateMatrixWorld(true);
  }
  return {
    object3D,
    skeleton,
    boneMap,
    meshes,
    materials: [...materials],
    animations,
    mixer,
    morphTargets,
    attachments,
    metadata,
    capabilities: {
      skinning: true,
      animation: animations.length > 0,
      morphs: morphTargets.size > 0,
      rendering: metadata?.rendering?.profile === 'morphora-anime-v2' ? 'morphora-anime-v2' : 'glTF-PBR',
      rootMotion,
    },
    validationReport: report,
    play(name: string) {
      const next = action(name);
      stop();
      current = next.reset().play();
    },
    pause() {
      live();
      paused = true;
    },
    resume() {
      live();
      paused = false;
    },
    stop,
    resetPose,
    crossFade(name: string, seconds = 0.25) {
      if (!Number.isFinite(seconds) || seconds < 0) throw Error('Invalid blend time');
      const next = action(name);
      if (current === next) return;
      if (current && seconds) current.fadeOut(seconds);
      else current?.stop();
      current = next.reset().play();
      if (seconds) current.fadeIn(seconds);
      paused = false;
    },
    setAnimationSpeed(speed: number) {
      live();
      if (!Number.isFinite(speed)) throw Error('Invalid speed');
      mixer.timeScale = speed;
    },
    getBone: (name: string) => boneMap.get(name),
    getSocket: (name: string) => sockets.get(name),
    getMorph(name: string) {
      const m = morphTargets.get(name)?.[0];
      return m?.morphTargetInfluences?.[m.morphTargetDictionary![name]!];
    },
    setMorph(name: string, value: number) {
      live();
      const targets = morphTargets.get(name);
      if (!targets || !Number.isFinite(value) || value < 0 || value > 1) throw Error('Invalid morph ' + name);
      for (const m of targets) {
        const i = m.morphTargetDictionary![name]!;
        m.morphTargetInfluences![i] = value;
        defaults.get(m)![i] = value;
      }
    },
    update(dt: number) {
      live();
      if (!Number.isFinite(dt) || dt < 0) throw Error('Invalid delta');
      if (!paused) mixer.update(dt);
      corrective?.();
      object3D.updateMatrixWorld(true);
    },
    dispose() {
      if (disposed) return;
      stop();
      mixer.uncacheRoot(object3D);
      if (shared) {
        object3D.removeFromParent();
        for (const mesh of meshes) if (mesh instanceof T.SkinnedMesh) mesh.skeleton.dispose();
        for (const material of materials) material.dispose();
      } else release(object3D);
      disposed = true;
    },
  };
}
export type PortableCharacter = ReturnType<typeof reconstruct>;
async function parse(source: CharacterSource) {
  const data = await readCharacter(source);
  const manager = new T.LoadingManager().setURLModifier((url) => {
    if (!url.startsWith('blob:')) throw Error('External resources prohibited');
    return url;
  });
  let missing = false;
  manager.onError = () => {
    missing = true;
  };
  const loader = new GLTFLoader(manager);
  if (typeof document === 'undefined' && typeof createImageBitmap === 'undefined')
    loader.register((await import('./png.js')).headlessTextures);
  const gltf = await loader.parseAsync(data.buffer, '');
  try {
    if (missing) throw Error('Texture decoding failed');
    const actor = reconstruct(gltf.scene, gltf.animations, data);
    return { actor, data };
  } catch (error) {
    release(gltf.scene);
    throw error;
  }
}
export const Morphora = {
  async load(source: CharacterSource): Promise<PortableCharacter> {
    return (await parse(source)).actor;
  },
};

/** Keep the template unposed. Caller must release all clones before the template. */
export async function loadTemplate(source: CharacterSource) {
  const { actor, data } = await parse(source);
  const bytes = data.buffer.byteLength;
  for (const clip of actor.animations) {
    if (
      clip.tracks.some((track) => track.name.endsWith('.scale') && track.values.some((value) => value !== 1))
    ) {
      actor.dispose();
      throw Error('Animated scale unsupported in ' + clip.name);
    }
  }
  data.buffer = new ArrayBuffer(0);
  return {
    bytes,
    dispose: actor.dispose,
    create() {
      const root = clone(actor.object3D) as T.Group;
      const materials = new Map<T.Material, T.Material>();
      function copy(material: T.Material) {
        if (!materials.has(material)) materials.set(material, material.clone());
        return materials.get(material)!;
      }
      root.traverse((node) => {
        if (node instanceof T.Mesh)
          node.material = Array.isArray(node.material) ? node.material.map(copy) : copy(node.material);
      });
      return reconstruct(root, actor.animations, { ...data, report: { ...data.report, warnings: [] } }, true);
    },
  };
}

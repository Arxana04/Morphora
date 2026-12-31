import { compactFaceTargets } from './sparseFace.js';
import { freezeFit, preparePortrait } from './vrmPortrait.js';
import { prepareToonColors } from './vrmColors.js';
import { avatarRestPose, studioVrm } from './vrm.js';
export { writeVrma, type MotionKey, type MotionBone } from './vrma.js';
export { updateMovingHair } from './sprintHair.js';
import { bakeSprintHair } from './sprintHair.js';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import {
  blinkWeight,
  elbowWeights,
  bindPoseCorrectives, applyPoseCorrectives, upperFitDrivers,
  restHairGeometry, neutralPosition, faceShapes,
  type CharacterInstance,
} from '@character-studio/character-assembler';
import {
  descriptorSchema,
  animeRamps,
  STUDIO_LIGHTING_PROFILE_V1,
  STUDIO_OUTLINE_DEFAULTS_V1,
  STUDIO_FIDELITY_EXPORT_NOTES,
  CANONICAL_HAIR_ATTRIBUTES,
  sha256,
  type Dependency,
  type ExportMode,
  type SculptData,
  type PortableManifest,
} from '@character-studio/shared-types';
import { bakeRealistic } from './realistic.js';
import { readCharacterJson } from '@character-studio/character-document';
import {
  CharacterConfig,
  CharacterConfigSchema,
  SECURITY_LIMITS,
  safeFilename,
} from '@character-studio/shared-types';

export { bakeRealistic, projectTiles, REALISTIC_EXPORT_NOTES } from './realistic.js';

export interface GlbExportResult {
  buffer: ArrayBuffer;
  byteLength: number;
  filename: string;
  manifest: PortableManifest;
  /** Parts of the on-screen look that the file cannot contain. */
  notes: string[];
}

export interface GlbValidationReport {
  valid: boolean;
  meshCount: number;
  skinnedMeshCount: number;
  boneCount: number;
  morphTargetNames: string[];
  morphInfluences: Record<string, number>;
  animationCount: number;
  boundingBoxSize: [number, number, number];
  errors: string[];
}

export function exportCharacterConfigJson(config: CharacterConfig): string {
  const parsed = CharacterConfigSchema.parse(config);
  return JSON.stringify(parsed, null, 2);
}

export function importCharacterConfigJson(jsonText: string): CharacterConfig {
  return readCharacterJson(jsonText).config;
}

export interface SnapshotOptions {
  sculpt?: SculptData;
  reviewMotion?: THREE.AnimationClip;
  /** Animations of imported models attached to the character. */
  attachments?: THREE.AnimationClip[];
  idleClips?: THREE.AnimationClip[];
  motion?: { clips: THREE.AnimationClip[]; asset: Dependency };
  /** Library clips adapted to a body they were not made for. */
  adapted?: THREE.AnimationClip[];
  mode?: 'review' | 'production';
  /** Export fidelity mode. Defaults to 'studio-fidelity' so anime identity, ramps, outlines and lighting metadata are preserved. */
  exportMode?: ExportMode;
  /** Bake portable inverted-hull studio ink outline meshes directly into the exported GLB. */
  studioEffect?: boolean;
  /** Host-side lookup in its verified StyleGuard publication catalog. Never read from a package. */
  approved?: (asset: Readonly<Dependency>) => boolean;
}

function createStudioInkHullGeometry(source: THREE.BufferGeometry, thicknessM: number): THREE.BufferGeometry | null {
  const pos = source.getAttribute('position');
  const norm = source.getAttribute('normal');
  if (!pos || !norm || pos.count === 0) return null;
  const geo = source.clone();
  const outPos = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < outPos.count; i++) {
    outPos.setXYZ(
      i,
      pos.getX(i) + norm.getX(i) * thicknessM,
      pos.getY(i) + norm.getY(i) * thicknessM,
      pos.getZ(i) + norm.getZ(i) * thicknessM,
    );
  }
  outPos.needsUpdate = true;
  // Reverse triangle winding so standard glTF front-face culling renders a portable backface outline.
  const idx = geo.getIndex();
  if (idx) {
    const arr = Array.from(idx.array);
    for (let i = 0; i + 2 < arr.length; i += 3) {
      const tmp = arr[i + 1]!;
      arr[i + 1] = arr[i + 2]!;
      arr[i + 2] = tmp;
    }
    geo.setIndex(arr);
  } else {
    for (let i = 0; i + 2 < outPos.count; i += 3) {
      for (const attr of Object.values(geo.attributes)) {
        if (!(attr instanceof THREE.BufferAttribute)) continue;
        for (let k = 0; k < attr.itemSize; k++) {
          const a = attr.getComponent(i + 1, k);
          attr.setComponent(i + 1, k, attr.getComponent(i + 2, k));
          attr.setComponent(i + 2, k, a);
        }
        attr.needsUpdate = true;
      }
    }
  }
  return geo;
}

function studioInkProfile(name: string): { color: string; thicknessM: number } {
  if (/hair/i.test(name)) return { color: '#1b102b', thicknessM: 0.0014 };
  if (/skin|body|face/i.test(name)) return { color: '#572f3c', thicknessM: 0.0012 };
  if (/eye/i.test(name)) return { color: '#23192f', thicknessM: 0.0007 };
  if (/metal|button|zip|wrench/i.test(name)) return { color: '#242033', thicknessM: 0.0009 };
  return { color: '#353047', thicknessM: 0.0013 };
}

// Evaluate the same pose drivers as Studio on the disposable export copy.
// Garments already have a combined cloth/fit track and must not get a second one.
function bakePoseCorrectives(root: THREE.Object3D, clip: THREE.AnimationClip) {
  const rows = new Map<THREE.SkinnedMesh, number[]>();
  root.traverseVisible(mesh => {
    if (!(mesh instanceof THREE.SkinnedMesh) || !mesh.morphTargetInfluences) return;
    if (!Object.keys(mesh.morphTargetDictionary ?? {}).some(name =>
      /^(elbow|bend|raise|hipBreak|armhole|sleeveFold|blink)(Left|Right)/.test(name))) return;
    if (clip.tracks.some(t => t.name === mesh.name + '.morphTargetInfluences')) return;
    rows.set(mesh, []);
  });
  if (!rows.size) return;
  bindPoseCorrectives(root);
  const fit = upperFitDrivers(root);
  const mixer = new THREE.AnimationMixer(root);
  const action = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1).play();
  action.clampWhenFinished = true;
  const times = clip.tracks.find(t => t.name === 'Hips.position')!.times;
  const rest = new Map([...rows.keys()].map(mesh => [mesh, mesh.morphTargetInfluences!.slice()]));
  try {
    for (const time of times) {
      mixer.setTime(time);
      fit();
      for (const [mesh, values] of rows) {
        applyPoseCorrectives(mesh);
        const row = mesh.morphTargetInfluences!.slice();
        if (clip.userData.idle) {
          const lids = ['blinkLeft','blinkRight'];
          const blink = Math.max(...[.19,.64,.91].map(offset =>
            blinkWeight((time - offset * clip.duration) / .2)));
          for (const key of lids) {
            const index = mesh.morphTargetDictionary?.[key];
            if (index !== undefined) row[index] = blink;
          }
        }
        values.push(...row);
      }
    }
  } finally {
    mixer.stopAllAction();
    mixer.uncacheRoot(root);
    for (const [mesh, weights] of rest) mesh.morphTargetInfluences = weights;
  }
  for (const [mesh, values] of rows)
    clip.tracks.push(new THREE.NumberKeyframeTrack(mesh.uuid + '.morphTargetInfluences', times, values));
}

function snapshot(instance: CharacterInstance, options: SnapshotOptions) {
  const assets = instance.dependencies();
  if (options.motion) assets.push(options.motion.asset);
  const mode = options.mode ?? 'review';
  if (mode === 'production') {
    if (options.reviewMotion || options.idleClips?.length || options.adapted?.length || options.attachments?.length) throw Error('Custom animation requires review mode');
    if (
      options.sculpt ||
      assets.some((a) => a.approval === 'review' || options.approved?.(Object.freeze({ ...a })) !== true)
    )
      throw Error('Production requires verified StyleGuard approval of every exact revision.');
    for (const asset of assets) asset.approval = 'approved';
  }
  const body = assets.find((a) => a.slot === 'body')!;
  const config = instance.config;
  if (body.id !== config.body.assetId || body.version !== config.body.assetVersion)
    throw Error('Body revision mismatch');
  if (options.motion && options.motion.asset.topology !== body.topology)
    throw Error('Incompatible motion source');
  if (options.sculpt) {
    const skin = [...(instance.bodyReference?.sources ?? [])].find(
      ([mesh]) => mesh.geometry.getAttribute('position').count === options.sculpt!.vertexCount,
    );
    if (!skin) throw Error('Missing original sculpt topology');
    const [mesh, original] = skin;
    const current = mesh.geometry;
    const index = original.index;
    if (
      index?.count !== current.index?.count ||
      index?.array.some((v, k) => current.index!.array[k] !== v) ||
      original.getAttribute('position').count !== options.sculpt.vertexCount
    ) {
      throw Error('Sculpt topology changed. Remap edits before exporting.');
    }
  }
  const root = clone(instance.object3D);
  const source: THREE.Object3D[] = [];
  instance.object3D.traverse((obj) => source.push(obj));
  const excluded: THREE.Object3D[] = [];
  const materials = new Map<THREE.Material, THREE.Material>();
  const textures = new Set<THREE.Texture>();
  const geometries = new Set<THREE.BufferGeometry>();
  const controls = new Set<string>();
  const facial = new Set<string>();
  const sockets: Record<string, string> = {};
  let portrait = 'atlas-v2',
    mask = false,
    vertexCount = 0,
    i = 0;
  function copyMaterial(original: THREE.Material) {
    const found = materials.get(original);
    if (found) return found;
    const copy = original.clone();
    if ('wireframe' in copy) copy.wireframe = false;
    for (const v of Object.values(copy)) if (v instanceof THREE.Texture) textures.add(v);
    materials.set(original, copy);
    return copy;
  }
  root.traverse((node) => {
    const original = source[i++]!;
    instance.bodyReference?.locals.get(original)?.decompose(node.position, node.quaternion, node.scale);
    // Editor-private state (Mesh Sculpt keeps source and editable geometry under
    // "__" keys) must not reach the file's JSON extras.
    for (const key of Object.keys(node.userData)) if (key.startsWith('__')) delete node.userData[key];
    if (
      node instanceof THREE.Camera ||
      node instanceof THREE.Light ||
      node instanceof THREE.Line ||
      node instanceof THREE.Points ||
      node.userData.editorOnly ||
      node.type.endsWith('Helper')
    )
      excluded.push(node);
  });
  for (const node of excluded) node.removeFromParent();
  const animations = [
    ...(options.idleClips ?? []),
    ...(options.reviewMotion ? [options.reviewMotion] : []),
    ...instance.animations,
    ...(options.motion?.clips ?? []),
    ...(options.adapted ?? []),
    ...(options.attachments ?? []),
  ].map((clip) => clip.clone());
  const tracks: THREE.KeyframeTrack[] = [];
  const times = Array.from({ length: 41 }, (_, n) => n / 200);
  root.traverseVisible((node) => {
    if (node.name.startsWith('Attachment_')) sockets[node.name] = node.parent!.name;
    if (!(node instanceof THREE.Mesh)) return;
    const rest = restHairGeometry(node.geometry);
    const originalPosition = neutralPosition(node.geometry.getAttribute('position'));
    node.geometry = (rest ?? node.geometry).clone();
    if (originalPosition) node.geometry.setAttribute('position', originalPosition.clone());
    // Viewport-only strand frame of the realistic look.
    for (const name of ['rlStrand', 'rlTissue']) node.geometry.deleteAttribute(name);
    geometries.add(node.geometry);
    node.material = Array.isArray(node.material)
      ? node.material.map(copyMaterial)
      : copyMaterial(node.material);
    if (typeof node.userData.portraitRevision === 'string') portrait = node.userData.portraitRevision;
    mask ||= !!node.geometry.getAttribute('_facezone');
    if (node.userData.blinkAtlas) facial.add('atlas-blink');
    const dict = node.morphTargetDictionary,
      weights = node.morphTargetInfluences;
    if (!dict || !weights) return;
    for (const [key, index] of Object.entries(dict)) {
      if (/^AniGuardFrame/.test(key)) {
        weights[index] = 0;
        continue;
      }
      if (originalPosition && faceShapes.some(shape => shape === key)) weights[index] = 0;
      controls.add(key);
      if (/^(blink|raise|bend|sleeveFold|armhole|hipBreak|turn|swing)(Left|Right)$/.test(key))
        weights[index] = 0;
    }
    // GLB players do not run the Studio pose driver. Sample its two
    // channels per arm on the original rotation keys, including the seam.
    if (dict.elbowLeft90 !== undefined && dict.elbowRight90 !== undefined) {
      for (const key of ['elbowLeft90','elbowLeft120','elbowRight90','elbowRight120'])
        weights[dict[key]!] = 0;
      for (const clip of animations) {
        if (clip.userData.sprint || clip.userData.idle) continue;
        const arms = ['Left','Right'].map(side => ({
          side, track: clip.tracks.find(t => t.name === side + 'LowerArm.quaternion'),
        }));
        const keys = Array.from(new Set(arms.flatMap(({track}) => track ? Array.from(track.times) : []))).sort((a,b)=>a-b);
        if (!keys.length || clip.tracks.some(t=>t.name === node.name+'.morphTargetInfluences')) continue;
        const values = keys.flatMap(time => {
          const row = weights.slice();
          for (const {side,track} of arms) {
            if (!track) continue;
            let end = track.times.findIndex(t=>t>=time);
            if (end<0) end=track.times.length-1;
            const start=Math.max(0,end-1);
            const q=new THREE.Quaternion().fromArray(track.values,4*start);
            if (end!==start) q.slerp(new THREE.Quaternion().fromArray(track.values,4*end),
              THREE.MathUtils.clamp((time-track.times[start]!)/(track.times[end]!-track.times[start]!),0,1));
            const angle=2*Math.acos(Math.min(1,Math.abs(q.w)));
            [row[dict['elbow'+side+'90']!],row[dict['elbow'+side+'120']!]]=elbowWeights(angle);
          }
          return row;
        });
        clip.tracks.push(new THREE.NumberKeyframeTrack(node.uuid+'.morphTargetInfluences',keys,values));
      }
    }
    const lids = [dict.blinkLeft, dict.blinkRight].filter((x): x is number => x !== undefined);
    if (!lids.length) return;
    facial.add('native-blink');
    const values = times.flatMap((t) =>
      weights.map((v, k) => (lids.includes(k) ? blinkWeight(t / 0.2) : v)),
    );
    tracks.push(new THREE.NumberKeyframeTrack(node.uuid + '.morphTargetInfluences', times, values));
  });
  for(const animation of animations){
    const sprint=animation.userData.sprint as {speed:number;loop:boolean}|undefined;
    if (animation.userData.idle) {
      bakePoseCorrectives(root, animation);
      bakeSprintHair(root, animation, 0, true, animations);
    } else if (sprint) {
      bakePoseCorrectives(root, animation);
      bakeSprintHair(root, animation, sprint.speed, sprint.loop);
    }
  }
  if (tracks.length && !animations.some((c) => c.name === 'Blink'))
    animations.push(new THREE.AnimationClip('Blink', 0.2, tracks));
  root.traverse((node) => {
    if (node.userData.morphoraSlot === 'body')
      node.traverseVisible((child) => {
        if (child instanceof THREE.SkinnedMesh)
          vertexCount = Math.max(vertexCount, child.geometry.getAttribute('position').count);
      });
  });
  if (options.sculpt && options.sculpt.vertexCount !== vertexCount)
    throw Error('Sculpt topology differs. Explicit remapping required.');
  for (const clip of animations)
    for (const track of clip.tracks) {
      const target = THREE.PropertyBinding.parseTrackName(track.name).nodeName;
      if (!THREE.PropertyBinding.findNode(root, target))
        throw Error('Unbound animation target ' + track.name);
    }
  const realistic = config.appearance.look === 'realistic';
  const surfaces: THREE.Mesh[] = [];
  if (realistic)
    root.traverseVisible((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      // Imported props keep their own materials.
      for (let up: THREE.Object3D | null = node; up; up = up.parent) if (/^Prop_/.test(up.name)) return;
      surfaces.push(node);
    });
  const baked = realistic
    ? bakeRealistic(surfaces, { alex: !!root.getObjectByName('AlexBody'), keepTopology: !!options.sculpt })
    : null;
  const used = new Set<THREE.Material>();
  if (baked) {
    textures.clear();
    root.traverseVisible((node) => {
      if (node instanceof THREE.Mesh) for (const m of [node.material].flat() as THREE.Material[]) used.add(m);
    });
    for (const m of used) for (const v of Object.values(m)) if (v instanceof THREE.Texture) textures.add(v);
  }
  const exportMode: ExportMode = options.exportMode ?? 'studio-fidelity';
  const useStudioFidelity = exportMode !== 'standard-glb' && !baked;
  const descriptor = descriptorSchema.parse({
    version: '1.0.0',
    runtime: '>=1.0.0 <2.0.0',
    id: config.characterId,
    name: config.name,
    mode,
    assetVersion: body.version,
    coordinates: 'm/+Y-up/+Z-forward/+X-left/floor/A',
    body: {
      id: body.id,
      revision: body.sha256,
      topology: body.topology,
      preset: config.body.preset,
      height: config.body.height,
      proportions: config.body.proportions,
      morphs: config.body.morphs,
    },
    rig: {
      id: body.rig,
      version: '1.0.0',
      bones: Object.fromEntries(Object.entries(instance.boneMap).map(([key, b]) => [key, b.name])),
      sockets,
    },
    geometry: 'sculpt-evaluated/morphs-live',
    sculpt: options.sculpt,
    assets,
    materials: Array.from(baked ? used : materials.values(), (m, k) => m.name || 'material-' + k),
    textures: Array.from(textures, (t, k) => t.name || 'texture-' + k),
    rendering: baked ? {
      profile: 'morphora-realistic-1',
      fallback: 'glTF-PBR',
      faceMask: mask ? '_FACEZONE' : null,
      parameters: { portrait, notExported: JSON.stringify(baked.notes) },
    } : useStudioFidelity ? {
      profile: 'morphora-anime-v2',
      fallback: 'glTF-PBR',
      faceMask: mask ? '_FACEZONE' : null,
      parameters: {
        exportMode,
        ramps: JSON.stringify(animeRamps),
        lighting: JSON.stringify(STUDIO_LIGHTING_PROFILE_V1),
        outlines: JSON.stringify(STUDIO_OUTLINE_DEFAULTS_V1),
        hairAttributes: JSON.stringify(CANONICAL_HAIR_ATTRIBUTES),
        light: 'directional-v2',
        outline: 'backface-v2',
        shadow: 'cel-v2',
        studioInkBaked: options.studioEffect ? 'true' : 'false',
        portrait,
      },
    } : {
      profile: 'glTF-PBR',
      fallback: 'glTF-PBR',
      faceMask: mask ? '_FACEZONE' : null,
      parameters: { exportMode, studioInkBaked: 'false', portrait },
    },
    animations: animations.map((c) => c.name),
    facial: [...facial],
    physics: { hair: 'hair-animation-v1', cloth: config.physics.profile },
    required: ['skinning'],
    optional: [baked ? 'realistic-1' : useStudioFidelity ? 'anime-v2' : 'gltf-pbr', ...(controls.size ? ['morphs'] : [])],
    exporter: 'character-exporter@1.0.0',
  });
  root.userData.morphora = descriptor;
  // glTF evaluates skins in joint space. Keep the fitted transform on the
  // skeleton only. Each skin must be a scene root for portable playback.
  const scene = new THREE.Scene();
  if(options.idleClips?.length) scene.userData.motions=options.idleClips.map(c=>c.userData.idle);
  if(options.reviewMotion?.userData.sprint) scene.userData.motion=options.reviewMotion.userData.sprint;
  scene.add(root);
  const skins: THREE.SkinnedMesh[] = [];
  root.traverseVisible((node) => {
    if (node instanceof THREE.SkinnedMesh) skins.push(node);
  });
  for (const mesh of skins) {
    let owner: THREE.Object3D | null = mesh;
    while (owner && !owner.userData.morphoraSlot) owner = owner.parent;
    mesh.userData.component = owner?.userData.morphoraSlot;
    const joints = mesh.geometry.getAttribute('skinIndex'),
      weights = mesh.geometry.getAttribute('skinWeight');
    for (let v = 0; v < joints.count; v++)
      for (let k = 0; k < 4; k++) {
        if (weights.getComponent(v, k) === 0) joints.setComponent(v, k, 0);
      }
    scene.add(mesh);
    mesh.position.set(0, 0, 0);
    mesh.quaternion.identity();
    mesh.scale.setScalar(1);
  }
  if (options.studioEffect && !baked) {
    const targets: THREE.Mesh[] = [];
    scene.traverseVisible((node) => {
      if (node instanceof THREE.Mesh && !node.userData.morphoraStudioInk && !/_StudioInk$/i.test(node.name)) {
        targets.push(node);
      }
    });
    for (const src of targets) {
      const matName = Array.isArray(src.material) ? (src.material[0]?.name ?? src.name) : (src.material.name || src.name);
      const { color, thicknessM } = studioInkProfile(matName || src.name);
      const inkGeo = createStudioInkHullGeometry(src.geometry, thicknessM);
      if (!inkGeo) continue;
      geometries.add(inkGeo);
      const inkMat = new THREE.MeshBasicMaterial({
        name: `${matName || src.name}_StudioInkMat`,
        color: new THREE.Color(color),
        side: THREE.FrontSide,
      });
      materials.set(inkMat, inkMat);
      const hull = src instanceof THREE.SkinnedMesh
        ? new THREE.SkinnedMesh(inkGeo, inkMat)
        : new THREE.Mesh(inkGeo, inkMat);
      hull.name = `${src.name || 'Mesh'}_StudioInk`;
      hull.userData.morphoraStudioInk = true;
      hull.userData.component = src.userData.component;
      if (src instanceof THREE.SkinnedMesh && hull instanceof THREE.SkinnedMesh) {
        hull.bind(src.skeleton, src.bindMatrix.clone());
      } else {
        hull.position.copy(src.position);
        hull.quaternion.copy(src.quaternion);
        hull.scale.copy(src.scale);
      }
      (src.parent ?? scene).add(hull);
    }
  }
  scene.updateMatrixWorld(true);
  return {
    root: scene,
    descriptor,
    animations,
    notes: baked?.notes ?? (useStudioFidelity ? [...STUDIO_FIDELITY_EXPORT_NOTES] : []),
    dispose() {
      baked?.dispose();
      for (const g of geometries) g.dispose();
      for (const m of materials.values()) m.dispose();
    },
  };
}

export async function exportCharacterGlb(
  instance: CharacterInstance,
  options: SnapshotOptions = {},
): Promise<GlbExportResult> {
  const copy = snapshot(instance, options);
  try {
    const raw = await new GLTFExporter().parseAsync(copy.root, {
      binary: true,
      onlyVisible: true,
      animations: copy.animations,
      trs: true,
    });
    if (!(raw instanceof ArrayBuffer)) throw Error('Expected GLB');
    const buffer = raw.byteLength > SECURITY_LIMITS.maxGlbBytes ? compactFaceTargets(raw) : raw;
    if (new DataView(buffer).getUint32(12, true) > SECURITY_LIMITS.maxJsonBytes)
      throw Error('Snapshot metadata too large. Export evaluated geometry without editable deltas.');
    if (buffer.byteLength > SECURITY_LIMITS.maxGlbBytes) throw Error('Export exceeds GLB limit');
    return {
      buffer,
      byteLength: buffer.byteLength,
      filename: safeFilename(copy.descriptor.name) + '.glb',
      manifest: { character: copy.descriptor, files: { 'character.glb': await sha256(buffer) } },
      notes: copy.notes,
    };
  } finally {
    copy.dispose();
  }
}

export async function validateExportedGlb(buffer: ArrayBuffer): Promise<GlbValidationReport> {
  const errors: string[] = [];
  if (buffer.byteLength < 12) {
    return {
      valid: false,
      meshCount: 0,
      skinnedMeshCount: 0,
      boneCount: 0,
      morphTargetNames: [],
      morphInfluences: {},
      animationCount: 0,
      boundingBoxSize: [0, 0, 0],
      errors: ['GLB buffer is smaller than 12 bytes.'],
    };
  }

  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== 0x46546c67) {
    return {
      valid: false,
      meshCount: 0,
      skinnedMeshCount: 0,
      boneCount: 0,
      morphTargetNames: [],
      morphInfluences: {},
      animationCount: 0,
      boundingBoxSize: [0, 0, 0],
      errors: ['Invalid GLB magic header.'],
    };
  }

  const loader = new GLTFLoader();
  const gltf = await new Promise<GLTF>((resolve, reject) => {
    loader.parse(
      buffer,
      '',
      (parsed) => resolve(parsed),
      (err) => reject(err instanceof Error ? err : new Error(String(err))),
    );
  });

  let meshCount = 0;
  let skinnedMeshCount = 0;
  let boneCount = 0;
  const morphSet = new Set<string>();
  const morphInfluences: Record<string, number> = {};

  gltf.scene.traverse((obj) => {
    if ((obj as THREE.Bone).isBone) boneCount++;
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    meshCount++;
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
      skinnedMeshCount++;
    }
    if (mesh.morphTargetDictionary) {
      for (const [name, index] of Object.entries(mesh.morphTargetDictionary)) {
        morphSet.add(name);
        if (mesh.morphTargetInfluences && typeof mesh.morphTargetInfluences[index] === 'number') {
          morphInfluences[name] = mesh.morphTargetInfluences[index]!;
        }
      }
    }
  });

  if (meshCount === 0) {
    errors.push('Exported GLB contains zero meshes.');
  }

  gltf.scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(gltf.scene);
  const size = new THREE.Vector3();
  box.getSize(size);

  return {
    valid: errors.length === 0,
    meshCount,
    skinnedMeshCount,
    boneCount,
    morphTargetNames: Array.from(morphSet),
    morphInfluences,
    animationCount: gltf.animations.length,
    boundingBoxSize: [size.x, size.y, size.z],
    errors,
  };
}

export { avatarJson, recolorVrm, type Palette } from './vrm.js';

/** A VRM is a humanoid rest model. Keep motion in the GLB route or a separate VRMA. */
export async function exportCharacterVrm(instance: CharacterInstance, author: string, toon = true) {
  const copy = snapshot(instance, { mode: 'review' });
  let release: (() => void) | undefined, portrait: (() => void) | undefined;
  try {
    avatarRestPose(copy.root);
    freezeFit(copy.root);
    if (instance.config.appearance.look !== 'realistic') portrait = preparePortrait(copy.root, instance.config.appearance.faceDesign);
    if (toon) release = prepareToonColors(copy.root);
    const glb = await new GLTFExporter().parseAsync(copy.root, { binary: true, onlyVisible: true, trs: true });
    if (!(glb instanceof ArrayBuffer)) throw Error('Expected a binary glTF.');
    const buffer = glb.byteLength > SECURITY_LIMITS.maxGlbBytes ? compactFaceTargets(glb) : glb;
    return { ...studioVrm(buffer, copy.descriptor.name, author, toon), filename: safeFilename(copy.descriptor.name) + '.vrm' };
  } finally { release?.(); portrait?.(); copy.dispose(); }
}

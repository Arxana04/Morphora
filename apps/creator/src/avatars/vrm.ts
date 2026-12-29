import * as THREE from 'three';
import { GLTFLoader, type GLTFParser } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, type VRM, type VRMHumanBoneName } from '@pixiv/three-vrm';
import { assertSelfContainedGlb, parseUntrustedGlb } from '@character-studio/asset-loader';
import { avatarJson, exportCharacterVrm, recolorVrm, type Palette } from '@character-studio/character-exporter';
import { SECURITY_LIMITS } from '@character-studio/shared-types';
import { selectedStudioConfig, pickerBodies } from '../store/newStudioConfig';
import { getActiveCharacterInstance, getCreatorRuntime } from '../runtime/runtimeBridge';
import { download } from '../runtime/capture';

export type Triplet = [number, number, number];
export type AvatarEdits = {
  expression: Record<string, number>;
  rotation: Partial<Record<VRMHumanBoneName, Triplet>>;
  palette: Palette;
  gaze?: [number, number];
};
export const cleanEdits = (): AvatarEdits => ({ expression: {}, rotation: {}, palette: {} });
export type Avatar = Awaited<ReturnType<typeof loadAvatar>>;

function localLoader() {
  const manager = new THREE.LoadingManager();
  manager.setURLModifier((url) => {
    if (!url.startsWith('blob:') && !url.startsWith('data:')) throw Error('External avatar resources are disabled.');
    return url;
  });
  return new GLTFLoader(manager);
}

export async function readModel(file: Blob) {
  if (file.size > SECURITY_LIMITS.maxGlbBytes) throw Error('Choose a self-contained file up to 50 MB.');
  return file.arrayBuffer();
}

type Colored = THREE.Material & { color: THREE.Color; isOutline?: boolean };
export async function loadAvatar(buffer: ArrayBuffer) {
  const json = avatarJson(buffer);
  const extension = json.extensions?.VRMC_vrm as { specVersion?: string; meta?: { name?: string; authors?: string[] } } | undefined;
  if (extension?.specVersion !== '1.0') throw Error('Choose a VRM 1.0 file. In Charakuru, export the finished avatar as VRM 1.0.');
  if (typeof extension.meta?.name !== 'string' || !extension.meta.name.trim() || !Array.isArray(extension.meta.authors) ||
    !extension.meta.authors.length || extension.meta.authors.some((name) => typeof name !== 'string' || !name.trim())) throw Error('Missing VRM title or creator credit.');
  let parser: GLTFParser | undefined;
  const loader = localLoader().register((p) => { parser = p; return new VRMLoaderPlugin(p); });
  const model = await parseUntrustedGlb(buffer, { label: 'VRM avatar', loader });
  try {
    const vrm = model.userData.vrm as VRM | undefined;
    if (!vrm || vrm.meta.metaVersion !== '1') throw Error('Unable to load the VRM humanoid or license.');
    const meta = vrm.meta;
    const bones = Object.keys(vrm.humanoid.normalizedHumanBones) as VRMHumanBoneName[];
    const expressions = (vrm.expressionManager?.expressions ?? []).filter((e) => e.binds.length).map((e) => e.expressionName);
    const materials = new Map<number, { name: string; base: Triplet; targets: Set<Colored> }>();
    model.scene.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      node.frustumCulled = false;
      // three-vrm 3.7 counts faces instead of vertices on non-indexed MToon outlines.
      const geo: THREE.BufferGeometry = node.geometry;
      if (!geo.index && Array.isArray(node.material) && node.material.some((m) => m.isOutline)
        && geo.groups.length === 2 && geo.groups.every((g) => g.start === 0 && g.count * 3 === geo.getAttribute('position').count)) {
        for (const group of geo.groups) group.count *= 3;
      }
      for (const mat of (Array.isArray(node.material) ? node.material : [node.material]) as Colored[]) {
        if (!mat.color || mat.isOutline) continue;
        const index = parser?.associations.get(mat)?.materials;
        if (index === undefined) continue;
        if (!materials.has(index)) materials.set(index, {
          name: json.materials?.[index]?.name || 'Material ' + (index + 1), base: mat.color.toArray() as Triplet, targets: new Set(),
        });
        materials.get(index)!.targets.add(mat);
      }
    });
    vrm.update(0);
    const bounds = new THREE.Box3().setFromObject(model.scene, true);
    const extent = bounds.getSize(new THREE.Vector3());
    if (!Number.isFinite(extent.length()) || extent.y < 0.01 || extent.length() > 100) throw Error('Avatar has invalid bounds.');
    const head = vrm.humanoid.getRawBoneNode('head')!.getWorldPosition(new THREE.Vector3());
    const disposal = model.dispose;
    return { ...model, buffer, vrm, meta, bones, expressions, materials, bounds, head, dispose() {
      model.scene.removeFromParent();
      model.scene.traverse((node) => { if (node instanceof THREE.SkinnedMesh) node.skeleton.dispose(); });
      disposal();
    } };
  } catch (e) { model.dispose(); throw e; }
}

export async function loadMotion(avatar: Avatar, file: File) {
  const { createVRMAnimationClip, VRMAnimationLoaderPlugin, VRMLookAtQuaternionProxy } = await import('@pixiv/three-vrm-animation');
  const buffer = await readModel(file), json = avatarJson(buffer);
  if (!json.extensions?.VRMC_vrm_animation || json.meshes?.length) throw Error('Choose a VRM animation (.vrma) without meshes.');
  assertSelfContainedGlb(buffer, 'VRM animation');
  const loader = localLoader().register((p) => new VRMAnimationLoaderPlugin(p));
  const result = await loader.parseAsync(buffer, '');
  const motion = result.userData.vrmAnimations?.[0];
  if (!motion) throw Error('No humanoid animation was found.');
  if (avatar.vrm.lookAt && !avatar.scene.children.some((node) => node instanceof VRMLookAtQuaternionProxy)) {
    const proxy = new VRMLookAtQuaternionProxy(avatar.vrm.lookAt);
    proxy.name = 'VRMLookAtQuaternionProxy';
    avatar.scene.add(proxy);
  }
  const clip = createVRMAnimationClip(motion, avatar.vrm);
  if (!clip.tracks.length || !clip.validate() || !Number.isFinite(clip.duration) || clip.duration <= 0) throw Error('No playable animation keys were found.');
  clip.name = file.name;
  return clip;
}

export function setPalette(avatar: Avatar, palette: Palette) {
  for (const [i, { base, targets }] of avatar.materials) {
    for (const mat of targets) mat.color.fromArray(palette[i] ?? base);
  }
}

export function applyPose(avatar: Avatar, edits: AvatarEdits, clock: number, idle: boolean) {
  const { humanoid, expressionManager: face } = avatar.vrm;
  humanoid.resetNormalizedPose();
  face?.resetValues();
  if (avatar.vrm.lookAt) {
    avatar.vrm.lookAt.yaw = edits.gaze?.[0] ?? 0;
    avatar.vrm.lookAt.pitch = edits.gaze?.[1] ?? 0;
  }
  for (const [name, amount] of Object.entries(edits.expression)) face?.setValue(name, amount);
  for (const name of avatar.bones) {
    const value = edits.rotation[name];
    if (value) humanoid.getNormalizedBoneNode(name)!.rotation.set(...value.map(THREE.MathUtils.degToRad) as Triplet, 'YXZ');
  }
  if (idle) {
    const head = humanoid.getNormalizedBoneNode('head')!;
    head.rotateY(0.14 * Math.sin(clock * 0.9));
    head.rotateX(0.04 * Math.sin(clock * 1.4));
    humanoid.getNormalizedBoneNode('spine')?.rotateX(0.018 * Math.sin(clock * 2.2));
    const blink = Math.max(0, 1 - Math.abs((clock % 3.7) - 2.6) / 0.11);
    if (blink && face?.getExpression('blink')) face.setValue('blink', Math.max(blink, edits.expression.blink ?? 0));
  }
}

export const safeName = (name: string) => name.replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 80) || 'Avatar';

export const canModify = (avatar: Avatar) => avatar.meta.modification === 'allowModification' || avatar.meta.modification === 'allowModificationRedistribution';

export async function saveColors(avatar: Avatar, palette: Palette) {
  if (!canModify(avatar)) throw Error('The avatar metadata prohibits modifications.');
  const bytes = recolorVrm(avatar.buffer, palette);
  const verified = await loadAvatar(bytes);
  verified.dispose();
  download(new Blob([bytes], { type: 'model/gltf-binary' }), safeName(avatar.meta.name) + '-palette.vrm');
}

export async function baseAvatar(gender: keyof typeof pickerBodies, credit: string) {
  const runtime = await getCreatorRuntime(), assembler = runtime.createAssembler();
  try {
    const config = selectedStudioConfig(gender, pickerBodies[gender], '2.0.0');
    config.name = gender === 'male' ? 'Alex' : 'Anya';
    const instance = await assembler.loadCharacter(config);
    const output = await exportCharacterVrm(instance, credit, true);
    return loadAvatar(output.buffer);
  } finally { assembler.dispose(); }
}

export async function studioAvatar(credit: string, toon: boolean) {
  const instance = getActiveCharacterInstance();
  if (!instance) throw Error('Wait for the character to load.');
  const output = await exportCharacterVrm(instance, credit, toon);
  const avatar = await loadAvatar(output.buffer);
  return { output, avatar };
}

export function motionSkeleton({ bones, vrm }: Avatar) {
  const byNode = new Map(bones.map((name) => [vrm.humanoid.getNormalizedBoneNode(name)!, name]));
  return bones.map((name) => {
    const obj = vrm.humanoid.getNormalizedBoneNode(name)!;
    const position = vrm.humanoid.normalizedRestPose[name]?.position;
    return { name, parent: obj.parent ? byNode.get(obj.parent) : undefined, position: position ?? [0, 0, 0] };
  });
}

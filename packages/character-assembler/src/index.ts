export { bindPoseCorrectives } from '@character-studio/rigging';
import {evaluateHead,isolateHair,releaseHead} from './head.js';
export * from './head.js';
import { HairAnimation } from './hair.js';
export { HairAnimation, hairProfiles, restHairGeometry } from './hair.js';
export { PreviewWind, type WindProvider } from './wind.js';
import { FacialAnimation } from './blink.js';
export { FacialAnimation, blinkWeight } from './blink.js';
import { BodyVisibility, type BodyMask } from './visibility.js';
export type { BodyMask } from './visibility.js';
import * as THREE from 'three';
import {
  AcquiredAssetInstance,
  AssetLoader,
} from '@character-studio/asset-loader';
import { AssetRegistry } from '@character-studio/asset-registry';
import {
  applySkinTone,
  estimateTextureMemoryBytes,
  setMaterialProperty as applyMaterialProp,
  setWireframeMode,
} from '@character-studio/material-system';
import {
  applySkeletalProportions,
  captureRestBoneTransforms,
  HumanoidBoneName,
  resolveCanonicalBoneName,
  resolveSocketParent,
  RestPoseMap,
  validateHumanoidRig,
} from '@character-studio/rigging';
import {
  emptyHead,
  AssetCapabilities,
  AssetMetadata,
  AssetSlot,
  bodyMorphDefinitions,
  ANYA_SHOULDER_OFFSETS,
  BodyMorphKey,
  BodyPresetId,
  BodyProportionKey,
  CharacterConfig,
  CharacterConfigSchema,
  getPresetById,
  defaultUpperClothing,
  RigidTransform,
  SECURITY_LIMITS,
} from '@character-studio/shared-types';

export interface BodyReference {
  readonly sources: ReadonlyMap<THREE.Mesh, THREE.BufferGeometry>;
  readonly bindWorld: ReadonlyMap<THREE.Object3D, THREE.Matrix4>;
  readonly locals: ReadonlyMap<THREE.Object3D, THREE.Matrix4>;
}

export interface CharacterInstance {
  readonly bodyReference?: BodyReference;
  readonly hair: HairAnimation;
  readonly face: FacialAnimation;
  readonly object3D: THREE.Group;
  readonly config: CharacterConfig;
  readonly capabilities: AssetCapabilities;
  readonly animations: THREE.AnimationClip[];
  readonly boneMap: Partial<Record<HumanoidBoneName, THREE.Bone>>;
  readonly allBones: THREE.Bone[];
  getStats(): {
    triangles: number;
    meshes: number;
    materials: number;
    bones: number;
    estimatedTextureBytes: number;
  };
  getBoundingBox(): THREE.Box3;
  setWireframe(enabled: boolean): void;
  dispose(): void;
}

export interface CharacterAssembler {
  loadCharacter(config: CharacterConfig): Promise<CharacterInstance>;
  setBody(presetId: string): Promise<void>;
  setAsset(
    slot: AssetSlot,
    assetId: string,
    options?: { socket?: string; transform?: RigidTransform },
  ): Promise<void>;
  applyBodyMask(slot: AssetSlot, mask: BodyMask, verified: {bodyHash:string;assetHash:string}): void;
  removeAsset(slot: AssetSlot): void;
  setMorph(name: string, value: number): void;
  setProportions(proportions: Record<BodyProportionKey, number>): void;
  setHeight(heightMeters: number): void;
  setSkinTone(hexColor: string): void;
  setMaterialProperty(slot: AssetSlot, property: string, value: unknown): void;
  getConfiguration(): CharacterConfig;
  getInstance(): CharacterInstance | null;
  dispose(): void;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function measureUnscaledHeight(object: THREE.Object3D): number {
  object.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(object);
  if (box.isEmpty()) return 1.75;
  const h = box.max.y - box.min.y;
  return h > 0.1 ? h : 1.75;
}

export class ModularCharacterAssembler implements CharacterAssembler {
  private readonly registry: AssetRegistry;
  private readonly loader: AssetLoader;

  private config: CharacterConfig | null = null;
  private rootGroup: THREE.Group | null = null;
  private hair: HairAnimation | null = null;
  private face: FacialAnimation | null = null;
  private bodyInstance: AcquiredAssetInstance | null = null;
  private slotInstances = new Map<string, AcquiredAssetInstance>();
  private boneMap: Partial<Record<HumanoidBoneName, THREE.Bone>> = {};
  private allBones: THREE.Bone[] = [];
  private restPoseMap: RestPoseMap = new Map();
  private reference = this.newReference();
  private newReference() {
    return {
      sources: new Map<THREE.Mesh, THREE.BufferGeometry>(),
      bindWorld: new Map<THREE.Object3D, THREE.Matrix4>(),
      locals: new Map<THREE.Object3D, THREE.Matrix4>(),
    };
  }
  private baseUnscaledHeight = 1.75;
  private capabilities: AssetCapabilities | null = null;
  private currentInstance: CharacterInstance | null = null;
  private activeController: AbortController | null = null;
  private generation = 0;
  private readonly visibility = new BodyVisibility();
  private customShape = false;

  constructor(registry: AssetRegistry, loader: AssetLoader) {
    this.registry = registry;
    this.loader = loader;
  }

  async loadCharacter(rawConfig: CharacterConfig): Promise<CharacterInstance> {
    const parsed = CharacterConfigSchema.safeParse(rawConfig);
    if (!parsed.success) {
      const details = parsed.error.issues
        .map((i) => `${i.path.join('.') || 'root'}: ${i.message}`)
        .join('; ');
      throw new Error(`Cannot load invalid CharacterConfig: ${details}`);
    }
    const config = structuredClone(parsed.data);

    // Cancel any previous in-flight character assembly
    this.activeController?.abort();
    const controller = new AbortController();
    this.activeController = controller;
    const myGen = ++this.generation;

    // Resolve body asset
    const bodyMeta = this.registry.getById(config.body.assetId, config.body.assetVersion);
    if (!bodyMeta) {
      throw new Error(
        `Missing body asset "${config.body.assetId}" (version ${config.body.assetVersion}). ` +
          `Cannot deterministically reconstruct character without silent substitution.`,
      );
    }
    if (bodyMeta.category !== 'body') {
      throw new Error(`Asset "${bodyMeta.id}" is not a body asset (category: ${bodyMeta.category}).`);
    }
    if (!bodyMeta.gender.includes(config.gender)) {
      throw new Error(
        `Body asset "${bodyMeta.id}" is incompatible with gender "${config.gender}".`,
      );
    }

    const eyes=config.slots.eyes;
    const eyeItem=eyes && this.registry.getById(eyes.assetId,eyes.assetVersion)?.shared;
    const bodyOptions = { signal: controller.signal, eyeStyle: config.appearance.eyeStyle,eyeDonor:eyeItem?.donor,eyeRef:eyes };
    const acquiredBody = await this.loader.acquire(bodyMeta, bodyOptions);
    const pendingSlots = new Map<string, { acquired: AcquiredAssetInstance; meta: AssetMetadata; socket?: string; transform?: RigidTransform }>();

    try {
      if (myGen !== this.generation || controller.signal.aborted) {
        throw new DOMException('Character load superseded', 'AbortError');
      }

      // Validate rig before mutating active scene state
      const rigCheck = validateHumanoidRig(acquiredBody.scene, bodyMeta.boneMapping);
      if (!rigCheck.valid) {
        throw new Error(
          `Asset "${bodyMeta.id}" failed humanoid_v1 rig validation: ${rigCheck.errors.join(' | ')}`,
        );
      }

      if(!config.sharedLook?.bareUpper)config.slots.upperClothing ??= defaultUpperClothing(bodyMeta.id);

      // Acquire any equipped slot assets before swapping


      const slotEntries: Array<{ key: string; ref: { assetId: string; assetVersion: string; socket?: string; transform?: RigidTransform; tint?: string } | null }> = [
        { key: 'face', ref: config.slots.face },
        { key: 'hair', ref: config.slots.hair },
        { key: 'eyes', ref: config.slots.eyes },
        { key: 'upperClothing', ref: config.slots.upperClothing },
        { key: 'lowerClothing', ref: config.slots.lowerClothing },
        { key: 'footwear', ref: config.slots.footwear },
        { key: 'weapon', ref: config.slots.weapon },
        ...config.slots.accessories.map((acc, idx) => ({ key: `accessories:${idx}`, ref: acc })),
      ];

      const occupied=new Set<string>();
      const ids=new Set(slotEntries.map(x=>x.ref?.assetId));
      for (const entry of slotEntries) {
        if (!entry.ref) continue;
        const slotMeta = this.registry.getById(entry.ref.assetId, entry.ref.assetVersion);
        if (!slotMeta) {
          throw new Error(
            `Missing slot asset "${entry.ref.assetId}" (version ${entry.ref.assetVersion}) for slot "${entry.key}".`,
          );
        }
        const shared=slotMeta.shared;
        if(shared){
          const slot=entry.key.split(':')[0];
          if(shared.occupies.some(k=>occupied.has(k))||shared.excludes.some(k=>ids.has(k)))throw Error('Conflicting shared component '+shared.label);
          if(shared.requires.some(k=>!ids.has(k)))throw Error('Missing dependency for '+shared.label);
          for(const key of shared.occupies)occupied.add(key);
          if(slot!==shared.category || !shared.targets.includes(bodyMeta.id)||shared.validation==='unavailable')
            throw Error('Unavailable shared component '+shared.label+' for '+bodyMeta.id);
          if(shared.payload.kind==='cut'||shared.payload.kind==='eyes')continue;
        }
        if (!shared && !slotMeta.gender.includes(config.gender)) {
          throw new Error(
            `Asset "${slotMeta.id}" in slot "${entry.key}" is incompatible with gender "${config.gender}".`,
          );
        }
        const template=this.registry.getById(config.gender==='female'?'body_female_anya_v2':'body_male_alex_v2','2.0.0');
        const origin=shared?.donor==='Alex'||shared?.donor==='Shikamaru'?'body_male_alex_v2':'body_female_anya_v2';
        const options = { signal: controller.signal, recipient:bodyMeta.id,template,sourceBody:this.registry.getById(origin,'2.0.0'),legacy:!config.sharedLook&&!config.slots.accessories.some(x=>/_(pouch|gloves|beltPouch|belt|wraps)$/.test(x.assetId)),hairSettings: entry.key === 'hair' ? config.slots.hair?.bob : undefined,
          headband: config.slots.accessories.some(item => item.assetId === 'cast_female_sakura_protector') };
        const acquiredSlot = await this.loader.acquire(slotMeta, options);
        if (entry.ref.tint) applyMaterialProp(acquiredSlot.scene, 'color', entry.ref.tint);
        pendingSlots.set(entry.key, {
          acquired: acquiredSlot,
          meta: slotMeta,
          socket: entry.ref.socket,
          transform: entry.ref.transform,
        });
      }

      if (myGen !== this.generation || controller.signal.aborted) {
        throw new DOMException('Character load superseded', 'AbortError');
      }

      // Safe swap: dispose previous character instance now that new assets are validated & ready
      this.releaseCurrentResources();

      const rootGroup = new THREE.Group();
      rootGroup.name = `Character_${config.characterId}`;
      rootGroup.add(acquiredBody.scene);

      this.config = config;
      this.rootGroup = rootGroup;
      this.bodyInstance = acquiredBody;
      this.reference = this.newReference();
      acquiredBody.scene.updateMatrixWorld(true);
      acquiredBody.scene.traverse(node => {
        if (node instanceof THREE.Bone) this.reference.bindWorld.set(node, node.matrixWorld.clone());
        if (node instanceof THREE.Mesh && !Array.isArray(node.material) && node.material.name === 'mat_body_skin') {
          this.reference.sources.set(node, node.geometry);
        }
      });
      this.boneMap = rigCheck.boneMap;
      this.allBones = rigCheck.allBones;
      if (bodyMeta.id === 'cast_female_sakura_body') {
        // Set the relaxed stance in world space, preserving the shared inverse binds.
        for (const side of ['Left', 'Right'] as const) {
          for (const segment of ['UpperArm', 'UpperLeg', 'Foot'] as const) {
            const joint = this.boneMap[`${side}${segment}`];
            if (!joint?.parent) continue;
            const parent = joint.parent.getWorldQuaternion(new THREE.Quaternion());
            const axis = new THREE.Vector3(0, 0, 1).applyQuaternion(parent.invert());
            const angle = segment === 'UpperArm' ? -0.57 : segment === 'Foot' ? -0.076 : 0.076;
            joint.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(
              axis, side === 'Left' ? angle : -angle,
            ));
          }
        }
      }
      this.restPoseMap = captureRestBoneTransforms(rigCheck.boneMap);
      if (bodyMeta.id === 'body_female_anya_v2') {
        const preset = getPresetById(config.body.preset);
        for (const [key, value] of Object.entries(bodyMeta.defaultMorphs)) {
          config.body.morphs[key] ??= preset?.morphs[key as BodyMorphKey] ?? value;
        }
        this.bindArmCorrectives(acquiredBody.scene);
      }

      // Measure unscaled height in neutral rest pose before applying proportions/height
      this.baseUnscaledHeight = measureUnscaledHeight(acquiredBody.scene);

      // Attach any equipped modular slots
      for (const [slotKey, pending] of pendingSlots.entries()) {
        this.attachSlotObject(slotKey, pending.acquired, pending.meta, pending.socket, pending.transform);
      }

      rootGroup.userData.equipped=structuredClone(config.slots);
      if(config.sharedLook?.bareHair)this.bodyInstance.scene.traverse(obj=>{if(obj instanceof THREE.Mesh&&/Body_Hair$/.test(obj.name))obj.visible=false;});
      isolateHair(rootGroup);
      this.hair = new HairAnimation(rootGroup);
      this.face = new FacialAnimation(rootGroup, bodyMeta.id);
      this.face.setEyeStyle(config.appearance.eyeStyle);
      if(eyeItem?.payload.kind==='eyes'){
        const profile={...eyeItem.payload,iris:eyes?.tint??eyeItem.payload.iris,
          width:eyes?.eyeWidth??eyeItem.payload.width,height:eyes?.eyeHeight??eyeItem.payload.height};
        this.face.setSharedEyes(profile.iris,profile.width,profile.height);
        acquiredBody.scene.traverse(node=>{if(node.userData.blinkAtlas)node.userData.sharedEye=profile;});
      }

      // Compute authentic asset capabilities from the actual loaded GLB
      const discoveredMorphs = acquiredBody.discoveredMorphs;
      const morphDefinitions = bodyMorphDefinitions(bodyMeta.id);
      const supportedMorphs = morphDefinitions.map((m) => m.key).filter((k) =>
        discoveredMorphs.includes(k),
      );
      const unsupportedMorphs = morphDefinitions.map((m) => m.key).filter(
        (k) => !discoveredMorphs.includes(k),
      );

      const inactive = Object.keys(config.body.morphs).filter(k => !supportedMorphs.some(key => key === k));
      this.capabilities = {
        assetId: bodyMeta.id,
        assetVersion: bodyMeta.version,
        assetQuality: bodyMeta.assetQuality,
        limitations: [...bodyMeta.limitations, ...inactive.map(k => 'Inactive morph on ' + bodyMeta.id + ': ' + k)],
        rigValid: rigCheck.valid,
        rigErrors: rigCheck.errors,
        rigWarnings: rigCheck.warnings,
        discoveredMorphs,
        supportedMorphs,
        unsupportedMorphs,
        supportedProportions: [...bodyMeta.supportedProportions],
        triangleCount: acquiredBody.triangleCount,
        meshCount: acquiredBody.meshCount,
        materialCount: acquiredBody.materialCount,
        boneCount: rigCheck.allBones.length,
      };

      // Apply morphs, proportions, height, and skin tone
      for (const [morphName, morphValue] of Object.entries(config.body.morphs)) {
        if (!inactive.includes(morphName)) this.applyMorphToScene(morphName, morphValue);
      }
      this.applyProportionsAndHeight();
      applySkinTone(rootGroup, config.appearance.skinTone);

      evaluateHead(rootGroup,config);
      const instance = this.buildInstanceHandle();
      this.currentInstance = instance;
      return instance;
    } catch (error) {
      if(this.bodyInstance!==acquiredBody){
        for(const entry of pendingSlots.values())entry.acquired.release();
        acquiredBody.release();
      }
      throw error;
    }
  }

  private attachSlotObject(
    slotKey: string,
    acquired: AcquiredAssetInstance,
    meta: AssetMetadata,
    socketOverride?: string,
    transform?: RigidTransform,
  ): void {
    if (!this.rootGroup) return;

    if (meta.attachmentType === 'skinned') {
      // Remap helper bones by name too. Remove the source rig only after every
      // joint has a master counterpart, so export and animation see one rig.
      const byName = new Map(this.allBones.map(bone => [bone.name, bone]));
      const replaced = new Set<THREE.Bone>();
      const retained = new Set<THREE.Bone>();
      acquired.scene.traverse((obj) => {
        const skinned = obj as THREE.SkinnedMesh;
        if (!skinned.isSkinnedMesh || !skinned.skeleton) return;
        // Apply garment-specific fit targets before syncing shared body sliders.
        for (const [name, value] of Object.entries(meta.defaultMorphs)) {
          const index = skinned.morphTargetDictionary?.[name];
          if (typeof index === 'number' && skinned.morphTargetInfluences) {
            skinned.morphTargetInfluences[index] = value;
          }
        }
        const reboundBones: THREE.Bone[] = skinned.skeleton.bones.map((srcBone) => {
          const canonical = resolveCanonicalBoneName(srcBone.name, meta.boneMapping);
          const master = (canonical && this.boneMap[canonical]) || byName.get(srcBone.name);
          if (master) replaced.add(srcBone);
          else retained.add(srcBone);
          return master ?? srcBone;
        });
        skinned.bind(
          new THREE.Skeleton(reboundBones, skinned.skeleton.boneInverses),
          skinned.bindMatrix,
        );
      });
      if (!retained.size) {
        for (const bone of replaced) {
          if (bone.parent === acquired.scene) bone.removeFromParent();
        }
      }
      this.rootGroup.add(acquired.scene);
    } else {
      const socketName = socketOverride ?? meta.defaultSocket ?? 'socket_hand_r';
      const resolved = resolveSocketParent(this.boneMap, socketName);
      if (resolved) {
        const container = new THREE.Group();
        container.name = `Attachment_${slotKey}`;
        container.position.copy(resolved.offset);
        if (transform) {
          container.position.add(new THREE.Vector3(...transform.position));
          container.rotation.set(...transform.rotation);
          container.scale.set(...transform.scale);
        }
        container.add(acquired.scene);
        resolved.bone.add(container);
      } else {
        this.rootGroup.add(acquired.scene);
      }
    }

    if (slotKey === 'lowerClothing' && (meta.id === 'alex_trousers' || meta.id === 'alex_trousers_v2')) {
      this.showBaseShorts(false);
      acquired.scene.traverse((obj) => {
        const garment = obj as THREE.SkinnedMesh;
        if (!garment.isSkinnedMesh) return;
        const drivers = (['Left', 'Right'] as const).map(side => {
          const name = side === 'Left' ? 'LeftLowerLeg' : 'RightLowerLeg';
          const joint = this.boneMap[name];
          const index = garment.morphTargetDictionary?.['bend' + side];
          return { joint, index, rest: this.restPoseMap.get(name)?.quaternion };
        });
        garment.onBeforeRender = () => {
          for (const {joint, index, rest} of drivers) {
            if (joint && rest && index !== undefined && garment.morphTargetInfluences) {
              garment.morphTargetInfluences[index] = THREE.MathUtils.smoothstep(joint.quaternion.angleTo(rest), .15, 1.65);
            }
          }
        };
      });
    }
    if (slotKey === 'upperClothing' && this.config?.body.assetId === 'body_female_anya_v2') {
      this.bindArmCorrectives(acquired.scene);
    }
    this.slotInstances.set(slotKey, acquired);
    if (slotKey === 'hair' || slotKey === 'upperClothing') this.syncHairFit();
  }

  private syncHairFit(): void {
    const hair = this.slotInstances.get('hair');
    const bob = this.bodyInstance?.scene.getObjectByName('AnyaBody_Hair')??this.bodyInstance?.scene.getObjectByName('AlexBody_Hair');
    if (bob) bob.visible = !hair;
    const hasHood = this.slotInstances.get('upperClothing')?.metadata.id === 'anya_hoodie_v2';
    hair?.scene.traverse((node) => {
      const mesh = node as THREE.Mesh;
      const index = mesh.morphTargetDictionary?.hoodClearance;
      if (index !== undefined && mesh.morphTargetInfluences) {
        mesh.morphTargetInfluences[index] = Number(hasHood);
      }
    });
  }

  private showBaseShorts(visible: boolean): void {
    this.bodyInstance?.scene.traverse((obj) => {
      const mesh = obj as THREE.SkinnedMesh;
      if (mesh.isSkinnedMesh && !Array.isArray(mesh.material) && mesh.material.name === 'mat_outfit_shorts') {
        mesh.visible = visible;
      }
    });
  }

  async setBody(presetId: string): Promise<void> {
    if (!this.config) {
      throw new Error('No character loaded.');
    }
    const preset = getPresetById(presetId as BodyPresetId);
    if (!preset) {
      throw new Error(`Unknown body preset "${presetId}".`);
    }

    const bodyMeta =
      (this.config.gender === preset.gender && this.bodyInstance?.metadata.compatibleBodyPresets.includes(preset.id)
        ? this.bodyInstance.metadata : undefined) ??
      this.registry.getBodyAssetForPreset(preset.gender, preset.id) ??
      this.registry.getById(preset.defaultAssetId);
    if (!bodyMeta) {
      throw new Error(`No registered body asset found for preset "${presetId}".`);
    }

    const lower = this.config.slots.lowerClothing;
    if (lower) {
      const meta = this.registry.getById(lower.assetId, lower.assetVersion);
      if (meta && !meta.shared?.targets.includes(bodyMeta.id) && !this.registry.isCompatibleWithPreset(meta, preset.id)) this.removeAsset('lowerClothing');
    }
    const nextConfig: CharacterConfig = {
      ...this.config,
      gender: preset.gender,
      slots: preset.gender === this.config.gender ? this.config.slots : {
        ...this.config.slots, upperClothing: defaultUpperClothing(bodyMeta.id),
      },
      body: {
        assetId: bodyMeta.id,
        assetVersion: bodyMeta.version,
        preset: preset.id,
        height: preset.defaultHeight,
        morphs: Object.fromEntries(
          Object.entries(preset.morphs).filter((e): e is [string, number] => typeof e[1] === 'number'),
        ),
        proportions: { ...preset.proportions },
      },
    };

    // If same body asset is already loaded, update in-place without reloading GLB
    if (
      this.bodyInstance &&
      this.bodyInstance.metadata.id === bodyMeta.id &&
      this.bodyInstance.metadata.version === bodyMeta.version
    ) {
      this.visibility.clear();
      this.customShape = false;
      Object.assign(this.config, nextConfig);
      // Leave animation correctives to their drivers. Body sliders are absolute.
      for (const morph of this.capabilities!.supportedMorphs) {
        this.applyMorphToScene(morph, nextConfig.body.morphs[morph] ?? 0);
      }
      this.applyProportionsAndHeight();
      return;
    }

    await this.loadCharacter(nextConfig);
  }

  async setAsset(
    slot: AssetSlot,
    assetId: string,
    options?: { socket?: string; transform?: RigidTransform },
  ): Promise<void> {
    if (!this.config || !this.rootGroup) {
      throw new Error('Cannot set asset before loading a base character.');
    }
    const meta = this.registry.getById(assetId);
    if (!meta) {
      throw new Error(`Asset "${assetId}" is not registered.`);
    }
    const originalFit = meta.shared?.payload.kind === 'mesh' && meta.shared.payload.source === 'glb' &&
      this.config.body.assetId === 'body_' + this.config.gender + '_' + meta.shared.donor.toLowerCase() + '_v2';
    if(meta.shared && !originalFit && slot!=='body'){
      if(meta.category!==slot)throw Error('Wrong component category');
      const next=structuredClone(this.config);
      const ref={assetId:meta.id,assetVersion:meta.version,...options};
      if(slot==='accessories')next.slots.accessories.push(ref);
      else next.slots[slot]=ref;
      if(slot==='face')next.head={...(next.head??emptyHead()),cut:meta.shared.donor,strength:1};
      await this.loadCharacter(next);
      return;
    }
    if (!meta.gender.includes(this.config.gender)) {
      throw new Error(`Asset "${assetId}" is incompatible with gender "${this.config.gender}".`);
    }

    if (slot === 'body') {
      const next: CharacterConfig = {
        ...this.config,
        body: {
          ...this.config.body,
          assetId: meta.id,
          assetVersion: meta.version,
        },
      };
      await this.loadCharacter(next);
      return;
    }

    const ref = {
      assetId: meta.id,
      assetVersion: meta.version,
      socket: options?.socket,
      transform: options?.transform,
    };

    if (slot === 'accessories') {
      this.config.slots.accessories.push(ref);
      const acquired = await this.loader.acquire(meta);
      const key = `accessories:${this.config.slots.accessories.length - 1}`;
      this.attachSlotObject(key, acquired, meta, ref.socket, ref.transform);
    } else {
      const acquired = await this.loader.acquire(meta);
      this.removeAsset(slot);
      this.config.slots[slot] = ref;
      this.attachSlotObject(slot, acquired, meta, ref.socket, ref.transform);
      if (slot === 'hair' || slot === 'upperClothing') this.hair?.rebind();
      for (const [name, value] of Object.entries(this.config.body.morphs)) {
        if (this.capabilities?.supportedMorphs.some(key => key === name)) this.applyMorphToScene(name, value);
      }
    }
  }

  // Host supplies independently verified hashes for the loaded assets. No
  // contributor metadata or embedded mask is applied automatically.
  applyBodyMask(slot: AssetSlot, mask: BodyMask, verified: {bodyHash:string;assetHash:string}): void {
    const garment=this.slotInstances.get(slot);
    if(!this.config || !this.bodyInstance || !garment || this.customShape ||
      mask.preset!==this.config.body.preset || garment.metadata.id!==mask.asset ||
      garment.metadata.version!==mask.version || !/^[a-f0-9]{64}$/.test(mask.assetHash) ||
      !/^[a-f0-9]{64}$/.test(mask.bodyHash) || verified.assetHash!==mask.assetHash ||
      verified.bodyHash!==mask.bodyHash) throw new Error('Stale or incompatible body mask');
    const preset=getPresetById(this.config.body.preset as BodyPresetId);
    if(!preset || Object.entries(this.config.body.morphs).some(([key,value])=>
      value!==((preset.morphs as Record<string,number>)[key]??0)) ||
      Object.entries(preset.proportions).some(([key,value])=>
        this.config!.body.proportions[key as BodyProportionKey]!==value))
      throw new Error('A custom body needs new mask evidence');
    this.visibility.apply(this.bodyInstance.scene,slot,mask);
  }

  removeAsset(slot: AssetSlot): void {
    this.visibility.remove(slot);
    if (!this.config) return;
    if (slot === 'body') {
      throw new Error('Cannot remove base body slot; use setBody or loadCharacter instead.');
    }
    if (slot === 'accessories') {
      for (const [key, inst] of this.slotInstances.entries()) {
        if (key.startsWith('accessories:')) {
          inst.scene.parent?.remove(inst.scene);
          inst.release();
          this.slotInstances.delete(key);
        }
      }
      this.config.slots.accessories = [];
      return;
    }
    const existing = this.slotInstances.get(slot);
    if (existing) {
      existing.scene.parent?.remove(existing.scene);
      existing.release();
      this.slotInstances.delete(slot);
    }
    if (slot === 'hair' || slot === 'upperClothing') this.syncHairFit();
    if (slot === 'lowerClothing') this.showBaseShorts(true);
    this.config.slots[slot] = null;
    if (slot === 'hair' || slot === 'upperClothing') this.hair?.rebind();
  }

  setMorph(name: string, value: number): void {
    if (!this.config || !this.bodyInstance || !this.capabilities) return;
    if (!this.capabilities.supportedMorphs.some(key => key === name)) {
      console.warn('Unsupported body morph', this.config.body.assetId, name);
      return;
    }
    const clamped = clamp(value, SECURITY_LIMITS.minMorphValue, SECURITY_LIMITS.maxMorphValue);
    this.visibility.clear();
    this.customShape = true;
    this.config.body.morphs[name] = clamped;
    this.applyMorphToScene(name, clamped);
    if (name === 'shoulderWidth' || name === 'shoulderSlope') this.alignAnyaShoulders();
  }

  setProportions(proportions: Record<BodyProportionKey, number>): void {
    if (!this.config) return;
    const clamped: Record<BodyProportionKey, number> = {
      torsoProportion: clamp(proportions.torsoProportion, 0.75, 1.3),
      armProportion: clamp(proportions.armProportion, 0.75, 1.3),
      legProportion: clamp(proportions.legProportion, 0.75, 1.3),
      neckProportion: clamp(proportions.neckProportion, 0.75, 1.3),
      handSize: clamp(proportions.handSize, 0.75, 1.3),
      footSize: clamp(proportions.footSize, 0.75, 1.3),
    };
    this.visibility.clear();
    this.customShape = true;
    this.config.body.proportions = clamped;
    this.applyProportionsAndHeight();
  }

  setHeight(heightMeters: number): void {
    if (!this.config) return;
    if (this.config.body.height !== heightMeters) this.hair?.reset();
    this.config.body.height = clamp(
      heightMeters,
      SECURITY_LIMITS.minHeightMeters,
      SECURITY_LIMITS.maxHeightMeters,
    );
    this.applyProportionsAndHeight();
  }

  setSkinTone(hexColor: string): void {
    if (!this.config || !this.rootGroup) return;
    applySkinTone(this.rootGroup, hexColor);
    this.config.appearance.skinTone = hexColor;
  }

  setMaterialProperty(slot: AssetSlot, property: string, value: unknown): void {
    const target =
      slot === 'body' ? this.bodyInstance?.scene : this.slotInstances.get(slot)?.scene;
    if (!target) return;
    applyMaterialProp(target, property, value);
  }

  getConfiguration(): CharacterConfig {
    if (!this.config) {
      throw new Error('No character is currently loaded.');
    }
    return structuredClone(this.config);
  }

  getInstance(): CharacterInstance | null {
    return this.currentInstance;
  }

  private alignAnyaShoulders(): void {
    if (this.config?.body.assetId !== 'body_female_anya_v2') return;
    const { shoulderWidth = 0, shoulderSlope = 0 } = this.config.body.morphs;
    // Local offsets correspond to the residual deltas in refine_body.py.
    for (const name of ['LeftUpperArm', 'RightUpperArm'] as const) {
      const joint = this.boneMap[name];
      const rest = this.restPoseMap.get(name);
      if (!joint || !rest) continue;
      joint.position.x = rest.position.x + Math.sign(rest.position.x) * ANYA_SHOULDER_OFFSETS.width * shoulderWidth;
      joint.position.y = rest.position.y + ANYA_SHOULDER_OFFSETS.slope * shoulderSlope;
      this.reference.locals.get(joint)?.setPosition(joint.position);
    }
  }

  private bindArmCorrectives(scene: THREE.Object3D): void {
    scene.traverse((obj) => {
      const mesh = obj as THREE.SkinnedMesh;
      const weights = mesh.morphTargetInfluences;
      if (!mesh.isSkinnedMesh || !weights) return;
      const drivers = (['Left', 'Right'] as const).flatMap((side) => {
        const index = mesh.morphTargetDictionary?.['raise' + side];
        const arm = this.boneMap[`${side}UpperArm`];
        const shoulder = this.boneMap[`${side}Shoulder`];
        if (index === undefined || !arm || !shoulder) return [];
        return [{ index, arm, shoulder }];
      });
      if (!drivers.length) return;
      const axis = new THREE.Vector3();
      mesh.onBeforeRender = () => {
        for (const { index, arm, shoulder } of drivers) {
          // Local elevation ignores torso bends and twist around the humerus.
          axis.set(0, -1, 0).applyQuaternion(arm.quaternion).applyQuaternion(shoulder.quaternion);
          weights[index] = THREE.MathUtils.smoothstep(axis.y, -0.56, 0.65);
        }
      };
    });
  }

  private applyMorphToScene(name: string, value: number): void {
    const applyOn = (obj: THREE.Object3D) => {
      obj.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh || !mesh.morphTargetDictionary || !mesh.morphTargetInfluences) return;
        const idx = mesh.morphTargetDictionary[name];
        if (typeof idx === 'number') {
          mesh.morphTargetInfluences[idx] = value;
        }
      });
    };
    if (this.bodyInstance) applyOn(this.bodyInstance.scene);
    for (const slotInst of this.slotInstances.values()) {
      applyOn(slotInst.scene);
    }
  }

  private applyProportionsAndHeight(): void {
    if (!this.config || !this.rootGroup || !this.bodyInstance) return;

    applySkeletalProportions(this.boneMap, this.restPoseMap, this.config.body.proportions);
    this.alignAnyaShoulders();

    // Compute exact world-space bounding height after proportions so targetHeight (m) is exact
    this.rootGroup.scale.setScalar(1);
    this.rootGroup.position.set(0, 0, 0);
    this.rootGroup.updateMatrixWorld(true);

    // Snapshot adjusted local transforms before the animation mixer runs.
    this.bodyInstance.scene.traverse(node => this.reference.locals.set(node, node.matrix.clone()));
    const restBox = new THREE.Box3().setFromObject(this.rootGroup);
    const currentNominalHeight =
      !restBox.isEmpty() && restBox.max.y - restBox.min.y > 0.2
        ? restBox.max.y - restBox.min.y
        : this.baseUnscaledHeight;

    const scaleFactor = this.config.body.height / currentNominalHeight;
    this.rootGroup.scale.setScalar(scaleFactor);
    this.rootGroup.updateMatrixWorld(true);

    // Ground feet cleanly at Y = 0
    const box = new THREE.Box3().setFromObject(this.rootGroup);
    if (!box.isEmpty() && Number.isFinite(box.min.y)) {
      this.rootGroup.position.y = -box.min.y;
      this.rootGroup.updateMatrixWorld(true);
    }
  }

  private buildInstanceHandle(): CharacterInstance {
    const rootGroup = this.rootGroup!;
    const config = this.config!;
    const capabilities = this.capabilities!;
    const bodyInst = this.bodyInstance!;
    const boneMap = this.boneMap;
    const allBones = this.allBones;

    return {
      bodyReference: this.reference,
      hair: this.hair!,
      face: this.face!,
      object3D: rootGroup,
      config,
      capabilities,
      animations: bodyInst.animations,
      boneMap,
      allBones,
      getStats: () => {
        let triangles = 0;
        let meshes = 0;
        const mats = new Set<THREE.Material>();
        rootGroup.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh) return;
          meshes++;
          if (mesh.geometry) {
            if (mesh.geometry.index) {
              triangles += Math.floor(mesh.geometry.index.count / 3);
            } else {
              const pos = mesh.geometry.getAttribute('position');
              if (pos) triangles += Math.floor(pos.count / 3);
            }
          }
          const meshMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const m of meshMats) {
            if (m) mats.add(m);
          }
        });

        return {
          triangles,
          meshes,
          materials: mats.size,
          bones: allBones.length,
          estimatedTextureBytes: estimateTextureMemoryBytes(rootGroup),
        };
      },
      getBoundingBox: () => {
        rootGroup.updateMatrixWorld(true);
        return new THREE.Box3().setFromObject(rootGroup);
      },
      setWireframe: (enabled: boolean) => {
        setWireframeMode(rootGroup, enabled);
      },
      dispose: () => {
        this.dispose();
      },
    };
  }

  private releaseCurrentResources(): void {
    if(this.rootGroup) releaseHead(this.rootGroup);
    this.visibility.clear();
    this.customShape = false;
    if (this.bodyInstance) {
      this.hair?.dispose();
      this.hair = null;
      this.face?.dispose();
      this.face = null;
      this.bodyInstance.scene.parent?.remove(this.bodyInstance.scene);
      this.bodyInstance.release();
      this.bodyInstance = null;
      this.reference = this.newReference();
    }
    for (const inst of this.slotInstances.values()) {
      inst.scene.parent?.remove(inst.scene);
      inst.release();
    }
    this.slotInstances.clear();
    if (this.rootGroup) {
      this.rootGroup.parent?.remove(this.rootGroup);
      this.rootGroup = null;
    }
    this.currentInstance = null;
  }

  dispose(): void {
    this.activeController?.abort();
    this.generation++;
    this.releaseCurrentResources();
    this.config = null;
    this.capabilities = null;
    this.boneMap = {};
    this.allBones = [];
    this.restPoseMap.clear();
  }
}

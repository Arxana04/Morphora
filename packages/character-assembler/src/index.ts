export { FacialBones } from '@character-studio/rigging';
export {portraitAnatomy} from './portraitAnatomy.js';
import {bindPortrait, type FaceAnatomy} from './facialBinding.js';
export type {FaceAnatomy} from './facialBinding.js';
import {headBinding, refineAlexPortrait, replaceHead} from './head.js';
import { fitAlexArms } from './alexArms.js';
import { blendWaist } from './waist.js';
export {neutralPosition} from './strain.js';
export {faceShapes} from './faceRig.js';
import {projectSkin} from './strain.js';
import { bindPoseCorrectives, applyPoseCorrectives } from './upperFit.js';
export { elbowWeights, upperFitDrivers, bindPoseCorrectives, applyPoseCorrectives } from './upperFit.js';
import { HairAnimation } from './hair.js';
import {
  applyAuthoredHairEdit,
  buildHair,
  searchLocks, transferHair, executeDesign, planForDesign, refineHairConstructionPlan,
  HairField,
  hairSurface,
  restoreAuthoredHair,
} from '@character-studio/hair-design';
export { hairlineDistances, evaluateHairline, projectHair, silhouetteOverlap, improvesHair, analyzeHairFlow, planForDesign, importHairBlueprint, exportHairBlueprint, buildHull, projectHull, yawDegrees, type Hull, regeneratePhotoHair, reconstructHairFromViews, type ReferenceHairObservation, type ReconstructionResult, applyUniversalHairControl, universalHairPresets } from '@character-studio/hair-design';
import {buildOutfit} from '@character-studio/outfit-design';
import {Equipment} from './equipment.js';
import { Earrings } from './earrings.js';
import { DesignedOutfit, outfitSignature } from './outfit.js';
export { outfitSignature } from './outfit.js';
export { HairAnimation, hairProfiles, restHairGeometry } from './hair.js';
export { PreviewWind, type WindProvider } from './wind.js';
import { composedPortrait } from './alexEyes.js';
import { FaceShaper } from './faceDesign.js';
import { changesPaint, FacePainter, paintsColor, planFace } from './facePaint.js';
export { FaceShaper } from './faceDesign.js';
import { isModeledFace, ModeledFace } from './modeledFace.js';
export { isModeledFace, ModeledFace } from './modeledFace.js';
export { paintFace, planFace } from './facePaint.js';
import { FacialAnimation } from './blink.js';
import { bindActions, rigFace } from './faceRig.js';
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
  PoseRig,
  isPerformance, profileFor,
  resolveCanonicalBoneName,
  resolveSocketParent,
  RestPoseMap,
  validateHumanoidRig,
} from '@character-studio/rigging';
import {
  AssetCapabilities,
  AssetCategory,
  AssetMetadata,
  AssetSlot,
  bodyMorphDefinitions,
  ANYA_SHOULDER_OFFSETS,
  BodyMorphKey,
  BodyPresetId,
  BodyProportionKey,
  CharacterConfig,
  CharacterConfigSchema,
  CharacterPose,
  getPresetById,
  defaultUpperClothing,
  FaceDesign,
  isAdultTemplate,
  isRiggedBody,
  faceDesignSchema,
  HairDesign,
  hairDesignSchema,
  AuthoredHairEdit,
  authoredHairEditSchema,
  UniversalHairDesign,
  universalHairDesignSchema,
  OutfitDesign,
  outfitDesignSchema,
  OUTFIT_PIECE_SLOT,
  OutfitPiece,
  RigidTransform,
  SECURITY_LIMITS,
  proportionLimits,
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
  /** AnatomyGuard's rig: every joint with its anatomical limits. Null on other skeletons. */
  readonly rig: PoseRig | null;
  /** Holds a pose. Pass `skip` for joints a playing clip owns. */
  pose(pose: CharacterPose | undefined, skip?: (id: string) => boolean): void;
  readonly object3D: THREE.Group;
  readonly config: CharacterConfig;
  readonly capabilities: AssetCapabilities;
  readonly animations: THREE.AnimationClip[];
  dependencies(): import('@character-studio/shared-types').Dependency[];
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
    options?: { version?: string; socket?: string; transform?: RigidTransform },
  ): Promise<void>;
  applyBodyMask(slot: AssetSlot, mask: BodyMask, verified: {bodyHash:string;assetHash:string}): void;
  removeAsset(slot: AssetSlot): void;
  setMorph(name: string, value: number): void;
  setProportions(proportions: Record<BodyProportionKey, number>): void;
  setHeight(heightMeters: number): void;
  setSkinTone(hexColor: string): void;
  /** Reshapes generated hair in place. Adding or removing a design needs loadCharacter. */
  setHairDesign(design: HairDesign): void;
  /** Reshapes universal blueprint hair in place. Adding or removing needs loadCharacter. */
  /** Propose changes on the current head without committing them to the scene. */
  refineCrop?(design:UniversalHairDesign):UniversalHairDesign;
  previewPhotoCut(source:HairDesign):void;
  transferPhotoCut(source:HairDesign,base:UniversalHairDesign):UniversalHairDesign;
  refinePlannedHair(design: UniversalHairDesign): UniversalHairDesign;
  setUniversalHairDesign(design: UniversalHairDesign): void;
  /** Applies or clears a non-destructive edit on the active authored hairstyle. */
  setAuthoredHairEdit(edit: AuthoredHairEdit | null): void;
  /** Fits generated hair again after body or clothing changes. Cheap when nothing changed. */
  refitHair(): void;
  /** Reshapes the face in place and regrows designed hair on it. Omit the design to restore the authored face. */
  setFaceDesign(design?: FaceDesign, options?: { /** Off while trying many faces. Call refitHair() at the end. */ refit?: boolean }): void;
  /** Re-tailors generated clothing in place. Adding or removing a piece needs loadCharacter. */
  measureOutfit?<V>(design:OutfitDesign,measure:(parts:Record<string,THREE.BufferGeometry>)=>V):V;
  setOutfitDesign(design: OutfitDesign): void;
  setMaterialProperty(slot: AssetSlot, property: string, value: unknown): void;
  getConfiguration(): CharacterConfig;
  getInstance(): CharacterInstance | null;
  dispose(): void;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

/** Registry category each equipment slot accepts. */
export const SLOT_CATEGORY: Readonly<Record<AssetSlot, AssetCategory>> = {
  body: 'body',
  face: 'face',
  hair: 'hair',
  eyes: 'eyes',
  upperClothing: 'upperClothing',
  lowerClothing: 'lowerClothing',
  footwear: 'footwear',
  accessories: 'accessories',
  weapon: 'weapons',
};

const MAX_ACCESSORIES = 16;
const OUTFIT_MASK = 'outfitDesign';

/** The designed piece standing in for a wardrobe slot, if any. */
function designedPiece(config: CharacterConfig, slot: string): OutfitPiece | undefined {
  const design = config.appearance.outfitDesign;
  return (Object.keys(OUTFIT_PIECE_SLOT) as OutfitPiece[]).find((piece) => design?.[piece] && OUTFIT_PIECE_SLOT[piece] === slot);
}

function supersededError(): DOMException {
  return new DOMException('Character load superseded', 'AbortError');
}

/**
 * SkinnedMesh caches an object-level bounding box on first use; it must be
 * invalidated after bones/morphs change or world-space measurements go stale.
 */
function invalidateSkinnedBounds(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
      // three types these as non-null, but null is the documented "recompute lazily" state.
      const skinned = obj as unknown as { boundingBox: THREE.Box3 | null; boundingSphere: THREE.Sphere | null };
      skinned.boundingBox = null;
      skinned.boundingSphere = null;
    }
  });
}

function measureUnscaledHeight(object: THREE.Object3D): number {
  object.updateMatrixWorld(true);
  invalidateSkinnedBounds(object);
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
  private rig: PoseRig | null = null;
  private lastPose: Parameters<PoseRig['apply']> = [undefined];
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
  /** A body's own base top, for the straps a closed top hides. */
  private readonly baseTop = new BodyVisibility((_material, mesh) => mesh.name.endsWith('_BaseTop'));
  private customShape = false;
  /** A morph changed since the height was last measured. */
  private shapeChanged = false;
  private designedHair: { mesh: THREE.Mesh; field: HairField; geometry: THREE.BufferGeometry; stale?: boolean } | null = null;
  private universalHair: { mesh: THREE.Mesh; field: HairField; geometry: THREE.BufferGeometry; stale?: boolean } | null = null;
  /** Hair assets that make room for a wider face, with their authored positions. */
  private readonly pushedHair = new Map<THREE.Mesh, Float32Array>();
  private growthRest = new WeakMap<THREE.Mesh, number[]>();
  private shaper: FaceShaper | null = null;
  private painter: FacePainter | null = null;
  /** The V3 bodies have a face of geometry instead of a painted one. */
  private modeled: ModeledFace | null = null;
  private equipment=new Equipment();
  private earrings: Earrings | null = null;
  private outfit: DesignedOutfit | null = null;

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

    const acquiredBody = await this.loader.acquire(bodyMeta, { signal: controller.signal });
    // Everything acquired for this attempt is released on any failure; release() is idempotent.
    const pendingSlots = new Map<string, { acquired: AcquiredAssetInstance; meta: AssetMetadata; socket?: string; transform?: RigidTransform }>();
    let committed = false;

    try {
      if (myGen !== this.generation || controller.signal.aborted) {
        throw supersededError();
      }

      // Validate rig before mutating active scene state
      const rigCheck = validateHumanoidRig(acquiredBody.scene, bodyMeta.boneMapping);
      if (!rigCheck.valid) {
        throw new Error(
          `Asset "${bodyMeta.id}" failed humanoid_v1 rig validation: ${rigCheck.errors.join(' | ')}`,
        );
      }

      config.slots.upperClothing ??= defaultUpperClothing(bodyMeta.id);

      // Acquire any equipped slot assets before swapping
      const slotEntries: Array<{ key: string; ref: { assetId: string; assetVersion: string; socket?: string; transform?: RigidTransform } | null }> = [
        { key: 'face', ref: config.slots.face },
        // A design replaces the hair asset. The slot stays in the config, so removing
        // the design brings the previous hairstyle back.
        { key: 'hair', ref: config.appearance.hairDesign || config.appearance.universalHairDesign ? null : config.slots.hair },
        { key: 'eyes', ref: config.slots.eyes },
        { key: 'upperClothing', ref: config.slots.upperClothing },
        { key: 'lowerClothing', ref: config.slots.lowerClothing },
        { key: 'footwear', ref: config.slots.footwear },
        { key: 'weapon', ref: config.slots.weapon },
        ...config.slots.accessories.map((acc, idx) => ({ key: `accessories:${idx}`, ref: acc })),
      ];
      // Designed clothing works the same way: the slot keeps its value and stays unloaded.
      for (const entry of slotEntries) if (designedPiece(config, entry.key)) entry.ref = null;

      for (const entry of slotEntries) {
        if (!entry.ref) continue;
        const slotMeta = this.registry.getById(entry.ref.assetId, entry.ref.assetVersion);
        if (!slotMeta) {
          throw new Error(
            `Missing slot asset "${entry.ref.assetId}" (version ${entry.ref.assetVersion}) for slot "${entry.key}".`,
          );
        }
        // Outer layers are cut for wardrobe tops and would cross a designed one.
        if (slotMeta.wardrobeLayer === 2 && config.appearance.outfitDesign?.top) continue;
        if (!slotMeta.gender.includes(config.gender)) {
          throw new Error(
            `Asset "${slotMeta.id}" in slot "${entry.key}" is incompatible with gender "${config.gender}".`,
          );
        }
        const slotName = (entry.key.startsWith('accessories:') ? 'accessories' : entry.key) as AssetSlot;
        if (slotMeta.category !== SLOT_CATEGORY[slotName]) {
          throw new Error(
            `Asset "${slotMeta.id}" (category ${slotMeta.category}) cannot be equipped in slot "${entry.key}".`,
          );
        }
        this.registry.assertCompatible(slotMeta, bodyMeta, config.body.preset);
        const acquiredSlot = await this.loader.acquire(slotMeta, { signal: controller.signal });
        pendingSlots.set(entry.key, {
          acquired: acquiredSlot,
          meta: slotMeta,
          socket: entry.ref.socket,
          transform: entry.ref.transform,
        });
      }

      if (myGen !== this.generation || controller.signal.aborted) {
        throw supersededError();
      }

      // Before a head is swapped in, so every head hangs on the same jaw.
      if (FaceShaper.supports(bodyMeta.id)) rigFace(acquiredBody.scene, ownedGeometry(acquiredBody));
      const headFit = config.slots.head
        ? replaceHead(acquiredBody.scene, bodyMeta.id, config.slots.head, ownedGeometry(acquiredBody))
        : undefined;

      if (bodyMeta.id === 'body_male_alex_v2' && (!config.slots.head || config.slots.head.assetId === 'original')) {
        refineAlexPortrait(acquiredBody.scene, ownedGeometry(acquiredBody), !!headFit);
      }

      // Safe swap: dispose previous character instance now that new assets are validated & ready
      this.releaseCurrentResources();

      const rootGroup = new THREE.Group();
      rootGroup.name = `Character_${config.characterId}`;
      acquiredBody.scene.userData.morphoraSlot='body';
      rootGroup.add(acquiredBody.scene);

      this.headFit = headFit;
      this.config = config;
      this.rootGroup = rootGroup;
      this.bodyInstance = acquiredBody;
      this.reference = this.newReference();
      if (bodyMeta.id === 'body_male_alex_v2') fitAlexArms(acquiredBody.scene, ownedGeometry(acquiredBody));
      else if ((FaceShaper.supports(bodyMeta.id) && !headFit) || isModeledFace(bodyMeta.id)) this.ownSkin(acquiredBody);
      acquiredBody.scene.updateMatrixWorld(true);
      acquiredBody.scene.traverse(node => {
        if (node instanceof THREE.Bone) this.reference.bindWorld.set(node, node.matrixWorld.clone());
        if (node instanceof THREE.Mesh && !Array.isArray(node.material) && node.material.name === 'mat_body_skin') {
          this.reference.sources.set(node, node.geometry);
        }
      });
      this.boneMap = rigCheck.boneMap;
      this.allBones = rigCheck.allBones;
      this.restPoseMap = captureRestBoneTransforms(rigCheck.boneMap);
      if (bodyMeta.id === 'body_female_anya_v2' || isAdultTemplate(bodyMeta.id)) {
        const preset = getPresetById(config.body.preset);
        for (const [key, value] of Object.entries(bodyMeta.defaultMorphs)) {
          config.body.morphs[key] ??= preset?.morphs[key as BodyMorphKey] ?? value;
        }
      }
      bindPoseCorrectives(acquiredBody.scene);

      // Measure unscaled height in neutral rest pose before applying proportions/height
      this.baseUnscaledHeight = measureUnscaledHeight(acquiredBody.scene);

      // Attach any equipped modular slots
      for (const [slotKey, pending] of pendingSlots.entries()) {
        this.attachSlotObject(slotKey, pending.acquired, pending.meta, pending.socket, pending.transform);
      }

      // Shape the head first. Designed hair grows from the finished surface below.
      if (config.appearance.faceDesign || isModeledFace(bodyMeta.id))
        this.shapeFace(config.appearance.faceDesign);
      const anatomy = this.resolveAnatomy();
      if (config.appearance.outfitDesign) this.attachDesignedOutfit(config.appearance.outfitDesign);
      this.hair = new HairAnimation(rootGroup);
      const composed = bodyMeta.id === 'body_male_alex_v2' && config.appearance.alexEyes === 'composed';
      if (composed) {
        acquiredBody.scene.traverse(node => {
          if (!(node instanceof THREE.Mesh)) return;
          for (const mat of Array.isArray(node.material) ? node.material : [node.material]) {
            if (mat.name !== 'mat_body_skin' || !mat.map) continue;
            this.eyeMap ??= composedPortrait(mat.map);
            mat.map = this.eyeMap;
          }
        });
      }
      this.face = new FacialAnimation(rootGroup, bodyMeta.id, Math.random, composed);

      this.face.anatomy = anatomy;
      // Compute authentic asset capabilities from the actual loaded GLB
      const discoveredMorphs = acquiredBody.discoveredMorphs;
      const morphDefinitions = bodyMeta.id === 'beast_hybrid_v1'
        ? bodyMeta.supportedMorphs.map(key => ({ key }))
        : bodyMorphDefinitions(bodyMeta.id);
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
        // Every body has a head bone, also those registered before this setting existed.
        supportedProportions: [...new Set([...bodyMeta.supportedProportions, 'headSize' as const])],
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
      // Hair grows on the finished shape, so it needs the morphs and proportions first.
      if (config.appearance.hairDesign) {
        this.attachDesignedHair(config.appearance.hairDesign);
        this.hair.rebind();
      } else if (config.appearance.universalHairDesign) {
        this.attachUniversalHair(config.appearance.universalHairDesign);
        this.hair.rebind();
      } else if (config.appearance.authoredHairEdit) {
        this.applyAuthoredHairEditToScene(config.appearance.authoredHairEdit);
        this.hair.rebind();
      }
      applySkinTone(rootGroup, config.appearance.skinTone);
      if (config.appearance.faceDesign) this.paintFace(config.appearance.faceDesign);
      if (isRiggedBody(bodyMeta.id)) {
        this.rig = new PoseRig(acquiredBody.scene, (node) => this.reference.locals.get(node) ?? node.matrix);
      }
      if (config.pose && (this.rig || this.face.anatomy)) this.holdPose(config.pose);

      const instance = this.buildInstanceHandle();
      this.currentInstance = instance;
      committed = true;
      return instance;
    } finally {
      if (!committed) {
        acquiredBody.release();
        for (const pending of pendingSlots.values()) pending.acquired.release();
      }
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

    if (slotKey === 'hair' && this.headFit) {
      const owned = ownedGeometry(acquired);
      acquired.scene.traverse(node => {
        if (node instanceof THREE.Mesh) this.headFit!.fit(node, owned);
      });
    }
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
        if (slotKey === 'upperClothing' || slotKey === 'lowerClothing') {
          const fitted = blendWaist(skinned);
          if (fitted) {
            ownedGeometry(acquired).push(fitted);
            skinned.geometry = fitted;
          }
        }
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
        if (this.headFit && resolved.bone.name === 'Head' && slotKey !== 'hair') {
          const anchor = resolved.offset.clone();
          anchor.y += this.headFit.pivot;
          container.position.add(this.headFit.shift(anchor));
        }
        if (transform) {
          container.position.add(new THREE.Vector3(...transform.position));
          container.rotation.set(...transform.rotation);
          container.scale.set(...transform.scale);
        }
        // A rigid crown accessory can arrive with an entire authoring rig.
        // Freeze that instance before mounting so animation tracks and camera
        // bounds cannot pick a second Head or Hips inside the accessory.
        if(slotKey.startsWith('accessories:')&&meta.defaultSocket==='socket_head_top'&&
          this.config?.slots.accessories[Number(slotKey.split(':')[1])]?.hairContact){
          freezeCrownSkin(acquired);
        }
        container.add(acquired.scene);
        resolved.bone.add(container);
      } else {
        this.rootGroup.add(acquired.scene);
      }
    }

    if (slotKey === 'lowerClothing' && (meta.id === 'alex_trousers' || meta.id === 'alex_trousers_v2' || meta.id.startsWith('alex_studio_'))) {
      this.showBaseShorts(false);
    }
    bindPoseCorrectives(acquired.scene);
    acquired.scene.userData.morphoraSlot=slotKey;
    acquired.scene.traverse(node=>{
      if(node instanceof THREE.Bone) this.reference.locals.set(node, node.matrix.clone());
    });
    this.slotInstances.set(slotKey, acquired);
    if (slotKey === 'upperClothing' || meta.wardrobeLayer === 2) this.syncOuterEase();
    if (slotKey === 'hair' || slotKey === 'upperClothing') this.syncHairFit();
    if (slotKey !== 'hair' && slotKey !== 'weapon') this.hairFitChanged();
  }

  // Measure the underlayer in bind space. Ignore sleeves and the hanging hood.
  private syncOuterEase(): void {
    const outer = Array.from(this.slotInstances.values()).find(i => i.metadata.wardrobeLayer === 2);
    if (!outer) return;
    const female = this.bodyInstance?.metadata.gender.includes('female');
    const scale = female ? .94 : 1;
    let depth = 0;
    let shoulderHeight = 0;
    this.slotInstances.get('upperClothing')?.scene.traverse(node => {
      if (!(node instanceof THREE.SkinnedMesh)) return;
      const p = node.geometry.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i) / scale;
        const x = Math.abs(p.getX(i)) / (female ? .91 : 1);
        if (x > .098 && x < .16 && Math.abs(p.getZ(i)) < .045)
          shoulderHeight = Math.max(shoulderHeight, y);
        if (y >= .92 && y <= 1.25 && Math.abs(p.getX(i)) < .12)
          depth = Math.max(depth, p.getZ(i));
      }
    });
    const ease = THREE.MathUtils.smoothstep(depth, female ? .102 : .113, female ? .124 : .13);
    outer.scene.traverse(node => {
      if (!(node instanceof THREE.SkinnedMesh)) return;
      const shoulder = node.morphTargetDictionary?.shoulderEase;
      if (shoulder !== undefined && node.morphTargetInfluences)
        node.morphTargetInfluences[shoulder] = THREE.MathUtils.smoothstep(shoulderHeight, 1.31, 1.347);
      const index = node.morphTargetDictionary?.outerEase;
      if (index !== undefined && node.morphTargetInfluences) node.morphTargetInfluences[index] = ease;
    });
  }

  /** Give this character its own skin geometry, so shaping never reaches the asset cache. */
  private ownSkin(body: AcquiredAssetInstance): void {
    const owned = ownedGeometry(body);
    body.scene.traverse((node) => {
      if (!(node instanceof THREE.SkinnedMesh) || Array.isArray(node.material) || node.material.name !== 'mat_body_skin') return;
      node.geometry = node.geometry.clone();
      owned.push(node.geometry);
    });
  }

  private resolveAnatomy(): FaceAnatomy | undefined {
    if (this.modeled) return this.modeled.anatomy;
    const id = this.config!.body.assetId,
      pack = headBinding(id);
    if (id === 'body_female_anya' || id === 'body_male_alex') {
      for (const [mesh, g] of this.reference.sources) {
        if (!(mesh instanceof THREE.SkinnedMesh)) continue;
        const joints = g.getAttribute('skinIndex'),
          weights = g.getAttribute('skinWeight');
        const head = mesh.skeleton.bones.findIndex((b) => b.name === 'Head');
        const vertices: number[] = [];
        for (let i = 0; i < joints.count; i++)
          for (let k = 0; k < 4; k++) {
            if (joints.getComponent(i, k) === head && weights.getComponent(i, k) > 0.25) {
              vertices.push(i);
              break;
            }
          }
        if (vertices.length) return bindPortrait(g, vertices, id);
      }
    }
    if (!pack || !FaceShaper.supports(id)) return;
    for (const [mesh, g] of this.reference.sources) {
      if (g.getAttribute('position').count !== pack.count) continue;
      const a = bindPortrait(
        g,
        pack.vertices,
        id,
        this.config!.appearance.faceDesign,
        this.config!.appearance.alexEyes === 'composed',
      );
      bindActions(mesh, a, pack.vertices);
      this.visibility.follow(true);
      return a;
    }
  }

  /** Returns true if the head surface moved. */
  private shapeFace(design: FaceDesign | undefined, express = true): boolean {
    this.releaseProjection();
    const id = this.bodyInstance?.metadata.id;
    if (id && isModeledFace(id)) {
      const modeled = (this.modeled ??= this.modelFace(id)),
        moved = modeled.shape(design),
        shapes = express && modeled.express();
      if (moved || shapes) this.visibility.follow(shapes);
      return moved;
    }
    if (!id || !FaceShaper.supports(id)) return false;
    if (!this.shaper) {
      const [skin] = this.reference.sources.values();
      if (!design || !skin) return false;
      this.shaper = new FaceShaper(skin, id);
    }
    const moved = this.shaper.apply(design);
    if (moved) {
      this.visibility.follow();
      this.pushHair(design);
    }
    return moved;
  }

  private modelFace(id: string): ModeledFace {
    const body = this.bodyInstance!, owned = ownedGeometry(body);
    return new ModeledFace(body.scene, id, (mesh) => {
      // Skin under clothes is drawn from a copy. Its original already belongs to this character.
      const source = this.reference.sources.get(mesh) ?? mesh.geometry;
      if (owned.includes(source)) return source;
      const copy = source.clone();
      owned.push(copy);
      mesh.geometry = copy;
      return copy;
    });
  }

  /** Moves side locks of hair assets out with the cheeks. Designed hair regrows instead. */
  private pushHair(design: FaceDesign | undefined): void {
    const shaper = this.shaper, pivot = this.boneMap.Head && this.reference.bindWorld.get(this.boneMap.Head);
    const wide = !!design && (design.jawWidth > 0 || design.cheekWidth > 0);
    if (!shaper || !pivot || this.designedHair || this.universalHair || (!wide && !this.pushedHair.size)) return;
    const meshes: [THREE.Mesh, AcquiredAssetInstance][] = [];
    const slot = this.slotInstances.get('hair'), body = this.bodyInstance!;
    slot?.scene.traverse((node) => { if (node instanceof THREE.Mesh) meshes.push([node, slot]); });
    if (!slot) body.scene.traverse((node) => { if (node instanceof THREE.Mesh && node.name.endsWith('_Hair')) meshes.push([node, body]); });
    // Rebinding while the hair is detached makes the springs hand back its rest geometry.
    const parents = meshes.map(([mesh]) => mesh.parent!);
    for (const [mesh] of meshes) mesh.removeFromParent();
    this.hair?.rebind();
    const toRest = pivot.clone(), toLocal = pivot.clone().invert(), p = new THREE.Vector3(), d = new THREE.Vector3();
    for (const [mesh, owner] of meshes) {
      let base = this.pushedHair.get(mesh);
      if (!base) {
        mesh.geometry = mesh.geometry.clone();
        ownedGeometry(owner).push(mesh.geometry);
        base = (mesh.geometry.getAttribute('position').array as Float32Array).slice();
        this.pushedHair.set(mesh, base);
      }
      const position = mesh.geometry.getAttribute('position'), local = !(mesh instanceof THREE.SkinnedMesh);
      for (let i = 0; i < position.count; i++) {
        p.fromArray(base, i * 3);
        if (wide) {
          if (local) p.applyMatrix4(toRest);
          p.add(shaper.pushHair(p, design!, d));
          if (local) p.applyMatrix4(toLocal);
        }
        position.setXYZ(i, p.x, p.y, p.z);
      }
      position.needsUpdate = true;
      mesh.geometry.computeBoundingBox();
      mesh.geometry.computeBoundingSphere();
    }
    meshes.forEach(([mesh], i) => parents[i]!.add(mesh));
    this.hair?.rebind();
  }

  private hangEarrings(design: FaceDesign | undefined): void {
    const head = this.boneMap.Head, bind = head && this.reference.bindWorld.get(head);
    if (!design?.earrings || !head || !bind) {
      this.earrings?.dispose();
      this.earrings = null;
      return;
    }
    let skin: THREE.SkinnedMesh | undefined;
    this.bodyInstance!.scene.traverse((node) => {
      if (node instanceof THREE.SkinnedMesh && [node.material].flat().some((m) => m.name === 'mat_body_skin') && (!skin || node.geometry.attributes.position!.count > skin.geometry.attributes.position!.count)) skin = node;
    });
    if (skin) (this.earrings ??= new Earrings()).apply(design.earrings, skin, head, bind);
  }

  private paintFace(design: FaceDesign | undefined): void {
    const body = this.bodyInstance;
    if (body && isModeledFace(body.metadata.id)) {
      if (!design && !this.modeled) return;
      this.face?.wear(design);
      this.hangEarrings(design);
      (this.modeled ??= this.modelFace(body.metadata.id)).apply(design);
      return;
    }
    if (!body || !FaceShaper.supports(body.metadata.id)) return;
    const maleStyle = design?.eyeStyle === 'male_ash_half_lidded_v1' || design?.eyeStyle === 'male_ocean_blue_half_lidded_v1';
    const eyeBody = maleStyle ? 'body_male_alex_v2' : 'body_female_anya_v2';
    if (design?.eyeStyle && body.metadata.id !== eyeBody) design = { ...design, eyeStyle: undefined };
    this.face?.wear(design);
    this.hangEarrings(design);
    if (!this.painter) {
      if (!changesPaint(design)) return;
      this.painter = new FacePainter(body.scene);
    }
    this.painter.apply(design);
    this.face?.followFace(design && changesPaint(design) ? planFace(design) : null);
  }

  setFaceDesign(design?: FaceDesign, { refit = true } = {}): void {
    if (!this.config || !this.bodyInstance) throw new Error('Load a character before shaping its face.');
    const parsed = design && faceDesignSchema.parse(design);
    const neck = this.config.appearance.faceDesign?.neckWidth ?? 0;
    if (JSON.stringify(parsed) === JSON.stringify(this.config.appearance.faceDesign)) return;
    if (parsed) this.config.appearance.faceDesign = parsed;
    else delete this.config.appearance.faceDesign;
    const moved = this.shapeFace(parsed, refit || !!this.lastPose[0]);
    if (this.face) this.face.anatomy = this.resolveAnatomy();
    this.paintFace(parsed);
    if (this.lastPose[0] && isPerformance(this.lastPose[0])) this.holdPose(...this.lastPose);
    if (!moved) return;
    invalidateSkinnedBounds(this.bodyInstance.scene);
    // The neck carries collars, so generated clothing is measured again.
    if (this.outfit && this.config.appearance.outfitDesign && neck !== (parsed?.neckWidth ?? 0)) {
      // Skin hidden by the clothes is missing from the drawn mesh. Measure the whole body.
      this.visibility.remove(OUTFIT_MASK);
      this.baseTop.clear();
      this.outfit.remeasure();
      this.tailorOutfit(this.config.appearance.outfitDesign);
    }
    this.hairFitChanged();
    if (refit) this.refitHair();
  }

  /** Measures the head, body and clothes that generated hair must rest on. */
  private measureHairField(): HairField | null {
    const head = this.boneMap.Head;
    const body = this.bodyInstance;
    if (!head || !body) return null;
    const meshes: THREE.SkinnedMesh[] = [];
    // A rigid head accessory may contain its own source skin. It must never
    // become a skull measurement, even when reached through the body tree.
    const mounted=new Set<THREE.Object3D>();
    for(const [slot,item] of this.slotInstances){
      if(slot.startsWith('accessories:') && item.metadata.defaultSocket==='socket_head_top'){
        item.scene.traverse(n=>mounted.add(n));
      }
    }
    // Clothing takes part so long hair rests on a hood or collar. Other hair never does.
    for (const [slot, item] of [['body', body] as const, ...this.slotInstances]) {
      if (slot === 'hair' || slot === 'weapon') continue;
      item.scene.traverse((node) => {
        if (mounted.has(node) || !(node instanceof THREE.SkinnedMesh) || node.name.endsWith('_Hair')) return;
        const material = Array.isArray(node.material) ? node.material[0] : node.material;
        if (/hair/i.test(material?.name ?? '')) return;
        meshes.push(node);
      });
    }
    // A designed collar takes part too.
    meshes.push(...(this.outfit?.collarMeshes() ?? []));
    const known = new Map<THREE.Object3D, THREE.Matrix4>();
    const rest = (node: THREE.Object3D): THREE.Matrix4 => {
      let world = known.get(node);
      if (!world) {
        world = (this.reference.locals.get(node) ?? node.matrix).clone();
        if (node.parent && node.parent !== this.rootGroup) world.premultiply(rest(node.parent));
        known.set(node, world);
      }
      return world;
    };
    // Regrowing during a motion must give the same hair as loading. Body shape comes
    // from the character; every other influence is a pose corrective, so use its first value.
    const now = meshes.map((mesh) => mesh.morphTargetInfluences?.slice());
    for (const mesh of meshes) {
      const live = mesh.morphTargetInfluences;
      if (!live) continue;
      const first = this.growthRest.get(mesh);
      if (!first) { this.growthRest.set(mesh, live.slice()); continue; }
      const shape = new Set(Object.entries(mesh.morphTargetDictionary ?? {})
        .filter(([name]) => name in this.config!.body.morphs).map(([, i]) => i));
      first.forEach((value, i) => { if (!shape.has(i)) live[i] = value; });
    }
    // Sample the unprojected skin, then restore the displayed performance.
    const projected = this.projected.length > 0;
    if (projected) this.releaseProjection();
    try {
      return new HairField(hairSurface(meshes, head, rest));
    } finally {
      meshes.forEach((mesh, i) => mesh.morphTargetInfluences?.splice(0, now[i]!.length, ...now[i]!));
      if (projected) this.holdPose(...this.lastPose);
    }
  }

  /** Grows an editable hair design on the head that is mounted right now. */
  private attachDesignedHair(design: HairDesign): void {
    const field = this.measureHairField();
    if (!field) return;
    const built = buildHair(design, field);
    const mesh = new THREE.Mesh(built.geometry, new THREE.MeshStandardMaterial({
      name: 'mat_hair_design', vertexColors: true, roughness: 0.62, metalness: 0,
    }));
    mesh.name = 'DesignedHair';
    mesh.userData.hairAnimation = { profile: built.profile };
    mesh.userData.morphoraSlot = 'hair';
    this.boneMap.Head!.add(mesh);
    // The hidden original keeps no springs, which would double the cost of every edit.
    this.bodyInstance!.scene.traverse((node) => {
      if (node.name.endsWith('_Hair')) node.userData.hairAnimation = { ...node.userData.hairAnimation, enabled: false };
    });
    this.designedHair = { mesh, field, geometry: built.geometry };
    this.syncHairFit();
  }

  /** Tailors generated clothing to the body that is mounted right now. */
  private attachDesignedOutfit(design: OutfitDesign): void {
    if (!this.rootGroup || !this.bodyInstance) return;
    const [body] = [...this.reference.sources.keys()].filter((m): m is THREE.SkinnedMesh => m instanceof THREE.SkinnedMesh)
      .sort((a, b) => b.geometry.getAttribute('position').count - a.geometry.getAttribute('position').count);
    if (!body) throw new Error('Generated clothing needs a body with a skin mesh.');
    this.outfit = new DesignedOutfit(body);
    this.rootGroup.add(this.outfit.object);
    if (design.bottom) this.showBaseShorts(false);
    this.tailorOutfit(design);
    bindPoseCorrectives(this.outfit.object);
  }

  private tailorOutfit(design: OutfitDesign): void {
    const outfit = this.outfit!, body = this.bodyInstance!.scene;
    this.equipment.fit(design.equipment??[],outfit.form,this.boneMap);
    outfit.tailor(design, {
      bottom: this.slotInstances.get('lowerClothing')?.scene ?? body,
      shoes: this.slotInstances.get('footwear')?.scene,
    });
    this.visibility.remove(OUTFIT_MASK);
    const skins = [...this.reference.sources];
    this.visibility.apply(body, OUTFIT_MASK, {
      preset: '', asset: OUTFIT_MASK, version: '1', bodyHash: '', assetHash: '',
      counts: skins.map(([, g]) => (g.index?.count ?? g.getAttribute('position').count) / 3),
      faces: skins.map(([mesh]) => (mesh === outfit.body ? outfit.covers : [])),
    });
    this.baseTop.clear();
    body.traverse((node) => {
      if (!(node instanceof THREE.Mesh) || !node.name.endsWith('_BaseTop')) return;
      this.baseTop.apply(body, OUTFIT_MASK, {
        preset: '', asset: OUTFIT_MASK, version: '1', bodyHash: '', assetHash: '', counts: [node.geometry.index.count / 3], faces: [outfit.straps(node.geometry, design)],
      });
    });
  }

  /** Score a proposed complete cut without mutating the worn meshes or hair. */
  measureOutfit<V>(design:OutfitDesign,measure:(parts:Record<string,THREE.BufferGeometry>)=>V):V{
    if(!this.outfit)throw Error('No mounted outfit');
    const {pieces}=buildOutfit(design,this.outfit.form);
    const parts:Record<string,THREE.BufferGeometry>={};
    for(const [key,piece] of Object.entries(pieces)){
      parts[key]=piece.cloth;
      if(piece.sash)parts.sash=piece.sash;
      if(piece.inner)parts.inner=piece.inner;
      if(piece.hardware)parts.hardware=piece.hardware;
    }
    try{return measure(parts);}
    finally{for(const geometry of Object.values(parts))geometry.dispose();}
  }

  setOutfitDesign(design: OutfitDesign): void {
    if (!this.outfit || !this.config) throw new Error('Load a character with an outfit design before editing it.');
    const parsed = outfitDesignSchema.parse(design);
    const current = this.config.appearance.outfitDesign;
    if (JSON.stringify(parsed) === JSON.stringify(current)) return;
    if (outfitSignature(parsed) !== outfitSignature(current)) throw new Error('Adding or removing a clothing piece needs loadCharacter.');
    this.tailorOutfit(parsed);
    this.config.appearance.outfitDesign = parsed;
    this.applyProportionsAndHeight();
    // Long hair rests on the collar, so a new collar moves it.
    if (JSON.stringify(parsed.top) !== JSON.stringify(current?.top)) {
      this.hairFitChanged();
      this.refitHair();
    }
  }

  setHairDesign(design: HairDesign): void {
    const hair = this.designedHair;
    if (!hair || !this.config) throw new Error('Load a character with a hair design before editing it.');
    const parsed = hairDesignSchema.parse(design);
    if (JSON.stringify(parsed) !== JSON.stringify(this.config.appearance.hairDesign)) this.growDesignedHair(parsed);
  }

  private growDesignedHair(design: HairDesign): void {
    const hair = this.designedHair!;
    if (hair.stale) hair.field = this.measureHairField() ?? hair.field;
    hair.stale = false;
    const built = buildHair(design, hair.field);
    // Refill the geometry the springs restore on rebind. The mesh object survives,
    // so outlines and the scene keep their references.
    hair.geometry.dispose();
    hair.geometry.copy(built.geometry);
    hair.mesh.userData.hairAnimation = { profile: built.profile };
    this.hair?.rebind();
    this.config!.appearance.hairDesign = design;
  }

  /** Grows a universal hair blueprint on the head that is mounted right now. */
  private attachUniversalHair(design: UniversalHairDesign): void {
    const field = this.measureHairField();
    if (!field || !this.boneMap.Head) return;
    const built = executeDesign(design, field);
    const mesh = new THREE.Mesh(built.geometry, new THREE.MeshStandardMaterial({
      name: 'mat_hair_design', vertexColors: true, roughness: 0.62, metalness: 0,
    }));
    mesh.name = 'UniversalHair';
    mesh.material.userData.cropProfile = {value: Number(!!design.cropFit)};
    mesh.userData.hairDesignId = design.id;
    mesh.userData.hairAnimation = { profile: built.profile };
    mesh.userData.morphoraSlot = 'hair';
    this.boneMap.Head.add(mesh);
    this.bodyInstance!.scene.traverse((node) => {
      if (node.name.endsWith('_Hair')) node.userData.hairAnimation = { ...node.userData.hairAnimation, enabled: false };
    });
    this.universalHair = { mesh, field, geometry: built.geometry };
    this.fitCrownAccessories();
    this.syncHairFit();
  }

  // Evaluate in Head space, so pose and world scale never enter the attachment.
  private fitCrownAccessories(){
    const head=this.boneMap.Head, hair=this.universalHair;
    if(!head || !hair) return;
    this.config?.slots.accessories.forEach((ref,index)=>{
      if(!ref.hairContact) return;
      const scene=this.slotInstances.get('accessories:'+index)?.scene;
      const mount=scene?.parent;
      if(!mount || !scene || mount.parent!==head) return;
      const {x,y,roll}=ref.hairContact;
      const normal=new THREE.Vector3(x,Math.max(0.3,Math.min(0.94,-y-0.15)),0.75).normalize();
      const ray=new THREE.Raycaster(hair.field.center.clone().addScaledVector(normal,0.34),normal.clone().negate());
      const proxy=new THREE.Mesh(hair.geometry,new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));
      const hit=ray.intersectObject(proxy,false)[0];
      proxy.material.dispose();
      mount.visible=!!hit;
      if(!hit) return;
      // The contact belongs to the rigid frame. A strap surrounds the
      // head, so centering its full bounds on the surface floats the lenses.
      mount.position.setScalar(0);
      mount.quaternion.identity();
      head.updateWorldMatrix(true,false);
      mount.updateMatrixWorld(true);
      const inverse=mount.matrixWorld.clone().invert();
      const bounds=new THREE.Box3(), frame=new THREE.Box3(), point=new THREE.Vector3();
      scene.traverse(node=>{
        if(!(node instanceof THREE.Mesh)) return;
        for(let i=0;i<node.geometry.attributes.position.count;i++){
          bounds.expandByPoint(node.getVertexPosition(i,point).applyMatrix4(node.matrixWorld).applyMatrix4(inverse));
          if(!Array.isArray(node.material)&&/frame/i.test(node.material.name))frame.expandByPoint(point);
        }
      });
      if(bounds.isEmpty()){mount.visible=false;return;}
      const surface=hit.face!.normal.clone();
      if(surface.dot(normal)<0) surface.negate();
      const axis=normal.clone().lerp(surface,0.35).normalize();
      mount.quaternion.setFromUnitVectors(new THREE.Vector3(0,0.72,0.694).normalize(),axis);
      mount.rotateZ(roll);
      const center=(frame.isEmpty()?bounds:frame).getCenter(point).applyQuaternion(mount.quaternion);
      mount.position.copy(hit.point).addScaledVector(axis,0.004).sub(center);
      mount.userData.hairContact={point:hit.point.toArray(),normal:surface.toArray(),roll};
    });
  }

  private getAuthoredHairMeshes(): THREE.Mesh[] {
    const meshes: THREE.Mesh[] = [];
    const slotHair = this.slotInstances.get('hair')?.scene;
    if (slotHair) {
      slotHair.traverse((node) => {
        if (node instanceof THREE.Mesh) meshes.push(node);
      });
      return meshes;
    }
    const body = this.bodyInstance?.scene;
    const original = body?.getObjectByName('AnyaBody_Hair') ?? body?.getObjectByName('AlexBody_Hair');
    if (original) {
      original.traverse((node) => {
        if (node instanceof THREE.Mesh) meshes.push(node);
      });
    }
    return meshes;
  }

  private applyAuthoredHairEditToScene(edit: AuthoredHairEdit | null): void {
    const meshes = this.getAuthoredHairMeshes();
    if (!meshes.length) return;
    const field = edit ? (this.measureHairField() ?? undefined) : undefined;
    for (const mesh of meshes) {
      if (!edit) restoreAuthoredHair(mesh);
      else applyAuthoredHairEdit(mesh, edit, field);
    }
  }

  /** Propose changes on the current head without committing them to the scene. */
  refineCrop(design:UniversalHairDesign){
    const hair=this.universalHair;
    if(!hair || !design.cropFit || !design.construction)return design;
    const views=design.construction.observations.filter(o=>o.mask).map(o=>({
      view:o.view,onHead:o.onHead,confidence:o.confidence,
      mask96:Uint8Array.from({length:9216},(_,k)=>(parseInt(o.mask![k>>2]!,16)>>(3-k%4))&1)
    }));
    const next=structuredClone(design);
    searchLocks(next,hair.stale?(this.measureHairField()??hair.field):hair.field,views);
    return next;
  }

  previewPhotoCut(source:HairDesign){
    const hair=this.universalHair;
    if(!hair) throw new Error('Photo comparison requires a mounted universal hairstyle');
    if(hair.stale){hair.field=this.measureHairField()??hair.field;hair.stale=false;}
    const built=buildHair(source,hair.field);
    hair.geometry.dispose();
    hair.geometry.copy(built.geometry);
    built.geometry.dispose();
    hair.mesh.userData.hairDesignId=null;
    this.hair?.rebind();
  }

  transferPhotoCut(source:HairDesign,base:UniversalHairDesign){
    if(!this.universalHair) throw new Error('No mounted hairstyle');
    return transferHair(source,this.universalHair.field,base);
  }

  refinePlannedHair(design:UniversalHairDesign){
    const hair=this.universalHair;
    if(!hair || !design.construction || design.transfer) return design;
    const plan=planForDesign(design);
    const front=design.construction.observations.find(o=>o.view==='front')?.measurements;
    const refined=refineHairConstructionPlan(plan,hair.stale?(this.measureHairField()??hair.field):hair.field,{
      relativeLength:plan.identity.relativeLength,widthRatio:front?.widthRatio,
      crownLiftRatio:front?.crownLiftRatio,partingWidth:front?.partingWidth,
      dominantFlowDeg:front?.dominantFlowDeg,napeTipCount:front?.napeTipCount,
    },{maxIterations:2});
    refined.bestBuild.geometry.dispose();
    return refined.improved?refined.bestPlan.blueprint:design;
  }

  setUniversalHairDesign(design: UniversalHairDesign): void {
    const hair = this.universalHair;
    if (!hair || !this.config) throw new Error('Load a character with a universal hair design before editing it.');
    const parsed = universalHairDesignSchema.parse(design);
    if (hair.mesh.userData.hairDesignId===parsed.id && JSON.stringify(parsed) === JSON.stringify(this.config.appearance.universalHairDesign)) return;
    if (hair.stale) hair.field = this.measureHairField() ?? hair.field;
    hair.stale = false;
    const built = executeDesign(parsed, hair.field);
    hair.geometry.dispose();
    hair.geometry.copy(built.geometry);
    built.geometry.dispose();
    this.fitCrownAccessories();
    hair.mesh.userData.hairDesignId=parsed.id;
    (hair.mesh.material as THREE.Material).userData.cropProfile.value=Number(!!parsed.cropFit);
    hair.mesh.userData.hairAnimation = { profile: built.profile };
    this.hair?.rebind();
    this.config.appearance.universalHairDesign = parsed;
  }

  setAuthoredHairEdit(edit: AuthoredHairEdit | null): void {
    if (!this.config) throw new Error('No character loaded.');
    const parsed = edit ? authoredHairEditSchema.parse(edit) : null;
    const meshes = this.getAuthoredHairMeshes();
    // HairAnimation.rebind() releases its saved rest buffer before scanning.
    // Release first with these meshes disabled, apply the edit to the clean rest
    // geometry, then restore animation state and rebind onto the edited buffer.
    const saved = meshes.map((m) => ({
      mesh: m,
      had: 'hairAnimation' in m.userData,
      prev: m.userData.hairAnimation,
    }));
    for (const entry of saved) {
      entry.mesh.userData.hairAnimation = { ...entry.prev, enabled: false };
    }
    this.hair?.rebind();
    this.applyAuthoredHairEditToScene(parsed);
    for (const entry of saved) {
      if (entry.had) entry.mesh.userData.hairAnimation = entry.prev;
      else delete entry.mesh.userData.hairAnimation;
    }
    this.hair?.rebind();
    if (parsed) this.config.appearance.authoredHairEdit = parsed;
    else delete this.config.appearance.authoredHairEdit;
  }

  /** The body or clothes changed shape. refitHair or the next hair edit measures them again. */
  private hairFitChanged(): void {
    if (this.designedHair) this.designedHair.stale = true;
    if (this.universalHair) this.universalHair.stale = true;
  }

  /** Regrows generated hair if the body or clothes changed since it was fitted. */
  refitHair(): void {
    if (this.modeled?.express()) {
      this.visibility.follow(true);
      if (this.face) this.face.anatomy = this.modeled.anatomy;
    }
    const design = this.config?.appearance.hairDesign;
    if (this.designedHair?.stale && design) this.growDesignedHair(design);
    const universal = this.config?.appearance.universalHairDesign;
    if (this.universalHair?.stale && universal) {
      this.universalHair.field=this.measureHairField() ?? this.universalHair.field;
      const built = executeDesign(universal, this.universalHair.field);
      this.universalHair.stale = false;
      this.universalHair.geometry.dispose();
      this.universalHair.geometry.copy(built.geometry);
      this.fitCrownAccessories();
      this.universalHair.mesh.userData.hairAnimation = { profile: built.profile };
      this.hair?.rebind();
    }
  }

  private syncHairFit(): void {
    const hair = this.designedHair || this.universalHair ? undefined : this.slotInstances.get('hair');
    const body = this.bodyInstance?.scene;
    const original = body?.getObjectByName('AnyaBody_Hair') ?? body?.getObjectByName('AlexBody_Hair');
    if (original) original.visible = !hair && !this.designedHair && !this.universalHair;
    const topId = this.slotInstances.get('upperClothing')?.metadata.id;
    const hasHood = topId === 'ridgeline_hoodie_anya' || topId === 'anya_hoodie_v2' || topId === 'anya_studio_circuit_v2' || topId === 'anya_studio_garden_v2';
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
      if (meta && !this.registry.isCompatibleWithPreset(meta, preset.id)) this.removeAsset('lowerClothing');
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
      this.visibility.clear(OUTFIT_MASK);
      this.customShape = false;
      Object.assign(this.config, nextConfig);
      this.hairFitChanged();
      // Leave animation correctives to their drivers. Body sliders are absolute.
      for (const morph of this.capabilities!.supportedMorphs) {
        this.applyMorphToScene(morph, nextConfig.body.morphs[morph] ?? 0);
      }
      this.applyProportionsAndHeight();
      this.refitHair();
      return;
    }

    await this.loadCharacter(nextConfig);
  }

  async setAsset(
    slot: AssetSlot,
    assetId: string,
    options?: { version?: string; socket?: string; transform?: RigidTransform },
  ): Promise<void> {
    if (!this.config || !this.rootGroup) {
      throw new Error('Cannot set asset before loading a base character.');
    }
    const meta = this.registry.getById(assetId,options?.version);
    if (!meta) {
      throw new Error(`Asset "${assetId}" is not registered.`);
    }
    if (!meta.gender.includes(this.config.gender)) {
      throw new Error(`Asset "${assetId}" is incompatible with gender "${this.config.gender}".`);
    }
    if (meta.category !== SLOT_CATEGORY[slot]) {
      throw new Error(
        `Asset "${assetId}" (category ${meta.category}) cannot be equipped in slot "${slot}".`,
      );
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

    this.registry.assertCompatible(meta,this.bodyInstance!.metadata,this.config.body.preset);
    const ref = {
      assetId: meta.id,
      assetVersion: meta.version,
      socket: options?.socket,
      transform: options?.transform,
    };

    if (slot === 'accessories' && this.config.slots.accessories.length >= MAX_ACCESSORIES) {
      throw new Error(`Cannot equip more than ${MAX_ACCESSORIES} accessories.`);
    }

    if (slot !== 'accessories' && designedPiece(this.config, slot)) {
      // Remembered for when the design is removed.
      this.config.slots[slot] = ref;
      return;
    }

    const gen = this.generation;
    const acquired = await this.loader.acquire(meta);
    // A newer loadCharacter/dispose may have replaced the scene while we waited.
    if (gen !== this.generation || !this.config || !this.rootGroup) {
      acquired.release();
      throw supersededError();
    }

    if (slot === 'accessories') {
      this.config.slots.accessories.push(ref);
      const key = `accessories:${this.config.slots.accessories.length - 1}`;
      this.attachSlotObject(key, acquired, meta, ref.socket, ref.transform);
    } else {
      this.detachAsset(slot);
      this.config.slots[slot] = ref;
      this.attachSlotObject(slot, acquired, meta, ref.socket, ref.transform);
      if (slot === 'hair') this.pushHair(this.config.appearance.faceDesign);
      if (slot === "hair" || slot === "upperClothing") this.hair?.rebind();
    }
    // Keep shared body-shape morphs in sync on the freshly attached asset.
    for (const [name, value] of Object.entries(this.config.body.morphs)) {
      if (this.capabilities?.supportedMorphs.some((key) => key === name)) this.applyMorphToScene(name, value);
    }
    this.refitHair();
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
    this.detachAsset(slot);
    this.refitHair();
  }

  private detachAsset(slot: AssetSlot): void {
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
      this.hairFitChanged();
      return;
    }
    const existing = this.slotInstances.get(slot);
    if (existing) {
      existing.scene.parent?.remove(existing.scene);
      existing.release();
      this.slotInstances.delete(slot);
      if (slot !== 'hair' && slot !== 'weapon') this.hairFitChanged();
    }
    if (slot === 'hair' || slot === 'upperClothing') this.syncHairFit();
    if (slot === 'lowerClothing') this.showBaseShorts(!this.config.appearance.outfitDesign?.bottom);
    this.config.slots[slot] = null;
    if (slot === 'upperClothing') this.syncOuterEase();
    if (slot === 'hair' || slot === 'upperClothing') this.hair?.rebind();
  }

  setMorph(name: string, value: number): void {
    if (!this.config || !this.bodyInstance || !this.capabilities) return;
    if (!Number.isFinite(value)) return;
    if (!this.capabilities.supportedMorphs.some((key) => key === name)) {
      console.warn("Unsupported body morph", this.config.body.assetId, name);
      return;
    }
    const clamped = clamp(value, SECURITY_LIMITS.minMorphValue, SECURITY_LIMITS.maxMorphValue);
    this.visibility.clear(OUTFIT_MASK);
    this.customShape = true;
    if (this.config.body.morphs[name] !== clamped) {
      this.shapeChanged = true;
      this.hairFitChanged();
    }
    this.config.body.morphs[name] = clamped;
    this.applyMorphToScene(name, clamped);
    if (name === 'shoulderWidth' || name === 'shoulderSlope') this.alignAnyaShoulders();
  }

  setProportions(proportions: Record<BodyProportionKey, number>): void {
    if (!this.config) return;
    const current = this.config.body.proportions;
    const next = (key: BodyProportionKey): number => {
      const value = proportions?.[key];
      return typeof value === 'number' && Number.isFinite(value)
        ? clamp(value, ...proportionLimits(key))
        : current[key] ?? 1;
    };
    const clamped: Record<BodyProportionKey, number> = {
      torsoProportion: next('torsoProportion'),
      armProportion: next('armProportion'),
      legProportion: next('legProportion'),
      neckProportion: next('neckProportion'),
      headSize: next('headSize'),
      handSize: next('handSize'),
      footSize: next('footSize'),
    };
    this.visibility.clear(OUTFIT_MASK);
    this.customShape = true;
    // An unrelated edit must not drop an animated character back to its rest pose.
    if (!this.shapeChanged && (Object.keys(clamped) as BodyProportionKey[]).every((key) => clamped[key] === (current[key] ?? 1))) return;
    this.hairFitChanged();
    this.config.body.proportions = clamped;
    this.applyProportionsAndHeight();
  }

  private projected: (()=>void)[]=[];
  private releaseProjection(){
    for(const restore of this.projected)restore();
    this.projected.length=0;
  }

  private holdPose(pose: CharacterPose | undefined, skip?: (id: string) => boolean): void {
    this.releaseProjection();
    this.lastPose = [pose, skip];
    this.rig?.apply(pose, skip);
    this.face?.pose(pose?.face);
    if(!this.rootGroup || !this.bodyInstance || !profileFor(this.bodyInstance.metadata.id))return;
    const performing=pose && isPerformance(pose);
    if(performing)this.rootGroup.updateMatrixWorld(true);
    for(const asset of [this.bodyInstance,this.slotInstances.get('upperClothing')]){
      if(!asset)continue;
      asset.scene.traverse(node=>{
        if(!(node instanceof THREE.SkinnedMesh))return;
        applyPoseCorrectives(node);
        if(!performing)return;
        // The visibility service owns the masked body. Isolate clothing once per asset.
        if (asset !== this.bodyInstance) {
          const owned = ownedGeometry(asset);
          if (!owned.includes(node.geometry)) owned.push(node.geometry = node.geometry.clone());
        }
        const restore=projectSkin(node);
        if(restore)this.projected.push(restore);
      });
    }
  }

  setHeight(heightMeters: number): void {
    if (!this.config || !Number.isFinite(heightMeters)) return;
    const height = clamp(heightMeters, SECURITY_LIMITS.minHeightMeters, SECURITY_LIMITS.maxHeightMeters);
    if (!this.shapeChanged && this.config.body.height === height) return;
    this.hair?.reset();
    this.config.body.height = height;
    this.applyProportionsAndHeight();
  }

  setSkinTone(hexColor: string): void {
    if (!this.config || !this.rootGroup) return;
    const changed = this.config.appearance.skinTone !== hexColor;
    applySkinTone(this.rootGroup, hexColor);
    this.config.appearance.skinTone = hexColor;
    // Face colours are corrected for the skin tint they are drawn under.
    const face = this.config.appearance.faceDesign;
    if (changed && face && paintsColor(face)) this.paintFace(face);
  }

  setMaterialProperty(slot: AssetSlot, property: string, value: unknown): void {
    if (slot === 'accessories') {
      for (const [key, inst] of this.slotInstances.entries()) {
        if (key.startsWith('accessories:')) applyMaterialProp(inst.scene, property, value);
      }
      return;
    }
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
    if (this.outfit) applyOn(this.outfit.object);
  }

  private applyProportionsAndHeight(): void {
    if (!this.config || !this.rootGroup || !this.bodyInstance) return;
    this.releaseProjection();
    this.shapeChanged = false;

    // The body is measured standing at rest. The pose comes back below.
    this.rig?.apply(undefined);
    applySkeletalProportions(this.boneMap, this.restPoseMap, this.config.body.proportions);
    this.alignAnyaShoulders();

    // Establish body scale independently of attached wardrobe and debug overlays.
    // Generated hair hangs on the head bone: a tall spike must not shrink the character.
    const hair = this.designedHair?.mesh;
    hair?.removeFromParent();
    this.rootGroup.scale.setScalar(1);
    this.rootGroup.position.set(0, 0, 0);
    this.rootGroup.updateMatrixWorld(true);
    invalidateSkinnedBounds(this.rootGroup);

    // Snapshot adjusted local transforms before the animation mixer runs.
    this.bodyInstance.scene.traverse(node => this.reference.locals.set(node, node.matrix.clone()));
    const restBox = new THREE.Box3().setFromObject(this.bodyInstance.scene);
    const currentNominalHeight =
      !restBox.isEmpty() && restBox.max.y - restBox.min.y > 0.2
        ? restBox.max.y - restBox.min.y
        : this.baseUnscaledHeight;

    const scaleFactor = this.config.body.height / currentNominalHeight;
    this.rootGroup.scale.setScalar(scaleFactor);
    this.rootGroup.updateMatrixWorld(true);
    invalidateSkinnedBounds(this.rootGroup);

    // Ground feet cleanly at Y = 0
    const box = new THREE.Box3().setFromObject(this.bodyInstance.scene);
    if (!box.isEmpty() && Number.isFinite(box.min.y)) {
      // Designed soles go under the feet, not into the floor.
      const lift = (this.outfit?.lift ?? 0) * scaleFactor * this.config.body.proportions.footSize;
      this.rootGroup.position.y = lift - box.min.y;
      this.rootGroup.updateMatrixWorld(true);
    }
    this.reference.locals.set(this.rootGroup,this.rootGroup.matrix.clone());
    if (hair) this.boneMap.Head?.add(hair);
    this.holdPose(...this.lastPose);
  }

  private buildInstanceHandle(): CharacterInstance {
    const rootGroup = this.rootGroup!;
    let lastConfig = this.config!;
    const capabilities = this.capabilities!;
    const bodyInst = this.bodyInstance!;
    const boneMap = this.boneMap;
    const allBones = this.allBones;

    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const assembler = this;
    return {
      bodyReference: this.reference,
      hair: this.hair!,
      face: this.face!,
      rig: this.rig,
      pose: (pose, skip) => this.holdPose(pose, skip),
      object3D: rootGroup,
      // Live view: tracks in-place edits (setBody/setMorph/...) while this
      // instance is current, and freezes at its last state once replaced.
      get config(): CharacterConfig {
        if (assembler.currentInstance?.object3D === rootGroup && assembler.config) {
          lastConfig = assembler.config;
        }
        return lastConfig;
      },
      capabilities,
      animations: bodyInst.animations,
      dependencies: () => {
        const sources=new Map(this.slotInstances);
        sources.set('body',bodyInst);
        return Array.from(sources, ([slot,{metadata:m,sha256}])=>({
          slot,id:m.id,version:m.version,sha256,topology:'glb-sha256:'+sha256,rig:m.rigVersion,
          approval:m.assetQuality==='temporary_dev'?'review' as const:'unverified' as const,
          source:m.license.source,
          fit:m.category==='upperClothing'||m.category==='lowerClothing'
            ? {body:bodyInst.sha256,rig:m.rigVersion,profile:'assembled-v1'}:undefined,
        }));
      },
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
        invalidateSkinnedBounds(rootGroup);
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

  private eyeMap?: THREE.Texture;
  private headFit?: ReturnType<typeof replaceHead>;

  private releaseCurrentResources(): void {
    this.releaseProjection();
    this.painter?.dispose();
    this.painter = null;
    this.modeled?.dispose();
    this.modeled = null;
    this.rig = null;
    this.lastPose = [undefined];
    this.shaper = null;
    this.pushedHair.clear();
    this.eyeMap?.dispose();
    this.eyeMap = undefined;
    this.headFit = undefined;
    this.visibility.clear();
    this.baseTop.clear();
    this.customShape = false;
    if (this.bodyInstance) {
      this.hair?.dispose();
      this.hair = null;
      this.face?.dispose();
      this.face = null;
      if (this.designedHair) {
        this.designedHair.mesh.removeFromParent();
        this.designedHair.geometry.dispose();
        (this.designedHair.mesh.material as THREE.Material).dispose();
        this.designedHair = null;
      }
      if (this.universalHair) {
        this.universalHair.mesh.removeFromParent();
        this.universalHair.geometry.dispose();
        (this.universalHair.mesh.material as THREE.Material).dispose();
        this.universalHair = null;
      }
      this.earrings?.dispose();
      this.earrings = null;
      this.equipment.dispose();
      this.outfit?.dispose();
      this.outfit = null;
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

function freezeCrownSkin(asset:AcquiredAssetInstance){
  const scene=asset.scene,skins:THREE.SkinnedMesh[]=[],roots:THREE.Bone[]=[];
  scene.updateMatrixWorld(true);
  scene.traverse(node=>{
    if(node instanceof THREE.SkinnedMesh)skins.push(node);
    if(node instanceof THREE.Bone && !(node.parent instanceof THREE.Bone))roots.push(node);
  });
  if(!skins.length)return;
  const owned=ownedGeometry(asset);
  const local=scene.matrixWorld.clone().invert(),point=new THREE.Vector3();
  for(const skin of skins){
    const geometry=skin.geometry.clone();
    owned.push(geometry);
    const position=geometry.getAttribute('position');
    for(let i=0;i<position.count;i++){
      skin.getVertexPosition(i,point).applyMatrix4(skin.matrixWorld).applyMatrix4(local);
      position.setXYZ(i,point.x,point.y,point.z);
    }
    geometry.deleteAttribute('skinWeight');
    geometry.deleteAttribute('skinIndex');
    geometry.morphAttributes={};
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    const mesh=new THREE.Mesh(geometry,skin.material);
    mesh.name=skin.name;
    mesh.userData={...skin.userData};
    mesh.castShadow=skin.castShadow;
    mesh.receiveShadow=skin.receiveShadow;
    scene.add(mesh);
    skin.removeFromParent();
  }
  for(const root of roots)root.removeFromParent();
}

const geometryByAsset = new WeakMap<AcquiredAssetInstance, THREE.BufferGeometry[]>();
function ownedGeometry(asset: AcquiredAssetInstance) {
  const existing = geometryByAsset.get(asset);
  if (existing) return existing;
  const owned: THREE.BufferGeometry[] = [];
  geometryByAsset.set(asset, owned);
  const release = asset.release;
  asset.release = () => {
    geometryByAsset.delete(asset);
    for (const geometry of owned.splice(0)) geometry.dispose();
    release();
  };
  return owned;
}

export { rubyDoll, drawRubyDoll } from './rubyDoll.js';
export { pinkDoll, drawPinkDoll } from './pinkDoll.js';

export { ashEyes, drawAshEyes } from './ashEyes.js';
export { oceanEyes, drawOceanEyes } from './oceanEyes.js';

// Studio commands invoked by AI agents through the MCP bridge. Every handler
// validates its arguments, goes through the same store actions as the UI, and
// returns plain JSON.
import { sheetCommands } from '../sheets/commands';
import {
  BODY_MORPH_DEFINITIONS,
  BODY_PRESETS,
  BODY_PROPORTION_DEFINITIONS,
  BodyMorphKeySchema,
  BodyProportionKeySchema,
  CharacterLookSchema,
  HexColorSchema,
  SECURITY_LIMITS,
  SKIN_TONE_SWATCHES,
  anatomyJoints,
  bodyPoseIds,
  bottomKinds,
  copySide,
  editFaceDesign,
  editHairDesign,
  editOutfitDesign,
  editPose,
  expressionIds,
  expressions,
  faceChannels,
  faceControls,
  getPresetById,
  hairControls,
  hairFringes,
  hairPreset,
  hairPresets,
  hairStyles,
  handJoints,
  handPoseIds,
  jointIds,
  mirrorPose,
  outfitPresets,
  poseClipSchema,
  restPose,
  restyleHair,
  supportsFaceDesign,
  shoeKinds,
  topClosures,
  topCollars,
  topKinds,
  type BodyMorphKey,
  type BodyPresetId,
  type BodyProportionKey,
  type CharacterConfig,
  type CharacterPose,
  type Gender,
  type HairStyleId,
  type PoseClip,
  type PosePatch,
  isRiggedBody,
} from '@character-studio/shared-types';
import { projectJson } from '../runtime/exporting';
import { exportCurrentCharacterGlb } from '../runtime/runtimeBridge';
import { GENERATED, seekMotion, useMotion } from '../runtime/alexMotion';
import { generate, generatorStatus, playSomaMotion } from '../runtime/generators';
import { PROP_PLACEMENTS, isPropPlacement, propManager } from '../runtime/props';
import { changeBodyPreset, changeGender, enterStudio, listClothing } from '../runtime/studioActions';
import { useCreatorStore, type CameraViewPreset } from '../store/useCreatorStore';
import { limbs, type Limb } from '@character-studio/rigging';
import { Vector3 } from 'three';
import { libraryPose, playPoses, posedCharacter, removeAnimation, runMovementCheck, savedPose, setClip, setPose, usePosing } from '../runtime/posing';
import { captureViewport, getViewport, waitForCameraToSettle } from './viewportHandle';
import { navigate, parseRoute } from '../site/router';
import { reconstructPhotoHair, tintPhotoHair } from '../photo/referenceHair';
import { analyzePictures, applyCharacter, describeFit, describeScores, planCharacter, scoreViews } from '../photo/photoCharacter';
import { describeRules } from '../photo/rules';
import { PICTURE_VIEWS } from '../photo/pictures';
import { setTissue, tissueAccessNow, tissueNow, type TissuePatch } from '../document/tissueGate';
import { describeMatch } from '../photo/wardrobe';

type Args = Record<string, unknown>;
export type CommandHandler = (args: Args) => Promise<unknown>;

const VIEWS: CameraViewPreset[] = [
  'front', 'left', 'right', 'back', 'threeQuarterLeft', 'threeQuarterRight', 'top', 'face', 'upperBody', 'fullBody',
];
const BLOB_ID = /^[a-f0-9-]{36}$/;
const BRIDGE = '/__morphora/agent';

class CommandError extends Error {}

function fail(message: string): never {
  throw new CommandError(message);
}

function optionalNumber(args: Args, key: string): number | undefined {
  const value = args[key];
  if (value === undefined) return undefined;
  if (typeof value !== 'number' || !Number.isFinite(value)) fail(`"${key}" must be a finite number.`);
  return value;
}

function optionalString(args: Args, key: string): string | undefined {
  const value = args[key];
  if (value === undefined) return undefined;
  if (typeof value !== 'string') fail(`"${key}" must be a string.`);
  return value;
}

function numberRecord(args: Args, key: string): Record<string, number> | undefined {
  const value = args[key];
  if (value === undefined) return undefined;
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(`"${key}" must be an object of numbers.`);
  for (const [k, v] of Object.entries(value)) {
    if (typeof v !== 'number' || !Number.isFinite(v)) fail(`"${key}.${k}" must be a finite number.`);
  }
  return value as Record<string, number>;
}

const CLIPS = ['Rest', 'Idle', 'Walk_Forward', 'Run_Forward', 'Sprint_Forward', 'Jump'];

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Waits until the viewport has finished (re)loading the character. */
export async function waitForStudioIdle(timeoutMs = 30_000): Promise<void> {
  const started = Date.now();
  await sleep(50);
  while (useCreatorStore.getState().isLoadingCharacter && Date.now() - started < timeoutMs) {
    await sleep(60);
  }
}

/** The viewport picks up motion changes on its next frames. */
async function waitForMotion(): Promise<void> {
  const started = Date.now();
  do await sleep(80);
  while (useMotion.getState().seek !== null && Date.now() - started < 15_000);
}

async function ensureStudio(gender?: Gender): Promise<void> {
  // The agent may reach a tab that is showing the landing page.
  if (typeof window !== 'undefined' && parseRoute(window.location.hash) !== 'studio') {
    navigate('studio');
    await sleep(200);
  }
  const state = useCreatorStore.getState();
  if (state.hasEnteredStudio) return;
  await enterStudio(gender ?? state.config.gender);
  await sleep(150);
  await waitForStudioIdle();
}

function characterSummary(config: CharacterConfig) {
  return {
    name: config.name,
    gender: config.gender,
    preset: config.body.preset,
    bodyAsset: `${config.body.assetId}@${config.body.assetVersion}`,
    heightMeters: config.body.height,
    morphs: config.body.morphs,
    proportions: config.body.proportions,
    skinTone: config.appearance.skinTone,
    look: config.appearance.look ?? 'anime',
    upperClothing: config.slots.upperClothing?.assetId ?? null,
    lowerClothing: config.slots.lowerClothing?.assetId ?? null,
    hair: config.appearance.hairDesign ? 'designed' : (config.slots.hair?.assetId ?? 'default'),
    hairDesign: config.appearance.hairDesign ?? null,
    faceDesign: config.appearance.faceDesign ?? null,
    outfitDesign: config.appearance.outfitDesign ?? null,
  };
}

async function fetchBlob(blobId: unknown): Promise<Blob> {
  if (typeof blobId !== 'string' || !BLOB_ID.test(blobId)) fail('Invalid upload id.');
  const response = await fetch(`${BRIDGE}/blobs/${blobId}`);
  if (!response.ok) fail('The upload expired. Retry the tool call.');
  return response.blob();
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the image.'));
    reader.readAsDataURL(blob);
  });
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

async function resolveClothing(category: 'upperClothing' | 'lowerClothing', assetId: string) {
  const options = await listClothing(category);
  const match = options.find((item) => item.id === assetId);
  if (!match) {
    fail(
      `"${assetId}" is not available as ${category} for the current body. Options: ${options.map((o) => o.id).join(', ') || 'none'}.`,
    );
  }
  return match;
}

export const COMMANDS: Record<string, CommandHandler> = {
  async get_state() {
    const state = useCreatorStore.getState();
    return {
      studioOpen: state.hasEnteredStudio,
      loading: state.isLoadingCharacter,
      error: state.errorMessage,
      character: characterSummary(state.config),
      characterId: state.config.characterId,
      unsavedChanges: state.hasUnsavedChanges,
      canUndo: state.undoStack.length > 0,
      canRedo: state.redoStack.length > 0,
      supportedMorphs: state.capabilities?.supportedMorphs ?? null,
      unsupportedMorphs: state.capabilities?.unsupportedMorphs ?? null,
      props: state.props,
      referenceImage: state.reference ? { name: state.reference.name } : null,
    };
  },

  async list_assets() {
    const { config } = useCreatorStore.getState();
    const [upper, lower] = await Promise.all([listClothing('upperClothing'), listClothing('lowerClothing')]);
    return {
      presets: BODY_PRESETS.map((p) => ({ id: p.id, gender: p.gender, name: p.name, description: p.description, heightMeters: p.defaultHeight })),
      clothingForCurrentBody: {
        gender: config.gender,
        upperClothing: upper.map((a) => ({ id: a.id, name: a.name })),
        lowerClothing: lower.map((a) => ({ id: a.id, name: a.name })),
        note: 'Clothing depends on gender and preset; call again after changing them.',
      },
      morphs: BODY_MORPH_DEFINITIONS.map((m) => ({ key: m.key, label: m.label, min: m.min, max: m.max, default: m.defaultValue, description: m.description })),
      proportions: BODY_PROPORTION_DEFINITIONS.map((p) => ({ key: p.key, label: p.label, min: p.min, max: p.max, default: p.defaultValue })),
      heightMeters: { min: SECURITY_LIMITS.minHeightMeters, max: SECURITY_LIMITS.maxHeightMeters },
      skinToneSwatches: SKIN_TONE_SWATCHES,
      looks: CharacterLookSchema.options,
      hair: {
        styles: hairStyles.map((id) => ({ id, label: hairPresets[id].label })),
        fringes: hairFringes,
        settings: Object.entries(hairControls).map(([key, { label, min, max, unit }]) => ({ key, label, min, max, unit })),
      },
      face: Object.entries(faceControls).map(([key, { label, low, high }]) => ({ key, label, min: -1, max: 1, low, high })),
      outfitDesign: {
        top: { kinds: topKinds, collars: topCollars, closures: topClosures },
        bottom: { kinds: bottomKinds },
        shoes: { kinds: shoeKinds },
        presets: outfitPresets,
        note: 'Numbers run 0..1. Edit with morphora_design_outfit.',
      },
      views: VIEWS,
      propPlacements: PROP_PLACEMENTS.map(({ id, label, defaultSize }) => ({ id, label, defaultSizeMeters: defaultSize })),
    };
  },

  async update_character(args) {
    const gender = optionalString(args, 'gender');
    if (gender !== undefined && gender !== 'male' && gender !== 'female') fail('"gender" must be "male" or "female".');
    const preset = optionalString(args, 'preset');
    const name = optionalString(args, 'name');
    const height = optionalNumber(args, 'height');
    const skinTone = optionalString(args, 'skinTone');
    const look = optionalString(args, 'look');
    const parsedLook = look === undefined ? undefined : CharacterLookSchema.safeParse(look);
    if (parsedLook && !parsedLook.success) fail('"look" must be "anime" or "realistic".');
    const morphs = numberRecord(args, 'morphs');
    const proportions = numberRecord(args, 'proportions');
    for (const key of ['upperClothing', 'lowerClothing'] as const) {
      const value = args[key];
      if (value !== undefined && value !== null && typeof value !== 'string') fail(`"${key}" must be an asset id or null.`);
    }
    if (skinTone !== undefined && !HexColorSchema.safeParse(skinTone).success) fail('"skinTone" must look like #RRGGBB.');
    const unknownKeys = Object.keys(args).filter(
      (k) => !['gender', 'preset', 'name', 'height', 'skinTone', 'look', 'morphs', 'proportions', 'upperClothing', 'lowerClothing'].includes(k),
    );
    if (unknownKeys.length) fail(`Unknown field(s): ${unknownKeys.join(', ')}.`);

    await ensureStudio(gender as Gender | undefined);
    const before = useCreatorStore.getState();
    const beforeConfig = structuredClone(before.config);
    const beforeUndo = before.undoStack;
    const applied: string[] = [];
    const warnings: string[] = [];
    const store = () => useCreatorStore.getState();

    try {
      if (gender && gender !== store().config.gender) {
        await changeGender(gender as Gender);
        applied.push(`gender → ${gender}`);
      }
      if (preset !== undefined) {
        const def = getPresetById(preset as BodyPresetId);
        if (!def) fail(`Unknown preset "${preset}". See morphora_list_assets.`);
        if (def.gender !== store().config.gender) fail(`Preset "${preset}" is for ${def.gender} bodies; set gender first.`);
        await changeBodyPreset(def.id);
        applied.push(`preset → ${def.id}`);
      }
      if (name !== undefined) {
        store().setName(name);
        applied.push(`name → ${store().config.name}`);
      }
      if (height !== undefined) {
        store().setHeight(height);
        applied.push(`height → ${store().config.body.height} m`);
        if (store().config.body.height !== Number(height.toFixed(2))) warnings.push(`height clamped to ${store().config.body.height} m`);
      }
      if (morphs) {
        const unsupported = new Set(store().capabilities?.unsupportedMorphs ?? []);
        for (const [key, value] of Object.entries(morphs)) {
          if (!BodyMorphKeySchema.safeParse(key).success) {
            warnings.push(`ignored unknown morph "${key}"`);
            continue;
          }
          if (unsupported.has(key)) warnings.push(`morph "${key}" is not supported by this body asset and has no visible effect`);
          store().setMorph(key as BodyMorphKey, value);
          applied.push(`morph ${key} → ${store().config.body.morphs[key]}`);
        }
      }
      if (proportions) {
        for (const [key, value] of Object.entries(proportions)) {
          if (!BodyProportionKeySchema.safeParse(key).success) {
            warnings.push(`ignored unknown proportion "${key}"`);
            continue;
          }
          store().setProportion(key as BodyProportionKey, value);
          applied.push(`proportion ${key} → ${store().config.body.proportions[key as BodyProportionKey]}`);
        }
      }
      if (skinTone !== undefined) {
        store().setSkinTone(skinTone);
        applied.push(`skinTone → ${store().config.appearance.skinTone}`);
      }
      if (parsedLook?.success) {
        store().setLook(parsedLook.data);
        applied.push(`look → ${store().config.appearance.look ?? 'anime'}`);
      }
      if (args.upperClothing !== undefined) {
        if (args.upperClothing === null) {
          const first = (await listClothing('upperClothing'))[0];
          if (first) store().setShirt(first.id, first.version);
          applied.push(`upperClothing → ${first?.id ?? 'none'}`);
        } else {
          const item = await resolveClothing('upperClothing', args.upperClothing as string);
          store().setShirt(item.id, item.version);
          applied.push(`upperClothing → ${item.id}`);
        }
      }
      if (args.lowerClothing !== undefined) {
        if (args.lowerClothing === null) {
          store().setPants(null);
          applied.push('lowerClothing → default');
        } else {
          const item = await resolveClothing('lowerClothing', args.lowerClothing as string);
          store().setPants({ id: item.id, version: item.version });
          applied.push(`lowerClothing → ${item.id}`);
        }
      }
    } catch (error) {
      // A call either applies completely or not at all, so put everything back before reporting.
      useCreatorStore.setState({
        config: before.config,
        undoStack: before.undoStack,
        redoStack: before.redoStack,
        hasUnsavedChanges: before.hasUnsavedChanges,
        lastActionKey: before.lastActionKey,
      });
      await waitForStudioIdle();
      throw error;
    }

    // Collapse everything this call did into one undo step.
    if (JSON.stringify(store().config) !== JSON.stringify(beforeConfig)) {
      useCreatorStore.setState({
        undoStack: [...beforeUndo.slice(-49), beforeConfig],
        redoStack: [],
        lastActionKey: null,
      });
    }
    await waitForStudioIdle();
    const after = store();
    return {
      applied,
      warnings,
      loadError: after.errorMessage,
      character: characterSummary(after.config),
      hint: 'Call morphora_screenshot to check the result.',
    };
  },

  async history(args) {
    const action = args.action;
    if (action !== 'undo' && action !== 'redo') fail('"action" must be "undo" or "redo".');
    const state = useCreatorStore.getState();
    const available = action === 'undo' ? state.undoStack.length : state.redoStack.length;
    if (!available) return { done: false, message: `Nothing to ${action}.` };
    if (action === 'undo') state.undo();
    else state.redo();
    await waitForStudioIdle();
    return { done: true, character: characterSummary(useCreatorStore.getState().config) };
  },

  async save() {
    await ensureStudio();
    const record = await useCreatorStore.getState().saveCurrentCharacter();
    return { saved: true, id: record.id, name: record.config.name, updatedAt: record.updatedAt };
  },

  async screenshot(args) {
    const view = optionalString(args, 'view');
    if (view !== undefined && !VIEWS.includes(view as CameraViewPreset)) fail(`Unknown view "${view}".`);
    await ensureStudio();
    await waitForStudioIdle();
    if (view) {
      useCreatorStore.getState().triggerCameraPreset(view as CameraViewPreset);
      await waitForCameraToSettle();
    }
    const shot = await captureViewport();
    const { config, props } = useCreatorStore.getState();
    return {
      dataUrl: shot.dataUrl,
      summary: `${view ?? 'current'} view, ${shot.width}×${shot.height}px — ${config.name} (${config.body.preset}, ${config.body.height} m)${props.length ? `, ${props.length} prop(s)` : ''}.`,
    };
  },

  async set_reference_image(args) {
    const blob = await fetchBlob(args.blobId);
    if (!/^image\/(png|jpeg|webp)$/.test(blob.type)) fail('Reference must be a PNG, JPEG or WebP image.');
    const name = typeof args.name === 'string' ? args.name : 'Reference';
    const store = useCreatorStore.getState();
    if (args.add === true) store.addPictures([{ blob, name: decodeURIComponent(name) }]);
    else store.setReference(blob, decodeURIComponent(name));
    const { pictures } = useCreatorStore.getState();
    return { shown: true, name: pictures.at(-1)?.name, pictures: pictures.length };
  },

  async character_from_image(args) {
    const body = optionalString(args, 'body');
    if (body !== undefined && body !== 'male' && body !== 'female') fail('"body" must be "male" or "female".');
    if (args.apply !== undefined && typeof args.apply !== 'boolean') fail('"apply" must be true or false.');
    const seconds = optionalNumber(args, 'fitSeconds');
    if (seconds !== undefined && !(seconds >= 0 && seconds <= 60)) fail('"fitSeconds" must be from 0 to 60.');
    // Agents wait 280 seconds in all, and reading the pictures comes first.
    const AGENT_SECONDS = 220;
    const rounds = optionalNumber(args, 'rounds') ?? 1;
    if (![1, 2, 3].includes(rounds)) fail('"rounds" must be 1, 2 or 3.');
    if (args.blobId !== undefined) await COMMANDS.set_reference_image!(args);
    if (args.scoreOnly !== undefined && typeof args.scoreOnly !== 'boolean') fail('"scoreOnly" must be true or false.');
    const labeled = { face: args.faceBlobId, headBack: args.headBackBlobId, bodyBack: args.bodyBackBlobId, side: args.sideBlobId };
    const files = await Promise.all((Object.keys(labeled) as (keyof typeof labeled)[]).filter((view) => labeled[view] !== undefined)
      .map(async (view) => ({ view, name: PICTURE_VIEWS[view], blob: await fetchBlob(labeled[view]) })));
    // A second call with the same views replaces them.
    const store = useCreatorStore.getState();
    for (const { id, view } of store.pictures) if (files.some((file) => file.view === view)) store.removePicture(id);
    if (files.length) store.addPictures(files);
    const { pictures } = useCreatorStore.getState();
    if (!pictures.length) fail('No reference photo is loaded. Pass a path, or ask the user to drop one into From pictures.');
    await ensureStudio(body);
    await waitForStudioIdle();
    const { analysis, goal, found, hairViews } = await analyzePictures(pictures);
    useCreatorStore.getState().setPicturesFound(Object.fromEntries(pictures.map(({ id }, i) => [id, found[i]!])));
    if (args.scoreOnly) {
      const scores = goal && await scoreViews(goal);
      return { scores: scores ?? 'Not scored: the face models were unavailable or no face was found.', hint: 'Nothing was changed. Overlap runs 0 to 1, landmarks are in percent of the head height, colors are CIE76 differences.' };
    }
    const reconstruction = reconstructPhotoHair(hairViews);
    const referenceHair = tintPhotoHair(reconstruction, analysis);
    const plan = await planCharacter(analysis, body ?? useCreatorStore.getState().config.gender);
    const clothing = Object.fromEntries(Object.entries(plan.clothing).map(([part, item]) => [part, item ? { id: item.id, summary: describeMatch(item) } : null]));
    const nativePatch = ({hairDesign: _preset, ...other}: typeof plan.patch) =>
      referenceHair ? {...other, universalHairDesign:referenceHair} : other;
    const result = { hairDraft: {views: hairViews.map(v=>v.view), locks:referenceHair?.locks.length ?? 0, proxyFit:reconstruction?.proxyFit?.views.map(({projection,depth,...metrics})=>metrics), verified:false}, pictures: pictures.map(({ name }, i) => ({ name, ...found[i]! })), analysis, patch: nativePatch(plan.patch), clothing, noMatchFor: plan.rejected.map((item) => `closest was ${describeMatch(item)}`) };
    if (args.apply === false) return { ...result, applied: [], hint: 'Nothing was changed. Call again without apply: false to use this.' };
    const { applied, unavailable, fit, patch, rules, rounds: used } = await applyCharacter(plan, { referenceHair, goal: seconds === 0 ? null : goal, seconds, analysis, rounds, within: AGENT_SECONDS });
    await waitForStudioIdle();
    const after = useCreatorStore.getState();
    return {
      ...result,
      patch: referenceHair ? {...nativePatch(patch),universalHairDesign:after.config.appearance.universalHairDesign} : nativePatch(patch),
      applied,
      fit: fit ?? 'Whole-character fitting did not run. Hair proxy scores are estimates.',
      fitSummary: fit ? [describeFit(fit), ...describeScores(fit)] : null,
      rules, rulesSummary: rules ? describeRules(rules) : null, rounds: used,
      notInThisVersion: unavailable,
      loadError: after.errorMessage,
      character: characterSummary(after.config),
      hint: 'Compare morphora_get_reference_image with morphora_screenshot (fullBody and face). Fix what differs with morphora_design_outfit, morphora_shape_face, morphora_design_hair and morphora_update_character. Moles and carried objects are not read from pictures, so add those yourself. Values with confidence below 0.4 are guesses.',
    };
  },

  async get_reference_image() {
    const reference = useCreatorStore.getState().reference;
    if (!reference) {
      fail('No reference photo is loaded. Ask the user to drop one into From pictures, or call morphora_set_reference_image.');
    }
    return { name: reference.name, dataUrl: await blobToDataUrl(reference.blob) };
  },

  async import_model(args) {
    const placement = args.placement ?? 'ground';
    if (!isPropPlacement(placement)) fail(`Unknown placement "${String(placement)}".`);
    const size = optionalNumber(args, 'size');
    await ensureStudio();
    const blob = await fetchBlob(args.blobId);
    const name = typeof args.name === 'string' ? decodeURIComponent(args.name) : 'Imported model';
    const prop = await propManager.add(await blob.arrayBuffer(), { name, placement, size, rotation: args.rotation as number[] | undefined, offset: args.offset as number[] | undefined, grip: optionalNumber(args, 'grip'), source: 'agent' });
    return { imported: prop, hint: 'Use morphora_screenshot to check placement, morphora_update_prop to adjust.' };
  },

  async update_prop(args) {
    const id = optionalString(args, 'id');
    if (!id) fail('"id" is required.');
    if (args.remove === true) {
      if (!propManager.remove(id)) fail(`No imported model with id "${id}".`);
      return { removed: id };
    }
    const placement = args.placement;
    if (placement !== undefined && !isPropPlacement(placement)) fail(`Unknown placement "${String(placement)}".`);
    return { updated: propManager.update(id, { placement, size: optionalNumber(args, 'size'), rotation: args.rotation as number[] | undefined, offset: args.offset as number[] | undefined, grip: optionalNumber(args, 'grip') }) };
  },

  async design_hair(args) {
    const { settings, remove, style, ...rest } = args;
    const patch: Args = { ...rest, ...numberRecord(args, 'settings') };
    await ensureStudio();
    const store = useCreatorStore.getState();
    const current = store.config.appearance.hairDesign;
    if (remove === true) {
      store.setHairDesign(null, 'agent:remove');
      await waitForStudioIdle();
      return { removed: !!current, character: characterSummary(useCreatorStore.getState().config) };
    }
    if (style !== undefined && !hairStyles.includes(style as HairStyleId)) fail(`Unknown hair style "${String(style)}".`);
    const { design, warnings } = editHairDesign(
      style !== undefined ? restyleHair(style as HairStyleId, current) : (current ?? hairPreset('layered')),
      patch,
    );
    store.setHairDesign(design, `agent:${Date.now()}`);
    await waitForStudioIdle();
    const after = useCreatorStore.getState();
    return { hairDesign: after.config.appearance.hairDesign, warnings, loadError: after.errorMessage, hint: 'Call morphora_screenshot with face, left and back views.' };
  },

  async shape_face(args) {
    const { settings, reset, ...rest } = args;
    if (reset !== undefined && typeof reset !== 'boolean') fail('"reset" must be true or false.');
    const unknown = Object.keys(rest).filter((k) => !['irisColor', 'browColor', 'marks', 'eyesClosed', 'earrings'].includes(k));
    if (unknown.length) fail(`Unknown field(s): ${unknown.join(', ')}. Sliders go inside "settings".`);
    const patch: Args = { ...rest, ...numberRecord(args, 'settings') };
    await ensureStudio();
    const store = useCreatorStore.getState();
    if (!supportsFaceDesign(store.config.body.assetId)) fail('Face shaping needs the Alex V2 or Anya V2 body.');
    if (reset === true && !Object.keys(patch).length) {
      store.setFaceDesign(null, 'agent:reset');
      await waitForStudioIdle();
      return { faceDesign: null, warnings: [], loadError: useCreatorStore.getState().errorMessage };
    }
    const { design, warnings } = editFaceDesign(reset === true ? undefined : store.config.appearance.faceDesign, patch);
    store.setFaceDesign(design, `agent:${Date.now()}`);
    await waitForStudioIdle();
    const after = useCreatorStore.getState();
    return { faceDesign: after.config.appearance.faceDesign, warnings, loadError: after.errorMessage, hint: 'Call morphora_screenshot with face, left and front views.' };
  },

  async pose(args) {
    const { reset, body, hands, expression, joints, face, move, reach, mirror, copySide: copied, animation, check, list, ...rest } = args;
    if (Object.keys(rest).length) fail(`Unknown field(s): ${Object.keys(rest).join(', ')}.`);
    if (list === true) return { joints: Object.fromEntries(jointIds.map((id) => [id, anatomyJoints[id]!.motions])), face: faceChannels, bodyPoses: bodyPoseIds, handShapes: handPoseIds, expressions: expressionIds };
    await ensureStudio();
    await waitForStudioIdle();
    const { assetId } = useCreatorStore.getState().config.body;
    if (!isRiggedBody(assetId)) fail('Posing needs the Alex V2 or Anya V2 body.');
    // The rig follows a newly loaded body on the next drawn frame.
    for (let tries = 0; tries < 150; tries++) {
      await sleep(100);
      if (posedCharacter()?.rig && posedCharacter()!.config.body.assetId === assetId) break;
    }
    if (!posedCharacter()?.rig) fail('The character is still loading. Try again in a moment.');
    if (check === true) {
      const view = getViewport();
      if (!view) fail('The 3D viewport is not open.');
      const findings = await runMovementCheck(view, { fast: true });
      return { works: findings.filter((f) => f.ok).length, total: findings.length, problems: findings.filter((f) => !f.ok), measurements: Object.fromEntries(findings.map((f) => [f.label, f.detail])) };
    }
    const known = <T extends string>(value: unknown, ids: readonly T[], what: string): T => {
      if (!ids.includes(value as T)) fail(`Unknown ${what} "${String(value)}". Use one of: ${ids.join(', ')}.`);
      return value as T;
    };
    const record = (value: unknown, what: string): Record<string, unknown> => {
      if (!value || typeof value !== 'object' || Array.isArray(value)) fail(`"${what}" must be an object.`);
      return value as Record<string, unknown>;
    };
    const warnings: string[] = [];
    /** One pose from the simple fields, in the order library, joints, reach. */
    const build = (from: CharacterPose, fields: Args): CharacterPose => {
      let pose = fields.reset === true ? restPose() : from;
      if (fields.body !== undefined) pose = libraryPose(known(fields.body, bodyPoseIds, 'body pose'), pose);
      const patch = (change: PosePatch) => {
        const edited = editPose(pose, change);
        warnings.push(...edited.warnings);
        pose = edited.pose;
      };
      if (fields.hands !== undefined) for (const [side, id] of Object.entries(record(fields.hands, 'hands'))) {
        const sides = side === 'both' ? (['left', 'right'] as const) : [known(side, ['left', 'right'], 'hand')];
        for (const s of sides) patch({ joints: handJoints(s, known(id, handPoseIds, 'hand shape')) });
      }
      if (fields.expression !== undefined) patch({ face: { ...Object.fromEntries(Object.keys(faceChannels).map((k) => [k, null])), ...expressions[known(fields.expression, expressionIds, 'expression')].face } });
      patch({
        ...(fields.joints !== undefined && { joints: record(fields.joints, 'joints') as PosePatch['joints'] }),
        ...(fields.face !== undefined && { face: record(fields.face, 'face') as PosePatch['face'] }),
        ...(fields.move !== undefined && { move: fields.move as PosePatch['move'] }),
      });
      if (fields.reach !== undefined) {
        const rig = posedCharacter()!.rig!;
        for (const [limb, at] of Object.entries(record(fields.reach, 'reach'))) {
          const id = known(limb, Object.keys(limbs) as Limb[], 'limb');
          if (!Array.isArray(at) || at.length !== 3 || !at.every((v) => typeof v === 'number' && Number.isFinite(v))) fail(`reach.${limb} must be three numbers in meters.`);
          rig.apply(pose);
          patch({ joints: rig.reach(id, new Vector3(...(at as [number, number, number])), pose) });
        }
      }
      if (fields.copySide !== undefined) pose = copySide(pose, known(fields.copySide, ['left', 'right'], 'side'));
      return fields.mirror === true ? mirrorPose(pose) : pose;
    };
    const fields: Args = { reset, body, hands, expression, joints, face, move, reach, mirror, copySide: copied };
    const key = `agent:${Date.now()}`;
    // A selected clip would cover the pose.
    if ([reset, body, joints, move, reach, animation].some((v) => v !== undefined) && useMotion.getState().clip) useMotion.setState({ clip: '', playing: false, taps: 0, seek: 0, fraction: 0 });
    if (animation === null) removeAnimation();
    else if (animation !== undefined) {
      const { keys, duration = 1.5, loop = true, ...other } = record(animation, 'animation');
      if (Object.keys(other).length) fail(`Unknown animation field(s): ${Object.keys(other).join(', ')}.`);
      if (!Array.isArray(keys) || !keys.length) fail('"animation.keys" must list at least one key with a time in seconds.');
      if (typeof duration !== 'number' || !(duration >= 0.1 && duration <= 30)) fail('"animation.duration" must be 0.1 to 30 seconds.');
      let last = build(savedPose(), fields);
      const made = keys.map((entry) => {
        const { time, ...own } = record(entry, 'animation.keys');
        if (typeof time !== 'number' || time < 0 || time > duration) fail(`Every key needs a time from 0 to ${duration} seconds.`);
        const extra = Object.keys(own).filter((k) => !(k in fields));
        if (extra.length) fail(`Unknown key field(s): ${extra.join(', ')}.`);
        last = build(last, own);
        return { time: time / duration, pose: last };
      });
      const parsed = poseClipSchema.safeParse({ version: 1, duration, loop: loop !== false, keys: made });
      if (!parsed.success) fail(parsed.error.issues[0]!.message);
      setClip(parsed.data as PoseClip, key);
      usePosing.setState({ time: 0 });
      playPoses(true);
    } else if (Object.values(fields).some((v) => v !== undefined)) setPose(build(savedPose(), fields), key);
    await new Promise((resolve) => setTimeout(resolve, 120));
    const { config } = useCreatorStore.getState();
    return {
      pose: savedPose(),
      animation: config.poseClip ? { duration: config.poseClip.duration, loop: config.poseClip.loop, keys: config.poseClip.keys.map((k) => Math.round(k.time * config.poseClip!.duration * 100) / 100) } : null,
      warnings,
      hint: 'Check with morphora_screenshot from two sides. The pose or animation is saved with the character and goes into the GLB.',
    };
  },

  async design_outfit(args) {
    const { remove, ...patch } = args;
    await ensureStudio();
    const store = useCreatorStore.getState(), current = store.config.appearance.outfitDesign;
    const next = remove === true ? null : editOutfitDesign(current, patch);
    if (!next && remove !== true && !current) fail('Pass top, bottom or shoes, or "remove": true.');
    store.setOutfitDesign(next, `agent:${Date.now()}`);
    await waitForStudioIdle();
    const after = useCreatorStore.getState();
    return { outfitDesign: after.config.appearance.outfitDesign ?? null, loadError: after.errorMessage, hint: 'Call morphora_screenshot with front, left and back views.' };
  },

  async play_motion(args) {
    await ensureStudio();
    await waitForStudioIdle();
    const at = optionalNumber(args, 'at');
    if (at !== undefined && (at < 0 || at > 1)) fail('"at" must be between 0 and 1.');
    const prompt = optionalString(args, 'prompt');
    const clip = optionalString(args, 'clip');
    const flags = { inPlace: args.inPlace !== false, loop: args.loop === true };
    let bytes: ArrayBuffer | undefined;
    if (prompt !== undefined) {
      const status = await generatorStatus();
      if (!status?.motion.ready) fail('Text to motion is not set up on this computer. Ask the user to run "pnpm motion:setup" once (about 6 GB), then retry.');
      bytes = await generate('motion', { prompt, seconds: optionalNumber(args, 'seconds'), seed: optionalNumber(args, 'seed') });
    } else if (args.blobId !== undefined) bytes = await (await fetchBlob(args.blobId)).arrayBuffer();
    if (bytes) await playSomaMotion(bytes, prompt ?? (typeof args.name === 'string' ? decodeURIComponent(args.name) : 'Motion'), flags);
    else if (clip !== undefined) {
      if (!CLIPS.includes(clip)) fail(`Unknown clip "${clip}".`);
      const id = clip === 'Rest' ? '' : clip;
      useMotion.setState({ clip: id, playing: !!id, fraction: 0, seek: 0 });
    } else {
      const { generated } = useMotion.getState();
      if (generated) useMotion.setState({ generated: { ...generated,
        inPlace: args.inPlace === undefined ? generated.inPlace : flags.inPlace, loop: args.loop === undefined ? generated.loop : flags.loop } });
      else if (args.inPlace !== undefined || args.loop !== undefined) fail('Generate or load a motion first.');
    }
    if (at !== undefined) seekMotion(at);
    await waitForMotion();
    const { clip: active, generated, playing, fraction } = useMotion.getState();
    const { errorMessage } = useCreatorStore.getState();
    if ((bytes || clip) && errorMessage) fail(errorMessage);
    return { motion: active === GENERATED ? generated?.label : active || 'Rest', seconds: active === GENERATED && generated ? (generated.motion.frames - 1) / generated.motion.fps : undefined,
      inPlace: generated?.inPlace, loop: generated?.loop, playing, at: fraction, hint: 'Pass "at" (0..1) and call morphora_screenshot to inspect a moment.' };
  },

  /** Refusals come from the adult-only rule. An age or a confirmation is not an argument here. */
  async tissue_motion(args) {
    const unknownKeys = Object.keys(args).filter((key) => key !== 'enabled' && key !== 'regions');
    if (unknownKeys.length) fail(`Unknown field(s): ${unknownKeys.join(', ')}.${unknownKeys.some((key) => /age|adult|identity|confirm/i.test(key)) ? ' Only the user can state an age, in the studio.' : ''}`);
    if (args.enabled !== undefined && typeof args.enabled !== 'boolean') fail('"enabled" must be true or false.');
    if (args.regions !== undefined && (!args.regions || typeof args.regions !== 'object' || Array.isArray(args.regions))) fail('"regions" must be an object.');
    if (Object.keys(args).length) setTissue(args as TissuePatch);
    const { allowed, reason } = tissueAccessNow();
    return { ...tissueNow(), allowed, ...(reason && { reason }) };
  },

  ...sheetCommands(fetchBlob, blobToDataUrl),

  async export_character(args) {
    const { config } = useCreatorStore.getState();
    if (args.format === 'json') return { json: projectJson(config) };
    if (args.format !== 'glb') fail('"format" must be "json" or "glb".');
    await ensureStudio();
    await waitForStudioIdle();
    const result = await exportCurrentCharacterGlb();
    return { filename: result.filename, byteLength: result.byteLength, notes: result.notes, base64: arrayBufferToBase64(result.buffer) };
  },
};

export function describeCommand(command: string, args: Args): string {
  switch (command) {
    case 'update_character': {
      const keys = Object.keys(args);
      return keys.length ? `Edited ${keys.join(', ')}` : 'Edited character';
    }
    case 'screenshot':
      return `Captured ${typeof args.view === 'string' ? args.view : 'current'} view`;
    case 'import_model':
      return `Imported ${typeof args.name === 'string' ? decodeURIComponent(args.name) : 'model'}`;
    case 'set_reference_image':
      return 'Set reference photo';
    case 'character_from_image':
      return args.scoreOnly ? 'Compared the character with photos' : args.apply === false ? 'Read a character photo' : 'Made a character from a photo';
    case 'get_reference_image':
      return 'Read reference photo';
    case 'history':
      return args.action === 'redo' ? 'Redo' : 'Undo';
    case 'update_prop':
      return args.remove ? 'Removed a prop' : 'Adjusted a prop';
    case 'export_character':
      return `Exported ${String(args.format ?? '').toUpperCase()}`;
    case 'design_hair':
      return args.remove ? 'Removed designed hair' : 'Designed hair';
    case 'shape_face':
      return args.reset ? 'Reset the face' : 'Shaped the face';
    case 'pose':
      return args.check ? 'Checked every movement' : args.animation ? 'Animated the character' : args.list ? 'Listed joints' : 'Posed the character';
    case 'tissue_motion':
      return Object.keys(args).length ? 'Changed soft-tissue motion' : 'Read soft-tissue motion';
    case 'sheet_plan':
      return 'Read the character sheets';
    case 'sheet_submit':
      return 'Handed in a character sheet';
    case 'sheet_task':
      return 'Started drawing a character sheet';
    case 'design_outfit':
      return args.remove ? 'Removed designed clothing' : 'Designed clothing';
    case 'play_motion':
      return typeof args.prompt === 'string' ? 'Generated motion' : 'Changed motion';
    case 'save':
      return 'Saved character';
    case 'list_assets':
      return 'Listed assets';
    case 'get_state':
      return 'Read character';
    default:
      return command;
  }
}

export async function runCommand(command: string, args: Args): Promise<unknown> {
  const handler = COMMANDS[command];
  if (!handler) fail(`Unknown command "${command}".`);
  return handler(args && typeof args === 'object' ? args : {});
}

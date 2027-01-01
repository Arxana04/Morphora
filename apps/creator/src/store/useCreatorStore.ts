import { newStudioConfig, onBody, selectedStudioConfig } from './newStudioConfig';

import outfits from './outfits.json';
import { create } from 'zustand';
import type { FoundView } from '../photo/photoCharacter';
import type { Picture, PictureView } from '../photo/pictures';
import { saveWithFeedback } from '../runtime/saveFeedback';
import type { SculptAppliedSnapshot } from '../mesh-sculpt/SculptSession';
import {
  AssetCapabilities,
  AssetCategory,
  BODY_MORPH_DEFINITIONS,
  BodyMorphKey,
  BodyPresetId,
  BodyProportionKey,
  CharacterConfig,
  CharacterLook,
  CharacterRenderStats,
  createCharacterId,
  defaultUpperClothing,
  migrateMaleBodyV1ToV2,
  Gender,
  getPresetById,
  FaceDesign,
  faceDesignSchema,
  HairDesign,
  hairDesignSchema,
  AuthoredHairEdit,
  authoredHairEditSchema,
  UniversalHairDesign,
  universalHairDesignSchema,
  HexColorSchema,
  OUTFIT_PIECE_SLOT,
  OutfitDesign,
  outfitDesignSchema,
  OutfitPiece,
  type CharacterPose,
  type PoseClip,
  CharacterConfigSchema,
  SavedCharacterRecord,
  sanitizeDisplayText,
  SECURITY_LIMITS,
  proportionLimits,
} from '@character-studio/shared-types';
import {
  deleteCharacterRecord,
  duplicateCharacterRecord,
  listSavedCharacters,
  renameCharacterRecord,
  deleteDraftRecord,
  getTabDraftId,
  saveCharacterRecord,
  savedSections,
} from '../storage/characterDb';
import { adoptSections, sectionsFor, useDocument } from '../document/documentStore';
import {
  LEFT_PANEL_DEFAULT,
  LEFT_PANEL_MAX,
  LEFT_PANEL_MIN,
  RIGHT_PANEL_DEFAULT,
  RIGHT_PANEL_MAX,
  RIGHT_PANEL_MIN,
  clampDpr,
  clampPanelWidth,
  clearStudioPreferences,
  defaultStudioPreferences,
  isHexColor,
  loadStudioPreferences,
  saveStudioPreferences,
  type CameraProjection,
  type GridColor,
  type LightingPreset,
  type StudioPreferences,
} from '../storage/studioPreferences';
import { characterFileJson } from '@character-studio/character-document';

/** The character as a saved file holds it, sections included. Null when it cannot be written. */
function fileText(config: CharacterConfig): string | null {
  try {
    return characterFileJson(config, sectionsFor(config));
  } catch {
    return null;
  }
}

/** Undo and redo can land on the character as it was saved, so they compare instead of assuming a change. */
const differsFromSaved = (config: CharacterConfig, savedText: string | null) =>
  savedText === null || fileText(config) !== savedText;

const violetTwins = () => ({ assetId: 'anya_low_twins', assetVersion: '1.0.0' });

function openAlexCopy(source: CharacterConfig) {
  const { config, migrated, warnings } = migrateMaleBodyV1ToV2(source);
  if (!migrated) throw Error('Unsupported legacy Alex revision.');
  if (!window.confirm(['Open a separate Alex V2 copy? The original stays unchanged. Mesh sculpt edits cannot transfer.', ...warnings].join('\n'))) return;
  config.characterId = createCharacterId();
  return config;
}

const sectionViews: Partial<Record<StudioSection, CameraViewPreset>> = {
  face: 'face', eyes: 'face', details: 'face', hair: 'hair',
  upperClothing: 'upperBody', lowerClothing: 'fullBody',
};

export type CameraViewPreset =
  | 'front'
  | 'left'
  | 'right'
  | 'back'
  | 'threeQuarterLeft'
  | 'threeQuarterRight'
  | 'top'
  | 'face'
  | 'hair'
  | 'upperBody'
  | 'fullBody'
  | 'fit'
  | 'reset';

export type { CameraProjection, GridColor, LightingPreset };

/** Sidebar sections: asset categories plus studio tools that are not assets. */
export type StudioTool = 'imageTo3d' | 'assistant' | 'pose' | 'puppet';
export type StudioSection = AssetCategory | StudioTool | 'outfits' | 'details' | 'presets';

export type PropPlacement = 'ground' | 'hand_r' | 'hand_l' | 'back' | 'head_top' | 'hips_l' | 'hips_r';

/** Accessories an outfit owns. Switching outfits replaces them together. */
export const OUTFIT_LAYERS = ['alex_anbu_vest', 'anya_anbu_vest', 'alex_gloves', 'anya_gloves'];

export interface PropSummary {
  id: string;
  name: string;
  placement: PropPlacement;
  size: number;
  triangles: number;
  source: 'upload' | 'agent';
  /** The model has its own animation, for example a Video → 4D result. */
  animated: boolean;
  playing: boolean;
  /** Degrees around X, Y and Z of the joint it hangs on. */
  rotation: [number, number, number];
  /** Meters from the joint's attachment point. */
  offset: [number, number, number];
  /** Where the fist holds a long object, from 0 (its lower end) to 1. Null: not held in a fist. */
  grip: number | null;
}

export interface ReferencePicture extends Picture {
  id: string;
  url: string;
  /** What reading it came to. */
  found?: FoundView;
}

export interface ReferenceImage {
  blob: Blob;
  url: string;
  name: string;
  opacity: number;
  mode: 'card' | 'overlay';
  visible: boolean;
}

export type AgentBridgeState = 'checking' | 'unavailable' | 'connecting' | 'ready' | 'connected';

export interface AgentLogEntry {
  id: string;
  at: number;
  command: string;
  summary: string;
  status: 'running' | 'ok' | 'error';
  detail?: string;
}

export interface CameraRequest {
  preset: CameraViewPreset;
  nonce: number;
}

/** What a fit may change about a body. */
export type BodyShape = Pick<CharacterConfig['body'], 'height' | 'proportions' | 'morphs'>;

interface CreatorState {
  // First-page archetype selection vs active studio workspace
  hasEnteredStudio: boolean;

  // Character configuration & history (pure serializable data)
  config: CharacterConfig;
  undoStack: CharacterConfig[];
  redoStack: CharacterConfig[];
  hasUnsavedChanges: boolean;
  /** The character as last saved, opened or started, in file form. Null when nothing matches it. */
  savedText: string | null;
  lastActionKey: string | null;
  lastActionTime: number;

  // UI navigation & inspection state
  selectedCategory: StudioSection;
  accessoryGroup: AccessoryGroup;
  setAccessoryGroup: (group: AccessoryGroup) => void;
  topLayer: 1 | 2 | 3;
  setTopLayer: (layer: 1 | 2 | 3) => void;
  leftWidth: number;
  rightWidth: number;
  cameraProjection: CameraProjection;
  cameraRequest: CameraRequest;
  lightingPreset: LightingPreset;
  wireframe: boolean;
  showSkeleton: boolean;
  showGrid: boolean;
  gridColor: GridColor;
  showShadows: boolean;
  viewportBackground: string;
  dpr: number;
  showStats: boolean;

  // Runtime status & discovered asset capabilities
  isLoadingCharacter: boolean;
  loadingProgress: number;
  errorMessage: string | null;
  saveFeedback: string | null;
  capabilities: AssetCapabilities | null;
  renderStats: CharacterRenderStats;

  // Image → 3D: reference photo and imported props (session only)
  reference: ReferenceImage | null;
  /** Every picture of the character, in the order added. `reference` is the one on show. */
  pictures: ReferencePicture[];
  props: PropSummary[];

  // AI agent bridge (MCP)
  agentBridge: AgentBridgeState;
  agentInfo: { mcpServerPath: string; projectRoot: string } | null;
  agentLog: AgentLogEntry[];

  // Local saved library
  savedCharacters: SavedCharacterRecord[];
  /** Whether `savedCharacters` was really read; an empty list means nothing until this is 'ready'. */
  savedCharactersStatus: 'loading' | 'ready' | 'failed';
  activeExportSignal: number;

  // Actions
  setSelectedCategory: (category: StudioSection) => void;
  setReference: (blob: Blob, name: string) => void;
  updateReference: (patch: Partial<Pick<ReferenceImage, 'opacity' | 'mode' | 'visible'>>) => void;
  clearReference: () => void;
  addPictures: (files: readonly { blob: Blob; name: string; view?: PictureView }[]) => void;
  removePicture: (id: string) => void;
  showPicture: (id: string) => void;
  setPictureView: (id: string, view?: PictureView) => void;
  setPicturesFound: (found: Record<string, FoundView>) => void;
  setProps: (props: PropSummary[]) => void;
  setAgentBridge: (state: AgentBridgeState, info?: { mcpServerPath: string; projectRoot: string } | null) => void;
  logAgent: (entry: AgentLogEntry) => void;
  setName: (name: string) => void;
  setGender: (gender: Gender, bodyAssetId?: string, bodyAssetVersion?: string) => void;
  equipOutfit: (id: string) => void;
  setOuterLayer: (previousId: string | undefined, item: { id: string; version: string } | null) => void;
  setFootwear: (item: {id:string; version:string} | null) => void;
  setHair: (item: { id: string; version: string } | null) => void;
  /** Sets or removes generated hair. `key` groups a slider drag into one undo step. */
  setHairDesign: (design: HairDesign | null, key?: string) => void;
  /** Sets or removes universal blueprint hair. `key` groups a slider drag into one undo step. */
  setUniversalHairDesign: (design: UniversalHairDesign | null, key?: string) => void;
  /** Sets or clears non-destructive edits on the active authored hairstyle. */
  setAuthoredHairEdit: (edit: AuthoredHairEdit | null, key?: string) => void;
  /** Sets or removes the face shape. `key` groups a slider drag into one undo step. */
  setFaceDesign: (design: FaceDesign | null, key?: string) => void;
  /** Generated clothing. `null` returns to the wardrobe. Repeated calls with one key are one undo step. */
  setOutfitDesign: (design: OutfitDesign | null, key?: string) => void;
  /** Sets the held pose, the hand-made animation or both. A field that is present and undefined is removed. */
  setPosing: (next: { pose?: CharacterPose; poseClip?: PoseClip }, key: string, coalesceMs?: number) => void;
  /** Replaces the appearance and some slots together, as one undo step. */
  patchCharacter: (key: string, patch: { appearance: CharacterConfig['appearance']; slots: Partial<CharacterConfig['slots']>; body?: BodyShape }) => void;
  setPants: (item: { id: string; version: string } | null) => void;
  setTwinTails: (enabled: boolean) => void;
  setSweptHair: (enabled: boolean) => void;
  setHead: (head: CharacterConfig['slots']['head'], key: string) => void;
  headView: string;
  setHeadView: (view:string) => void;
  setShirt: (assetId: string, assetVersion: string) => void;
  setBodyPreset: (presetId: BodyPresetId, bodyAssetId?: string, bodyAssetVersion?: string, resetShirt?: boolean, reset?: { hair: boolean; pants: boolean }) => void;
  setBodyTemplate: (assetId: string, assetVersion: string) => void;
  setHeight: (height: number) => void;
  setMorph: (key: string, value: number) => void;
  resetMorph: (key: BodyMorphKey) => void;
  setProportion: (key: BodyProportionKey, value: number) => void;
  resetProportion: (key: BodyProportionKey) => void;
  /** Cel shaded or physically based rendering. One undo step. */
  setLook: (look: CharacterLook) => void;
  setAlexEyes: (style: CharacterConfig['appearance']['alexEyes']) => void;
  setSkinTone: (hexColor: string) => void;
  loadNewConfig: (config: CharacterConfig, options?: { markSaved?: boolean; clearHistory?: boolean }) => void;
  createNewCharacter: (gender?: Gender) => void;
  enterStudioWithGender: (gender: Gender, bodyAssetId?: string, bodyAssetVersion?: string) => void;
  returnToStartScreen: () => void;

  // Undo / Redo
  undo: () => void;
  redo: () => void;

  // Viewport & settings
  setLeftWidth: (width: number) => void;
  setRightWidth: (width: number) => void;
  setCameraProjection: (projection: CameraProjection, options?: { persist?: boolean }) => void;
  restoreCameraProjectionPreference: () => void;
  triggerCameraPreset: (preset: CameraViewPreset) => void;
  setLightingPreset: (preset: LightingPreset) => void;
  setWireframe: (enabled: boolean) => void;
  setShowSkeleton: (enabled: boolean) => void;
  setShowGrid: (enabled: boolean, options?: { persist?: boolean }) => void;
  restoreGridPreference: () => void;
  setGridColor: (color: GridColor) => void;
  setShowShadows: (enabled: boolean) => void;
  setViewportBackground: (hex: string) => void;
  setDpr: (dpr: number) => void;
  setShowStats: (show: boolean) => void;
  resetStudioPreferences: () => void;

  // Runtime telemetry callbacks
  setLoadingState: (isLoading: boolean, progress?: number) => void;
  setErrorMessage: (msg: string | null) => void;
  setSaveFeedback: (msg: string | null) => void;
  setCapabilities: (capabilities: AssetCapabilities | null) => void;
  setRenderStats: (stats: Partial<CharacterRenderStats>) => void;

  // Persistence
  refreshSavedCharacters: () => Promise<void>;
  saveCurrentCharacter: () => Promise<SavedCharacterRecord>;
  saveCharacterWithFeedback: () => Promise<boolean>;
  openSavedCharacter: (record: SavedCharacterRecord) => void;
  renameSavedCharacter: (id: string, name: string) => Promise<void>;
  duplicateSavedCharacter: (id: string) => Promise<void>;
  deleteSavedCharacter: (id: string) => Promise<void>;
}

/** Rounds and clamps a slider value; returns null for non-finite input so callers can no-op. */
export function normalizeSliderValue(value: number, min: number, max: number, decimals: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.min(max, Math.max(min, Number(value.toFixed(decimals))));
}

/** Picking a wardrobe piece takes the generated one off that slot. */
function undress(appearance: CharacterConfig['appearance'], ...slots: (typeof OUTFIT_PIECE_SLOT)[OutfitPiece][]) {
  if (!appearance.outfitDesign) return appearance;
  const { outfitDesign, ...rest } = appearance;
  const left = { ...outfitDesign };
  for (const piece of Object.keys(OUTFIT_PIECE_SLOT) as OutfitPiece[]) if (slots.includes(OUTFIT_PIECE_SLOT[piece])) delete left[piece];
  return left.top || left.bottom || left.shoes ? { ...rest, outfitDesign: left } : rest;
}

const MAX_UNDO_HISTORY = 50;
const COALESCE_MS = 350;

function applyWithHistory(
  state: CreatorState,
  actionKey: string,
  updater: (prev: CharacterConfig) => CharacterConfig,
  coalesceMs = COALESCE_MS,
): Partial<CreatorState> {
  const now = Date.now();
  const shouldCoalesce =
    state.lastActionKey === actionKey &&
    now - state.lastActionTime < coalesceMs &&
    state.undoStack.length > 0;

  const nextConfig = updater(structuredClone(state.config));
  if(!nextConfig.appearance.universalHairDesign){
    nextConfig.slots.accessories=nextConfig.slots.accessories.filter(a=>!a.hairContact);
  }
  const nextUndo = shouldCoalesce
    ? state.undoStack
    : [...state.undoStack.slice(-(MAX_UNDO_HISTORY - 1)), structuredClone(state.config)];

  return {
    config: nextConfig,
    undoStack: nextUndo,
    redoStack: [],
    hasUnsavedChanges: true,
    lastActionKey: actionKey,
    lastActionTime: now,
    errorMessage: null,
    saveFeedback: null,
  };
}

const onShow = ({ blob, url, name }: ReferencePicture, last?: ReferenceImage | null): ReferenceImage => ({
  blob, url, name, opacity: last?.opacity ?? 0.5, mode: last?.mode ?? 'card', visible: true,
});

const initialPrefs = loadStudioPreferences();
let persistedShowGrid = initialPrefs.showGrid;
let persistedCameraProjection = initialPrefs.cameraProjection;

function extractPreferences(state: CreatorState): StudioPreferences {
  return {
    leftWidth: state.leftWidth,
    rightWidth: state.rightWidth,
    viewportBackground: state.viewportBackground,
    showGrid: persistedShowGrid,
    gridColor: state.gridColor,
    lightingPreset: state.lightingPreset,
    showShadows: state.showShadows,
    showStats: state.showStats,
    cameraProjection: persistedCameraProjection,
    dpr: state.dpr,
  };
}

export const useCreatorStore = create<CreatorState>((set, get) => ({
  hasEnteredStudio: false,
  config: newStudioConfig('male'),
  undoStack: [],
  redoStack: [],
  hasUnsavedChanges: false,
  savedText: null,
  lastActionKey: null,
  lastActionTime: 0,

  selectedCategory: 'body',
  leftWidth: initialPrefs.leftWidth,
  rightWidth: initialPrefs.rightWidth,
  cameraProjection: initialPrefs.cameraProjection,
  cameraRequest: { preset: 'front', nonce: 1 },
  lightingPreset: initialPrefs.lightingPreset,
  wireframe: false,
  showSkeleton: false,
  showGrid: initialPrefs.showGrid,
  gridColor: initialPrefs.gridColor,
  showShadows: initialPrefs.showShadows,
  viewportBackground: initialPrefs.viewportBackground,
  dpr: initialPrefs.dpr,
  showStats: initialPrefs.showStats,

  isLoadingCharacter: false,
  loadingProgress: 0,
  errorMessage: null,
  saveFeedback: null,
  capabilities: null,
  renderStats: {
    fps: 0,
    triangles: 0,
    drawCalls: 0,
    meshes: 0,
    materials: 0,
    bones: 0,
    estimatedTextureBytes: 0,
  },

  reference: null,
  pictures: [],
  props: [],
  agentBridge: 'checking',
  agentInfo: null,
  agentLog: [],

  savedCharacters: [],
  savedCharactersStatus: 'loading',
  activeExportSignal: 0,

  accessoryGroup: 'Hands',
  setAccessoryGroup: accessoryGroup => set({ accessoryGroup }),
  topLayer: 1,
  setTopLayer: topLayer => set({ topLayer }),
  setSelectedCategory: category => set(state => ({
    selectedCategory: category,
    cameraRequest: sectionViews[category] || sectionViews[state.selectedCategory]
      ? { preset: sectionViews[category] ?? 'fullBody', nonce: state.cameraRequest.nonce + 1 }
      : state.cameraRequest,
    topLayer: state.selectedCategory === 'upperClothing' && category === 'upperClothing' ? state.topLayer : 1,
  })),

  setReference: (blob, name) => {
    get().clearReference();
    get().addPictures([{ blob, name }]);
  },
  addPictures: (files) =>
    set((state) => {
      const added = files.map(({ blob, name, view }) => ({
        id: crypto.randomUUID(), blob, view, url: URL.createObjectURL(blob), name: sanitizeDisplayText(name).slice(0, 120) || 'Reference',
      }));
      return { pictures: [...state.pictures, ...added], reference: state.reference ?? (added[0] ? onShow(added[0]) : null) };
    }),
  removePicture: (id) =>
    set((state) => {
      const gone = state.pictures.find((p) => p.id === id);
      if (!gone) return {};
      URL.revokeObjectURL(gone.url);
      const pictures = state.pictures.filter((p) => p !== gone);
      if (state.reference?.url !== gone.url) return { pictures };
      return { pictures, reference: pictures[0] ? onShow(pictures[0], state.reference) : null };
    }),
  showPicture: (id) =>
    set((state) => {
      const picture = state.pictures.find((p) => p.id === id);
      return picture ? { reference: onShow(picture, state.reference) } : {};
    }),
  setPictureView: (id, view) => set((state) => ({ pictures: state.pictures.map((p) => (p.id === id ? { ...p, view, found: undefined } : p)) })),
  setPicturesFound: (found) => set((state) => ({ pictures: state.pictures.map((p) => (found[p.id] ? { ...p, found: found[p.id] } : p)) })),
  updateReference: (patch) =>
    set((state) =>
      state.reference
        ? {
            reference: {
              ...state.reference,
              ...patch,
              opacity: Math.min(1, Math.max(0.05, patch.opacity ?? state.reference.opacity)),
            },
          }
        : {},
    ),
  clearReference: () =>
    set((state) => {
      for (const { url } of state.pictures) URL.revokeObjectURL(url);
      return { reference: null, pictures: [] };
    }),
  setProps: (props) => set({ props }),
  setAgentBridge: (agentBridge, info) =>
    set((state) => ({ agentBridge, agentInfo: info === undefined ? state.agentInfo : info })),
  logAgent: (entry) =>
    set((state) => {
      const index = state.agentLog.findIndex((e) => e.id === entry.id);
      const next = index >= 0 ? state.agentLog.map((e, i) => (i === index ? entry : e)) : [entry, ...state.agentLog];
      return { agentLog: next.slice(0, 40) };
    }),

  setName: (name) =>
    set((state) =>
      applyWithHistory(state, 'name', (prev) => ({
        ...prev,
        name: sanitizeDisplayText(name) || prev.name,
      })),
    ),

  setGender: (gender, bodyAssetId, bodyAssetVersion) =>
    set((state) => {
      if (state.config.gender === gender || bodyAssetId === 'body_male_alex') return {};
      return applyWithHistory(state, `gender:${gender}`, (prev) => {
        const fresh = newStudioConfig(gender);
        const isFemaleV2 = bodyAssetId === 'body_female_anya_v2';
        return {
          ...fresh,
          characterId: prev.characterId,
          // A default name follows the body. A chosen one stays.
          name: /^Protagonist \((Male|Female)\)$/.test(prev.name) ? fresh.name : prev.name,
          appearance: {
            ...fresh.appearance,
            skinTone: prev.appearance.skinTone,
            ...(prev.appearance.look && { look: prev.appearance.look }),
          },
          body: {
            ...fresh.body,
            assetId: bodyAssetId ?? fresh.body.assetId,
            assetVersion: bodyAssetVersion ?? fresh.body.assetVersion,
            morphs: isFemaleV2 ? { ...fresh.body.morphs, neckThickness: 0.4 } : fresh.body.morphs,
          },
          // Incompatible slots are filtered/cleared cleanly for Phase 1
          slots: {
            face: null,
            hair: isFemaleV2 ? violetTwins() : null,
            eyes: null,
            upperClothing: isFemaleV2
              ? { assetId: 'anya_crew_tee_v2', assetVersion: '2.0.0' }
              : fresh.slots.upperClothing,
            lowerClothing: isFemaleV2
              ? { assetId: 'anya_shorts_v2', assetVersion: '2.0.0' }
              : fresh.slots.lowerClothing,
            footwear: null,
            accessories: [],
            weapon: null,
          },
        };
      });
    }),

  equipOutfit: id => set(state => {
    const selected = outfits.find(item => item.id === id && item.body === state.config.body.assetId);
    if (!selected) return {};
    return applyWithHistory(state, 'outfit:' + id, prev => {
      const outfit = structuredClone(selected.slots);
      // Replace the jacket and gloves together, retaining unrelated accessories.
      const extras = prev.slots.accessories.filter(ref =>
        !OUTFIT_LAYERS.includes(ref.assetId));
      return {
        ...prev,
        appearance: undress(prev.appearance, 'upperClothing', 'lowerClothing', 'footwear'),
        slots: { ...prev.slots, ...outfit, accessories: [...extras, ...outfit.accessories] },
      };
    });
  }),

  setOuterLayer: (previousId, item) =>
    set(state => applyWithHistory(state, 'outer:' + (item?.id ?? 'none'), prev => {
      const accessories = prev.slots.accessories.filter(a => a.assetId !== previousId);
      if (item) accessories.push({assetId: item.id, assetVersion: item.version});
      return { ...prev, slots: {...prev.slots, accessories} };
    })),

  setFootwear: item => set(state => applyWithHistory(state, 'footwear:' + (item?.id ?? 'none'), prev => ({
    ...prev, appearance: undress(prev.appearance, 'footwear'), slots: {...prev.slots, footwear: item ? {assetId:item.id,assetVersion:item.version} : null},
  }))),

  setHairDesign: (design, key = 'set') =>
    set((state) => {
      if (!design && !state.config.appearance.hairDesign) return {};
      return applyWithHistory(state, 'hairDesign:' + key, (prev) => {
        const { hairDesign: _previous, universalHairDesign: _u, ...appearance } = prev.appearance;
        return { ...prev, appearance: design ? { ...appearance, hairDesign: hairDesignSchema.parse(design) } : appearance };
      });
    }),

  setUniversalHairDesign: (design, key = 'set') =>
    set((state) => {
      if (!design && !state.config.appearance.universalHairDesign) return {};
      return applyWithHistory(state, 'universalHairDesign:' + key, (prev) => {
        const { universalHairDesign: _previous, hairDesign: _d, ...appearance } = prev.appearance;
        return { ...prev, appearance: design ? { ...appearance, universalHairDesign: universalHairDesignSchema.parse(design) } : appearance };
      });
    }),

  setAuthoredHairEdit: (edit, key = 'set') =>
    set((state) => {
      if (!edit && !state.config.appearance.authoredHairEdit) return {};
      return applyWithHistory(state, 'authoredHairEdit:' + key, (prev) => {
        const { authoredHairEdit: _previous, ...appearance } = prev.appearance;
        return { ...prev, appearance: edit ? { ...appearance, authoredHairEdit: authoredHairEditSchema.parse(edit) } : appearance };
      });
    }),

  setFaceDesign: (design, key = 'set') =>
    set((state) => {
      if (!design && !state.config.appearance.faceDesign) return {};
      return applyWithHistory(state, 'faceDesign:' + key, (prev) => {
        const { faceDesign: _previous, ...appearance } = prev.appearance;
        return { ...prev, appearance: design ? { ...appearance, faceDesign: faceDesignSchema.parse(design) } : appearance };
      });
    }),
  patchCharacter: (key, { appearance, slots, body }) =>
    set((state) => applyWithHistory(state, key, (prev) => ({
      ...prev,
      appearance: structuredClone(appearance),
      slots: { ...prev.slots, ...slots },
      body: { ...prev.body, ...(body && structuredClone(body)) },
    }))),

  setHair: (item) =>
    set((state) =>
      applyWithHistory(state, 'hair:' + (item?.id ?? 'default'), ({ appearance: { hairDesign: _replaced, universalHairDesign: _u, authoredHairEdit: _a, ...appearance }, ...prev }) => ({
        ...prev,
        appearance,
        slots: { ...prev.slots, hair: item ? { assetId: item.id, assetVersion: item.version } : null },
      })),
    ),

  setOutfitDesign: (design, key = 'set') =>
    set((state) => {
      if (!design && !state.config.appearance.outfitDesign) return {};
      return applyWithHistory(state, 'outfitDesign:' + key, (prev) => {
        const { outfitDesign: _previous, ...appearance } = prev.appearance;
        return { ...prev, appearance: design ? { ...appearance, outfitDesign: outfitDesignSchema.parse(design) } : appearance };
      });
    }),

  setPosing: (next, key, coalesceMs) =>
    set((state) => applyWithHistory(state, 'pose:' + key, (prev) => {
      const config = { ...prev };
      for (const field of ['pose', 'poseClip'] as const) if (field in next) {
        if (next[field]) Object.assign(config, { [field]: structuredClone(next[field]) });
        else delete config[field];
      }
      return CharacterConfigSchema.parse(config);
    }, coalesceMs)),

  setPants: (item) =>
    set((state) =>
      applyWithHistory(state, 'pants:' + (item?.id ?? 'default'), (prev) => ({
        ...prev,
        appearance: undress(prev.appearance, 'lowerClothing'),
        slots: { ...prev.slots, lowerClothing: item ? { assetId: item.id, assetVersion: item.version } : null },
      })),
    ),

  setSweptHair: (enabled) =>
    set((state) => state.config.body.assetId !== 'body_male_alex_v2' ? {} :
      applyWithHistory(state, 'hair:' + enabled, (prev) => ({
        ...prev,
        slots: { ...prev.slots, hair: enabled ? {assetId:'alex_swept',assetVersion:'1.0.0'} : null },
      })),
    ),

  setTwinTails: (enabled) =>
    set((state) => state.config.body.assetId !== 'body_female_anya_v2' ? {} :
      applyWithHistory(state, 'hair:' + enabled, (prev) => ({
        ...prev,
        slots: { ...prev.slots, hair: enabled ? violetTwins() : null },
      })),
    ),

  headView: 'Color',
  setHeadView: headView => set({ headView }),
  setHead: (head, key) => set(state => applyWithHistory(state, 'head:' + key, prev => ({
    ...prev, slots: { ...prev.slots, head },
  }))),
  setShirt: (assetId, assetVersion) =>
    set((state) =>
      applyWithHistory(state, 'shirt:' + assetId, (prev) => ({
        ...prev,
        appearance: undress(prev.appearance, 'upperClothing'),
        slots: { ...prev.slots, upperClothing: { assetId, assetVersion } },
      })),
    ),

  setBodyPreset: (presetId, bodyAssetId, bodyAssetVersion, resetShirt = false, reset) =>
    set((state) =>
      applyWithHistory(state, `preset:${presetId}`, (prev) => {
        const preset = getPresetById(presetId);
        if (!preset || bodyAssetId === 'body_male_alex') return prev;
        const morphs: Record<string, number> = {};
        for (const [k, v] of Object.entries(preset.morphs)) {
          if (typeof v === 'number') morphs[k] = v;
        }
        return {
          ...prev,
          gender: preset.gender,
          slots: {
            ...prev.slots,
            ...(resetShirt && { upperClothing: defaultUpperClothing(bodyAssetId ?? preset.defaultAssetId) }),
            ...(reset?.hair && { hair: null }),
            ...(reset?.pants && { lowerClothing: newStudioConfig(preset.gender).slots.lowerClothing }),
          },
          body: {
            assetId: bodyAssetId ?? prev.body.assetId,
            assetVersion: bodyAssetVersion ?? prev.body.assetVersion,
            preset: preset.id,
            height: preset.defaultHeight,
            morphs,
            proportions: { ...preset.proportions },
          },
        };
      }),
    ),

  setBodyTemplate: (assetId, assetVersion) =>
    set((state) => state.config.body.assetId === assetId ? {} : applyWithHistory(state, 'body:' + assetId, (prev) => onBody(prev, assetId, assetVersion))),

  setHeight: (height) =>
    set((state) => {
      const next = normalizeSliderValue(height, SECURITY_LIMITS.minHeightMeters, SECURITY_LIMITS.maxHeightMeters, 2);
      if (next === null) return {};
      return applyWithHistory(state, 'height', (prev) => ({
        ...prev,
        body: { ...prev.body, height: next },
      }));
    }),

  setMorph: (key, value) =>
    set((state) => {
      const next = normalizeSliderValue(value, SECURITY_LIMITS.minMorphValue, SECURITY_LIMITS.maxMorphValue, 3);
      if (next === null) return {};
      return applyWithHistory(state, `morph:${key}`, (prev) => ({
        ...prev,
        body: {
          ...prev.body,
          morphs: { ...prev.body.morphs, [key]: next },
        },
      }));
    }),

  resetMorph: (key) =>
    set((state) =>
      applyWithHistory(state, `resetMorph:${key}`, (prev) => {
        const preset = getPresetById(prev.body.preset);
        const defaultVal =
          preset?.morphs[key] ?? BODY_MORPH_DEFINITIONS.find((def) => def.key === key)?.defaultValue ?? 0.5;
        return {
          ...prev,
          body: {
            ...prev.body,
            morphs: {
              ...prev.body.morphs,
              [key]: defaultVal,
            },
          },
        };
      }),
    ),

  setProportion: (key, value) =>
    set((state) => {
      const next = normalizeSliderValue(
        value,
        ...proportionLimits(key),
        3,
      );
      if (next === null) return {};
      return applyWithHistory(state, `proportion:${key}`, (prev) => ({
        ...prev,
        body: {
          ...prev.body,
          proportions: { ...prev.body.proportions, [key]: next },
        },
      }));
    }),

  resetProportion: (key) =>
    set((state) =>
      applyWithHistory(state, `resetProp:${key}`, (prev) => {
        const preset = getPresetById(prev.body.preset);
        const defaultVal = preset?.proportions[key] ?? 1.0;
        return {
          ...prev,
          body: {
            ...prev.body,
            proportions: {
              ...prev.body.proportions,
              [key]: defaultVal,
            },
          },
        };
      }),
    ),

  setAlexEyes: alexEyes => set(state => applyWithHistory(state, 'eyes:' + (alexEyes ?? 'original'), prev => ({
    ...prev, appearance: {
      ...prev.appearance, alexEyes,
      ...(prev.appearance.faceDesign?.eyeStyle && {
        faceDesign: { ...prev.appearance.faceDesign, eyeStyle: undefined },
      }),
    },
  }))),
  setLook: (look) =>
    set((state) => {
      if (look === (state.config.appearance.look ?? 'anime')) return {};
      return applyWithHistory(state, 'look:' + look, (prev) => {
        // 'anime' is the default, so it is stored as an absent field like in older saves.
        const { look: _previous, ...appearance } = prev.appearance;
        return { ...prev, appearance: look === 'realistic' ? { ...appearance, look } : appearance };
      });
    }),
  setSkinTone: (hexColor) =>
    set((state) => {
      const parsed = HexColorSchema.safeParse(typeof hexColor === 'string' ? hexColor.trim() : hexColor);
      if (!parsed.success) return { errorMessage: `Invalid skin tone "${String(hexColor)}". Use #RRGGBB.` };
      const skinTone = parsed.data.toUpperCase();
      if (skinTone === state.config.appearance.skinTone.toUpperCase()) return {};
      return applyWithHistory(state, 'skinTone', (prev) => ({
        ...prev,
        appearance: { ...prev.appearance, skinTone },
      }));
    }),

  loadNewConfig: (nextConfig, options) => {
    if (nextConfig.body.assetId === 'body_male_alex') {
      const copy = openAlexCopy(nextConfig);
      if (!copy) return;
      nextConfig = copy;
      options = { ...options, markSaved: false };
    }
    set((state) => ({
      hasEnteredStudio: true,
      config: structuredClone(nextConfig),
      undoStack: options?.clearHistory
        ? []
        : [...state.undoStack.slice(-(MAX_UNDO_HISTORY - 1)), structuredClone(state.config)],
      redoStack: [],
      hasUnsavedChanges: !options?.markSaved,
      // An unsaved import keeps the old reference, so undoing back to the character before it still matches.
      savedText: options?.markSaved ? fileText(nextConfig) : state.savedText,
      lastActionKey: null,
      errorMessage: null,
      saveFeedback: null,
    }));
  },

  createNewCharacter: (gender = 'male') => {
    const fresh = newStudioConfig(gender);
    set({
      config: fresh,
      undoStack: [],
      redoStack: [],
      hasUnsavedChanges: false,
      savedText: fileText(fresh),
      lastActionKey: null,
      errorMessage: null,
      saveFeedback: null,
    });
  },

  enterStudioWithGender: (gender, bodyAssetId, bodyAssetVersion) => {
    if (bodyAssetId === 'body_male_alex') return;
    const fresh = selectedStudioConfig(gender, bodyAssetId, bodyAssetVersion);
    set({
      hasEnteredStudio: true,
      selectedCategory: 'body',
      cameraRequest: { preset: 'front', nonce: get().cameraRequest.nonce + 1 },
      config: fresh,
      undoStack: [],
      redoStack: [],
      hasUnsavedChanges: false,
      savedText: fileText(fresh),
      lastActionKey: null,
      errorMessage: null,
      saveFeedback: null,
    });
  },

  returnToStartScreen: () => set({ hasEnteredStudio: false }),

  undo: () =>
    set((state) => {
      if (state.undoStack.length === 0) return {};
      const previous = state.undoStack[state.undoStack.length - 1]!;
      return {
        config: structuredClone(previous),
        undoStack: state.undoStack.slice(0, -1),
        redoStack: [...state.redoStack, structuredClone(state.config)],
        hasUnsavedChanges: differsFromSaved(previous, state.savedText),
        lastActionKey: null,
        saveFeedback: null,
      };
    }),

  redo: () =>
    set((state) => {
      if (state.redoStack.length === 0) return {};
      const next = state.redoStack[state.redoStack.length - 1]!;
      return {
        config: structuredClone(next),
        undoStack: [...state.undoStack, structuredClone(state.config)],
        redoStack: state.redoStack.slice(0, -1),
        hasUnsavedChanges: differsFromSaved(next, state.savedText),
        lastActionKey: null,
        saveFeedback: null,
      };
    }),

  setLeftWidth: (width) => {
    const next = clampPanelWidth(width, LEFT_PANEL_MIN, LEFT_PANEL_MAX, LEFT_PANEL_DEFAULT);
    if (get().leftWidth === next) return;
    set({ leftWidth: next });
    saveStudioPreferences(extractPreferences(get()));
  },
  setRightWidth: (width) => {
    const next = clampPanelWidth(width, RIGHT_PANEL_MIN, RIGHT_PANEL_MAX, RIGHT_PANEL_DEFAULT);
    if (get().rightWidth === next) return;
    set({ rightWidth: next });
    saveStudioPreferences(extractPreferences(get()));
  },
  setCameraProjection: (projection, options) => {
    if (options?.persist === false) {
      set({ cameraProjection: projection });
      return;
    }
    persistedCameraProjection = projection;
    set({ cameraProjection: projection });
    saveStudioPreferences(extractPreferences(get()));
  },
  restoreCameraProjectionPreference: () => set({ cameraProjection: persistedCameraProjection }),
  triggerCameraPreset: (preset) =>
    set((state) => ({
      cameraRequest: { preset, nonce: state.cameraRequest.nonce + 1 },
    })),
  setLightingPreset: (preset) => {
    set({ lightingPreset: preset });
    saveStudioPreferences(extractPreferences(get()));
  },
  setWireframe: (enabled) => set({ wireframe: enabled }),
  setShowSkeleton: (enabled) => set({ showSkeleton: enabled }),
  setShowGrid: (enabled, options) => {
    if (options?.persist === false) {
      set({ showGrid: enabled });
      return;
    }
    persistedShowGrid = enabled;
    set({ showGrid: enabled });
    saveStudioPreferences(extractPreferences(get()));
  },
  restoreGridPreference: () => set({ showGrid: persistedShowGrid }),
  setGridColor: (color) => {
    set({ gridColor: color });
    saveStudioPreferences(extractPreferences(get()));
  },
  setShowShadows: (enabled) => {
    set({ showShadows: enabled });
    saveStudioPreferences(extractPreferences(get()));
  },
  setViewportBackground: (hex) => {
    if (!isHexColor(hex)) return;
    set({ viewportBackground: hex.trim() });
    saveStudioPreferences(extractPreferences(get()));
  },
  setDpr: (dpr) => {
    set({ dpr: clampDpr(dpr, get().dpr) });
    saveStudioPreferences(extractPreferences(get()));
  },
  setShowStats: (show) => {
    set({ showStats: show });
    saveStudioPreferences(extractPreferences(get()));
  },
  resetStudioPreferences: () => {
    const defaults = defaultStudioPreferences();
    persistedShowGrid = defaults.showGrid;
    persistedCameraProjection = defaults.cameraProjection;
    clearStudioPreferences();
    set(defaults);
  },

  setLoadingState: (isLoading, progress = 0) =>
    set({ isLoadingCharacter: isLoading, loadingProgress: progress }),
  setErrorMessage: (msg) => set({ errorMessage: msg }),
  setSaveFeedback: (msg) => set({ saveFeedback: msg }),
  setCapabilities: (capabilities) => set({ capabilities }),
  setRenderStats: (stats) =>
    set((state) => ({
      renderStats: { ...state.renderStats, ...stats },
    })),

  refreshSavedCharacters: async () => {
    try {
      set({ savedCharacters: await listSavedCharacters(), savedCharactersStatus: 'ready' });
    } catch {
      // Keep the last list that was read. The dialog reports the failure.
      set({ savedCharactersStatus: 'failed' });
    }
  },

  saveCurrentCharacter: async () => {
    const savedConfig = get().config;
    const sections = useDocument.getState().byCharacter[savedConfig.characterId];
    // Dev builds keep an applied Mesh Sculpt with the saved project.
    const sculpt = import.meta.env.DEV
      ? (await import('../mesh-sculpt/useSculptStore')).useSculptStore.getState().appliedByCharacter[savedConfig.characterId]
      : undefined;
    let thumbnail: string | undefined;
    try {
      const { captureThumbnail } = await import('../runtime/capture');
      thumbnail = await captureThumbnail();
    } catch {
      thumbnail = undefined;
    }
    const record = await saveCharacterRecord(savedConfig, sculpt, undefined, thumbnail);
    // Edits made while the save was in flight are still unsaved.
    if (get().config === savedConfig && useDocument.getState().byCharacter[savedConfig.characterId] === sections) {
      set({ hasUnsavedChanges: false, savedText: fileText(savedConfig) });
      await deleteDraftRecord(getTabDraftId());
    }
    await get().refreshSavedCharacters();
    return record;
  },

  saveCharacterWithFeedback: () =>
    saveWithFeedback({
      saveCurrentCharacter: () => get().saveCurrentCharacter(),
      setSaveFeedback: (msg) => set({ saveFeedback: msg }),
      setErrorMessage: (msg) => set({ errorMessage: msg }),
      getErrorMessage: () => get().errorMessage,
      hasUnsavedChanges: () => get().hasUnsavedChanges,
    }),

  openSavedCharacter: (record) => {
    if (record.config.body.assetId === 'body_male_alex') {
      get().loadNewConfig(record.config, { clearHistory: true });
      return;
    }
    adoptSections(record.config.characterId, savedSections(record));
    if (import.meta.env.DEV) {
      const saved = record as SavedCharacterRecord & { appliedSculpt?: SculptAppliedSnapshot };
      // The sculpt module is already loaded in dev, so this lands before the character mounts.
      void import('../mesh-sculpt/useSculptStore').then(({ useSculptStore }) =>
        useSculptStore.getState().setAppliedForCharacter(record.config.characterId, saved.appliedSculpt ?? null),
      );
    }
    set({
      hasEnteredStudio: true,
      config: structuredClone(record.config),
      undoStack: [],
      redoStack: [],
      hasUnsavedChanges: false,
      savedText: fileText(record.config),
      lastActionKey: null,
      errorMessage: null,
      saveFeedback: null,
    });
  },

  renameSavedCharacter: async (id, name) => {
    const updated = await renameCharacterRecord(id, name);
    if (updated && get().config.characterId === id) {
      set((state) => ({
        config: { ...state.config, name: updated.config.name },
      }));
    }
    await get().refreshSavedCharacters();
    // It was removed elsewhere, such as in another tab.
    if (!updated) throw new Error('This character is no longer saved.');
  },

  duplicateSavedCharacter: async (id) => {
    const copy = await duplicateCharacterRecord(id);
    await get().refreshSavedCharacters();
    if (!copy) throw new Error('This character is no longer saved.');
  },

  deleteSavedCharacter: async (id) => {
    await deleteCharacterRecord(id);
    // The refresh keeps the old list when it fails, so the deleted character has to go first.
    // The open character's only saved copy is gone, so the studio holds the one left: keep it unsaved,
    // with no saved text an undo could match.
    set((state) => ({
      savedCharacters: state.savedCharacters.filter((record) => record.id !== id),
      ...(state.config.characterId === id ? { hasUnsavedChanges: true, savedText: null } : {}),
    }));
    await get().refreshSavedCharacters();
  },
}));

export type AccessoryGroup = 'Hands' | 'Neck' | 'Face' | 'Belt' | 'Head' | 'Wrists' | 'Back';

import {equipShared,migrateLook} from '../animeModels/shared';
import type {AssetMetadata} from '@character-studio/shared-types';
import { nativeId, isExtra, type Extra, identify, outfit, profiles, type WardrobeSlot } from '../animeModels/nativeProfiles';
import { characters } from '../animeModels/catalog';
import { create } from 'zustand';
import {
  AssetCapabilities,
  AssetCategory,
  BodyMorphKey,
  BodyPresetId,
  BodyProportionKey,
  CharacterConfig,
  CharacterRenderStats,
  createDefaultCharacterConfig,
  defaultUpperClothing,
  migrateMaleBodyV1ToV2,
  Gender,
  getPresetById,
  SavedCharacterRecord,
  sanitizeDisplayText,
} from '@character-studio/shared-types';
import {
  deleteCharacterRecord,
  duplicateCharacterRecord,
  listSavedCharacters,
  renameCharacterRecord,
  readHistory,
  saveCharacterRecord,
} from '../storage/characterDb';

const violetTwins = () => ({ assetId: 'anya_low_twins', assetVersion: '1.0.0' });

import recipe from '../animeModels/shikamaru.json';

export function shikamaruProject(){
 const c=studioProject('male',recipe.body,recipe.bodyVersion);
 c.name='Shikamaru';
 c.sharedLook={version:1,recipe:recipe.id+'@'+recipe.version};
 const ref=(part:string)=>({assetId:recipe.id+'_'+part,assetVersion:recipe.version});
 c.head={version:'head_v1',cut:c.name,strength:1,parameters:{},regions:{},preserveFeatures:true,strokes:[]};
 const slots=['face','hair','eyes','upperClothing','lowerClothing','footwear'] as const;
 for(const part of slots)c.slots[part]=ref(part);
 c.slots.accessories=Object.keys(recipe.parts).filter(k=>!slots.some(s=>s===k)).map(ref);
 return c;
}

function newStudioConfig(gender: Gender, bodyAssetId?: string) {
  const fresh = createDefaultCharacterConfig(gender);
  return import.meta.env.DEV && gender === 'male' && (!bodyAssetId || bodyAssetId === 'body_male_alex_v2')
    ? migrateMaleBodyV1ToV2(fresh).config
    : fresh;
}

export function studioProject(gender:Gender,bodyAssetId?:string,bodyAssetVersion?:string){
    const fresh = newStudioConfig(gender, bodyAssetId);
    if (bodyAssetId) fresh.body.assetId = bodyAssetId;
    if (bodyAssetVersion) fresh.body.assetVersion = bodyAssetVersion;
    const name = identify(bodyAssetId ?? '');
    if (name) {
      fresh.sharedLook={version:1};
      fresh.name = characters[name];
      fresh.appearance.skinTone = profiles[name].skin;
      fresh.body.height = Number((1.795 * profiles[name].size).toFixed(3));
      Object.assign(fresh.slots, outfit(name));
    }
    if (bodyAssetId === 'body_female_anya_v2') {
      fresh.body.morphs = { ...fresh.body.morphs, neckThickness: 0.4 };
      fresh.slots.hair = violetTwins();
      fresh.slots.upperClothing = { assetId: 'anya_crew_tee_v2', assetVersion: '2.0.0' };
      fresh.slots.lowerClothing = { assetId: 'anya_shorts_v2', assetVersion: '2.0.0' };
    }
    return fresh;
}

export type CameraViewPreset =
  | 'front'
  | 'left'
  | 'right'
  | 'back'
  | 'threeQuarterLeft'
  | 'threeQuarterRight'
  | 'top'
  | 'face'
  | 'upperBody'
  | 'fullBody'
  | 'fit'
  | 'reset';

export type LightingPreset =
  | 'neutralStudio'
  | 'outdoorDaylight'
  | 'warmIndoor'
  | 'nighttime';

export type CameraProjection = 'perspective' | 'orthographic';

export interface CameraRequest {
  preset: CameraViewPreset;
  nonce: number;
}

interface CreatorState {
  // First-page archetype selection vs active studio workspace
  hasEnteredStudio: boolean;

  // Character configuration & history (pure serializable data)
  config: CharacterConfig;
  undoStack: CharacterConfig[];
  redoStack: CharacterConfig[];
  hasUnsavedChanges: boolean;
  lastActionKey: string | null;
  lastActionTime: number;

  // UI navigation & inspection state
  selectedCategory: AssetCategory;
  cameraProjection: CameraProjection;
  cameraRequest: CameraRequest;
  lightingPreset: LightingPreset;
  wireframe: boolean;
  showSkeleton: boolean;
  showGrid: boolean;
  gridColor: 'default' | 'white' | 'black';
  showShadows: boolean;
  viewportBackground: string;
  dpr: number;
  showStats: boolean;

  // Runtime status & discovered asset capabilities
  isLoadingCharacter: boolean;
  loadingProgress: number;
  errorMessage: string | null;
  capabilities: AssetCapabilities | null;
  renderStats: CharacterRenderStats;

  // Local saved library
  savedCharacters: SavedCharacterRecord[];
  activeExportSignal: number;

  // Actions
  setSelectedCategory: (category: AssetCategory) => void;
  setName: (name: string) => void;
  setGender: (gender: Gender, bodyAssetId?: string, bodyAssetVersion?: string) => void;
  setBob: (settings: Record<string,number|string>) => void;
  setEyeSize:(key:'eyeWidth'|'eyeHeight',value:number)=>void;
  libraryOpen:boolean;
  showLibrary:(open:boolean)=>void;
  applyLibrary:(item:AssetMetadata|null,action:'equip'|'remove'|'reset'|'restore',tint?:string,conflicts?:AssetMetadata[])=>void;
  setCastTint: (id: string, color: string) => void;
  toggleCastSlot: (slot: WardrobeSlot | Extra | 'restore' | 'clear') => void;
  setPants: (item: { id: string; version: string } | null) => void;
  setTwinTails: (enabled: boolean) => void;
  setShirt: (assetId: string, assetVersion: string) => void;
  setBodyPreset: (presetId: BodyPresetId, bodyAssetId?: string, bodyAssetVersion?: string, resetShirt?: boolean) => void;
  setHeight: (height: number) => void;
  setHead: (head: CharacterConfig['head'], key:string) => void;
  setMorph: (key: BodyMorphKey, value: number) => void;
  resetMorph: (key: BodyMorphKey) => void;
  setProportion: (key: BodyProportionKey, value: number) => void;
  resetProportion: (key: BodyProportionKey) => void;
  setSkinTone: (hexColor: string) => void;
  loadNewConfig: (config: CharacterConfig, options?: { markSaved?: boolean; clearHistory?: boolean }) => void;
  createNewCharacter: (gender?: Gender) => void;
  enterStudioWithGender: (gender: Gender, bodyAssetId?: string, bodyAssetVersion?: string) => void;
  returnToStartScreen: () => void;

  // Undo / Redo
  undo: () => void;
  redo: () => void;

  // Viewport & settings
  setCameraProjection: (projection: CameraProjection) => void;
  triggerCameraPreset: (preset: CameraViewPreset) => void;
  setLightingPreset: (preset: LightingPreset) => void;
  setWireframe: (enabled: boolean) => void;
  setShowSkeleton: (enabled: boolean) => void;
  setShowGrid: (enabled: boolean) => void;
  setGridColor: (color: 'default' | 'white' | 'black') => void;
  setShowShadows: (enabled: boolean) => void;
  setViewportBackground: (hex: string) => void;
  setDpr: (dpr: number) => void;
  setShowStats: (show: boolean) => void;

  // Runtime telemetry callbacks
  setLoadingState: (isLoading: boolean, progress?: number) => void;
  setErrorMessage: (msg: string | null) => void;
  setCapabilities: (capabilities: AssetCapabilities | null) => void;
  setRenderStats: (stats: Partial<CharacterRenderStats>) => void;

  // Persistence
  refreshSavedCharacters: () => Promise<void>;
  saveCurrentCharacter: () => Promise<SavedCharacterRecord>;
  openSavedCharacter: (record: SavedCharacterRecord) => void;
  renameSavedCharacter: (id: string, name: string) => Promise<void>;
  duplicateSavedCharacter: (id: string) => Promise<void>;
  deleteSavedCharacter: (id: string) => Promise<void>;
}

const MAX_UNDO_HISTORY = 50;
const COALESCE_MS = 350;

function applyWithHistory(
  state: CreatorState,
  actionKey: string,
  updater: (prev: CharacterConfig) => CharacterConfig,
): Partial<CreatorState> {
  const now = Date.now();
  const shouldCoalesce =
    state.lastActionKey === actionKey &&
    now - state.lastActionTime < COALESCE_MS &&
    state.undoStack.length > 0;

  const nextConfig = updater(structuredClone(state.config));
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
  };
}

export const useCreatorStore = create<CreatorState>((set, get) => ({
  hasEnteredStudio: false,
  config: newStudioConfig('male'),
  undoStack: [],
  redoStack: [],
  hasUnsavedChanges: false,
  lastActionKey: null,
  lastActionTime: 0,

  selectedCategory: 'body',
  cameraProjection: 'perspective',
  cameraRequest: { preset: 'front', nonce: 1 },
  lightingPreset: 'neutralStudio',
  wireframe: false,
  showSkeleton: false,
  showGrid: true,
  gridColor: 'default',
  showShadows: true,
  viewportBackground: '#101116',
  dpr: typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1,
  showStats: true,

  isLoadingCharacter: false,
  loadingProgress: 0,
  errorMessage: null,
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

  savedCharacters: [],
  activeExportSignal: 0,

  setSelectedCategory: (category) => set({ selectedCategory: category }),

  setName: (name) =>
    set((state) =>
      applyWithHistory(state, 'name', (prev) => ({
        ...prev,
        name: sanitizeDisplayText(name) || prev.name,
      })),
    ),

  setGender: (gender, bodyAssetId, bodyAssetVersion) =>
    set((state) => {
      if (state.config.gender === gender) return {};
      return applyWithHistory(state, `gender:${gender}`, (prev) => {
        const fresh = newStudioConfig(gender, bodyAssetId);
        const isFemaleV2 = bodyAssetId === 'body_female_anya_v2';
        return {
          ...fresh,
          characterId: prev.characterId,
          name: prev.name,
          appearance: {
            ...prev.appearance, // Preserve compatible global settings like skinTone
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

  setBob: settings => set(state=>applyWithHistory(state,'Sakura hair',prev=>{
    if(prev.slots.hair?.assetId===nativeId('Sakura','hair')) prev.slots.hair.bob=settings;
    return prev;
  })),
  setEyeSize:(key,value)=>set(state=>applyWithHistory(state,key,c=>{
    if(c.slots.eyes)c.slots.eyes[key]=value;
    return c;
  })),
  libraryOpen:false,
  showLibrary:libraryOpen=>set({libraryOpen}),
  applyLibrary:(item,action,tint,conflicts=[])=>set(state=>applyWithHistory(state,'library:'+item?.id+':'+action+(tint?':color':''),prev=>{
    if(!item||action==='restore'){
      const fresh=prev.sharedLook?.recipe===recipe.id+'@'+recipe.version && prev.body.assetId===recipe.body?shikamaruProject():studioProject(prev.gender,prev.body.assetId,prev.body.assetVersion);
      return {...prev,slots:fresh.slots,sharedLook:fresh.sharedLook,head:prev.head?{...prev.head,cut:fresh.head?.cut??'Original',strength:1}:fresh.head};
    }
    for(const other of conflicts)prev=equipShared(prev,other,'remove');
    return equipShared(prev,item,action,tint);
  })),
  setCastTint: (id,color) => set(state=>applyWithHistory(state,'tint:'+id,prev=>{
    const refs = [...prev.slots.accessories, prev.slots.hair, prev.slots.upperClothing,
      prev.slots.lowerClothing, prev.slots.footwear];
    const item = refs.find(ref=>ref?.assetId===id);
    if (item) item.tint=color;
    return prev;
  })),
  toggleCastSlot: (slot) => set(state => applyWithHistory(state, 'cast:' + slot, prev => {
    const name = identify(prev.body.assetId);
    if (!name) return prev;
    const original = outfit(name);
    if (isExtra(slot)) {
      const item = original.accessories.find(ref=>ref.assetId===nativeId(name,slot));
      if (!item) return prev;
      const old = prev.slots.accessories;
      const accessories = old.some(a=>a.assetId===item.assetId) ? old.filter(a=>a.assetId!==item.assetId) : [...old,item];
      return {...prev,slots:{...prev.slots,accessories}};
    }
    const patch = slot === 'restore' ? original : slot === 'clear'
      ? { accessories:[], hair:null, upperClothing:null, lowerClothing:null, footwear:null }
      : { [slot]: prev.slots[slot] ? null : original[slot] };
    return { ...prev, slots: { ...prev.slots, ...patch } };
  })),

  setPants: (item) =>
    set((state) =>
      applyWithHistory(state, 'pants:' + (item?.id ?? 'default'), (prev) => ({
        ...prev,
        slots: { ...prev.slots, lowerClothing: item ? { assetId: item.id, assetVersion: item.version } : null },
      })),
    ),

  setTwinTails: (enabled) =>
    set((state) => state.config.body.assetId !== 'body_female_anya_v2' ? {} :
      applyWithHistory(state, 'hair:' + enabled, (prev) => ({
        ...prev,
        sharedLook: prev.sharedLook && {...prev.sharedLook, bareHair:false},
        slots: { ...prev.slots, hair: enabled ? violetTwins() : null },
      })),
    ),

  setShirt: (assetId, assetVersion) =>
    set((state) =>
      applyWithHistory(state, 'shirt:' + assetId, (prev) => ({
        ...prev,
        slots: { ...prev.slots, upperClothing: { assetId, assetVersion } },
      })),
    ),

  setBodyPreset: (presetId, bodyAssetId, bodyAssetVersion, resetShirt = false) =>
    set((state) =>
      applyWithHistory(state, `preset:${presetId}`, (prev) => {
        const preset = getPresetById(presetId);
        if (!preset) return prev;
        const morphs: Record<string, number> = {};
        for (const [k, v] of Object.entries(preset.morphs)) {
          if (typeof v === 'number') morphs[k] = v;
        }
        return {
          ...prev,
          gender: preset.gender,
          slots: resetShirt
            ? { ...prev.slots, upperClothing: defaultUpperClothing(bodyAssetId ?? preset.defaultAssetId) }
            : prev.slots,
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

  setHeight: (height) =>
    set((state) =>
      applyWithHistory(state, 'height', (prev) => ({
        ...prev,
        body: {
          ...prev.body,
          height: Math.min(2.2, Math.max(1.3, Number(height.toFixed(2)))),
        },
      })),
    ),

  setHead: (head,key) => set(state=>applyWithHistory(state,'head:'+key,prev=>({...prev,head,slots:head && head.cut===prev.head?.cut?prev.slots:{...prev.slots,face:null}}))),
  setMorph: (key, value) =>
    set((state) =>
      applyWithHistory(state, `morph:${key}`, (prev) => ({
        ...prev,
        body: {
          ...prev.body,
          morphs: {
            ...prev.body.morphs,
            [key]: Math.min(1, Math.max(0, Number(value.toFixed(3)))),
          },
        },
      })),
    ),

  resetMorph: (key) =>
    set((state) =>
      applyWithHistory(state, `resetMorph:${key}`, (prev) => {
        const preset = getPresetById(prev.body.preset);
        const defaultVal = preset?.morphs[key] ?? 0.5;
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
    set((state) =>
      applyWithHistory(state, `proportion:${key}`, (prev) => ({
        ...prev,
        body: {
          ...prev.body,
          proportions: {
            ...prev.body.proportions,
            [key]: Math.min(1.3, Math.max(0.75, Number(value.toFixed(3)))),
          },
        },
      })),
    ),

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

  setSkinTone: (hexColor) =>
    set((state) =>
      applyWithHistory(state, 'skinTone', (prev) => ({
        ...prev,
        appearance: {
          ...prev.appearance,
          skinTone: hexColor,
        },
      })),
    ),

  loadNewConfig: (nextConfig, options) =>
    set((state) => ({
      hasEnteredStudio: true,
      config: structuredClone(nextConfig),
      undoStack: options?.clearHistory
        ? []
        : [...state.undoStack.slice(-(MAX_UNDO_HISTORY - 1)), structuredClone(state.config)],
      redoStack: [],
      hasUnsavedChanges: !options?.markSaved,
      lastActionKey: null,
      errorMessage: null,
    })),

  createNewCharacter: (gender = 'male') => {
    const fresh = newStudioConfig(gender);
    set({
      config: fresh,
      undoStack: [],
      redoStack: [],
      hasUnsavedChanges: false,
      lastActionKey: null,
      errorMessage: null,
    });
  },

  enterStudioWithGender: (gender, bodyAssetId, bodyAssetVersion) => {
    const fresh=bodyAssetId===recipe.id?shikamaruProject():studioProject(gender,bodyAssetId,bodyAssetVersion);
    set({
      hasEnteredStudio: true,
      selectedCategory: 'body',
      config: fresh,
      undoStack: [],
      redoStack: [],
      hasUnsavedChanges: false,
      lastActionKey: null,
      errorMessage: null,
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
        hasUnsavedChanges: true,
        lastActionKey: null,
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
        hasUnsavedChanges: true,
        lastActionKey: null,
      };
    }),

  setCameraProjection: (projection) => set({ cameraProjection: projection }),
  triggerCameraPreset: (preset) =>
    set((state) => ({
      cameraRequest: { preset, nonce: state.cameraRequest.nonce + 1 },
    })),
  setLightingPreset: (preset) => set({ lightingPreset: preset }),
  setWireframe: (enabled) => set({ wireframe: enabled }),
  setShowSkeleton: (enabled) => set({ showSkeleton: enabled }),
  setShowGrid: (enabled) => set({ showGrid: enabled }),
  setGridColor: (color) => set({ gridColor: color }),
  setShowShadows: (enabled) => set({ showShadows: enabled }),
  setViewportBackground: (hex) => set({ viewportBackground: hex }),
  setDpr: (dpr) => set({ dpr: Math.min(2, Math.max(0.75, dpr)) }),
  setShowStats: (show) => set({ showStats: show }),

  setLoadingState: (isLoading, progress = 0) =>
    set({ isLoadingCharacter: isLoading, loadingProgress: progress }),
  setErrorMessage: (msg) => set({ errorMessage: msg }),
  setCapabilities: (capabilities) => set({ capabilities }),
  setRenderStats: (stats) =>
    set((state) => ({
      renderStats: { ...state.renderStats, ...stats },
    })),

  refreshSavedCharacters: async () => {
    const records = await listSavedCharacters();
    set({ savedCharacters: records });
  },

  saveCurrentCharacter: async () => {
    const {config,undoStack,redoStack} = get();
    const snapshot = import.meta.env.DEV && identify(config.body.assetId)
      ? (await import('../mesh-sculpt/useSculptStore')).useSculptStore.getState().appliedByCharacter[config.characterId]
      : undefined;
    const record = await saveCharacterRecord(config, snapshot,config.sharedLook?{undoStack,redoStack}:undefined);
    if(get().config===config)set({ hasUnsavedChanges: false });
    await get().refreshSavedCharacters();
    return record;
  },

  openSavedCharacter: async (record) => {
    const upgrade=import.meta.env.DEV && !!identify(record.config.body.assetId) && !record.config.sharedLook;
    const config=upgrade?migrateLook(record.config):structuredClone(record.config);
    if(upgrade)config.characterId='char_'+crypto.randomUUID();

    if (import.meta.env.DEV && identify(record.config.body.assetId)) {
      const { useSculptStore } = await import('../mesh-sculpt/useSculptStore');
      const saved = record as SavedCharacterRecord & { appliedSculpt?: import('../mesh-sculpt/SculptSession').SculptAppliedSnapshot };
      useSculptStore.getState().setAppliedForCharacter(config.characterId, saved.appliedSculpt ?? null);
    }
    set({
      hasEnteredStudio: true,
      config,
      ...readHistory(record as Parameters<typeof readHistory>[0],config),
      hasUnsavedChanges: upgrade,
      lastActionKey: null,
      errorMessage: null,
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
  },

  duplicateSavedCharacter: async (id) => {
    await duplicateCharacterRecord(id);
    await get().refreshSavedCharacters();
  },

  deleteSavedCharacter: async (id) => {
    await deleteCharacterRecord(id);
    await get().refreshSavedCharacters();
  },
}));

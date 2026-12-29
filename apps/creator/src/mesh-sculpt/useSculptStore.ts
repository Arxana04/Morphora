import { create } from 'zustand';
import type { AnatomicalRegionId, DebugPoseId } from '../anatomy/types';
import type { SculptAppliedSnapshot, SculptSession } from './SculptSession';
import type {
  BeforeAfterCompareMode,
  BrushFalloffType,
  BrushSettings,
  CameraBookmark,
  ClothingPreviewStyle,
  GarmentFitMode,
  GarmentFitStatusSummary,
  MaskProtectionSettings,
  RestoreReferenceKind,
  RigAdaptationStatus,
  SculptCameraAngle,
  SculptHistoryMetaEntry,
  SculptInspectorTab,
  SculptLayerSummary,
  SculptMeasureReadout,
  SculptPresetRecord,
  SculptSelectionMode,
  SculptToolId,
  SculptValidationReport,
  SculptViewportMode,
  SymmetrySettings,
} from './types';

export interface SculptCameraCommand {
  nonce: number;
  kind: 'angle' | 'focusSelected' | 'frameCharacter' | 'reset' | 'bookmark';
  angle?: SculptCameraAngle;
  bookmark?: CameraBookmark;
}

export interface SculptState {
  enabled: boolean;
  candidate?: SculptAppliedSnapshot;
  session: SculptSession | null;
  /** Per-character applied sculpt snapshots keyed by characterId so instances stay isolated */
  appliedByCharacter: Record<string, SculptAppliedSnapshot>;
  approvedBaseByAsset: Record<string, SculptPresetRecord>;

  // Workspace layout
  leftToolbarOpen: boolean;
  inspectorOpen: boolean;
  activeTab: SculptInspectorTab;
  showHistoryPanel: boolean;
  unsavedExitModalOpen: boolean;
  resetMenuOpen: boolean;
  fullResetConfirmOpen: boolean;

  // Active tool & brush settings
  activeTool: SculptToolId;
  selectionMode: SculptSelectionMode;
  brush: BrushSettings;
  proportionalRadius: number;
  proportionalFalloff: BrushFalloffType;
  restoreTarget: RestoreReferenceKind;

  // Symmetry & Masking
  symmetry: SymmetrySettings;
  showSymmetryOverlay: boolean;
  maskProtection: MaskProtectionSettings;
  showMaskOverlay: boolean;

  // Viewport & Display modes
  viewportMode: SculptViewportMode;
  keepOriginalSkin: boolean;
  clothingPreviewStyle: ClothingPreviewStyle;
  isolatedGarmentName: string | null;
  wireframeOverlay: boolean;
  wireframeOpacity: number;
  wireframeShowVertices: boolean;
  wireframeShowEdges: boolean;
  wireframeShowFaces: boolean;
  showXRaySkeleton: boolean;
  showJointPreview: boolean;
  beforeAfterMode: BeforeAfterCompareMode;
  beforeAfterSplitRatio: number;

  // Temporary non-destructive visibility toggles inside Mesh Sculpt
  hideHair: boolean;
  hideUpperClothing: boolean;
  hideLowerClothing: boolean;
  hideFootwear: boolean;
  hideAccessories: boolean;

  // Camera
  cameraLocked: boolean;
  cameraNearPlane: number;
  cameraBookmarks: CameraBookmark[];
  cameraCommand: SculptCameraCommand | null;

  // Animation validation
  testPose: DebugPoseId;
  testAnimClip: string;
  testAnimPlaying: boolean;
  testAnimSpeed: number;
  testAnimFraction: number;
  testAnimSeek: number | null;

  // Skin weight painting
  selectedWeightBone: string | null;
  weightBrushTarget: number;

  // Numerical / Anatomical / Revision telemetry
  revision: number;
  vertexCount: number;
  selectedVertexCount: number;
  selectionSpace: 'character' | 'local';
  selectionCentroid: [number, number, number] | null;
  selectedRegion: AnatomicalRegionId | null;
  activeLayerId: string | null;
  layers: SculptLayerSummary[];
  historyEntries: SculptHistoryMetaEntry[];
  historyCursor: number;
  historyRetainedCount: number;
  historyMaxEntries: number;
  historyBytes: number;
  canUndo: boolean;
  canRedo: boolean;
  hasUnsavedChanges: boolean;
  validationReport: SculptValidationReport | null;
  rigStatus: RigAdaptationStatus | null;
  garmentFitMode: GarmentFitMode;
  garmentFitStatus: GarmentFitStatusSummary | null;
  anatomicalParams: Record<string, number>;
  savedPresets: SculptPresetRecord[];
  measureReadout: SculptMeasureReadout;
  lastStrokeMs: number;
  maxDisplacementMm: number;
  statusBanner: string | null;

  // Actions
  set: (patch: Partial<SculptState>) => void;
  setBrush: (patch: Partial<BrushSettings>) => void;
  setSymmetry: (patch: Partial<SymmetrySettings>) => void;
  setMaskProtection: (patch: Partial<MaskProtectionSettings>) => void;
  syncFromSession: (session: SculptSession) => void;
  triggerCamera: (cmd: Omit<SculptCameraCommand, 'nonce'>) => void;
  addCameraBookmark: (bm: CameraBookmark) => void;
  setAppliedForCharacter: (characterId: string, snap: SculptAppliedSnapshot | null) => void;
  setApprovedBaseForAsset: (assetId: string, preset: SculptPresetRecord) => void;
}

let sculptCamNonce = 1;

export const useSculptStore = create<SculptState>((set) => ({
  enabled: false,
  session: null,
  appliedByCharacter: {},
  approvedBaseByAsset: {},

  leftToolbarOpen: true,
  inspectorOpen: true,
  activeTab: 'tool',
  showHistoryPanel: false,
  unsavedExitModalOpen: false,
  resetMenuOpen: false,
  fullResetConfirmOpen: false,

  activeTool: 'grab',
  selectionMode: 'vertex',
  brush: {
    radius: 0.045,
    strength: 0.45,
    falloff: 'smooth',
    hardness: 0.25,
    spacing: 0.18,
    pressureSensitivity: true,
    inverted: false,
    frontFacingOnly: true,
    connectedOnly: true,
    axisConstraint: 'free',
    precisionMode: false,
  },
  proportionalRadius: 0.09,
  proportionalFalloff: 'smooth',
  restoreTarget: 'original',

  symmetry: {
    enabled: true,
    toleranceMm: 6.0,
    centerlineLock: true,
    centerlineThresholdMm: 2.0,
  },
  showSymmetryOverlay: false,
  maskProtection: {
    protectEyes: true,
    protectEyelids: true,
    protectLips: false,
    protectFacialBoundaries: false,
    protectNeckSeams: false,
    protectHands: false,
    protectFingers: false,
    protectFeet: false,
    protectJointCenters: false,
    protectAttachments: false,
    protectUvSeams: false,
  },
  showMaskOverlay: true,

  viewportMode: 'clay',
  keepOriginalSkin: false,
  clothingPreviewStyle: 'full',
  isolatedGarmentName: null,
  wireframeOverlay: false,
  wireframeOpacity: 0.72,
  wireframeShowVertices: true,
  wireframeShowEdges: true,
  wireframeShowFaces: false,
  showXRaySkeleton: false,
  showJointPreview: true,
  beforeAfterMode: 'off',
  beforeAfterSplitRatio: 0.5,

  hideHair: false,
  hideUpperClothing: false,
  hideLowerClothing: false,
  hideFootwear: false,
  hideAccessories: false,

  cameraLocked: false,
  cameraNearPlane: 0.02,
  cameraBookmarks: [],
  cameraCommand: null,

  testPose: 'original',
  testAnimClip: '',
  testAnimPlaying: false,
  testAnimSpeed: 1.0,
  testAnimFraction: 0,
  testAnimSeek: null,

  selectedWeightBone: 'UpperChest',
  weightBrushTarget: 0.75,

  revision: 1,
  vertexCount: 0,
  selectedVertexCount: 0,
  selectionSpace: 'character',
  selectionCentroid: null,
  selectedRegion: null,
  activeLayerId: null,
  layers: [],
  historyEntries: [],
  historyCursor: -1,
  historyRetainedCount: 0,
  historyMaxEntries: 150,
  historyBytes: 0,
  canUndo: false,
  canRedo: false,
  hasUnsavedChanges: false,
  validationReport: null,
  rigStatus: null,
  garmentFitMode: 'live',
  garmentFitStatus: null,
  anatomicalParams: {},
  savedPresets: [],
  measureReadout: {
    pointA: null,
    pointB: null,
    distanceMm: null,
    surfaceDisplacementMm: null,
  },
  lastStrokeMs: 0,
  maxDisplacementMm: 0,
  statusBanner: null,

  set: (patch) => set(patch),
  setBrush: (patch) => set((s) => ({ brush: { ...s.brush, ...patch } })),
  setSymmetry: (patch) => set((s) => ({ symmetry: { ...s.symmetry, ...patch } })),
  setMaskProtection: (patch) => set((s) => ({ maskProtection: { ...s.maskProtection, ...patch } })),
  triggerCamera: (cmd) => set({ cameraCommand: { ...cmd, nonce: ++sculptCamNonce } }),
  addCameraBookmark: (bm) => set((s) => ({ cameraBookmarks: [...s.cameraBookmarks, bm] })),
  setAppliedForCharacter: (characterId, snap) =>
    set((s) => {
      const next = { ...s.appliedByCharacter };
      if (snap) next[characterId] = snap;
      else delete next[characterId];
      return { appliedByCharacter: next };
    }),
  setApprovedBaseForAsset: (assetId, preset) =>
    set((s) => ({
      approvedBaseByAsset: { ...s.approvedBaseByAsset, [assetId]: preset },
    })),

  syncFromSession: (session) =>
    set((s) => {
      const disp = session.getDisplacementStats();
      return {
        session,
        revision: session.revisionMgr.getRevision(),
        vertexCount: session.geometry.vertexCount,
        selectedVertexCount: session.selection.getSelectedCount(),
        selectionCentroid: session.selection.getSelectionCentroid(s.selectionSpace),
        activeLayerId: session.layers.getActiveLayerId(),
        layers: session.layers.getSummaries(),
        historyEntries: session.history.getMetadataList(),
        historyCursor: session.history.getCursor(),
        historyRetainedCount: session.history.getRetainedCount(),
        historyMaxEntries: session.history.maxEntries,
        historyBytes: session.history.getEstimatedBytes(),
        canUndo: session.history.canUndo(),
        canRedo: session.history.canRedo(),
        hasUnsavedChanges: session.hasUnsavedChanges(),
        validationReport: session.getValidationReport(),
        rigStatus: session.getRigStatus(),
        garmentFitStatus: session.garmentBridge.getStatusSummary(),
        anatomicalParams: session.getAnatomicalParams(),
        maxDisplacementMm: disp.maxDisplacementMm,
      };
    }),
}));

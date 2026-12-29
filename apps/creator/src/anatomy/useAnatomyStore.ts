import { create } from 'zustand';
import type {
  AnatomyCameraAngle,
  AnatomyFocusPreset,
  AnatomyTab,
  AnatomicalRegionId,
  BoneInfo,
  ClothingThresholdConfig,
  CoordinateConventionsReport,
  CrossSectionMetrics,
  CrossSectionOrientation,
  CrossSectionPresetId,
  DebugPoseId,
  DeformationDiagnosticItem,
  GarmentClearanceReport,
  LandmarkItem,
  MeasurementValue,
  MeshCategory,
  MeshDiagnosticIssue,
  MeshStatsSummary,
  MorphTargetInfo,
  NormalDisplayMode,
  ScreenLabel,
  SkinWeightAuditSummary,
  SkinWeightMode,
  SymmetryComparison,
  VisualizationMode,
  WireframeStyle,
} from './types';

export interface XRayOpacityMap {
  body: number;
  skeleton: number;
  clothing: number;
  hair: number;
  accessories: number;
  eyes: number;
}

export interface AnatomyState {
  enabled: boolean;
  inspectorOpen: boolean;
  activeTab: AnatomyTab;
  mode: VisualizationMode;

  // Clay options
  clayLightAzimuth: number;
  clayLightElevation: number;
  clayLightIntensity: number;
  clayAOEnabled: boolean;

  // Wireframe options
  wireframeStyle: WireframeStyle;
  wireframeThickness: number;
  wireframeOpacity: number;
  wireframeFrontOnly: boolean;
  wireframeShowHiddenEdges: boolean;
  wireframeShowVertices: boolean;
  wireframeVertexSize: number;
  wireframeEdgeLoopVertex: number | null;

  // Skeleton options
  showSkeletonOverlay: boolean;
  showBoneNames: boolean;
  showBoneAxes: boolean;
  showBindPoseGhost: boolean;
  skeletonDepthTest: boolean;
  selectedBoneName: string | null;
  bones: BoneInfo[];
  boneSearch: string;

  // X-Ray opacities
  xrayOpacity: XRayOpacityMap;

  // Skin weights
  skinWeightMode: SkinWeightMode;
  selectedWeightBone: string | null;
  inspectedVertexIndex: number | null;
  weightAudit: SkinWeightAuditSummary | null;

  // Surface normals
  normalDisplayMode: NormalDisplayMode;
  showVertexNormals: boolean;
  showFaceNormals: boolean;
  showHardEdges: boolean;
  hardEdgeAngleDeg: number;
  normalLength: number;

  // Anatomical regions
  selectedRegion: AnatomicalRegionId | null;

  // Landmarks
  showLandmarks: boolean;
  showLandmarkLabels: boolean;
  showLandmarkJoints: boolean;
  showLandmarkSurface: boolean;
  landmarks: LandmarkItem[];

  // Measurements & Proportion guides
  measurements: MeasurementValue[];
  coordinateReport: CoordinateConventionsReport | null;
  showProportionGuides: boolean;
  guideHeadUnits: number;
  guideShowCenterline: boolean;
  guideShowHorizontalLines: boolean;
  guideShowSymmetryPlane: boolean;
  guideShowGroundPlane: boolean;
  guideShowGrid: boolean;
  guideGridSpacingCm: number;
  measurementRefreshNonce: number;

  // Cross-section inspector
  crossSectionEnabled: boolean;
  crossSectionOrientation: CrossSectionOrientation;
  crossSectionOffset: number; // meters along plane normal
  crossSectionPitchDeg: number;
  crossSectionYawDeg: number;
  crossSectionInvert: boolean;
  crossSectionShowOutline: boolean;
  crossSectionMetrics: CrossSectionMetrics | null;

  // Mesh quality & visibility
  selectedMeshName: string | null;
  meshSearch: string;
  meshStats: MeshStatsSummary[];
  hiddenMeshes: Record<string, boolean>;
  categoryVisibility: Record<MeshCategory, boolean>;
  diagnosticsIssues: MeshDiagnosticIssue[];
  diagnosticsNonce: number;
  selectedIssueId: string | null;
  showIssueHighlights: boolean;
  drawCallsSnapshot: number;

  // Symmetry inspector
  symmetryToleranceMm: number;
  symmetryResult: SymmetryComparison | null;
  symmetryNonce: number;

  // Clothing fit inspector
  clothingThresholds: ClothingThresholdConfig;
  selectedGarmentMesh: string | null;
  clothingReports: GarmentClearanceReport[];
  clothingNonce: number;

  // Pose & Deformation
  reviewCue: ''|'friendlyWave'|'nod'|'tilt'|'handToChest';
  reviewTime:number;
  reviewPlaying:boolean;
  reviewReport:string;
  debugPose: DebugPoseId;
  playbackSpeed: number;
  stepFramesNonce: number;
  stepDirection: 1 | -1;
  deformationDiagnostics: DeformationDiagnosticItem[];
  deformationNonce: number;
  deformationHeatmapType: 'stretch' | 'compression' | 'both';

  // Morph Target Inspector
  morphTargets: MorphTargetInfo[];
  isolatedMorph: string | null;
  morphCompareBaseline: boolean;
  morphValuesSnapshot: Record<string, number>;

  // Camera controls
  cameraLockRotation: boolean;
  cameraAutoRotate: boolean;
  cameraAutoRotateSpeed: number;
  cameraFov: number;
  cameraAction:
    | { kind: 'angle'; angle: AnatomyCameraAngle; nonce: number }
    | { kind: 'focus'; preset: AnatomyFocusPreset; nonce: number }
    | { kind: 'point'; point: [number, number, number]; distance: number; nonce: number }
    | { kind: 'reset'; nonce: number }
    | { kind: 'screenshot'; includeOverlays: boolean; nonce: number }
    | { kind: 'sixAngle'; includeOverlays: boolean; nonce: number }
    | null;

  // Projected labels rendered in viewport overlay
  screenLabels: ScreenLabel[];

  // Actions
  setEnabled: (enabled: boolean) => void;
  toggleEnabled: () => void;
  set: (patch: Partial<AnatomyState>) => void;
  clearAllOverlays: () => void;
  setCategoryVisible: (category: MeshCategory, visible: boolean) => void;
  setMeshHidden: (meshName: string, hidden: boolean) => void;
  setXRayOpacity: (key: keyof XRayOpacityMap, value: number) => void;
  triggerCameraAngle: (angle: AnatomyCameraAngle) => void;
  triggerCameraFocus: (preset: AnatomyFocusPreset) => void;
  triggerFocusPoint: (point: [number, number, number], distance?: number) => void;
  triggerCameraReset: () => void;
  triggerScreenshot: (includeOverlays: boolean) => void;
  triggerSixAngleExport: (includeOverlays: boolean) => void;
  applyCrossSectionPreset: (preset: CrossSectionPresetId, boundsY?: number, headY?: number) => void;
}

const DEFAULT_CATEGORY_VISIBILITY: Record<MeshCategory, boolean> = {
  body: true,
  shirt: true,
  hoodie: true,
  jacket: true,
  trousers: true,
  shorts: true,
  footwear: true,
  hair: true,
  accessories: true,
  eyes: true,
  other: true,
};

let camNonce = 1;

export const useAnatomyStore = create<AnatomyState>((set) => ({
  enabled: false,
  inspectorOpen: true,
  activeTab: 'display',
  mode: 'original',

  clayLightAzimuth: 32,
  clayLightElevation: 38,
  clayLightIntensity: 1.4,
  clayAOEnabled: true,

  wireframeStyle: 'overSolid',
  wireframeThickness: 1.15,
  wireframeOpacity: 0.72,
  wireframeFrontOnly: false,
  wireframeShowHiddenEdges: true,
  wireframeShowVertices: false,
  wireframeVertexSize: 3.0,
  wireframeEdgeLoopVertex: null,

  showSkeletonOverlay: false,
  showBoneNames: false,
  showBoneAxes: false,
  showBindPoseGhost: false,
  skeletonDepthTest: false,
  selectedBoneName: null,
  bones: [],
  boneSearch: '',

  xrayOpacity: {
    body: 0.28,
    skeleton: 1.0,
    clothing: 0.55,
    hair: 0.45,
    accessories: 0.75,
    eyes: 0.85,
  },

  skinWeightMode: 'boneInfluence',
  selectedWeightBone: null,
  inspectedVertexIndex: null,
  weightAudit: null,

  normalDisplayMode: 'shaded',
  showVertexNormals: false,
  showFaceNormals: false,
  showHardEdges: false,
  hardEdgeAngleDeg: 45,
  normalLength: 0.02,

  selectedRegion: null,

  showLandmarks: false,
  showLandmarkLabels: true,
  showLandmarkJoints: true,
  showLandmarkSurface: true,
  landmarks: [],

  measurements: [],
  coordinateReport: null,
  showProportionGuides: false,
  guideHeadUnits: 7.5,
  guideShowCenterline: true,
  guideShowHorizontalLines: true,
  guideShowSymmetryPlane: true,
  guideShowGroundPlane: true,
  guideShowGrid: false,
  guideGridSpacingCm: 10,
  measurementRefreshNonce: 0,

  crossSectionEnabled: false,
  crossSectionOrientation: 'horizontal',
  crossSectionOffset: 1.0,
  crossSectionPitchDeg: 0,
  crossSectionYawDeg: 0,
  crossSectionInvert: false,
  crossSectionShowOutline: true,
  crossSectionMetrics: null,

  selectedMeshName: null,
  meshSearch: '',
  meshStats: [],
  hiddenMeshes: {},
  categoryVisibility: { ...DEFAULT_CATEGORY_VISIBILITY },
  diagnosticsIssues: [],
  diagnosticsNonce: 0,
  selectedIssueId: null,
  showIssueHighlights: true,
  drawCallsSnapshot: 0,

  symmetryToleranceMm: 2.0,
  symmetryResult: null,
  symmetryNonce: 0,

  clothingThresholds: {
    tightMm: 2,
    snugMm: 5,
    regularMm: 15,
    looseMm: 30,
  },
  selectedGarmentMesh: null,
  clothingReports: [],
  clothingNonce: 0,

  reviewCue:'',reviewTime:0,reviewPlaying:false,reviewReport:'',
  debugPose: 'original',
  playbackSpeed: 1.0,
  stepFramesNonce: 0,
  stepDirection: 1,
  deformationDiagnostics: [],
  deformationNonce: 0,
  deformationHeatmapType: 'both',

  morphTargets: [],
  isolatedMorph: null,
  morphCompareBaseline: false,
  morphValuesSnapshot: {},

  cameraLockRotation: false,
  cameraAutoRotate: false,
  cameraAutoRotateSpeed: 1.5,
  cameraFov: 38,
  cameraAction: null,

  screenLabels: [],

  setEnabled: (enabled) => set({ enabled, ...(enabled ? { inspectorOpen: true } : { screenLabels: [] }) }),
  toggleEnabled: () =>
    set((s) => ({
      enabled: !s.enabled,
      ...(s.enabled ? { screenLabels: [] } : { inspectorOpen: true }),
    })),
  set: (patch) => set(patch),

  clearAllOverlays: () =>
    set({
      mode: 'original',
      showSkeletonOverlay: false,
      showBoneNames: false,
      showBoneAxes: false,
      showBindPoseGhost: false,
      showVertexNormals: false,
      showFaceNormals: false,
      showHardEdges: false,
      wireframeShowVertices: false,
      wireframeEdgeLoopVertex: null,
      showLandmarks: false,
      showProportionGuides: false,
      crossSectionEnabled: false,
      showIssueHighlights: false,
      selectedIssueId: null,
      selectedRegion: null,
      selectedBoneName: null,
      hiddenMeshes: {},
      categoryVisibility: { ...DEFAULT_CATEGORY_VISIBILITY },
      screenLabels: [],
    }),

  setCategoryVisible: (category, visible) =>
    set((s) => ({
      categoryVisibility: { ...s.categoryVisibility, [category]: visible },
    })),

  setMeshHidden: (meshName, hidden) =>
    set((s) => ({
      hiddenMeshes: { ...s.hiddenMeshes, [meshName]: hidden },
    })),

  setXRayOpacity: (key, value) =>
    set((s) => ({
      xrayOpacity: { ...s.xrayOpacity, [key]: Math.min(1, Math.max(0, value)) },
    })),

  triggerCameraAngle: (angle) =>
    set({ cameraAction: { kind: 'angle', angle, nonce: ++camNonce } }),
  triggerCameraFocus: (preset) =>
    set({ cameraAction: { kind: 'focus', preset, nonce: ++camNonce } }),
  triggerFocusPoint: (point, distance = 0.45) =>
    set({ cameraAction: { kind: 'point', point, distance, nonce: ++camNonce } }),
  triggerCameraReset: () =>
    set({ cameraAction: { kind: 'reset', nonce: ++camNonce } }),
  triggerScreenshot: (includeOverlays) =>
    set({ cameraAction: { kind: 'screenshot', includeOverlays, nonce: ++camNonce } }),
  triggerSixAngleExport: (includeOverlays) =>
    set({ cameraAction: { kind: 'sixAngle', includeOverlays, nonce: ++camNonce } }),

  applyCrossSectionPreset: (preset, height = 1.7, _headY) => {
    const presetFractions: Record<CrossSectionPresetId, number> = {
      skull: 0.94,
      jaw: 0.875,
      neck: 0.835,
      shoulders: 0.785,
      chest: 0.73,
      waist: 0.61,
      hips: 0.525,
      upperArms: 0.70,
      thighs: 0.39,
    };
    const frac = presetFractions[preset];
    set({
      crossSectionEnabled: true,
      crossSectionOrientation: 'horizontal',
      crossSectionPitchDeg: 0,
      crossSectionYawDeg: 0,
      crossSectionOffset: Number((height * frac).toFixed(3)),
    });
  },
}));

import type * as THREE from 'three';
import type { AnatomicalRegionId, DebugPoseId } from '../anatomy/types';

export type SculptToolId =
  | 'select'
  | 'grab'
  | 'move'
  | 'clayAdd' | 'clayCut'
  | 'inflate'
  | 'deflate'
  | 'smooth'
  | 'relax'
  | 'flatten'
  | 'pinch'
  | 'crease'
  | 'vertexEdit'
  | 'proportional'
  | 'mask'
  | 'restore'
  | 'measure';

export type SculptSelectionMode =
  | 'vertex'
  | 'edge'
  | 'face'
  | 'box'
  | 'lasso'
  | 'brush'
  | 'connected'
  | 'region';

export type BrushFalloffType =
  | 'smooth'
  | 'linear'
  | 'sharp'
  | 'spherical'
  | 'constant';

export type AxisConstraint = 'free' | 'x' | 'y' | 'z' | 'normal';

export type SculptViewportMode =
  | 'solid'
  | 'wireframe'
  | 'clay'
  | 'textured'
  | 'clothing'
  | 'xray';

export type ClothingPreviewStyle =
  | 'full'
  | 'transparent'
  | 'wireframe'
  | 'bodyUnder'
  | 'collision'
  | 'clearance'
  | 'isolated';

export type RestoreReferenceKind =
  | 'original'
  | 'sessionStart'
  | 'savedPreset'
  | 'layerInput';

export type BeforeAfterCompareMode =
  | 'off'
  | 'original'
  | 'sessionStart'
  | 'split';

export type ValidationLevel = 'green' | 'yellow' | 'red';

export type SculptCameraAngle =
  | 'front'
  | 'back'
  | 'left'
  | 'right'
  | 'top'
  | 'bottom'
  | 'frontThreeQuarter'
  | 'rearThreeQuarter';

export interface CameraBookmark {
  id: string;
  name: string;
  position: [number, number, number];
  target: [number, number, number];
  projection: 'perspective' | 'orthographic';
  fov: number;
  zoom: number;
}

export interface BrushSettings {
  radius: number; // meters in character space (0.005 .. 0.35)
  strength: number; // 0.01 .. 1.0
  falloff: BrushFalloffType;
  hardness: number; // 0 .. 1
  spacing: number; // fraction of radius (0.05 .. 0.6)
  pressureSensitivity: boolean;
  inverted: boolean;
  frontFacingOnly: boolean;
  connectedOnly: boolean;
  axisConstraint: AxisConstraint;
  precisionMode: boolean;
}

export interface SymmetrySettings {
  enabled: boolean;
  toleranceMm: number;
  centerlineLock: boolean;
  centerlineThresholdMm: number;
}

export interface MaskProtectionSettings {
  protectEyes: boolean;
  protectEyelids: boolean;
  protectLips: boolean;
  protectFacialBoundaries: boolean;
  protectNeckSeams: boolean;
  protectHands: boolean;
  protectFingers: boolean;
  protectFeet: boolean;
  protectJointCenters: boolean;
  protectAttachments: boolean;
  protectUvSeams: boolean;
}

export interface SculptLayerData {
  id: string;
  name: string;
  visible: boolean;
  enabled: boolean;
  strength: number; // 0 .. 1.5
  locked: boolean;
  symmetryEnabled: boolean;
  /** Deltas in mesh bind space (length = vertexCount * 3) */
  deltas: Float32Array;
}

export interface SculptLayerSummary {
  id: string;
  name: string;
  visible: boolean;
  enabled: boolean;
  strength: number;
  locked: boolean;
  symmetryEnabled: boolean;
  activeVertexCount: number;
  maxDisplacementMm: number;
}

export interface SculptValidationIssue {
  id: string;
  level: ValidationLevel;
  code:
    | 'nan_or_infinite'
    | 'collapsed_triangle'
    | 'flipped_face'
    | 'seam_split'
    | 'extreme_stretch'
    | 'extreme_compression'
    | 'uv_distortion'
    | 'surface_spike'
    | 'self_intersection'
    | 'invalid_skeleton'
    | 'invalid_weights'
    | 'attachment_limit'
    | 'garment_penetration'
    | 'missing_anatomy';
  message: string;
  count: number;
  vertexIndices: number[];
  faceIndices: number[];
  focusPoint?: [number, number, number];
}

export interface SculptValidationReport {
  revision: number;
  status: ValidationLevel;
  canApprove: boolean;
  issues: SculptValidationIssue[];
  collapsedTriangles: number;
  flippedFaces: number;
  seamSplits: number;
  maxStretchRatio: number;
  minCompressionRatio: number;
  maxUvStretchRatio: number;
  selfIntersectionPairs: number;
  spikeVertices: number;
  checkedAtMs: number;
}

export type SculptEditClassification = 'surface' | 'structural';

export interface RigJointProposal {
  boneName: string;
  originalLocalPos: [number, number, number];
  proposedLocalPos: [number, number, number];
  originalWorldPos: [number, number, number];
  proposedWorldPos: [number, number, number];
  deltaMm: number;
}

export interface RigAdaptationStatus {
  classification: SculptEditClassification;
  hasPendingRigChanges: boolean;
  valid: boolean;
  errors: string[];
  warnings: string[];
  proposals: RigJointProposal[];
  appliedCorrections: Record<string, [number, number, number]>;
}

export type GarmentFitMode = 'live' | 'recalculate' | 'validate';

export interface GarmentFitEntryStatus {
  meshName: string;
  assetId: string;
  category: string;
  supported: boolean;
  supportReason?: string;
  modeApplied: GarmentFitMode | 'none';
  revisionFitted: number;
  penetrationCount: number;
  minClearanceMm: number;
  meanClearanceMm: number;
  maxClearanceMm: number;
  warnings: string[];
}

export interface GarmentFitStatusSummary {
  mode: GarmentFitMode;
  busy: boolean;
  revisionFitted: number;
  stale: boolean;
  entries: GarmentFitEntryStatus[];
}

export type AnatomicalRegionControlGroup =
  | 'headFace'
  | 'neck'
  | 'shouldersTorso'
  | 'arms'
  | 'torsoWaist'
  | 'pelvisLegs';

export interface AnatomicalControlDef {
  id: string;
  label: string;
  group: AnatomicalRegionControlGroup;
  classification: SculptEditClassification;
  min: number; // in mm or multiplier offset (-30 .. +30 mm)
  max: number;
  step: number;
  unit: 'mm' | 'deg';
  description: string;
}

export interface SculptHistoryMetaEntry {
  index: number;
  id: string;
  label: string;
  kind: string;
  timestamp: number;
  affectedVertexCount: number;
  approxBytes: number;
}

export type SculptInspectorTab =
  | 'tool'
  | 'layers'
  | 'anatomy'
  | 'selection'
  | 'rig'
  | 'clothing'
  | 'animation'
  | 'history'
  | 'validation';

export type BodyAnatomyClassification =
  | 'original_complete'
  | 'reconstructed_candidate'
  | 'reconstructed_approved'
  | 'reconstructed_preview'
  | 'incomplete_under_clothing';

export interface BodyProvenanceInfo {
  assetId: string;
  assetVersion: string;
  classification: BodyAnatomyClassification;
  hasMissingAnatomy: boolean;
  missingRegionsNote: string | null;
  provenanceLabel: string;
  editableApproved: boolean;
}

export interface SerializedSculptLayer {
  id: string;
  name: string;
  visible: boolean;
  enabled: boolean;
  strength: number;
  locked: boolean;
  symmetryEnabled: boolean;
  /** Sparse vertex indices that have non-zero delta */
  indices: number[];
  /** Flat xyz deltas for those indices (length = indices.length * 3) */
  deltas: number[];
}

export interface SculptPresetRecord {
  refinement?: import('./QuadRevision').Revision; mask?: number[];
  schemaVersion: 1;
  presetId: string;
  name: string;
  kind: 'draft' | 'preset' | 'approved_base';
  characterId: string;
  gender: 'male' | 'female';
  sourceAssetId: string;
  sourceAssetVersion: string;
  reference: string;
  anatomyLayerId: string;
  activeLayerId: string;
  topologyFingerprint: string;
  originalGeometryFingerprint: string;
  vertexCount: number;
  triangleCount: number;
  morphConfig: Record<string, number>;
  proportions: Record<string, number>;
  height: number;
  layers: SerializedSculptLayer[];
  anatomicalParams: Record<string, number>;
  structuralAdjustments: Record<string, number>;
  rigCorrections: Record<string, [number, number, number]>;
  skinWeightCorrections: Array<{
    vertexIndex: number;
    indices: [number, number, number, number];
    weights: [number, number, number, number];
  }>;
  attachmentCorrections: Record<string, { position: [number, number, number]; scale: [number, number, number] }>;
  validationStatus: ValidationLevel;
  createdAt: string;
  updatedAt: string;
}

export interface SculptMeasureReadout {
  pointA: [number, number, number] | null;
  pointB: [number, number, number] | null;
  distanceMm: number | null;
  surfaceDisplacementMm: number | null;
}

export interface SculptContextInfo {
  characterName: string;
  bodyAssetId: string;
  bodyPreset: string;
  vertexCount: number;
  triangleCount: number;
  selectedRegion: AnatomicalRegionId | null;
  debugPose: DebugPoseId;
}

export type DirtySubsystem =
  | 'normals'
  | 'bvh'
  | 'clay'
  | 'wireframe'
  | 'measurements'
  | 'landmarks'
  | 'validation'
  | 'rig'
  | 'garments';

export interface SculptRuntimeBridgeRef {
  instance: import('@character-studio/character-assembler').CharacterInstance;
  bodyMesh: THREE.Mesh;
}

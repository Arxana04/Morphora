import type * as THREE from 'three';

export type AnatomyTab =
  | 'cloth'
  | 'display'
  | 'anatomy'
  | 'measurements'
  | 'geometry'
  | 'skeleton'
  | 'weights'
  | 'morphs'
  | 'clothing'
  | 'animation'
  | 'diagnostics';

export type VisualizationMode =
  | 'original'
  | 'clay'
  | 'wireframe'
  | 'skeleton'
  | 'xray'
  | 'weights'
  | 'normals'
  | 'regions'
  | 'symmetry'
  | 'clothing'
  | 'deformation'
  | 'morphDisplacement';

export type WireframeStyle = 'overSolid' | 'wireframeOnly';
export type NormalDisplayMode = 'shaded' | 'facing' | 'inverted' | 'degenerate';
export type SkinWeightMode =
  | 'boneInfluence'
  | 'unweighted'
  | 'unnormalized'
  | 'excessInfluences'
  | 'abruptTransitions';

export type MeshCategory =
  | 'body'
  | 'shirt'
  | 'hoodie'
  | 'jacket'
  | 'trousers'
  | 'shorts'
  | 'footwear'
  | 'hair'
  | 'accessories'
  | 'eyes'
  | 'other';

export type AnatomicalRegionId =
  | 'skull'
  | 'forehead'
  | 'cheeks'
  | 'jaw'
  | 'chin'
  | 'ears'
  | 'neck'
  | 'clavicles'
  | 'shoulders'
  | 'deltoids'
  | 'upperArms'
  | 'elbows'
  | 'forearms'
  | 'wrists'
  | 'hands'
  | 'chest'
  | 'ribcage'
  | 'abdomen'
  | 'waist'
  | 'pelvis'
  | 'hips'
  | 'gluteal'
  | 'thighs'
  | 'knees'
  | 'calves'
  | 'ankles'
  | 'feet';

export type ConfidenceLevel = 'exact' | 'derived' | 'estimated' | 'unavailable';

export interface LandmarkItem {
  id: string;
  label: string;
  group: 'head' | 'upperBody' | 'lowerBody';
  kind: 'joint' | 'surface';
  position: [number, number, number];
  confidence: ConfidenceLevel;
  note?: string;
}

export interface MeasurementValue {
  id: string;
  label: string;
  category: 'general' | 'circumference' | 'facial';
  valueCm: number | null;
  valueMm: number | null;
  ratio?: number;
  confidence: ConfidenceLevel;
  method: string;
  loopClosed?: boolean;
  widthCm?: number;
  depthCm?: number;
  note?: string;
}

export interface CoordinateConventionsReport {
  units: string;
  upAxis: string;
  forwardAxis: string;
  leftAxis: string;
  rootY: number;
  detectedPose: string;
  armAngleFromHorizontalDeg: number | null;
  matchesHumanoidV1: boolean;
  notes: string[];
}

export type CrossSectionOrientation = 'horizontal' | 'sagittal' | 'coronal' | 'custom';
export type CrossSectionPresetId =
  | 'skull'
  | 'jaw'
  | 'neck'
  | 'shoulders'
  | 'chest'
  | 'waist'
  | 'hips'
  | 'upperArms'
  | 'thighs';

export interface CrossSectionMetrics {
  orientation: CrossSectionOrientation;
  planePoint: [number, number, number];
  planeNormal: [number, number, number];
  segments: number;
  byMesh: Array<{
    meshName: string;
    category: MeshCategory;
    circumferenceCm: number;
    widthCm: number;
    depthCm: number;
    loopClosed: boolean;
    segmentCount: number;
    isPrimaryLoop: boolean;
  }>;
  primaryCircumferenceCm: number | null;
  primaryWidthCm: number | null;
  primaryDepthCm: number | null;
  clothingGapMm: number | null;
}

export type IssueSeverity = 'info' | 'warning' | 'error';

export interface MeshDiagnosticIssue {
  id: string;
  severity: IssueSeverity;
  category:
    | 'duplicateVertices'
    | 'degenerateFaces'
    | 'nonManifoldEdges'
    | 'openBoundaries'
    | 'invertedNormals'
    | 'isolatedGeometry'
    | 'selfIntersections'
    | 'triangleStretching'
    | 'abruptCurvature'
    | 'disconnectedComponents';
  meshName: string;
  title: string;
  description: string;
  count: number;
  focusPoint: [number, number, number] | null;
  vertexIndices: number[];
  faceIndices: number[];
  edgePairs: Array<[number, number]>;
  intentionalCandidate?: boolean;
}

export interface MeshStatsSummary {
  meshName: string;
  category: MeshCategory;
  vertexCount: number;
  triangleCount: number;
  boneCount: number;
  morphTargetCount: number;
  uvSetCount: number;
  topologyLabel: 'Triangulated (glTF)' | 'Quad metadata detected';
  hasSkinning: boolean;
  hasFaceZone: boolean;
}

export interface SymmetryComparison {
  toleranceMm: number;
  referencePlaneX: number;
  evaluatedPose: 'neutral' | 'current';
  warnings: string[];
  overallMaxErrorMm: number;
  overallMeanErrorMm: number;
  withinTolerancePct: number;
  mirroredVertexCount: number;
  metrics: Array<{
    id: string;
    label: string;
    leftValueMm: number | null;
    rightValueMm: number | null;
    diffMm: number | null;
    confidence: ConfidenceLevel;
    note?: string;
  }>;
  excludedMeshes: string[];
}

export interface ClothingThresholdConfig {
  tightMm: number; // default 2
  snugMm: number; // default 5
  regularMm: number; // default 15
  looseMm: number; // default 30
}

export interface GarmentClearanceReport {
  garmentName: string;
  category: MeshCategory;
  bodyMeshName: string;
  bodyMeshOpen: boolean;
  vertexCount: number;
  penetrationCount: number;
  uncertainPenetrationCount: number;
  minClearanceMm: number;
  maxClearanceMm: number;
  meanClearanceMm: number;
  bands: {
    penetration: number;
    underTight: number;
    tightToSnug: number;
    snugToRegular: number;
    regularToLoose: number;
    overLoose: number;
  };
  regions: Array<{
    label: string;
    minMm: number | null;
    meanMm: number | null;
    maxMm: number | null;
    penetrationCount: number;
    confidence: ConfidenceLevel;
  }>;
  measurements: {
    shoulderBulkMm: number | null;
    armpitClearanceMm: number | null;
    collarFitMm: number | null;
    sleeveWidthCm: number | null;
    sleeveLengthCm: number | null;
    chestClearanceMm: number | null;
    waistClearanceMm: number | null;
    hemHeightCm: number | null;
  };
  garmentCollisions: Array<{
    otherMeshName: string;
    intersectingTrianglePairs: number;
    samplePoint: [number, number, number] | null;
  }>;
  vertexClearancesMm: Float32Array;
  vertexUncertain: Uint8Array;
  vertexPositions: Float32Array;
  thresholds: ClothingThresholdConfig;
}

export type DebugPoseId =
  | 'original'
  | 'aPose'
  | 'tPose'
  | 'armsRaised'
  | 'armsForward'
  | 'armsCrossed'
  | 'elbowsBent'
  | 'shoulderShrug'
  | 'headRotation'
  | 'headTilt'
  | 'torsoTwist'
  | 'forwardBend'
  | 'sitting'
  | 'squatting'
  | 'walking'
  | 'running';

export interface DeformationDiagnosticItem {
  id: string;
  label: string;
  severity: IssueSeverity;
  metricLabel: string;
  value: number;
  unit: string;
  note: string;
  focusPoint: [number, number, number] | null;
}

export interface AnatomyCameraPresetId {
  // Union used as type alias below
}

export type AnatomyCameraAngle =
  | 'front'
  | 'back'
  | 'left'
  | 'right'
  | 'top'
  | 'bottom'
  | 'frontThreeQuarter'
  | 'rearThreeQuarter';

export type AnatomyFocusPreset =
  | 'head'
  | 'face'
  | 'jaw'
  | 'ears'
  | 'neck'
  | 'shoulders'
  | 'chest'
  | 'waist'
  | 'hips'
  | 'hands'
  | 'knees'
  | 'feet';

export interface ScreenLabel {
  id: string;
  text: string;
  subtext?: string;
  x: number;
  y: number;
  color: string;
  kind?: 'joint' | 'surface' | 'bone' | 'guide' | 'issue';
}

export interface BoneInfo {
  name: string;
  parentName: string | null;
  depth: number;
  worldPosition: [number, number, number];
  localEulerDeg: [number, number, number];
  localQuaternion: [number, number, number, number];
  isHumanoidCore: boolean;
  influencedMeshCount: number;
}

export interface MorphTargetInfo {
  name: string;
  meshes: string[];
  affectedVertexCount: number;
  currentValue: number;
  defaultValue: number;
  minValue: number;
  maxValue: number;
  isCorrective: boolean;
}

export interface SkinWeightAuditSummary {
  meshName: string;
  boneNames: string[];
  vertexCount: number;
  unweightedVertices: number[];
  unnormalizedVertices: Array<{ index: number; sum: number }>;
  excessiveInfluenceVertices: Array<{ index: number; count: number; detail: string }>;
  abruptTransitionEdges: Array<{ a: number; b: number; delta: number }>;
  boneInfluenceCounts: Array<{ boneName: string; vertexCount: number; totalWeight: number }>;
}

export interface AnatomyRuntimeContext {
  scene: THREE.Scene;
  gl: THREE.WebGLRenderer;
  camera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
  characterMount: THREE.Group;
  instance: import('@character-studio/character-assembler').CharacterInstance;
  suppressAnimeOutline: (suppress: boolean) => void;
  setCameraProjection: (projection: 'perspective' | 'orthographic') => void;
}

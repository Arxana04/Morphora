import { refine, migrate, fingerprint, type Revision, type Refinement } from './QuadRevision';
import * as THREE from 'three';
import type { CharacterInstance } from '@character-studio/character-assembler';

import { findPrimaryBodyMesh, evaluateDeformedMesh, collectCharacterMeshes } from '../anatomy/deformedMesh';
import { computeLandmarks } from '../anatomy/LandmarkOverlay';
import { computeAllMeasurements } from '../anatomy/MeasurementEngine';
import type { LandmarkItem, MeasurementValue } from '../anatomy/types';
import { computeAnatomicalDeformationDeltas } from './AnatomicalDeformer';
import { AttachmentAdaptation, type AttachmentSyncReport } from './AttachmentAdaptation';
import { GarmentFitBridge } from './GarmentFitBridge';
import { GeometryRevisionManager } from './GeometryRevisionManager';
import { RigAdaptation } from './RigAdaptation';
import { SculptBrushEngine, type BrushStrokeState } from './SculptBrushEngine';
import { computeSculptDisplacementStats } from './SculptDiagnostics';
import { detectBodyProvenance, SculptGeometry } from './SculptGeometry';
import {
  buildSparseLayerDeltaCommand,
  SculptHistory,
  type EditorState,
  type HistoryDeltaCommand,
} from './SculptHistory';
import { SculptLayerStack } from './SculptLayers';
import { SculptMask } from './SculptMask';
import { sculptReference, verifyPresetCompatibility } from './SculptPersistence';
import { SculptSelection } from './SculptSelection';
import { SculptSymmetry } from './SculptSymmetry';
import { validateSculptState } from './SculptValidation';
import { SkinWeightAdaptation } from './SkinWeightAdaptation';
import type {
  BodyProvenanceInfo,
  BrushFalloffType,
  BrushSettings,
  GarmentFitMode,
  GarmentFitStatusSummary,
  MaskProtectionSettings,
  RestoreReferenceKind,
  RigAdaptationStatus,
  RigJointProposal,
  SculptLayerData,
  SculptPresetRecord,
  SculptToolId,
  SculptValidationReport,
  SymmetrySettings,
} from './types';

export interface SculptAppliedSnapshot {
  refinement?: Revision;
  mask?: number[];
  sourceAssetId: string;
  sourceAssetVersion: string;
  reference: string;
  anatomyLayerId: string;
  activeLayerId: string;
  topologyFingerprint: string;
  layers: ReturnType<SculptLayerStack['serializeSparse']>;
  anatomicalParams: Record<string, number>;
  rigCorrections: Record<string, [number, number, number]>;
  skinWeightCorrections: ReturnType<SkinWeightAdaptation['serializeModifiedWeights']>;
  validationStatus: SculptValidationReport['status'];
}

export interface SessionResetOptions {
  scope:
    | 'selectedVertices'
    | 'selectedRegion'
    | 'currentLayer'
    | 'allSculptLayers'
    | 'sessionStart'
    | 'originalCharacter'
    | 'savedPreset';
  regionMaskVertices?: number[];
  preset?: SculptPresetRecord;
}

/**
 * Isolated non-destructive Mesh Sculpt editing session.
 * Owns single authoritative body geometry, revision manager, sculpt layers,
 * transactional undo/redo history, validation, rig adaptation, skin weight adaptation,
 * attachments, and garment fit bridge.
 */
export class SculptSession {
  readonly instance: CharacterInstance;
  readonly bodyMesh: THREE.Mesh;
  readonly geometry: SculptGeometry;
  readonly revisionMgr: GeometryRevisionManager;
  readonly layers: SculptLayerStack;
  readonly history: SculptHistory;
  readonly selection: SculptSelection;
  readonly mask: SculptMask;
  readonly symmetry: SculptSymmetry;
  readonly brushEngine: SculptBrushEngine;
  readonly rigAdaptation: RigAdaptation;
  readonly weightAdaptation: SkinWeightAdaptation;
  readonly attachmentAdaptation: AttachmentAdaptation;
  readonly garmentBridge: GarmentFitBridge;
  readonly provenance: BodyProvenanceInfo;

  /** Dedicated layer ID for anatomical slider edits so they remain non-destructive & layer-isolated */
  private anatomyLayerId: string;
  private anatomicalParams: Record<string, number> = {};
  private preAnatomySliderDeltas: Float32Array | null = null;
  private preAnatomyParams: Record<string, number> | null = null;

  private lastValidLayers: SculptLayerData[];
  private lastValidActiveId: string;
  private lastSavedPreset: SculptPresetRecord | null = null;
  private activeStroke: BrushStrokeState | null = null;

  private cachedValidation: SculptValidationReport;
  private cachedRigStatus: RigAdaptationStatus;
  private cachedAttachmentReport: AttachmentSyncReport;
  private cachedLandmarks: LandmarkItem[] = [];
  private cachedMeasurements: MeasurementValue[] = [];
  private sessionStartLayers: SculptLayerData[];
  private readonly reference: string;
  private sessionStartState: EditorState;
  get isEditing() {
    return !!(this.activeStroke || this.preAnatomySliderDeltas);
  }

  private editorState(): EditorState {
    return {
      params: this.getAnatomicalParams(),
      weights: this.weightAdaptation.serializeModifiedWeights(),
      rig: this.rigAdaptation.getAppliedCorrections(),
      anatomyId: this.anatomyLayerId,
    };
  }
  private restoreEditor(state: EditorState) {
    if(state.mask)this.mask.restorePaint(state.mask);
    this.anatomyLayerId = state.anatomyId;
    this.anatomicalParams = { ...state.params };
    this.weightAdaptation.restoreOriginalWeights();
    this.weightAdaptation.applySerializedWeights(state.weights);
    this.rigAdaptation.restoreOriginalRig();
    if (Object.keys(state.rig).length) this.rigAdaptation.applySavedCorrections(state.rig);
  }

  editLayers(label: string, change: () => void) {
    const beforeState = this.editorState(),
      beforeLayers = this.layers.cloneAllLayers(),
      beforeActiveId = this.layers.getActiveLayerId();
    change();
    if (!this.layers.getLayerById(this.anatomyLayerId)) this.anatomicalParams = {};
    if (!this.finalizeGeometryChange()) {
      this.restoreEditor(beforeState);
      return;
    }
    this.history.push(label, 'layers', {
      kind: 'layerStackSnapshot',
      beforeState,
      afterState: this.editorState(),
      beforeLayers,
      beforeActiveId,
      afterLayers: this.layers.cloneAllLayers(),
      afterActiveId: this.layers.getActiveLayerId(),
    });
  }
  private sessionStartActiveId: string;
  private dirtyUnsaved = false;

  // Saved runtime settings to restore on session exit
  private prevHairEnabled: boolean;
  private prevFaceAuto: boolean;
  private prevFaceSuppressed: boolean;

  refineSnapshot(plan: Refinement) {
    if(this.isEditing)throw Error('Finish the active stroke first');
    const patch = refine(this.geometry.sourceGeometry, this.instance.config.body.assetId, plan);
    try { return migrate(this.buildAppliedSnapshot(), patch); }
    finally { patch.g.dispose(); }
  }

  constructor(instance: CharacterInstance, initialApplied?: SculptAppliedSnapshot | null) {
    this.instance = instance;
    const bodyMesh = findPrimaryBodyMesh(instance.object3D);
    if (!bodyMesh) {
      throw new Error('Cannot start Mesh Sculpt: no primary body mesh found.');
    }
    this.bodyMesh = bodyMesh;
    if (instance.bodyReference?.sources.size !== 1 || !instance.bodyReference.sources.has(bodyMesh))
      throw Error('Mesh Sculpt requires one declared editable skin primitive.');
    this.reference = sculptReference(instance);
    if (
      initialApplied &&
      (initialApplied.reference !== this.reference ||
        initialApplied.sourceAssetId !== instance.config.body.assetId ||
        initialApplied.sourceAssetVersion !== instance.config.body.assetVersion)
    )
      throw Error('Incompatible applied sculpt reference');

    const canonical = instance.bodyReference.sources.get(bodyMesh)!;
    const source = initialApplied?.refinement ? refine(canonical, instance.config.body.assetId, initialApplied.refinement).g : canonical;
    if (initialApplied && fingerprint(source) !== initialApplied.topologyFingerprint)
      throw Error('Incompatible applied sculpt topology');
    if(initialApplied?.mask && (initialApplied.mask.length!==source.attributes.position!.count || initialApplied.mask.some(x=>!Number.isFinite(x)||x<0||x>1)))throw Error('Invalid migrated mask');

    // Pause idle/secondary motion & place character in canonical neutral editing pose
    this.prevHairEnabled = instance.hair.enabled;
    this.prevFaceAuto = instance.face.automatic;
    this.prevFaceSuppressed = instance.face.suppressed;
    instance.hair.enabled = false;
    instance.hair.reset();
    instance.face.automatic = false;
    instance.face.suppressed = true;
    instance.face.reset();

    // Ensure neutral pose before isolating editable geometry
    RigAdaptation.release(instance);
    for (const bone of instance.allBones)
      instance.bodyReference?.locals.get(bone)?.decompose(bone.position, bone.quaternion, bone.scale);
    instance.object3D.updateMatrixWorld(true);

    this.geometry = SculptGeometry.isolateFromMesh(
      bodyMesh,
      instance.object3D,
      source,
    );
    this.provenance = detectBodyProvenance(instance.config.body.assetId, instance.config.body.assetVersion);
    this.revisionMgr = new GeometryRevisionManager(this.geometry.topologyFingerprint);
    this.layers = new SculptLayerStack(this.geometry.vertexCount, 'Custom Sculpt');
    this.history = new SculptHistory(150, 48 * 1024 * 1024);
    this.selection = new SculptSelection(this.geometry);
    this.mask = new SculptMask(this.geometry);
    if(initialApplied?.mask)this.mask.weights.set(initialApplied.mask);
    if(initialApplied?.refinement && initialApplied.validationStatus==="red")this.dirtyUnsaved=true;
    this.symmetry = new SculptSymmetry(this.geometry, 6.0);
    this.brushEngine = new SculptBrushEngine(this.geometry, this.symmetry, this.mask);
    this.rigAdaptation = new RigAdaptation(instance, this.geometry);
    this.weightAdaptation = new SkinWeightAdaptation(this.geometry, this.symmetry);
    this.weightAdaptation.restoreOriginalWeights();
    this.attachmentAdaptation = new AttachmentAdaptation(instance, this.geometry);
    this.garmentBridge = new GarmentFitBridge(instance, this.geometry, this.revisionMgr);

    // Create dedicated anatomical adjustments layer
    const anatLayer = this.layers.addLayer('Anatomical Refinements', { symmetryEnabled: true });
    this.anatomyLayerId = anatLayer.id;
    // Set active sculpt layer back to Custom Sculpt for immediate brushing
    this.layers.setActiveLayer(this.layers.getLayers()[0]!.id);

    // Restore previously applied sculpt build if compatible
    if (initialApplied) {
      if (initialApplied.topologyFingerprint !== this.geometry.topologyFingerprint)
        throw Error('Incompatible applied sculpt topology');
      this.layers.deserializeSparse(initialApplied.layers);
      this.anatomyLayerId = initialApplied.anatomyLayerId;
      this.layers.setActiveLayer(initialApplied.activeLayerId);
      this.anatomicalParams = { ...initialApplied.anatomicalParams };
      if (Object.keys(initialApplied.rigCorrections).length > 0) {
        this.rigAdaptation.applySavedCorrections(initialApplied.rigCorrections);
      }
      if (initialApplied.skinWeightCorrections.length > 0) {
        this.weightAdaptation.applySerializedWeights(initialApplied.skinWeightCorrections);
      }
    }

    this.geometry.applyLayers(this.layers.getLayers());
    this.geometry.sessionStartBindPositions.set(this.geometry.resolvedBindPositions);
    this.geometry.sessionStartBindNormals.set(this.geometry.resolvedBindNormals);

    this.sessionStartState = this.editorState();
    this.sessionStartLayers = this.layers.cloneAllLayers();
    this.sessionStartActiveId = this.layers.getActiveLayerId();
    this.lastValidLayers = this.layers.cloneAllLayers();
    this.lastValidActiveId = this.layers.getActiveLayerId();

    this.cachedRigStatus = this.rigAdaptation.computeProposals(this.anatomicalParams);
    this.garmentBridge.updatePositions();
    this.cachedAttachmentReport = this.attachmentAdaptation.synchronize(this.anatomicalParams);
    this.cachedValidation = validateSculptState({
      geometry: this.geometry,
      revision: this.revisionMgr.getRevision(),
      instance: this.instance,
      hasIncompleteAnatomy: this.provenance.hasMissingAnatomy,
      missingAnatomyNote: this.provenance.missingRegionsNote,
    });
  }

  hasUnsavedChanges(): boolean {
    return this.dirtyUnsaved;
  }

  markSaved(preset?: SculptPresetRecord): void {
    this.dirtyUnsaved = false;
    if (preset) this.lastSavedPreset = structuredClone(preset);
  }

  getLastSavedPreset(): SculptPresetRecord | null {
    return this.lastSavedPreset;
  }

  setLastSavedPreset(preset: SculptPresetRecord | null): void {
    this.lastSavedPreset = preset ? structuredClone(preset) : null;
  }

  getAnatomicalParams(): Record<string, number> {
    return { ...this.anatomicalParams };
  }

  getValidationReport(): SculptValidationReport {
    return this.cachedValidation;
  }

  getRigStatus(): RigAdaptationStatus {
    return this.cachedRigStatus;
  }

  getAttachmentReport(): AttachmentSyncReport {
    return this.cachedAttachmentReport;
  }

  getLandmarks(): LandmarkItem[] {
    if (!this.cachedLandmarks.length || this.revisionMgr.isDirty('landmarks')) this.recomputeLandmarksAndMeasurements();
    return this.cachedLandmarks;
  }

  getMeasurements(): MeasurementValue[] {
    if (!this.cachedMeasurements.length || this.revisionMgr.isDirty('measurements'))
      this.recomputeLandmarksAndMeasurements();
    return this.cachedMeasurements;
  }

  getDisplacementStats() {
    return computeSculptDisplacementStats(this.geometry);
  }

  /**
   * Synchronizes all derived data (normals, BVH, validation, landmarks, measurements, attachments, rig proposals)
   * after any geometry mutation and guards against invalid Red geometry states.
   */
  private finalizeGeometryChange(
    dirtyRawVertices?: Iterable<number>,
    options: { preview?: boolean; validateFull?: boolean; skipRollBackGuard?: boolean } = {},
  ): boolean {
    const dirtyLids = dirtyRawVertices
      ? new Set(Array.from(dirtyRawVertices, (r) => this.geometry.logicalVertexId[r]!).filter((x) => x !== undefined))
      : undefined;

    this.geometry.applyLayers(this.layers.getLayers(), dirtyLids);
    this.geometry.invalidateBVH();
    const rev = this.revisionMgr.bump();
    this.revisionMgr.cancelAsyncJobs('garmentFit');
    if (options.preview) return true;

    return this.validateTransaction(rev, options);
  }

  private garmentRefitHandle = 0;
  /**
   * Garments follow the sculpted body through their skin-triangle bindings. The refit
   * touches every garment vertex, so it runs once per frame after strokes instead of
   * inside each stroke: brushing stays responsive and rapid strokes coalesce.
   */
  private scheduleGarmentRefit() {
    if (this.garmentRefitHandle) return;
    const run = () => {
      this.garmentRefitHandle = 0;
      this.garmentBridge.updatePositions();
    };
    this.garmentRefitHandle =
      typeof requestAnimationFrame === 'function' ? requestAnimationFrame(run) : (setTimeout(run, 0) as unknown as number);
  }

  private cancelGarmentRefit() {
    if (!this.garmentRefitHandle) return;
    if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this.garmentRefitHandle);
    clearTimeout(this.garmentRefitHandle);
    this.garmentRefitHandle = 0;
  }

  private validateTransaction(rev: number, options: {validateFull?: boolean; skipRollBackGuard?: boolean} = {}) {
    const validation = validateSculptState({
      geometry: this.geometry,
      revision: rev,
      instance: this.instance,
      checkSelfIntersections: options.validateFull,
      hasIncompleteAnatomy: this.provenance.hasMissingAnatomy,
      missingAnatomyNote: this.provenance.missingRegionsNote,
    });

    // Guard: never allow NaN/infinite/collapsed/broken-seam invalid edit to overwrite last valid state
    if (!options.skipRollBackGuard && validation.status === 'red') {
      const hasFatalGeo = validation.issues.some(
        (i) =>
          i.level === 'red' &&
          (i.code === 'nan_or_infinite' || i.code === 'collapsed_triangle' || i.code === 'seam_split'),
      );
      if (hasFatalGeo) {
        this.layers.replaceAllLayers(this.lastValidLayers, this.lastValidActiveId);
        this.geometry.applyLayers(this.layers.getLayers());
        this.geometry.invalidateBVH();
        const safeRev = this.revisionMgr.bump();
        this.cachedValidation = {
          ...validateSculptState({
            geometry: this.geometry,
            revision: safeRev,
            instance: this.instance,
            hasIncompleteAnatomy: this.provenance.hasMissingAnatomy,
            missingAnatomyNote: this.provenance.missingRegionsNote,
          }),
          issues: [...validation.issues],
          status: 'red',
          canApprove: false,
        };
        return false;
      }
    }

    this.cachedValidation = validation;
    if (validation.status !== 'red') {
      this.lastValidLayers = this.layers.cloneAllLayers();
      this.lastValidActiveId = this.layers.getActiveLayerId();
    }

    this.cachedRigStatus = this.rigAdaptation.computeProposals(this.anatomicalParams);
    this.scheduleGarmentRefit();
    this.cachedAttachmentReport = this.attachmentAdaptation.synchronize(this.anatomicalParams);

    this.dirtyUnsaved = true;
    return true;
  }

  recomputeLandmarksAndMeasurements(): void {
    const deformed = evaluateDeformedMesh(this.bodyMesh);
    const all = collectCharacterMeshes(this.instance.object3D).map((m) =>
      m === this.bodyMesh ? deformed : evaluateDeformedMesh(m),
    );
    const fullBox = new THREE.Box3();
    for (const dm of all) fullBox.union(dm.bounds);
    this.cachedLandmarks = computeLandmarks(deformed, this.instance.boneMap);
    this.cachedMeasurements = computeAllMeasurements(deformed, this.instance.boneMap, fullBox);
    this.revisionMgr.clearDirty('landmarks');
    this.revisionMgr.clearDirty('measurements');
  }

  // ======================== BRUSH STROKES ========================

  beginBrushStroke(
    tool: SculptToolId,
    hitPointWorld: THREE.Vector3,
    hitNormalWorld: THREE.Vector3,
    seedRawVertex: number,
    brush: BrushSettings,
  ): boolean {
    const layer = this.layers.getActiveLayer();
    if (!layer || layer.locked || !layer.visible || !layer.enabled) return false;

    if (tool === 'mask') {
      this.activeStroke = {
        tool,
        active: true,
        startHitWorld: hitPointWorld.clone(),
        startHitNormal: hitNormalWorld.clone(),
        lastStampWorld: hitPointWorld.clone(),
        grabWeights: new Map(),
        preStrokeDeltas: new Float32Array(this.mask.weights),
        touchedRawVertices: new Set(),
        lastFlattenCenter: hitPointWorld.clone(),
        lastFlattenNormal: hitNormalWorld.clone(),
      };
      return true;
    }

    this.activeStroke = this.brushEngine.beginStroke(tool, hitPointWorld, hitNormalWorld, seedRawVertex, brush, layer);
    return true;
  }

  stepBrushStroke(
    hitPointWorld: THREE.Vector3,
    hitNormalWorld: THREE.Vector3,
    seedRawVertex: number,
    dragDeltaWorld: THREE.Vector3,
    cameraDirWorld: THREE.Vector3,
    pressure: number,
    brush: BrushSettings,
    symmetry: SymmetrySettings,
    restoreKind: RestoreReferenceKind,
  ): number[] {
    if (!this.activeStroke || !this.activeStroke.active) return [];
    const layer = this.layers.getActiveLayer();
    if (!layer) return [];

    let restoreRef = this.geometry.originalBindPositions;
    if (restoreKind === 'sessionStart') {
      restoreRef = this.geometry.sessionStartBindPositions;
    } else if (restoreKind === 'layerInput') {
      const otherSum = this.layers.computeSumExcludingLayer(layer.id);
      const buf = new Float32Array(this.geometry.vertexCount * 3);
      for (let i = 0; i < buf.length; i++) {
        buf[i] = this.geometry.originalBindPositions[i]! + otherSum[i]!;
      }
      restoreRef = buf;
    } else if (restoreKind === 'savedPreset' && this.lastSavedPreset) {
      const tempStack = new SculptLayerStack(this.geometry.vertexCount);
      tempStack.deserializeSparse(this.lastSavedPreset.layers);
      const buf = new Float32Array(this.geometry.originalBindPositions);
      for (const l of tempStack.getLayers()) {
        if (!l.visible || !l.enabled) continue;
        for (let i = 0; i < buf.length; i++) buf[i] = buf[i]! + l.deltas[i]! * l.strength;
      }
      restoreRef = buf;
    }

    const touched = this.brushEngine.applyStamp(this.activeStroke, {
      tool: this.activeStroke.tool,
      hitPointWorld,
      hitNormalWorld,
      seedRawVertex,
      dragDeltaWorld,
      cameraDirWorld,
      pressure,
      brush,
      symmetry,
      layer,
      restoreTargetKind: restoreKind,
      restoreTargetBindPositions: restoreRef,
    });

    if (touched.length > 0 && this.activeStroke.tool !== 'mask') {
      this.finalizeGeometryChange(touched, { preview: true });
    } else if (touched.length > 0 && this.activeStroke.tool === 'mask') {
      this.revisionMgr.bump(['clay']);
    }
    this.activeStroke.lastStampWorld.copy(hitPointWorld);
    return touched;
  }

  endBrushStroke(): boolean {
    if (!this.activeStroke) return false;
    const stroke = this.activeStroke;
    this.activeStroke = null;
    const layer = this.layers.getActiveLayer();
    if (!layer) return false;

    if (stroke.tool === 'mask') {
      const touched = Array.from(stroke.touchedRawVertices);
      if (touched.length === 0) return false;
      const before = new Float32Array(touched.length);
      const after = new Float32Array(touched.length);
      for (let k = 0; k < touched.length; k++) {
        const vi = touched[k]!;
        before[k] = stroke.preStrokeDeltas[vi] ?? 0;
        after[k] = this.mask.weights[vi] ?? 0;
      }
      this.history.push('Paint Mask', 'mask', {
        kind: 'maskDelta',
        indices: new Uint32Array(touched),
        before,
        after,
      });
      this.dirtyUnsaved = true;
      return true;
    }

    const cmd = buildSparseLayerDeltaCommand(layer.id, stroke.preStrokeDeltas, layer.deltas, stroke.touchedRawVertices);
    if (!cmd) return false;
    // Each stamp already updated its affected normals and positions.
    if (!this.validateTransaction(this.revisionMgr.getRevision())) return false;
    const labelMap: Partial<Record<SculptToolId, string>> = {
      grab: 'Grab Stroke',
      move: 'Move Stroke',
      inflate: 'Inflate Stroke',
      deflate: 'Deflate Stroke',
      smooth: 'Smooth Stroke',
      relax: 'Relax Stroke',
      flatten: 'Flatten Stroke',
      pinch: 'Pinch Stroke',
      crease: 'Crease Stroke',
      restore: 'Restore Stroke',
    };
    this.history.push(labelMap[stroke.tool] ?? `${stroke.tool} Stroke`, 'brush', cmd);
    return true;
  }

  cancelBrushStroke(): void {
    if (!this.activeStroke) return;
    const stroke = this.activeStroke;
    this.activeStroke = null;
    if (stroke.tool === 'mask') {
      this.mask.weights.set(stroke.preStrokeDeltas);
      this.revisionMgr.bump(['clay']);
      return;
    }
    const layer = this.layers.getActiveLayer();
    if (layer) {
      layer.deltas.set(stroke.preStrokeDeltas);
      this.finalizeGeometryChange();
    }
  }

  // ======================== NUMERICAL / PROPORTIONAL EDITING ========================

  applyProportionalMove(params: {
    deltaCharacterSpace: [number, number, number];
    radiusMeters: number;
    falloff: BrushFalloffType;
    hardness: number;
    connectedOnly: boolean;
    symmetry: SymmetrySettings;
    label?: string;
  }): boolean {
    const layer = this.layers.getActiveLayer();
    const selected = this.selection.getSelectedVertexIndices();
    if (!layer || layer.locked || selected.length === 0) return false;
    const before = new Float32Array(layer.deltas);
    const touched = this.brushEngine.applyProportionalEdit({
      selectedRawVertices: selected,
      deltaCharacterSpace: params.deltaCharacterSpace,
      radiusMeters: params.radiusMeters,
      falloff: params.falloff,
      hardness: params.hardness,
      connectedOnly: params.connectedOnly,
      symmetry: params.symmetry,
      layer,
    });
    if (touched.length === 0) return false;
    const ok = this.finalizeGeometryChange(touched);
    if (!ok) return false;
    const cmd = buildSparseLayerDeltaCommand(layer.id, before, layer.deltas, touched);
    if (cmd) {
      this.history.push(params.label ?? 'Proportional Vertex Edit', 'proportional', cmd);
    }
    return true;
  }

  // ======================== ANATOMICAL SLIDERS ========================

  beginAnatomicalDrag(): void {
    const layer = this.layers.getLayerById(this.anatomyLayerId);
    if (!layer) return;
    this.preAnatomySliderDeltas = new Float32Array(layer.deltas);
    this.preAnatomyParams = { ...this.anatomicalParams };
  }

  setAnatomicalParam(key: string, value: number, commitImmediate = false): void {
    let layer = this.layers.getLayerById(this.anatomyLayerId);
    if (!layer) {
      layer = this.layers.addLayer('Anatomical Refinements', { symmetryEnabled: true });
      this.anatomyLayerId = layer.id;
    }
    if (layer.locked || !layer.enabled || !layer.visible || !Number.isFinite(value)) return;
    if (!this.preAnatomySliderDeltas) {
      this.preAnatomySliderDeltas = new Float32Array(layer.deltas);
      this.preAnatomyParams = { ...this.anatomicalParams };
    }

    this.anatomicalParams[key] = value;
    const nextDeltas = computeAnatomicalDeformationDeltas(
      this.geometry,
      this.instance.boneMap,
      this.anatomicalParams,
      this.mask.getEffectiveMask(),
    );
    layer.deltas.set(nextDeltas);
    this.finalizeGeometryChange(undefined, { preview: true });

    if (commitImmediate) {
      this.commitAnatomicalDrag(key);
    }
  }

  commitAnatomicalDrag(key?: string): boolean {
    const layer = this.layers.getLayerById(this.anatomyLayerId);
    if (!layer || !this.preAnatomySliderDeltas) return false;
    const cmd = buildSparseLayerDeltaCommand(layer.id, this.preAnatomySliderDeltas, layer.deltas);
    const beforeParams = this.preAnatomyParams ?? {};
    this.preAnatomySliderDeltas = null;
    this.preAnatomyParams = null;
    if (cmd?.kind !== 'layerDelta' || !this.finalizeGeometryChange()) {
      this.anatomicalParams = beforeParams;
      return false;
    }
    cmd.beforeParams = beforeParams;
    cmd.afterParams = this.getAnatomicalParams();
    this.history.push(key ? `Anatomy: ${key}` : 'Anatomical Adjustment', 'anatomy', cmd);
    return true;
  }

  // ======================== SYMMETRY & MASK OPS ========================

  applySymmetryTransfer(mode: 'leftToRight' | 'rightToLeft' | 'average'): boolean {
    const layer = this.layers.getActiveLayer();
    if (!layer || layer.locked) return false;
    const before = new Float32Array(layer.deltas);
    const touched = this.symmetry.transferSymmetry(layer.deltas, mode, this.mask.getEffectiveMask());
    if (touched.length === 0) return false;
    const ok = this.finalizeGeometryChange(touched);
    if (!ok) return false;
    const cmd = buildSparseLayerDeltaCommand(layer.id, before, layer.deltas, touched);
    if (cmd) {
      const label =
        mode === 'leftToRight' ? 'Symmetry L → R' : mode === 'rightToLeft' ? 'Symmetry R → L' : 'Average Symmetry';
      this.history.push(label, 'symmetry', cmd);
    }
    return true;
  }

  applyMaskOperation(
    op: 'clear' | 'invert' | 'feather' | 'lockSelected' | 'protectSettings',
    settings?: MaskProtectionSettings,
  ): void {
    const before = new Float32Array(this.mask.weights);
    if (op === 'clear') this.mask.clear();
    else if (op === 'invert') this.mask.invert();
    else if (op === 'feather') this.mask.feather(2);
    else if (op === 'lockSelected') this.mask.lockVertices(this.selection.getSelectedVertexIndices(), 1);
    else if (op === 'protectSettings' && settings) {
      this.mask.updateAutoProtection(settings, this.instance.allBones, this.instance.boneMap);
      this.revisionMgr.bump(['clay']);
      return;
    }

    const changed: number[] = [];
    for (let i = 0; i < this.geometry.vertexCount; i++) {
      if (Math.abs(this.mask.weights[i]! - before[i]!) > 1e-5) changed.push(i);
    }
    if (changed.length > 0) {
      const b = new Float32Array(changed.length);
      const a = new Float32Array(changed.length);
      for (let k = 0; k < changed.length; k++) {
        b[k] = before[changed[k]!]!;
        a[k] = this.mask.weights[changed[k]!]!;
      }
      this.history.push(`Mask: ${op}`, 'mask', {
        kind: 'maskDelta',
        indices: new Uint32Array(changed),
        before: b,
        after: a,
      });
      this.dirtyUnsaved = true;
    }
    this.revisionMgr.bump(['clay']);
  }

  // ======================== RIG & WEIGHT OPS ========================

  commitRigProposals(proposals?: RigJointProposal[]): RigAdaptationStatus {
    const beforeRig = this.rigAdaptation.getAppliedCorrections();
    const list = proposals ?? this.cachedRigStatus.proposals;
    const status = this.rigAdaptation.applyProposals(list);
    this.cachedRigStatus = status;
    if (status.valid && list.length > 0) {
      this.history.push('Adapt Skeleton Joints', 'rig', {
        kind: 'rigCorrection',
        before: beforeRig,
        after: this.rigAdaptation.getAppliedCorrections(),
      });
      this.finalizeGeometryChange(undefined, { skipRollBackGuard: true });
    }
    return status;
  }

  // ======================== UNDO / REDO / HISTORY JUMP ========================

  private applyHistoryCommand(cmd: HistoryDeltaCommand, dir: 'undo' | 'redo'): void {
    switch (cmd.kind) {
      case 'layerDelta': {
        const params = dir === 'undo' ? cmd.beforeParams : cmd.afterParams;
        if (params) this.anatomicalParams = { ...params };
        const layer = this.layers.getLayerById(cmd.layerId);
        if (!layer) return;
        const src = dir === 'undo' ? cmd.before : cmd.after;
        for (let k = 0; k < cmd.indices.length; k++) {
          const vi = cmd.indices[k]!;
          layer.deltas[vi * 3] = src[k * 3]!;
          layer.deltas[vi * 3 + 1] = src[k * 3 + 1]!;
          layer.deltas[vi * 3 + 2] = src[k * 3 + 2]!;
        }
        this.finalizeGeometryChange(cmd.indices, { skipRollBackGuard: true });
        break;
      }
      case 'maskDelta': {
        const src = dir === 'undo' ? cmd.before : cmd.after;
        for (let k = 0; k < cmd.indices.length; k++) {
          const vi = cmd.indices[k]!;
          this.mask.weights[vi] = src[k]!;
        }
        this.revisionMgr.bump(['clay']);
        break;
      }
      case 'layerStackSnapshot': {
        const snap = dir === 'undo' ? cmd.beforeLayers : cmd.afterLayers;
        const activeId = dir === 'undo' ? cmd.beforeActiveId : cmd.afterActiveId;
        this.layers.replaceAllLayers(snap, activeId);
        const editor = dir === 'undo' ? cmd.beforeState : cmd.afterState;
        if (editor) this.restoreEditor(editor);
        this.finalizeGeometryChange(undefined, { skipRollBackGuard: true });
        break;
      }
      case 'rigCorrection': {
        const corr = dir === 'undo' ? cmd.before : cmd.after;
        this.rigAdaptation.restoreOriginalRig();
        if (Object.keys(corr).length > 0) {
          this.rigAdaptation.applySavedCorrections(corr);
        }
        this.finalizeGeometryChange(undefined, { skipRollBackGuard: true });
        break;
      }
      case 'compound': {
        const list = dir === 'undo' ? [...cmd.commands].reverse() : cmd.commands;
        for (const sub of list) this.applyHistoryCommand(sub, dir);
        break;
      }
    }
  }

  undo(): boolean {
    if (this.activeStroke) {
      this.cancelBrushStroke();
      return true;
    }
    const entry = this.history.stepUndo();
    if (!entry) return false;
    this.applyHistoryCommand(entry.command, 'undo');
    this.dirtyUnsaved = true;
    return true;
  }

  redo(): boolean {
    const entry = this.history.stepRedo();
    if (!entry) return false;
    this.applyHistoryCommand(entry.command, 'redo');
    this.dirtyUnsaved = true;
    return true;
  }

  jumpToHistory(targetCursor: number): boolean {
    const plan = this.history.planJumpTo(targetCursor);
    if (plan.direction === 'none') return false;
    for (const step of plan.steps) {
      this.applyHistoryCommand(step.command, plan.direction);
    }
    this.dirtyUnsaved = true;
    return true;
  }

  // ======================== RESET SYSTEM (UNDOABLE) ========================

  performReset(options: SessionResetOptions): boolean {
    this.revisionMgr.cancelAsyncJobs();
    const beforeLayers = this.layers.cloneAllLayers();
    const beforeActiveId = this.layers.getActiveLayerId();
    const beforeState = this.editorState();

    switch (options.scope) {
      case 'selectedVertices': {
        const selected = this.selection.getSelectedVertexIndices();
        const layer = this.layers.getActiveLayer();
        if (!layer || layer.locked || selected.length === 0) return false;
        const before = new Float32Array(layer.deltas);
        for (const vi of selected) {
          layer.deltas[vi * 3] = 0;
          layer.deltas[vi * 3 + 1] = 0;
          layer.deltas[vi * 3 + 2] = 0;
        }
        this.finalizeGeometryChange(selected, { skipRollBackGuard: true });
        const cmd = buildSparseLayerDeltaCommand(layer.id, before, layer.deltas, selected);
        if (cmd) this.history.push('Reset Selected Vertices', 'reset', cmd);
        return true;
      }

      case 'selectedRegion': {
        const verts = options.regionMaskVertices ?? this.selection.getSelectedVertexIndices();
        const layer = this.layers.getActiveLayer();
        if (!layer || layer.locked || verts.length === 0) return false;
        const before = new Float32Array(layer.deltas);
        const vertSet = new Set(verts);
        // Smooth boundary blend: vertices adjacent to non-region vertices keep 35% blend
        for (const vi of verts) {
          const lid = this.geometry.logicalVertexId[vi]!;
          const nbrs = this.geometry.logicalNeighbors[lid] ?? [];
          const isBoundary = nbrs.some((nb) => {
            const nr = this.geometry.logicalToRaw[nb]![0]!;
            return !vertSet.has(nr);
          });
          const keep = isBoundary ? 0.35 : 0;
          layer.deltas[vi * 3] = layer.deltas[vi * 3]! * keep;
          layer.deltas[vi * 3 + 1] = layer.deltas[vi * 3 + 1]! * keep;
          layer.deltas[vi * 3 + 2] = layer.deltas[vi * 3 + 2]! * keep;
        }
        this.finalizeGeometryChange(verts, { skipRollBackGuard: true });
        const cmd = buildSparseLayerDeltaCommand(layer.id, before, layer.deltas, verts);
        if (cmd) this.history.push('Reset Selected Region', 'reset', cmd);
        return true;
      }

      case 'currentLayer': {
        const layer = this.layers.getActiveLayer();
        if (!layer || layer.locked) return false;
        const before = new Float32Array(layer.deltas);
        this.layers.resetLayer(layer.id);
        if (layer.id === this.anatomyLayerId) this.anatomicalParams = {};
        this.finalizeGeometryChange(undefined, { skipRollBackGuard: true });
        const cmd = buildSparseLayerDeltaCommand(layer.id, before, layer.deltas);
        if (cmd?.kind === 'layerDelta') {
          cmd.beforeParams = beforeState.params;
          cmd.afterParams = this.getAnatomicalParams();
        }
        if (cmd) this.history.push(`Reset Layer: ${layer.name}`, 'reset', cmd);
        return true;
      }

      case 'allSculptLayers': {
        this.layers.resetAllLayers();
        this.anatomicalParams = {};
        this.finalizeGeometryChange(undefined, { skipRollBackGuard: true });
        this.history.push('Reset All Sculpt Layers', 'reset', {
          kind: 'layerStackSnapshot',
          beforeState,
          afterState: this.editorState(),
          beforeLayers,
          beforeActiveId,
          afterLayers: this.layers.cloneAllLayers(),
          afterActiveId: this.layers.getActiveLayerId(),
        });
        return true;
      }

      case 'sessionStart': {
        this.restoreEditor(this.sessionStartState);
        this.layers.replaceAllLayers(this.sessionStartLayers, this.sessionStartActiveId);
        this.finalizeGeometryChange(undefined, { skipRollBackGuard: true });
        this.history.push('Reset to Session Start', 'reset', {
          kind: 'layerStackSnapshot',
          beforeState,
          afterState: this.editorState(),
          beforeLayers,
          beforeActiveId,
          afterLayers: this.layers.cloneAllLayers(),
          afterActiveId: this.layers.getActiveLayerId(),
        });
        return true;
      }

      case 'originalCharacter': {
        this.layers.resetAllLayers();
        this.anatomicalParams = {};
        this.rigAdaptation.restoreOriginalRig();
        this.weightAdaptation.restoreOriginalWeights();
        this.attachmentAdaptation.restoreOriginals();
        this.garmentBridge.restoreReferenceGarments();
        this.finalizeGeometryChange(undefined, { skipRollBackGuard: true });
        this.history.push('Reset to Original Character', 'reset', {
          kind: 'compound',
          commands: [
            {
              kind: 'layerStackSnapshot',
              beforeState,
              afterState: this.editorState(),
              beforeLayers,
              beforeActiveId,
              afterLayers: this.layers.cloneAllLayers(),
              afterActiveId: this.layers.getActiveLayerId(),
            },
          ],
        });
        return true;
      }

      case 'savedPreset': {
        const preset = options.preset ?? this.lastSavedPreset;
        if (!preset) return false;
        return this.loadPreset(preset);
      }
    }
  }

  // ======================== PRESETS & APPLIED EXPORT ========================

  buildPresetRecord(name: string, kind: 'draft' | 'preset' | 'approved_base'): SculptPresetRecord {
    const now = new Date().toISOString();
    return {
      schemaVersion: 1,
      presetId: `sculpt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name: name.trim() || `${this.instance.config.name} Sculpt`,
      kind,
      characterId: this.instance.config.characterId,
      gender: this.instance.config.gender,
      refinement: this.geometry.sourceGeometry.userData.sculptRevision,
      mask: Array.from(this.mask.weights),
      sourceAssetId: this.instance.config.body.assetId,
      reference: this.reference,
      anatomyLayerId: this.anatomyLayerId,
      activeLayerId: this.layers.getActiveLayerId(),
      sourceAssetVersion: this.instance.config.body.assetVersion,
      topologyFingerprint: this.geometry.topologyFingerprint,
      originalGeometryFingerprint: this.geometry.originalGeometryFingerprint,
      vertexCount: this.geometry.vertexCount,
      triangleCount: this.geometry.triangleCount,
      morphConfig: { ...this.instance.config.body.morphs },
      proportions: { ...this.instance.config.body.proportions },
      height: this.instance.config.body.height,
      layers: this.layers.serializeSparse(),
      anatomicalParams: { ...this.anatomicalParams },
      structuralAdjustments: Object.fromEntries(
        Object.entries(this.anatomicalParams).filter(
          ([k, v]) => Math.abs(v) > 1e-4 && this.rigAdaptation.classifyEdit({ [k]: v }) === 'structural',
        ),
      ),
      rigCorrections: this.rigAdaptation.getAppliedCorrections(),
      skinWeightCorrections: this.weightAdaptation.serializeModifiedWeights(),
      attachmentCorrections: this.cachedAttachmentReport.corrections,
      validationStatus: this.cachedValidation.status,
      createdAt: now,
      updatedAt: now,
    };
  }

  loadPreset(preset: SculptPresetRecord): boolean {
    const check = verifyPresetCompatibility(preset, this.geometry, this.instance);
    if (!check.compatible) {
      throw new Error(`Incompatible sculpt preset: ${check.reasons.join(' ')}`);
    }

    const beforeLayers = this.layers.cloneAllLayers();
    const beforeActiveId = this.layers.getActiveLayerId();
    const beforeState = this.editorState();

    if(preset.mask){beforeState.mask=this.mask.weights.slice();this.mask.restorePaint(preset.mask);}
    this.layers.deserializeSparse(preset.layers);
    this.anatomyLayerId = preset.anatomyLayerId;
    this.layers.setActiveLayer(preset.activeLayerId);
    this.anatomicalParams = { ...preset.anatomicalParams };

    this.rigAdaptation.restoreOriginalRig();
    if (Object.keys(preset.rigCorrections).length > 0) {
      this.rigAdaptation.applySavedCorrections(preset.rigCorrections);
    }
    this.weightAdaptation.restoreOriginalWeights();
    if (preset.skinWeightCorrections.length > 0) {
      this.weightAdaptation.applySerializedWeights(preset.skinWeightCorrections);
    }

    this.finalizeGeometryChange(undefined, { skipRollBackGuard: true });
    this.lastSavedPreset = structuredClone(preset);
    this.history.push(`Load Preset: ${preset.name}`, 'preset', {
      kind: 'compound',
      commands: [
        {
          kind: 'layerStackSnapshot',
          beforeState,
          afterState: {...this.editorState(), mask:preset.mask?this.mask.weights.slice():undefined},
          beforeLayers,
          beforeActiveId,
          afterLayers: this.layers.cloneAllLayers(),
          afterActiveId: this.layers.getActiveLayerId(),
        },
      ],
    });
    return true;
  }

  buildAppliedSnapshot(): SculptAppliedSnapshot {
    return {
      refinement: this.geometry.sourceGeometry.userData.sculptRevision,
      mask: Array.from(this.mask.weights),
      sourceAssetId: this.instance.config.body.assetId,
      reference: this.reference,
      anatomyLayerId: this.anatomyLayerId,
      activeLayerId: this.layers.getActiveLayerId(),
      sourceAssetVersion: this.instance.config.body.assetVersion,
      topologyFingerprint: this.geometry.topologyFingerprint,
      layers: this.layers.serializeSparse(),
      anatomicalParams: { ...this.anatomicalParams },
      rigCorrections: this.rigAdaptation.getAppliedCorrections(),
      skinWeightCorrections: this.weightAdaptation.serializeModifiedWeights(),
      validationStatus: this.cachedValidation.status,
    };
  }

  async runFullValidation(): Promise<SculptValidationReport> {
    const rev = this.revisionMgr.getRevision();
    const ticket = this.revisionMgr.beginAsyncJob('validation');
    await new Promise((r) => setTimeout(r, 0));
    if (this.isEditing || !this.revisionMgr.isTicketCurrent(ticket)) {
      return { ...this.cachedValidation, canApprove: false, status: 'red' };
    }
    this.cachedValidation = validateSculptState({
      geometry: this.geometry,
      revision: rev,
      instance: this.instance,
      checkSelfIntersections: true,
      hasIncompleteAnatomy: this.provenance.hasMissingAnatomy,
      missingAnatomyNote: this.provenance.missingRegionsNote,
    });
    this.revisionMgr.clearDirty('validation');
    return this.cachedValidation;
  }

  async fitGarments(mode: GarmentFitMode): Promise<GarmentFitStatusSummary> {
    return this.garmentBridge.fitGarments(mode);
  }

  /**
   * Restores runtime hair/face/animation flags when leaving Mesh Sculpt.
   * If `discardChanges` is true, reverts the body & garment geometries back to pre-session state.
   */
  dispose(discardChanges = false): void {
    this.revisionMgr.cancelAsyncJobs();
    // Bring garments up to date now rather than on a frame that may never come.
    if (this.garmentRefitHandle) {
      this.cancelGarmentRefit();
      if (!discardChanges) this.garmentBridge.updatePositions();
    }
    if (discardChanges) {
      this.layers.replaceAllLayers(this.sessionStartLayers, this.sessionStartActiveId);
      this.geometry.applyLayers(this.layers.getLayers());
      this.restoreEditor(this.sessionStartState);
      this.attachmentAdaptation.restoreOriginals();
      this.garmentBridge.restoreReferenceGarments();
      this.garmentBridge.updatePositions();
    }
    this.instance.hair.enabled = this.prevHairEnabled;
    this.instance.face.automatic = this.prevFaceAuto;
    this.instance.face.suppressed = this.prevFaceSuppressed;
  }
}

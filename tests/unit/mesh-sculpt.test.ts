import { SculptBridge, revision } from '@character-studio/cloth-engine';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { AssetLoader } from '@character-studio/asset-loader';
import { AssetRegistry } from '@character-studio/asset-registry';
import { exportCharacterGlb, validateExportedGlb } from '@character-studio/character-exporter';
import { spawnCharacter } from '@character-studio/character-runtime';
import { validateHumanoidRig } from '@character-studio/rigging';
import { createDefaultCharacterConfig, migrateMaleBodyV1ToV2 } from '@character-studio/shared-types';
import { withAlexPreview } from '../../apps/creator/src/runtime/runtimeBridge';
import { applyDebugPose, captureBoneSnapshot, restoreBoneSnapshot } from '../../apps/creator/src/anatomy/DeformationInspector';
import { DebugMaterialManager } from '../../apps/creator/src/anatomy/DebugMaterialManager';
import { evaluateDeformedMesh } from '../../apps/creator/src/anatomy/deformedMesh';
import {
  applySculptSnapshotToInstance,
  exportSculptPresetJson,
  getSculptPreset,
  importSculptPresetJson,
  saveSculptPreset,
  SculptSession,
  verifyPresetCompatibility,
} from '../../apps/creator/src/mesh-sculpt';
import type { BrushSettings, SymmetrySettings } from '../../apps/creator/src/mesh-sculpt/types';

// Ensure GLTFLoader texture blob path doesn't crash in Node/jsdom
if (typeof (globalThis as Record<string, unknown>).self === 'undefined') {
  (globalThis as Record<string, unknown>).self = globalThis;
}

const ROOT_DIR = path.resolve(__dirname, '../..');

function createLocalAssetLoader(): { registry: AssetRegistry; loader: AssetLoader } {
  const baseManifest = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, 'assets/registry.json'), 'utf8'),
  );
  const registry = withAlexPreview(new AssetRegistry(baseManifest));
  const loader = new AssetLoader({
    fetchImpl: (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('/assets/alex-preview/upper-r1/')) {
        const rel = url.replace('/assets/alex-preview/upper-r1/', '');
        const filePath = path.join(ROOT_DIR, 'review/alex-v2/upper-r1/models', rel);
        return fs.existsSync(filePath)
          ? new Response(fs.readFileSync(filePath), { status: 200 })
          : new Response(null, { status: 404 });
      }
      if (url.startsWith('/assets/alex-preview/')) {
        const rel = url.replace('/assets/alex-preview/', '');
        const filePath = path.join(ROOT_DIR, 'review/alex-v2/creator-dev', rel);
        return fs.existsSync(filePath)
          ? new Response(fs.readFileSync(filePath), { status: 200 })
          : new Response(null, { status: 404 });
      }
      const rel = url.replace(/^\//, '');
      const filePath = path.join(ROOT_DIR, rel);
      return fs.existsSync(filePath)
        ? new Response(fs.readFileSync(filePath), { status: 200 })
        : new Response(null, { status: 404 });
    }) as typeof fetch,
  });
  return { registry, loader };
}

async function spawnAlexV2(registry: AssetRegistry, loader: AssetLoader) {
  const base = createDefaultCharacterConfig('male', 'male_lean');
  const { config } = migrateMaleBodyV1ToV2(base);
  return spawnCharacter({ config, registry, loader });
}

async function spawnAnyaV2(registry: AssetRegistry, loader: AssetLoader) {
  const config = createDefaultCharacterConfig('female', 'female_slim');
  config.body.assetId = 'body_female_anya_v2';
  config.body.assetVersion = '2.0.0';
  config.body.morphs = { ...config.body.morphs, neckThickness: 0.4 };
  config.slots.upperClothing = { assetId: 'anya_hoodie_v2', assetVersion: '2.0.0' };
  config.slots.lowerClothing = { assetId: 'anya_shorts_v2', assetVersion: '2.0.0' };
  config.slots.hair = { assetId: 'anya_low_twins', assetVersion: '1.0.0' };
  return spawnCharacter({ config, registry, loader });
}

const DEFAULT_BRUSH: BrushSettings = {
  radius: 0.06,
  strength: 0.75,
  falloff: 'smooth',
  hardness: 0.25,
  spacing: 0.15,
  pressureSensitivity: false,
  inverted: false,
  frontFacingOnly: false,
  connectedOnly: true,
  axisConstraint: 'free',
  precisionMode: false,
};

const DEFAULT_SYM: SymmetrySettings = {
  enabled: true,
  toleranceMm: 8.0,
  centerlineLock: true,
  centerlineThresholdMm: 2.0,
};

describe('Mesh Sculpt Engine — Full Alex v2 & Anya v2 Verification', () => {
  it('verifies Grab stroke, Clay/Wireframe/Textured sync, symmetry, masking, disconnected shells, undo/redo, region/full reset, and zero cumulative drift on Alex v2', async () => {
    const { registry, loader } = createLocalAssetLoader();
    const alex = await spawnAlexV2(registry, loader);

    try {
      const session = new SculptSession(alex);
      const bridge = new SculptBridge(session, () => {});
      const originalRevision = revision(bridge.capture().state).shape;
      const origSnapshot = Float32Array.from(session.geometry.originalBindPositions);

      // Verify runtime template BufferGeometry was NOT shared/mutated
      expect(session.bodyMesh.geometry).not.toBe(session.geometry.sourceGeometry);
      expect(session.geometry.vertexCount).toBe(7509);
      expect(session.geometry.triangleCount).toBe(14769);

      // Set up DebugMaterialManager (mock minimal WebGLRenderer interface for sync test)
      const mockGl = { localClippingEnabled: false } as unknown as THREE.WebGLRenderer;
      const debugGroup = new THREE.Group();
      const matMgr = new DebugMaterialManager(mockGl, alex.object3D, debugGroup);
      matMgr.applyMode({
        mode: 'clay',
        hiddenMeshes: {},
        categoryVisibility: { body: true, shirt: true, hoodie: true, jacket: true, trousers: true, shorts: true, footwear: true, hair: true, accessories: true, eyes: true, other: true },
        clayAOEnabled: true,
        wireframeStyle: 'overSolid',
        wireframeThickness: 1.1,
        wireframeOpacity: 0.72,
        wireframeFrontOnly: false,
        wireframeShowHiddenEdges: false,
        xrayOpacity: { body: 0.3, skeleton: 1, clothing: 0.5, hair: 0.5, accessories: 0.5, eyes: 0.8 },
        normalDisplayMode: 'shaded',
        clipPlanes: [],
      });

      // Find an upper-arm vertex on +X side and verify nearby torso vertex stays untouched with connectedOnly=true
      const worldPos = session.geometry.computeWorldSpacePositions();
      const lSh = alex.boneMap.LeftUpperArm!.getWorldPosition(new THREE.Vector3());
      const lEl = alex.boneMap.LeftLowerArm!.getWorldPosition(new THREE.Vector3());
      const armTarget = lSh.clone().lerp(lEl, 0.4);

      let armVert = -1;
      let bestD = Infinity;
      for (let i = 0; i < session.geometry.vertexCount; i++) {
        const d = Math.hypot(worldPos[i * 3]! - armTarget.x, worldPos[i * 3 + 1]! - armTarget.y, worldPos[i * 3 + 2]! - armTarget.z);
        if (d < bestD) { bestD = d; armVert = i; }
      }
      expect(armVert).toBeGreaterThanOrEqual(0);

      // Find a masked vertex inside arm radius
      const maskedLid = session.geometry.logicalVertexId[armVert]!;
      const neighborLid = session.geometry.logicalNeighbors[maskedLid]![0]!;
      const maskedVert = session.geometry.logicalToRaw[neighborLid]![0]!;
      const maskedBefore = [
        session.geometry.resolvedBindPositions[maskedVert * 3]!,
        session.geometry.resolvedBindPositions[maskedVert * 3 + 1]!,
        session.geometry.resolvedBindPositions[maskedVert * 3 + 2]!,
      ];
      session.mask.setLogicalMask(neighborLid, 1.0);

      // Find torso vertex spatially close to upper arm but topologically distant (e.g., lateral ribcage)
      let torsoVert = -1;
      for (let i = 0; i < session.geometry.vertexCount; i++) {
        const x = worldPos[i * 3]!, y = worldPos[i * 3 + 1]!;
        if (x > 0.08 && x < lSh.x - 0.03 && Math.abs(y - armTarget.y) < 0.03) {
          torsoVert = i;
          break;
        }
      }
      const torsoBefore = torsoVert >= 0
        ? [session.geometry.resolvedBindPositions[torsoVert * 3]!, session.geometry.resolvedBindPositions[torsoVert * 3 + 1]!, session.geometry.resolvedBindPositions[torsoVert * 3 + 2]!]
        : null;

      // 1-4. Perform Grab stroke & verify Clay, Textured Skin, Symmetry, Mask, Connected-only
      const hitPt = new THREE.Vector3(worldPos[armVert * 3]!, worldPos[armVert * 3 + 1]!, worldPos[armVert * 3 + 2]!);
      const hitN = new THREE.Vector3(1, 0, 0);
      expect(session.beginBrushStroke('grab', hitPt, hitN, armVert, DEFAULT_BRUSH)).toBe(true);
      const movedPt = hitPt.clone().add(new THREE.Vector3(0.025, 0, 0));
      const touched = session.stepBrushStroke(
        movedPt,
        hitN,
        armVert,
        new THREE.Vector3(0.025, 0, 0),
        new THREE.Vector3(0, 0, -1),
        1.0,
        DEFAULT_BRUSH,
        DEFAULT_SYM,
        'original',
      );
      expect(touched.length).toBeGreaterThan(0);
      expect(session.endBrushStroke()).toBe(true);

      const editedRevision = revision(bridge.capture().state).shape;
      expect(editedRevision).not.toBe(originalRevision);
      const layerId = session.layers.getActiveLayerId();
      session.editLayers('Hide stroke', () => session.layers.setLayerProps(layerId, { visible: false }));
      expect(revision(bridge.capture().state).shape).toBe(originalRevision);
      expect(revision(bridge.undo()!.state).shape).toBe(editedRevision);

      // Sync clay overlay & verify Clay overlay positions match Textured body mesh geometry identically
      matMgr.syncEditedPositions(session.bodyMesh);
      const clayOverlay = matMgr.getOverlayMeshes().find((m) => m.name === `__AnatomyOverlay_${session.bodyMesh.name}`)!;
      expect(clayOverlay).toBeDefined();
      const bodyPosAttr = session.bodyMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      const clayPosAttr = clayOverlay.geometry.getAttribute('position') as THREE.BufferAttribute;
      expect(clayPosAttr.getX(armVert)).toBeCloseTo(bodyPosAttr.getX(armVert), 5);
      expect(clayPosAttr.getX(armVert) - origSnapshot[armVert * 3]!).toBeGreaterThan(0.01);

      // Verify symmetry mirrored onto -X side
      const mirrorVerts = session.symmetry.getMirrorRawVertices(armVert);
      expect(mirrorVerts.length).toBeGreaterThan(0);
      const mv = mirrorVerts[0]!;
      expect(bodyPosAttr.getX(mv) - origSnapshot[mv * 3]!).toBeLessThan(-0.01);

      // Verify masked vertex stayed unchanged
      expect(bodyPosAttr.getX(maskedVert)).toBeCloseTo(maskedBefore[0]!, 6);
      expect(bodyPosAttr.getY(maskedVert)).toBeCloseTo(maskedBefore[1]!, 6);
      expect(bodyPosAttr.getZ(maskedVert)).toBeCloseTo(maskedBefore[2]!, 6);

      // Verify nearby torso stayed unchanged due to connectedOnly geodesic locality
      if (torsoVert >= 0 && torsoBefore) {
        expect(bodyPosAttr.getX(torsoVert)).toBeCloseTo(torsoBefore[0]!, 5);
      }

      // 8-9. Undo & Redo
      const sculptedArmX = bodyPosAttr.getX(armVert);
      expect(session.undo()).toBe(true);
      expect(revision(bridge.capture().state).shape).toBe(originalRevision);
      expect(bodyPosAttr.getX(armVert)).toBeCloseTo(origSnapshot[armVert * 3]!, 5);
      expect(session.redo()).toBe(true);
      expect(bodyPosAttr.getX(armVert)).toBeCloseTo(sculptedArmX, 5);

      // 10-11. Reset selected region & undo the reset
      session.selection.selectRawVertices([armVert], false);
      expect(session.performReset({ scope: 'selectedVertices' })).toBe(true);
      expect(bodyPosAttr.getX(armVert)).toBeCloseTo(origSnapshot[armVert * 3]!, 5);
      expect(session.undo()).toBe(true);
      expect(bodyPosAttr.getX(armVert)).toBeCloseTo(sculptedArmX, 5);

      // 12-13. Reset complete character & verify original geometry restoration + zero cumulative drift
      for (let round = 0; round < 3; round++) {
        session.beginBrushStroke('inflate', hitPt, hitN, armVert, DEFAULT_BRUSH);
        session.stepBrushStroke(hitPt, hitN, armVert, new THREE.Vector3(), new THREE.Vector3(0, 0, -1), 1.0, DEFAULT_BRUSH, DEFAULT_SYM, 'original');
        session.endBrushStroke();
      }
      expect(session.performReset({ scope: 'originalCharacter' })).toBe(true);
      for (let i = 0; i < session.geometry.vertexCount * 3; i++) {
        expect(session.geometry.resolvedBindPositions[i]).toBeCloseTo(origSnapshot[i]!, 6);
      }

      // Undo full reset must still work!
      expect(session.undo()).toBe(true);
      expect(Math.abs(bodyPosAttr.getX(armVert) - origSnapshot[armVert * 3]!)).toBeGreaterThan(0.005);

      matMgr.dispose();
      session.dispose(true);
    } finally {
      alex.dispose();
      loader.disposeAll();
    }
  }, 60_000);

  it('verifies shoulder width rig adaptation, valid skin weights, garment fit, raised-arm pose, torso silhouette preservation, jaw attachment sync, preset persistence, compatibility rejection, invalid edit rollback, and GLB export on Anya v2', async () => {
    const { registry, loader } = createLocalAssetLoader();
    const anya = await spawnAnyaV2(registry, loader);
    const anyaSecondInstance = await spawnAnyaV2(registry, loader);
    const alex = await spawnAlexV2(registry, loader);

    try {
      const session = new SculptSession(anya);
      const anya2Before = evaluateDeformedMesh(anyaSecondInstance.object3D.getObjectByName('AnyaBody') as THREE.Mesh).positions.slice();

      // 14-16. Modify shoulder width -> joint adaptation -> valid skin weights
      const origShoulderX = anya.boneMap.LeftUpperArm!.position.x;
      session.setAnatomicalParam('shoulderWidth', 24, true);
      const rigStatus = session.getRigStatus();
      expect(rigStatus.classification).toBe('structural');
      expect(rigStatus.proposals.some((p) => p.boneName === 'LeftUpperArm')).toBe(true);
      const committed = session.commitRigProposals();
      expect(committed.valid).toBe(true);
      expect(anya.boneMap.LeftUpperArm!.position.x).toBeGreaterThan(origShoulderX);

      const rigCheck = validateHumanoidRig(anya.object3D);
      expect(rigCheck.valid).toBe(true);
      const weightAudit = session.weightAdaptation.audit()!;
      expect(weightAudit.unweightedVertices).toEqual([]);
      expect(weightAudit.excessiveInfluenceVertices).toEqual([]);

      // 17-20. Torso curvature + hoodie ease preservation + garment adaptation + raised-arm pose
      session.setAnatomicalParam('chestDepth', 18, true);
      const fitRes = await session.fitGarments('recalculate');
      const hoodieFit = fitRes.entries.find((e) => e.assetId === 'anya_hoodie_v2');
      expect(hoodieFit).toBeDefined();
      expect(hoodieFit!.supported).toBe(true);
      // Hoodie retains generous ease (oversized hoodie stays loose, not shrinkwrapped to 0mm)
      expect(hoodieFit!.meanClearanceMm).toBeGreaterThan(8);

      // Test raised-arm pose on adapted skeleton & garment
      const poseSnap = captureBoneSnapshot(anya.allBones);
      applyDebugPose('armsRaised', anya.boneMap, poseSnap);
      const raisedBody = evaluateDeformedMesh(session.bodyMesh);
      expect(Number.isFinite(raisedBody.bounds.max.y)).toBe(true);
      restoreBoneSnapshot(poseSnap);

      // 21-22. Modify jaw geometry & verify facial attachment sync
      session.setAnatomicalParam('jawWidth', 10, true);
      session.setAnatomicalParam('headWidth', 8, true);
      const attReport = session.getAttachmentReport();
      expect(attReport.withinLimits).toBe(true);

      // 23-26. Save sculpt preset, create fresh session, restore preset, verify geometry equivalence
      const savedPreset = session.buildPresetRecord('Anya Refined Test', 'preset');
      await saveSculptPreset(savedPreset);
      const jsonRoundTrip = importSculptPresetJson(exportSculptPresetJson(savedPreset));
      const fetched = await getSculptPreset(savedPreset.presetId);
      expect(fetched?.name).toBe('Anya Refined Test');

      const expectedPositions = Float32Array.from(session.geometry.resolvedBindPositions);
      session.performReset({ scope: 'originalCharacter' });
      session.loadPreset(jsonRoundTrip);
      for (let i = 0; i < expectedPositions.length; i += 5) {
        expect(session.geometry.resolvedBindPositions[i]).toBeCloseTo(expectedPositions[i]!, 5);
      }

      // 27. Reject incompatible preset (Anya preset applied to Alex)
      const alexSession = new SculptSession(alex);
      const compat = verifyPresetCompatibility(savedPreset, alexSession.geometry, alex);
      expect(compat.compatible).toBe(false);
      expect(() => alexSession.loadPreset(savedPreset)).toThrow(/Incompatible/);
      alexSession.dispose(true);

      // 28-29. Reject invalid deformation (NaN injection) and recover last valid state
      const preBadX = session.geometry.resolvedBindPositions[100 * 3]!;
      session.selection.selectRawVertices([100], false);
      const invalidOk = session.applyProportionalMove({
        deltaCharacterSpace: [Number.NaN, 0, 0],
        radiusMeters: 0.05,
        falloff: 'smooth',
        hardness: 0.25,
        connectedOnly: true,
        symmetry: DEFAULT_SYM,
      });
      expect(invalidOk).toBe(false);
      expect(session.getValidationReport().status).toBe('red');
      expect(session.geometry.resolvedBindPositions[100 * 3]).toBeCloseTo(preBadX, 6);
      // Re-run validation recovers clean state without corruption
      const recovered = await session.runFullValidation();
      expect(recovered.canApprove).toBe(true);

      // 30-31. Verify original source asset untouched & second Anya instance remains isolated
      const anya2After = evaluateDeformedMesh(anyaSecondInstance.object3D.getObjectByName('AnyaBody') as THREE.Mesh).positions;
      expect(Array.from(anya2After.slice(0, 300))).toEqual(Array.from(anya2Before.slice(0, 300)));

      // 33. Stale asynchronous fitting job cancellation
      const staleTicket = session.revisionMgr.beginAsyncJob('garmentFit');
      session.revisionMgr.bump();
      expect(session.revisionMgr.isTicketCurrent(staleTicket)).toBe(false);

      // 34-35. Production GLB export preserves sculpted modifications & animations/rig
      const appliedSnap = session.buildAppliedSnapshot();
      session.dispose(false);
      const appliedOk = applySculptSnapshotToInstance(anya, appliedSnap);
      expect(appliedOk).toBe(true);

      const glb = await exportCharacterGlb(anya);
      const glbReport = await validateExportedGlb(glb.buffer);
      expect(glbReport.valid).toBe(true);
      expect(glbReport.boneCount).toBe(62);
      expect(glbReport.skinnedMeshCount).toBeGreaterThanOrEqual(3);

      // 36. Memory-efficient history test: 105 strokes retained cleanly within budget
      const perfSession = new SculptSession(anyaSecondInstance);
      const perfWorld = perfSession.geometry.computeWorldSpacePositions();
      const chestPos = anyaSecondInstance.boneMap.Chest!.getWorldPosition(new THREE.Vector3());
      let seedVert = 0;
      let seedDist = Infinity;
      for (let i = 0; i < perfSession.geometry.vertexCount; i++) {
        if (perfSession.mask.getEffectiveMask()[i]! > 0.5) continue;
        const d = Math.hypot(perfWorld[i * 3]! - chestPos.x, perfWorld[i * 3 + 1]! - chestPos.y, perfWorld[i * 3 + 2]! - (chestPos.z + 0.1));
        if (d < seedDist) { seedDist = d; seedVert = i; }
      }
      const hitCenter = new THREE.Vector3(perfWorld[seedVert * 3]!, perfWorld[seedVert * 3 + 1]!, perfWorld[seedVert * 3 + 2]!);
      const tStart = performance.now();
      for (let k = 0; k < 105; k++) {
        perfSession.beginBrushStroke('inflate', hitCenter, new THREE.Vector3(0, 0, 1), seedVert, DEFAULT_BRUSH);
        perfSession.stepBrushStroke(hitCenter, new THREE.Vector3(0, 0, 1), seedVert, new THREE.Vector3(), new THREE.Vector3(0, 0, -1), 1.0, DEFAULT_BRUSH, DEFAULT_SYM, 'original');
        perfSession.endBrushStroke();
      }
      const totalMs = performance.now() - tStart;
      expect(perfSession.history.getRetainedCount()).toBeGreaterThanOrEqual(100);
      expect(perfSession.history.getEstimatedBytes()).toBeLessThan(10 * 1024 * 1024);
      // Average per-stroke CPU update time should be fast (< 25ms)
      expect(totalMs / 105).toBeLessThan(25);
      perfSession.dispose(true);
    } finally {
      alex.dispose();
      anya.dispose();
      anyaSecondInstance.dispose();
      loader.disposeAll();
    }
  }, 90_000);

  it('exercises all sculpting brushes (smooth, relax, flatten, pinch, crease, restore), non-destructive layer ops, selection ops, and unsupported-garment reporting', async () => {
    const { registry, loader } = createLocalAssetLoader();
    const alex = await spawnAlexV2(registry, loader);
    try {
      const session = new SculptSession(alex);
      const wp = session.geometry.computeWorldSpacePositions();
      const lArm = alex.boneMap.LeftUpperArm!.getWorldPosition(new THREE.Vector3());
      const lEl = alex.boneMap.LeftLowerArm!.getWorldPosition(new THREE.Vector3());
      const midArm = lArm.clone().lerp(lEl, 0.45);
      let vIdx = 0;
      let minD = Infinity;
      for (let i = 0; i < session.geometry.vertexCount; i++) {
        const d = Math.hypot(wp[i * 3]! - midArm.x, wp[i * 3 + 1]! - midArm.y, wp[i * 3 + 2]! - midArm.z);
        if (d < minD) { minD = d; vIdx = i; }
      }
      const hitPt = new THREE.Vector3(wp[vIdx * 3]!, wp[vIdx * 3 + 1]!, wp[vIdx * 3 + 2]!);
      const nrm = new THREE.Vector3(
        session.geometry.resolvedBindNormals[vIdx * 3]!,
        session.geometry.resolvedBindNormals[vIdx * 3 + 1]!,
        session.geometry.resolvedBindNormals[vIdx * 3 + 2]!,
      ).normalize();

      // Layer management: add, duplicate, disable, re-enable
      const baseLayer = session.layers.getActiveLayer()!;
      const secondaryLayer = session.layers.addLayer('Arm Detail');
      expect(session.layers.getActiveLayer()?.id).toBe(secondaryLayer.id);

      const tools = ['inflate', 'deflate', 'smooth', 'relax', 'flatten', 'pinch', 'crease', 'restore'] as const;
      for (const tool of tools) {
        session.beginBrushStroke(tool, hitPt, nrm, vIdx, DEFAULT_BRUSH);
        session.stepBrushStroke(hitPt, nrm, vIdx, new THREE.Vector3(), new THREE.Vector3(0, 0, -1), 1.0, DEFAULT_BRUSH, DEFAULT_SYM, 'original');
        session.endBrushStroke();
      }
      expect(session.history.getRetainedCount()).toBeGreaterThanOrEqual(4);

      const dup = session.layers.duplicateLayer(secondaryLayer.id);
      expect(dup).not.toBeNull();
      session.layers.setLayerProps(secondaryLayer.id, { strength: 0.5 });
      session.layers.reorderLayer(dup!.id, 'up');
      session.layers.setActiveLayer(baseLayer.id);
      session.selection.selectRawVertices([vIdx], false);
      session.selection.expand();
      session.selection.expand();
      expect(session.selection.getSelectedVertexIndices().length).toBeGreaterThan(1);
      session.selection.shrink();
      session.selection.invert();
      expect(session.selection.getSelectedVertexIndices().length).toBeGreaterThan(100);
      session.selection.clear();

      // Garment bridge explicit metadata reporting on equipped garments
      const fit = await session.fitGarments('validate');
      expect(fit.entries.length).toBeGreaterThanOrEqual(2);
      expect(fit.stale).toBe(false);
      for (const e of fit.entries) {
        expect(typeof e.meshName).toBe('string');
        expect(typeof e.supported).toBe('boolean');
        expect(['live', 'recalculate', 'validate', 'none']).toContain(e.modeApplied);
      }

      session.dispose(true);
    } finally {
      alex.dispose();
      loader.disposeAll();
    }
  }, 60_000);
});

describe.each([
  ['Alex', spawnAlexV2],
  ['Anya', spawnAnyaV2],
] as const)('Quad authoring %s', (name, spawn) => {
  it('transfers the editable skin and round trips a versioned candidate', async () => {
    const { registry, loader } = createLocalAssetLoader();
    const actor = await spawn(registry, loader);
    try {
      const base = new SculptSession(actor);
      const start = performance.now();
      const original = base.geometry.sourceGeometry;
      const capture = (s: SculptSession, stage: string) => {
        if (!process.env.MESH_REVIEW || name !== 'Alex') return;
        actor.object3D.updateMatrixWorld(true);
        const pieces: unknown[] = [];
        actor.object3D.traverse((n) => {
          if (!(n instanceof THREE.SkinnedMesh) || !n.visible) return;
          const { positions, indices } = evaluateDeformedMesh(n);
          pieces.push({
            body: n === s.bodyMesh,
            name: n.name,
            p: Array.from(positions),
            i: Array.from(indices),
            delta:
              n === s.bodyMesh
                ? Array.from(
                    s.geometry.resolvedBindPositions,
                    (x, i) => x - s.geometry.originalBindPositions[i]!,
                  )
                : [],
          });
        });
        fs.writeFileSync(process.env.MESH_REVIEW + '/' + stage + '.json', JSON.stringify(pieces));
      };
      const pose = captureBoneSnapshot(actor.allBones);
      capture(base, 'original');
      applyDebugPose('armsRaised', actor.boneMap, pose);
      capture(base, 'beforeRaise');
      restoreBoneSnapshot(pose);
      base.mask.weights.fill(0.15);
      base.setAnatomicalParam('pecLeft', 3, true);
      const plan = { level: 1 as const, regions: ['chest', 'abdomen', 'shoulder', 'arm'] as const };
      const snap = base.refineSnapshot({ ...plan, regions: [...plan.regions] });
      const reordered = base.refineSnapshot({level:1,regions:[...plan.regions].reverse()});
      expect(reordered.topologyFingerprint).toBe(snap.topologyFingerprint);
      expect(snap.layers.some(l=>l.indices.some(i=>i>=base.geometry.vertexCount))).toBe(true);
      expect(() => base.refineSnapshot({ level: 1, regions: [] })).toThrow();
      const fine = base.refineSnapshot({ level: 2, regions: ['chest'] });
      expect(fine.mask!.length).toBeGreaterThan(base.geometry.vertexCount);
      base.dispose(true);
      const refined = new SculptSession(actor, JSON.parse(JSON.stringify(snap)));
      const elapsed = performance.now() - start;
      expect(refined.geometry.vertexCount).toBeGreaterThan(base.geometry.vertexCount);
      expect(refined.mask.weights.every((x) => Math.abs(x - 0.15) < 1e-6)).toBe(true);
      const g = refined.bodyMesh.geometry;
      expect(g.morphAttributes.position!.length).toEqual(original.morphAttributes.position!.length);
      const sw = g.attributes.skinWeight!;
      for (let i = base.geometry.vertexCount; i < sw.count; i++)
        if (Math.abs(sw.getX(i) + sw.getY(i) + sw.getZ(i) + sw.getW(i) - 1) > 1e-5) throw Error('Skin sum');
      const bridge = new SculptBridge(refined, () => {});
      const before = revision(bridge.capture().state).shape;
      for (const [field, value] of Object.entries({
        pecLeft: 15,
        pecRight: 14,
        sternum: 5,
        clavicle: 7,
        upperAbs: 8,
        middleAbs: 7,
        lowerAbs: 6,
        lineaAlba: 4,
        deltoid: 12,
        biceps: 10,
      }))
        refined.setAnatomicalParam(field, value, true);
      expect(revision(bridge.capture().state).shape).not.toBe(before);
      expect(refined.undo()).toBe(true);
      expect(refined.redo()).toBe(true);
      refined.garmentBridge.updatePositions();
      capture(refined, 'refined');
      applyDebugPose('armsRaised', actor.boneMap, pose);
      capture(refined, 'raised');
      restoreBoneSnapshot(pose);
      const report = await refined.runFullValidation();
      expect(report.canApprove).toBe(true);
      expect(report.issues.filter(issue => issue.id !== "val_source_degen")).toEqual([]);
      const saved = JSON.parse(JSON.stringify(refined.buildAppliedSnapshot()));
      refined.dispose(false);
      expect(applySculptSnapshotToInstance(actor, saved)).toBe(true);
      expect(
        applySculptSnapshotToInstance(actor, {
          ...saved,
          refinement: { ...saved.refinement, parent: 'wrong' },
        }),
      ).toBe(false);
      const glb = await exportCharacterGlb(actor);
      expect((await validateExportedGlb(glb.buffer)).valid).toBe(true);
      expect(original.attributes.position!.count).toBe(base.geometry.vertexCount);
      if (process.env.MESH_REVIEW)
        fs.writeFileSync(
          process.env.MESH_REVIEW + '/' + name + '-metrics.json',
          JSON.stringify(
            {
              base: base.geometry.vertexCount,
              vertices: refined.geometry.vertexCount,
              triangles: refined.geometry.triangleCount,
              candidateMs: Math.round(elapsed),
              issues: report.issues,
              status: report.status,
            },
            null,
            2,
          ),
        );
    } finally {
      actor.dispose();
    }
  }, 90000);
});

import {
  DEBUG_POSES,
  applyDebugPose,
  captureBoneSnapshot,
  restoreBoneSnapshot,
} from '../../apps/creator/src/anatomy/DeformationInspector';
import { SculptSession } from '../../apps/creator/src/mesh-sculpt/SculptSession';
import { applySculptSnapshotToInstance } from '../../apps/creator/src/mesh-sculpt/applyAppliedSculpt';
import { MeshBasicMaterial, SkinnedMesh, Vector3 } from 'three';
import { BodyVisibility } from '../../packages/character-assembler/src/visibility';
import { report } from './cloth-report';
import fs from 'node:fs';
import { it, expect } from 'vitest';
import { AssetLoader } from '@character-studio/asset-loader';
import { AssetRegistry } from '@character-studio/asset-registry';
import { spawnCharacter } from '@character-studio/character-runtime';
import {
  BODY_PRESETS,
  createDefaultCharacterConfig,
  migrateFemaleBodyV1ToV2,
  migrateMaleBodyV1ToV2,
} from '@character-studio/shared-types';
import { withAlexPreview } from '../../apps/creator/src/runtime/runtimeBridge';
import {
  bindGarment,
  readMorphora,
  analyze,
  revision,
  SculptBridge,
} from '@character-studio/cloth-engine';

const registry = withAlexPreview(
  new AssetRegistry(JSON.parse(fs.readFileSync('assets/registry.json', 'utf8'))),
);
for (const gender of ['male', 'female'] as const)
  it(
    'evaluates ' + gender,
    async () => {
      const loader = new AssetLoader({
        fetchImpl: async (url) =>
          new Response(
            fs.readFileSync(
              String(url)
                .replace('/assets/alex-preview/', 'review/alex-v2/creator-dev/')
                .replace('creator-dev/upper-r1/', 'upper-r1/models/')
                .replace(/^\//, ''),
            ),
          ),
      });
      const preset = BODY_PRESETS.find((p) => p.gender === gender)!;
      const { config } = (gender === 'male' ? migrateMaleBodyV1ToV2 : migrateFemaleBodyV1ToV2)(
        createDefaultCharacterConfig(gender, preset.id),
      );
      const actor = await spawnCharacter({ config, loader, registry });
      try {
        const state = readMorphora(actor);
        expect(state.descriptor.bodyId).toBe(config.body.assetId);
        expect(state.diagnostics).toEqual([]);
        const t = performance.now();
        const p = analyze(state, true);
        const ms = performance.now() - t;
        for (const side of ['Left', 'Right']) {
          const width = p.measurements.find((m) => m.id === side + 'HeelWidth')!;
          expect(width.value).toBeGreaterThan(0);
          expect(width.value!).toBeLessThan(
            p.measurements.find((m) => m.id === side + 'FootLength')!.value!,
          );
        }
        expect(p.readiness.find((r) => r.category === 'High-collar uniform')?.status).toBe('BLOCKED');
        expect(p.readiness.find((r) => r.category === 'Trousers')?.status).toBe('READY_WITH_WARNINGS');
        const key = p.revision.shape;
        expect(p.collision.reliableSign).toBe(false);
        expect(p.geometry.continuity.boundaries).toBeGreaterThan(0);
        expect(p.measurements.find((m) => m.id === 'waist')?.value).toBeGreaterThan(0.2);
        const mesh = [...actor.bodyReference!.sources.keys()][0]!;
        const ref = mesh.geometry;
        const material = mesh.material;
        for (const name of ['clay', 'wireframe', 'xray', 'anatomy']) {
          const debug = new MeshBasicMaterial({ name });
          mesh.material = debug;
          expect(revision(readMorphora(actor)).shape).toBe(key);
          debug.dispose();
        }
        mesh.material = material;
        const visibility = new BodyVisibility();
        visibility.apply(actor.object3D, 'test', {
          preset: preset.id,
          asset: 'fixture',
          version: '1',
          bodyHash: 'test',
          assetHash: 'test',
          counts: [state.indices.length / 3],
          faces: [[0, 1, 2]],
        });
        expect(mesh.geometry.index!.count).toBe(state.indices.length - 9);
        expect(revision(readMorphora(actor)).shape).toBe(key);
        visibility.clear();
        expect(mesh.geometry).toBe(ref);
        for (const [bone, angle] of [
          [actor.boneMap.LeftUpperArm!, 1],
          [actor.boneMap.LeftLowerArm!, 1],
          [actor.boneMap.Spine!, 0.3],
          [actor.boneMap.LeftUpperLeg!, 1.4],
          [actor.boneMap.LeftLowerLeg!, -0.7],
        ] as const) {
          const q = bone.quaternion.clone();
          bone.rotateX(angle);
          expect(revision(readMorphora(actor)).shape).toBe(key);
          expect(readMorphora(actor, 'live').positions).not.toEqual(state.positions);
          bone.quaternion.copy(q);
        }
        actor.assembler.removeAsset('upperClothing');
        actor.assembler.setHeight(config.body.height);
        expect(revision(readMorphora(actor)).shape).toBe(key);
        const pose = captureBoneSnapshot(actor.allBones);
        for (const { id } of DEBUG_POSES) {
          applyDebugPose(id, actor.boneMap, pose);
          expect(revision(readMorphora(actor)).shape, id).toBe(key);
          if (id === 'elbowsBent') {
            const live = analyze(readMorphora(actor, 'live'));
            expect(live.measurements.find((m) => m.id === 'LeftBentSleeve')?.value).toBeGreaterThan(0);
          }
        }
        restoreBoneSnapshot(pose);
        const layer = {
          id: 'move',
          name: 'move',
          visible: true,
          enabled: true,
          strength: 1,
          symmetryEnabled: false,
          indices: [] as number[],
          deltas: [] as number[],
        };
        const bridge = new SculptBridge(
          {
            instance: actor,
            bodyMesh: mesh,
            geometry: { topologyFingerprint: key },
            revisionMgr: { getRevision: () => 1 },
            buildAppliedSnapshot: () => ({
              sourceAssetId: config.body.assetId,
              sourceAssetVersion: config.body.assetVersion,
              topologyFingerprint: key,
              rigCorrections: {},
              layers: [layer],
            }),
            undo: () => false,
            redo: () => false,
            performReset: () => false,
          },
          () => {},
        );
        const changes = [];
        for (const [id, axis] of [
          ['shoulderWidth', 0],
          ['waist', 2],
          ['LeftUpperArmGirth', 2],
          ['leftShoulder', 0],
        ] as const) {
          const metric = id === 'leftShoulder' ? 'shoulderWidth' : id;
          const old = p.measurements.find((m) => m.id === metric)!;
          const center = old.path![0]!;
          mesh.geometry = ref.clone();
          layer.indices = [];
          layer.deltas = [];
          const attr = mesh.geometry.getAttribute('position');
          for (let i = 0; i < attr.count; i++) {
            const x = state.positions[i * 3]!,
              y = state.positions[i * 3 + 1]!;
            if (
              Math.abs(y - center[1]) > 0.07 ||
              (id.startsWith('Left') && x < 0.14) ||
              (id === 'leftShoulder' && x <= 0)
            )
              continue;
            const delta = [0, 0, 0];
            delta[axis] = attr.getComponent(i, axis) * (id.startsWith('Left') ? 0.12 : -0.08);
            layer.indices.push(i);
            layer.deltas.push(...delta);
            attr.setComponent(
              i,
              axis,
              attr.getComponent(i, axis) * (id.startsWith('Left') ? 1.12 : 0.92),
            );
          }
          const edited = bridge.capture().state;
          expect(revision(edited).sculpt).not.toBe(p.revision.sculpt);
          layer.enabled = false;
          expect(() => bridge.capture()).toThrow(/differ/);
          layer.enabled = true;
          const after = analyze(edited);
          expect(after.revision.collision).not.toBe(p.revision.collision);
          const next = after.measurements.find((m) => m.id === metric)!;
          expect(next.value).not.toBeNull();
          if (id.startsWith('Left')) expect(next.value!).toBeGreaterThan(old.value!);
          else expect(next.value!).toBeLessThan(old.value!);
          if (id === 'leftShoulder')
            expect(after.landmarks.RightOuterShoulder).toMatchObject({
              position: p.landmarks.RightOuterShoulder!.position,
            });
          changes.push({ id, before: old.value, after: next.value });
          mesh.geometry.dispose();
          mesh.geometry = ref;
          expect(revision(readMorphora(actor)).shape).toBe(key);
        }
        const prior = new Set<SkinnedMesh>();
        actor.object3D.traverse((m) => {
          if (m instanceof SkinnedMesh) prior.add(m);
        });
        const teeId = gender === 'male' ? 'alex_crew_tee_v2' : 'anya_crew_tee_v2';
        await actor.assembler.setAsset('upperClothing', teeId);
        const garments: SkinnedMesh[] = [];
        actor.object3D.traverse((m) => {
          if (m instanceof SkinnedMesh && !prior.has(m)) garments.push(m);
        });
        expect(garments).toHaveLength(1);
        const editor = new SculptSession(actor),
          real = new SculptBridge(editor, () => {});
        expect(revision(real.capture().state).shape).toBe(key);
        const tee = garments[0]!;
        actor.object3D.updateMatrixWorld(true);
        const original = tee.geometry.getAttribute('position').array.slice();
        const positions = new Float32Array(original.length),
          point = new Vector3();
        for (let i = 0; i < positions.length; i += 3) {
          tee
            .getVertexPosition(i / 3, point)
            .applyMatrix4(tee.matrixWorld)
            .sub(actor.object3D.position);
          point.y -= state.floorOffset!;
          point.toArray(positions, i);
        }
        const binding = bindGarment(state, {
          id: teeId,
          assetRevision: registry.getById(teeId)!.version,
          positions,
          regions: [
            'chest',
            'waist',
            'pelvis',
            'LeftShoulder',
            'RightShoulder',
            'LeftUpperArm',
            'RightUpperArm',
          ],
          maxDistanceM: 0.12,
          bodyShape: key,
        });
        expect(binding.bound).toBeGreaterThan(positions.length / 6);
        for (const [param, metric] of [
          ['waistWidth', 'waist'],
          ['shoulderWidth', 'shoulderWidth'],
        ] as const) {
          editor.setAnatomicalParam(param, 10, true);
          const captured = real.capture();
          const after = analyze(captured.state);
          expect(after.layers).toBe(1);
          if (param === 'waistWidth') {
            const fit = binding.preview(captured.state, after.revision.shape);
            expect(fit.positions.some((x, i) => Math.abs(x - positions[i]!) > 0.001)).toBe(true);
            expect(fit.reliableSign).toBe(false);
            expect(tee.geometry.getAttribute('position').array).toEqual(original);
            if (process.env.UCE_PROFILES)
              fs.writeFileSync(
                process.env.UCE_PROFILES + '/' + teeId + '.txt',
                JSON.stringify({
                  vertices: positions.length / 3,
                  bound: binding.bound,
                  unresolved: fit.unresolved.length,
                }),
              );
          }
          const old = p.measurements.find((m) => m.id === metric)!.value;
          const next = after.measurements.find((m) => m.id === metric)!.value;
          expect(next).toBeGreaterThan(old!);
          changes.push({ id: 'Editor ' + param + ' +10 mm → ' + metric, before: old, after: next });
          expect(revision(real.undo()!.state).shape).toBe(key);
          expect(editor.getAnatomicalParams()[param]).toBeUndefined();
          expect(revision(real.redo()!.state).shape).toBe(after.revision.shape);
          expect(revision(real.reset()!.state).shape).toBe(key);
        }
        editor.setAnatomicalParam('shoulderWidth', 10, true);
        editor.commitRigProposals();
        const rigged = real.capture();
        expect(rigged.state.joints.LeftUpperArm).not.toEqual(state.joints.LeftUpperArm);
        const snapshot = editor.buildAppliedSnapshot();
        const stale = editor.runFullValidation();
        editor.revisionMgr.bump();
        expect((await stale).canApprove).toBe(false);
        expect(revision(real.reset()!.state).shape).toBe(key);
        expect(revision(real.undo()!.state).shape).toBe(revision(rigged.state).shape);
        editor.dispose(false);
        for (let k = 0; k < 2; k++) {
          expect(applySculptSnapshotToInstance(actor, snapshot)).toBe(true);
          expect(revision(readMorphora(actor)).shape).toBe(revision(rigged.state).shape);
        }
        expect(applySculptSnapshotToInstance(actor, { ...snapshot, reference: 'stale' })).toBe(false);
        expect(revision(readMorphora(actor)).shape).toBe(key);
        const presets = [];
        for (const item of BODY_PRESETS.filter((i) => i.gender === gender)) {
          await actor.assembler.setBody(item.id);
          const current = readMorphora(actor);
          expect(current.descriptor.preset).toBe(item.id);
          const start = performance.now();
          const profile = analyze(current);
          presets.push({ profile, time: performance.now() - start });
          if (process.env.UCE_PROFILES)
            fs.writeFileSync(
              process.env.UCE_PROFILES + '/' + item.id + '.json',
              JSON.stringify(profile),
            );
          expect(profile.measurements.find((m) => m.id === 'waist')?.value).toBeGreaterThan(0.2);
        }
        expect(() => bridge.capture()).toThrow(/preset/);
        let seed = 734;
        for (const weight of [0, 1, 0.5, null, null]) {
          for (const name of actor.capabilities.supportedMorphs) {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            actor.assembler.setMorph(name, weight ?? seed / 4294967296);
          }
          const profile = analyze(readMorphora(actor));
          expect(profile.geometry.indexed.areaM2).toBeGreaterThan(0.1);
        }
        if (process.env.UCE_REPORT) report(gender, p, ms, presets, changes);
      } finally {
        actor.dispose();
        loader.disposeAll();
      }
    },
    60000,
  );

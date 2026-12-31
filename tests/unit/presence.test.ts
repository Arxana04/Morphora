import { Vector3 } from 'three';
import { expect, it } from 'vitest';
import { poseSchema, neutralFace } from '@character-studio/shared-types';
import { gestures, moods, perform, shape, visemes } from '@character-studio/rigging';
import { Director, useDialogue, cheerful, change } from '../../apps/creator/src/presence/director';

it('keeps gestures, expressions and speech inside the rig contract', () => {
  for (const gesture of Object.keys(gestures) as (keyof typeof gestures)[]) {
    for (const expression of Object.keys(moods) as (keyof typeof moods)[]) {
      for (const voice of Object.keys(visemes) as (keyof typeof visemes)[]) {
        const pose = perform({ gesture, expression, intensity: 1 }, 0.6, 0.6, voice);
        poseSchema.parse(pose);
      }
    }
  }
  expect(shape('p')).toBe('MBP');
  expect(shape('.')).toBe('rest');
});
it('runs one timeline through naming and coalesces competing reactions', () => {
  const d = new Director();
  d.start(false);
  d.tick(0.1);
  d.start(false);
  expect(d.phase).toBe('STUDIO_TRANSITION');
  for (let i = 0; i < 240; i++) d.tick(0.1);
  expect(d.phase).toBe('AWAITING_NAME');
  d.confirm('  ');
  expect(d.phase).toBe('AWAITING_NAME');
  d.confirm('Kai');
  d.tick(0.1);
  expect(d.cue?.text).toContain('Kai');
  for (let i = 0; i < 4; i++) d.advance();
  expect(d.phase).toBe('CUSTOMIZATION_IDLE');
  d.react('hair', 'Kai');
  d.react('muscle', 'Kai');
  d.react('eyes', 'Kai');
  expect(d.tick(0.2)?.joints.head).toBeDefined();
  expect(d.cue).toBeUndefined();
  for (let i = 0; i < 50; i++) d.tick(0.1);
  expect(d.cue?.gesture).toBe('flex');
  d.cancel();
  expect(d.tick(1)).toBeUndefined();
  expect(useDialogue.getState().full).toBe('');
});
it('supports reduced motion and immediate skip', () => {
  const d = new Director();
  d.start(true);
  expect(d.tick(0.016)).toBeUndefined();
  expect(useDialogue.getState().text).toBe('Hey there!');
  d.skip();
  d.skip();
  expect(d.phase).toBe('CUSTOMIZATION_IDLE');
});

import { readFileSync, writeFileSync } from 'node:fs';
import { AssetLoader } from '@character-studio/asset-loader';
import { AssetRegistry } from '@character-studio/asset-registry';
import { spawnCharacter } from '@character-studio/character-runtime';
import { withAlexPreview } from '../../apps/creator/src/runtime/runtimeBridge';
import {
  newStudioConfig,
  pickerBodies,
  selectedStudioConfig,
} from '../../apps/creator/src/store/newStudioConfig';
import { evaluateDeformedMesh, findPrimaryBodyMesh } from '../../apps/creator/src/anatomy/deformedMesh';
import { animatedSurface } from '../../styleguard/packages/anatomy-validator/presence';

it.each(['male', 'female'] as const)(
  'checks skinned %s body at greeting extrema and after release',
  async (gender) => {
    const registry = withAlexPreview(
      new AssetRegistry(JSON.parse(readFileSync('assets/registry.json', 'utf8'))),
    );
    const loader = new AssetLoader({
      fetchImpl: async (input) => {
        const path = String(input)
          .replace('/assets/alex-preview/upper-r1/', 'review/alex-v2/upper-r1/models/')
          .replace('/assets/alex-preview/', 'review/alex-v2/creator-dev/')
          .replace(/^\//, '');
        return new Response(readFileSync(path));
      },
    });
    const config = selectedStudioConfig(gender, pickerBodies[gender], '2.0.0');
    const character = await spawnCharacter({ registry, loader, config });
    try {
      const body = findPrimaryBodyMesh(character.object3D)!;
      const capture = () => {
        character.object3D.updateMatrixWorld(true);
        const frame = evaluateDeformedMesh(body);
        // Submicron triangle altitudes in Anya's crown lose precision if we
        // subtract rounded world-space Y values after the Float32 readback.
        const positions = new Float64Array(frame.positions.length);
        const v = new Vector3();
        for (let i = 0; i < frame.vertexCount; i++) {
          body
            .getVertexPosition(i, v)
            .applyMatrix4(body.matrixWorld)
            .toArray(positions, i * 3);
        }
        return { ...frame, positions };
      };
      const skin = body as import('three').SkinnedMesh;
      const regions = Array.from({ length: skin.geometry.attributes.position!.count }, (_, i) => {
        const { skinIndex: joints, skinWeight: weights } = skin.geometry.attributes;
        const names = Array.from({ length: 4 }, (_, k) =>
          weights!.getComponent(i, k) > 0.01 ? skin.skeleton.bones[joints!.getComponent(i, k)]!.name : '',
        );
        const side = names.some((n) => n.startsWith('Left')) ? 'Left' : 'Right';
        const has = (part: string) => names.includes(side + part);
        if (has('Shoulder')) return side + 'Shoulder';
        if (has('LowerArm') && has('UpperArm')) return side + 'Elbow';
        if (has('Hand') && has('LowerArm')) return side + 'Wrist';
        if (names.includes('Jaw')) return 'Jaw';
        if (names.includes('Hips')) return 'Hips';
        return names.find(Boolean) ?? 'surface';
      });
      const base = { ...capture(), regions, bodyType: config.body.preset, headAsset: config.body.assetId };
      const geometry = new Set();
      const frames = [0.3, 0.63, 1.27, 1.68, ...Array.from({ length: 26 }, (_, i) => i / 10)].map((t) => {
        character.pose(
          perform(
            { gesture: 'friendlyWave', expression: 'cheerfulSmile', intensity: 0.85 },
            t,
            t,
            'A',
            1,
            1,
            pickerBodies[gender],
            character.rig,
          ),
        );
        character.object3D.traverse(node => {
          if (node.userData.morphoraSlot === 'upperClothing') node.traverse(child => {
            const mesh = child as import('three').SkinnedMesh;
            if (mesh.isSkinnedMesh) {
              if (t === 0.3) geometry.add(mesh.geometry);
              expect(geometry.has(mesh.geometry)).toBe(true);
            }
          });
        });
        return { ...capture(), time: t, animation: 'friendlyWave' };
      });
      character.pose(undefined);
      const findings = animatedSurface(pickerBodies[gender], base, frames, capture());
      const { skinWeight, skinIndex } = skin.geometry.attributes;
      let weightResidual = 0;
      for (let i = 0; i < skinWeight!.count; i++) {
        let sum = 0;
        for (let k = 0; k < 4; k++) {
          const w = skinWeight!.getComponent(i, k);
          if (w < 0 || (w && !skin.skeleton.bones[skinIndex!.getComponent(i, k)])) throw Error('Invalid skin binding');
          sum += w;
        }
        weightResidual = Math.max(weightResidual, Math.abs(1 - sum));
      }
      const bones = skin.skeleton.bones.map((bone, i) => ({
        name: bone.name, parent: bone.parent?.name, scale: bone.scale.toArray(),
        local: bone.position.toArray(), inverseDeterminant: skin.skeleton.boneInverses[i]!.determinant(),
      }));
      if (process.env.PRESENCE_EVIDENCE === '1') {
        const report = { body: pickerBodies[gender], preset: config.body.preset, weightResidual, bones,
          sampleTimes: frames.map((f) => f.time), findings };
        writeFileSync('styleguard/presence/evidence/after/' + gender + '-wave.json', JSON.stringify(report, null, 2) + '\n');
      }
      expect(weightResidual).toBeLessThan(1e-4);
      expect(bones.every(b=>Number.isFinite(b.inverseDeterminant) && Math.abs(b.inverseDeterminant)>1e-9)).toBe(true);
      expect(findings.filter((f) => f.status !== 'pass')).toEqual([]);
      expect(animatedSurface('still', base, [base], base).some((f) => f.status === 'fail')).toBe(true);
    } finally {
      character.dispose();
    }
  },
  // Load a full rig and evaluate all vertices and edges across 30 poses.
  30_000,
);

it('cancels a queued reaction and preserves the activity callback for cleanup', () => {
  const d = new Director();
  const activity = d.activity;
  d.start(false);
  d.skip();
  d.react('muscle', 'Old name');
  d.cancel();
  expect(d.activity).toBe(activity);
  d.start(false);
  d.skip();
  d.tick(2);
  expect(d.cue).toBeUndefined();
  expect(useDialogue.getState().speaker).toBe('Your Character');
});

it('allows instant reveal, then one advance, without continuing to speak', () => {
  const d = new Director();
  d.start(false);
  for (let i = 0; i < 8; i++) d.tick(0.1);
  expect(useDialogue.getState().text).toBe('H');
  d.advance();
  expect(useDialogue.getState().text).toBe('Hey there!');
  d.advance();
  expect(d.cue?.gesture).toBe('nod');
  expect(useDialogue.getState().text).toBe('');
  d.cancel();
});

it('reacts once to inactivity and releases the scene on completion', () => {
  const d = new Director({ ...cheerful, inactivity: 1 });
  d.start(false);
  d.skip();
  d.tick(0.8);
  d.activity();
  d.tick(0.8);
  expect(d.cue).toBeUndefined();
  d.tick(0.4);
  expect(d.cue?.gesture).toBe('stretch');
  d.advance();
  d.advance();
  d.tick(10);
  expect(d.cue).toBeUndefined();
  d.complete();
  expect(d.tick(0.1)).toBeUndefined();
});

it('recognises configuration events without treating renames as wardrobe edits', () => {
  const base = newStudioConfig('male');
  const next = structuredClone(base);
  next.name = 'Rio';
  expect(change(base, next)).toBeUndefined();
  next.appearance.faceDesign = { ...neutralFace(), irisColor: '#6088aa' };
  expect(change(base, next)).toBe('eyes');
  next.slots.hair = { assetId: 'alternate', assetVersion: '1.0.0' };
  expect(change(base, next)).toBe('hair');
  next.slots.upperClothing = null;
  expect(change(base, next)).toBe('outfit');
  next.body.preset = 'male_muscular';
  expect(change(base, next)).toBe('muscle');
});

it('begins raising the hand during the card move before the bubble appears', () => {
  const d = new Director();
  d.start(false);
  const start = d.tick(0.1)!;
  const mid = d.tick(0.25)!;
  expect(d.phase).toBe('STUDIO_TRANSITION');
  expect(useDialogue.getState().text).toBe('');
  expect(mid.joints.rightUpperArm!.side!).toBeGreaterThan(start.joints.rightUpperArm!.side!);
  d.cancel();
});

import { speechTrack } from '@character-studio/rigging';
import { portraitAnatomy } from '@character-studio/character-assembler';
import { facialContact } from '../../styleguard/packages/anatomy-validator/presence';

it('groups speech sounds, seals bilabials and separates cheek lift from inflation', () => {
  const track = speechTrack('Sheep, move!', 0.042);
  expect(track.at(0).sound).toBe('SH');
  expect(track.at(0.06).sound).toBe('I');
  expect(track.at(track.duration).sound).toBe('rest');
  const cue = { gesture: 'nod', expression: 'cheerfulSmile', intensity: 1 } as const;
  const face = perform(cue, 0.5, 0.5, 'MBP').face;
  expect(face.cheekPuff ?? 0).toBe(0);
  expect(face.cheekLift).toBeGreaterThan(0);
  expect(face.mouthOpen).toBe(0);
  expect(face.jawOpen).toBe(0);
  expect(perform(cue, 0.5, 0.5, 'A', 1, 1, pickerBodies.female).face.jawOpen).not.toBe(
    perform(cue, 0.5, 0.5, 'A').face.jawOpen,
  );
});

it('rebinds portrait contacts to design changes and reports unknown heads', () => {
  const a = portraitAnatomy(pickerBodies.female, 'original');
  expect(portraitAnatomy(pickerBodies.female, 'original', undefined, true)).toEqual(a);
  const b = portraitAnatomy(pickerBodies.female, 'original', {
    ...neutralFace(),
    mouthWidth: 1,
    eyeStyle: 'female_ruby_doll_v1',
  });
  if (!a.supported || !b.supported) throw Error('Missing portrait binding');
  const pink = portraitAnatomy(pickerBodies.female, 'original', {
    ...neutralFace(), eyeStyle: 'female_pink_doll_v1', mouthWidth: 1, mouthCurve: 1,
  });
  if (!pink.supported) throw Error('Missing pink portrait');
  expect(pink.eyes[0]!.outer[1]).toBeCloseTo(332, 3);
  expect(b.eyes[0]!.outer[1]).toBeCloseTo(355, 3);
  expect(pink.corners[0]![1]).toBeCloseTo(633.229, 2);
  expect(a.corners).not.toEqual(b.corners);
  expect(a.eyes[0]!.iris).not.toEqual(b.eyes[0]!.iris);
  expect(portraitAnatomy(pickerBodies.female, 'other').supported).toBe(false);
});

it('rejects local strain, inversion, missing evidence and detached features', () => {
  const base = {
    positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
    indices: new Uint32Array([0, 1, 2]),
  };
  for (const x of [0.12, 2, NaN]) {
    const frame = { ...base, positions: base.positions.slice() };
    frame.positions[3] = x;
    expect(animatedSurface('test', base, [frame], base).some((f) => f.status === 'fail')).toBe(true);
  }
  const inverted = {
    ...base,
    positions: new Float32Array([0, 0, 0, -1, 0, 0, 0, 1, 0]),
    transportedNormals: new Float32Array([0, 0, 1]),
  };
  expect(animatedSurface('test', base, [inverted], base).some((f) => f.ruleId === 'presence.inversion')).toBe(
    true,
  );
  expect(
    facialContact('test', [
      { time: 0, closureRequested: true, sealRequested: true, lashSeparation: 0.002 },
    ]).some((f) => f.ruleId === 'presence.face.lashSeparation'),
  ).toBe(true);
});

it('returns to resting wrist and keeps chest release continuous', () => {
  const end = gestures.friendlyWave(2.6);
  expect(end.rightHand?.side ?? 0).toBeCloseTo(0);
  const before = gestures.handToChest(1.599).rightLowerArm!.flex!;
  const after = gestures.handToChest(1.601).rightLowerArm!.flex!;
  expect(Math.abs(after - before)).toBeLessThan(1);
});

it('applies the stricter strain limit in both directions at a regional boundary', () => {
  for (const order of [[0,1,2], [0,2,1]]) {
    const rest = {
      indices: new Uint32Array(order),
      positions: new Float32Array([0,0,0, .01,0,0, 0,.1,0]),
      regions: ['LeftElbow','LeftUpperArm','LeftUpperArm'],
    };
    const frame = { ...rest, positions: rest.positions.slice() };
    frame.positions[3] = .014;
    const findings = animatedSurface('boundary', rest, [frame], rest);
    expect(findings.some(f => f.ruleId === 'presence.strain' && f.status === 'fail')).toBe(true);
  }
});

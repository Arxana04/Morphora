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

import { readFileSync } from 'node:fs';
import { AssetLoader } from '@character-studio/asset-loader';
import { AssetRegistry } from '@character-studio/asset-registry';
import { spawnCharacter } from '@character-studio/character-runtime';
import { withAlexPreview } from '../../apps/creator/src/runtime/runtimeBridge';
import { newStudioConfig, pickerBodies, selectedStudioConfig } from '../../apps/creator/src/store/newStudioConfig';
import { evaluateDeformedMesh, findPrimaryBodyMesh } from '../../apps/creator/src/anatomy/deformedMesh';
import { animatedSurface } from '../../styleguard/packages/anatomy-validator/presence';

it.each(['male', 'female'] as const)('checks skinned %s body at greeting extrema and after release', async (gender) => {
  const registry = withAlexPreview(new AssetRegistry(JSON.parse(readFileSync('assets/registry.json', 'utf8'))));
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
      return evaluateDeformedMesh(body);
    };
    const base = capture();
    const frames = [0.3, 0.63, 1.27, 1.68].map((t) => {
      character.pose(perform({ gesture: 'friendlyWave', expression: 'cheerfulSmile', intensity: 0.85 }, t, t, 'A'));
      return capture();
    });
    character.pose(undefined);
    const findings = animatedSurface(pickerBodies[gender], base, frames, capture());
    expect(findings.filter((f) => f.status !== 'pass')).toEqual([]);
    expect(animatedSurface('still', base, [base], base).some((f) => f.status === 'fail')).toBe(true);
  } finally {
    character.dispose();
  }
});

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

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as T from 'three';
import { AssetLoader } from '@character-studio/asset-loader';
import { AssetRegistry } from '@character-studio/asset-registry';
import { ModularCharacterAssembler } from '@character-studio/character-assembler';
import { createDefaultCharacterConfig, defaultUpperClothing, editFaceDesign, editOutfitDesign, faceDesignSchema } from '@character-studio/shared-types';
import { withAlexPreview } from '../../apps/creator/src/runtime/runtimeBridge';
import { PropManager } from '../../apps/creator/src/runtime/props';
import { spawnCharacter } from '@character-studio/character-runtime';
import { makeTriangleGlb } from './glb-fixture';
import manifest from '../../assets/registry.json';

const registry = withAlexPreview(new AssetRegistry(manifest));
const loader = new AssetLoader({
  fetchImpl: async (input) => new Response(new Uint8Array(readFileSync(String(input)
    .replace('/assets/alex-preview/', 'review/alex-v2/creator-dev/').replace('creator-dev/upper-r1/', 'upper-r1/models/').replace(/^\//, '')))),
});

describe('costume details', () => {
  it('adds and removes closed eyes and earrings, and keeps older faces valid', () => {
    const { design } = editFaceDesign(undefined, { eyesClosed: 'right', earrings: { side: 'both', color: '#C9CED8', count: 2 }, marks: [{ kind: 'eyeScar', side: 'right', color: '#9A4A44' }] });
    expect(faceDesignSchema.parse(JSON.parse(JSON.stringify(design)))).toEqual(design);
    const plain = editFaceDesign(design, { eyesClosed: null, earrings: null, marks: null }).design;
    for (const key of ['eyesClosed', 'earrings', 'marks']) expect(plain).not.toHaveProperty(key);
    expect(() => editFaceDesign(undefined, { eyesClosed: 'upper' })).toThrow('eyesClosed');
    expect(() => editFaceDesign(undefined, { earrings: { side: 'both', color: '#C9CED8', count: 9 } })).toThrow('earrings');
  });

  it('clears optional clothing settings with null', () => {
    const coat = editOutfitDesign(undefined, { top: { kind: 'coat', closure: 'open', opening: 1, underlayer: 'none', flare: 0.5, sashColor: '#C08A35' }, shoes: { kind: 'boots', height: 1 } })!;
    expect(coat.top).toMatchObject({ opening: 1, underlayer: 'none', sashColor: '#C08A35' });
    const plain = editOutfitDesign(coat, { top: { sashColor: null, underlayer: null }, shoes: { height: null } })!;
    expect(plain.top).not.toHaveProperty('sashColor');
    expect(plain.top).not.toHaveProperty('underlayer');
    expect(plain.shoes).not.toHaveProperty('height');
  });

  it('closes the hand around a gripped object, moves it with the offset and opens again', async () => {
    const config = createDefaultCharacterConfig('female', 'female_slim');
    Object.assign(config.body, { assetId: 'body_female_anya_v2', assetVersion: '2.0.0' });
    config.slots.upperClothing = defaultUpperClothing(config.body.assetId);
    const actor = await spawnCharacter({ registry, loader, config }), mount = new T.Group(), props = new PropManager();
    mount.add(actor.object3D);
    props.bind(mount, actor.boneMap);
    const finger = (side: string) => mount.getObjectByName(side + 'Index1')!, open = finger('R').quaternion.clone();
    const plain = await props.add(makeTriangleGlb(), { name: 'Badge', placement: 'hand_r', source: 'agent' });
    expect(plain.grip).toBeNull();
    expect(finger('R').quaternion.angleTo(open)).toBeLessThan(1e-6);

    expect(props.update(plain.id, { grip: 0.1 }).grip).toBe(0.1);
    expect(finger('R').quaternion.angleTo(open)).toBeGreaterThan(1);
    expect(finger('L').quaternion.angleTo(open)).toBeLessThan(1e-6);
    // The fingers bend toward the body, never backward.
    mount.updateMatrixWorld(true);
    const hand = mount.getObjectByName('RightHand')!, tip = hand.worldToLocal(mount.getObjectByName('RIndex2')!.getWorldPosition(new T.Vector3()));
    expect(tip.x).toBeGreaterThan(0.015);

    const held = mount.getObjectByName('Prop_' + plain.id)!, before = held.getWorldPosition(new T.Vector3());
    props.update(plain.id, { offset: [0, 0.1, 0], rotation: [0, 90, 0] });
    expect(held.getWorldPosition(new T.Vector3()).distanceTo(before)).toBeCloseTo(0.1, 3);
    expect(held.rotation.y).toBeCloseTo(Math.PI / 2, 5);
    expect(() => props.update(plain.id, { grip: 2 })).toThrow('grip');
    expect(() => props.update(plain.id, { rotation: [1, 2] })).toThrow('rotation');

    props.update(plain.id, { placement: 'back' });
    expect(finger('R').quaternion.angleTo(open)).toBeLessThan(1e-6);
    props.clear();
  }, 60_000);

  it.each(['male', 'female'] as const)('hangs earrings below the ears of the %s head and carries them with it', async (gender) => {
    const c = createDefaultCharacterConfig(gender, gender === 'male' ? 'male_lean' : 'female_slim');
    c.body.assetId = gender === 'male' ? 'body_male_alex_v2' : 'body_female_anya_v2';
    c.body.assetVersion = '2.0.0';
    c.slots.upperClothing = defaultUpperClothing(c.body.assetId);
    c.appearance.faceDesign = editFaceDesign(undefined, { earrings: { side: 'both', color: '#C9CED8', count: 2 } }).design;
    const assembler = new ModularCharacterAssembler(registry, loader), { object3D: root } = await assembler.loadCharacter(c);
    const head = root.getObjectByName('Head')!, drops = () => { const list: T.Object3D[] = []; root.traverse((o) => { if (o.name.startsWith('DesignedEarring_')) list.push(o); }); return list; };
    root.updateMatrixWorld(true);
    expect(drops()).toHaveLength(4);
    const at = (o: T.Object3D) => o.getWorldPosition(new T.Vector3());
    for (const drop of drops()) {
      const p = at(drop), from = p.clone().sub(at(head));
      expect(Math.abs(p.x)).toBeGreaterThan(0.05);
      expect(Math.abs(p.x)).toBeLessThan(0.13);
      expect(from.y).toBeGreaterThan(0);
      expect(from.y).toBeLessThan(0.15);
    }
    const before = at(drops()[0]!);
    head.rotation.y += 0.5;
    root.updateMatrixWorld(true);
    expect(at(drops()[0]!).distanceTo(before)).toBeGreaterThan(0.02);
    assembler.setFaceDesign(editFaceDesign(c.appearance.faceDesign, { earrings: { side: 'left', color: '#C9CED8' } }).design);
    expect(drops()).toHaveLength(1);
    assembler.setFaceDesign(editFaceDesign(c.appearance.faceDesign, { earrings: null }).design);
    expect(drops()).toHaveLength(0);
    assembler.dispose();
  }, 60_000);
});

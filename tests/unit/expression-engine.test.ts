import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import * as T from 'three';
import { AssetLoader } from '@character-studio/asset-loader';
import { AssetRegistry } from '@character-studio/asset-registry';
import { ModularCharacterAssembler } from '@character-studio/character-assembler';
import {
  expressionIds,
  resolveExpression,
  blendFace,
  resolveFacialActions,
  neutralFace,
  createDefaultCharacterConfig,
  type FaceDesign,
  type FacePose,
  type ExpressionId,
} from '@character-studio/shared-types';
import { articulate } from '@character-studio/rigging';
import { checkExpression, type FacialFrame } from '../../apps/creator/src/aniguard/expressions';
import { withAlexPreview } from '../../apps/creator/src/runtime/runtimeBridge';
import { selectedStudioConfig, pickerBodies } from '../../apps/creator/src/store/newStudioConfig';
import manifest from '../../assets/registry.json';
import cases from '../../styleguard/presence/face-cases.json';
import packs from '../../packages/character-assembler/src/heads.json';

const registry = withAlexPreview(new AssetRegistry(manifest));
const loader = new AssetLoader({
  fetchImpl: async (input) => {
    const path = String(input)
      .replace('/assets/alex-preview/', '/review/alex-v2/creator-dev/')
      .replace('creator-dev/upper-r1/', 'upper-r1/models/')
      .slice(1);
    return new Response(new Uint8Array(readFileSync(path)));
  },
});
const pose = (face: FacePose) => ({ version: 1 as const, joints: {}, face });
const levels = [0, 0.25, 0.5, 0.75, 1];
const major: ExpressionId[] = ['happy', 'angry', 'sad', 'surprised', 'disgusted', 'fearful'];
it('keeps the speaking emotion and resolves opposing actions without mutating the intent', () => {
  const face = blendFace(resolveExpression('happy'), resolveExpression('smirk'), 0.45);
  const original = { ...face };
  articulate(face, 'A', 'body_male_alex_v2');
  expect(face.mouthSmileLeft).toBeGreaterThan(face.mouthSmileRight!);
  expect(face.browRaiseLeft).toBe(original.browRaiseLeft);
  const conflict = { ...face, lipPress: 1, jawOpen: 1, tongue: 1 };
  expect(resolveFacialActions(conflict)).toMatchObject({ jawOpen: 0, tongue: 0, mouthOpen: 0 });
  expect(conflict.jawOpen).toBe(1);
  for (const id of expressionIds) {
    expect(resolveExpression(id, 0)).toEqual({});
    for (const n of levels)
      expect(Object.values(resolveExpression(id, n)).every((v) => Math.abs(v) <= n)).toBe(true);
  }
});

for (const gender of ['male', 'female'] as const) {
  it(
    'samples every preset on the original ' + gender + ' atlas',
    async () => {
      const assembler = new ModularCharacterAssembler(new AssetRegistry(manifest), loader);
      const instance = await assembler.loadCharacter(createDefaultCharacterConfig(gender));
      expect(instance.face.anatomy!.eyes.Left.radii.x).toBeGreaterThan(0);
      for (const id of expressionIds) for (const n of levels) instance.pose(pose(resolveExpression(id, n)));
      instance.dispose();
    },
    60000,
  );
  it(
    'poses and restores ' + gender + ' V2 at every intensity and feature extreme',
    async () => {
      const body = pickerBodies[gender],
        pack = packs[body];
      const assembler = new ModularCharacterAssembler(registry, loader);
      const instance = await assembler.loadCharacter(selectedStudioConfig(gender, body, '2.0.0'));
      const [skin] = [...instance.bodyReference!.sources.keys()] as T.SkinnedMesh[];
      const point = new T.Vector3();
      const mesh = skin!,
        indices = mesh.geometry.index!;
      const region = pack.vertices.filter((i) => mesh.geometry.getAttribute('position').getZ(i) > 0.04);
      const local = new Map(region.map((v, i) => [v, i]));
      const triangles: number[] = [];
      for (let i = 0; i < indices.count; i += 3) {
        const ids = [0, 1, 2].map((k) => local.get(indices.getX(i + k)));
        if (ids.every((v) => v !== undefined)) triangles.push(...(ids as number[]));
      }
      expect(triangles.length).toBeGreaterThan(300);
      const capture = (action: string, actions: FacePose, time: number): FacialFrame => {
        instance.pose(pose(actions));
        instance.object3D.updateMatrixWorld(true);
        return {
          action,
          actions: resolveFacialActions(actions),
          time,
          skin: region.map((i) => mesh.getVertexPosition(i, new T.Vector3())),
          jaw: instance.object3D.getObjectByName('Jaw')!.position.clone(),
        };
      };
      const rest = capture('neutral', {}, 0);
      for (const id of major) {
        let prev = rest;
        for (const n of levels.slice(1)) {
          const frame = capture(id, resolveExpression(id, n), n * 0.25);
          expect(checkExpression(rest, frame, triangles, prev).slice(0, 4)).toEqual([]);
          prev = frame;
        }
        expect(checkExpression(rest, capture('neutral', {}, 0.5), triangles, prev)).toEqual([]);
      }
      for (const [label, patch] of Object.entries(cases)) {
        assembler.setFaceDesign({ ...neutralFace(), ...patch }, { refit: false });
        const a = instance.face.anatomy!;
        expect(a.mouth.corners[0]!.distanceTo(a.mouth.corners[1]!), label).toBeGreaterThan(0.008);
        const position = a.surface.getAttribute('position'),
          baseline = position.array.slice();
        const before = skin!.morphTargetInfluences!.slice();
        for (const id of expressionIds)
          for (const level of levels) {
            instance.pose(pose(resolveExpression(id, level)));
            const weights = skin!.morphTargetInfluences!;
            if (!weights.every((v) => Number.isFinite(v) && Math.abs(v) <= 1))
              throw Error([label, id, level, 'weights'].join(' '));
            for (let i = 0; i < pack.vertices.length; i += 61) {
              if (!Number.isFinite(skin!.getVertexPosition(pack.vertices[i]!, point).lengthSq()))
                throw Error([label, id, level, i].join(' '));
            }
          }
        instance.pose(undefined);
        expect(skin!.morphTargetInfluences).toEqual(before);
        expect(position.array.every((v, i) => v === baseline[i])).toBe(true);
      }
      for (const id of major) {
        instance.pose(pose(resolveExpression(id)));
        const design = neutralFace();
        const edits: Partial<FaceDesign>[] = [
          { chinLength: 0.4 },
          { eyeOpen: -0.5 },
          { eyeSize: 0.7 },
          { browAngle: -0.6 },
          { noseWidth: 0.7 },
          { mouthWidth: -0.5 },
          { lipFullness: 0.75 },
          { jawWidth: -0.7 },
          { chinWidth: 0.5 },
          { cheekWidth: 0.8 },
        ];
        for (const edit of edits) {
          const previous = instance.face.anatomy;
          assembler.setFaceDesign({ ...Object.assign(design, edit) }, { refit: false });
          expect(instance.face.anatomy === previous).toBe(false);
          const held = skin!.morphTargetInfluences!.slice();
          instance.pose(pose(resolveExpression(id)));
          expect(skin!.morphTargetInfluences).toEqual(held);
          expect(instance.config.appearance.faceDesign).toMatchObject(edit);
        }
        const current = instance.face.anatomy!.surface.getAttribute('position').array.slice();
        instance.pose(undefined);
        assembler.setFaceDesign(undefined, { refit: false });
        assembler.setFaceDesign(design, { refit: false });
        expect(
          instance.face.anatomy!.surface.getAttribute('position').array.every((v, i) => v === current[i]),
        ).toBe(true);
      }
      instance.dispose();
      for (const id of major) {
        const config = selectedStudioConfig(gender, body, '2.0.0');
        config.pose = pose(resolveExpression(id));
        const first = await assembler.loadCharacter(config);
        const old = first.face.anatomy!.jaw.chin.clone();
        const next = structuredClone(first.config);
        next.slots.head = { assetId: 'oval', assetVersion: '1.0.0', sculpt: { width: 0.4 } };
        const changed = await assembler.loadCharacter(next);
        const [head] = [...changed.bodyReference!.sources.keys()];
        const weights = head!.morphTargetInfluences!.slice();
        expect(old.distanceTo(changed.face.anatomy!.jaw.chin)).toBeGreaterThan(0);
        changed.pose(config.pose);
        expect(head!.morphTargetInfluences).toEqual(weights);
        changed.pose(undefined);
        changed.dispose();
      }
    },
    120000,
  );
}

it('reports the region and action for invalid contacts, inversion, intersection, motion and drift', () => {
  const p = (x: number, y: number, z = 0) => new T.Vector3(x, y, z);
  const skin = [p(0, 0), p(0.1, 0), p(0, 0.1), p(0.02, 0.02, -0.01), p(0.02, 0.02, 0.01), p(0.08, 0.08)];
  const rest: FacialFrame = {
    action: 'neutral',
    time: 0,
    skin: skin.map((v, i) => (i < 3 ? v : v.clone().addScalar(0.25))),
    jaw: p(0, 0),
    actions: {},
  };
  const broken: FacialFrame = {
    action: 'scream',
    skin: [skin[0]!, p(0, 0.2), skin[1]!, ...skin.slice(3)],
    time: 0.03,
    jaw: p(0.02, 0),
    actions: { eyeCloseLeft: 1, tongue: 1, lipPress: 1, jawOpen: 1 },
    contacts: {
      upperLip: [p(0, 0)],
      lowerLip: [p(0, 0.01)],
      teeth: [p(0, 0, 0.02)],
      tongue: [p(0, 0, 0.025)],
      eyes: [
        {
          center: p(0, 0),
          radii: p(0.01, 0.01, 0.01),
          upper: [p(0, 0)],
          lower: [p(0, 0.01)],
          lashes: [p(0.05, 0)],
          brow: [p(0, 0.03)],
          forehead: [p(0, 0.04)],
        },
      ],
    },
  };
  const issues = checkExpression(rest, broken, [0, 1, 2, 3, 4, 5], rest).join(' ');
  for (const key of [
    'scream',
    'eyelid',
    'lashes',
    'brow',
    'lips',
    'teeth',
    'tongue',
    'jaw',
    'inverted',
    'strain',
    'intersecting',
    'discontinuous',
    'conflicts',
  ])
    expect(issues).toContain(key);
  expect(checkExpression(rest, { ...broken, action: 'neutral' }, []).join(' ')).toContain('neutral drift');
});

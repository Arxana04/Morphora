import fs from 'node:fs';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { expect, it } from 'vitest';
import * as T from 'three';
import { AssetRegistry } from '@character-studio/asset-registry';
import { spawnCharacter } from '@character-studio/character-runtime';
import {
  createDefaultCharacterConfig,
  emptyHead,
  CharacterConfigSchema,
} from '@character-studio/shared-types';
import {
  evaluateHead,
  headField,
  headContract,
  headFrame,
  headSafety,
  headKeys,
} from '@character-studio/character-assembler';
import { exportCharacterGlb, validateExportedGlb } from '@character-studio/character-exporter';
import { prepareReference } from '../../apps/creator/src/animeModels/referenceExport';
import { NativeLoader, registerCast } from '../../apps/creator/src/animeModels/native';
import {
  castNames,
  profiles,
  nativeId,
  outfit,
  version,
} from '../../apps/creator/src/animeModels/nativeProfiles';
import { withAlexPreview } from '../../apps/creator/src/runtime/runtimeBridge';

const registry = registerCast(
  withAlexPreview(new AssetRegistry(JSON.parse(fs.readFileSync('assets/registry.json', 'utf8')))),
);
it.each(['Alex', 'Anya', ...castNames] as const)(
  'head_v1 %s',
  async (name) => {
    const loader = new NativeLoader({
      fetchImpl: async (input) =>
        new Response(
          fs.readFileSync(
            String(input)
              .replace('/assets/alex-preview/upper-r1/', 'review/alex-v2/upper-r1/models/')
              .replace('/assets/alex-preview/', 'review/alex-v2/creator-dev/')
              .replace(/^\//, ''),
          ),
        ),
    });
    const cast = name !== 'Alex' && name !== 'Anya';
    const gender = cast ? profiles[name].gender : name === 'Alex' ? 'male' : 'female';
    const config = createDefaultCharacterConfig(gender);
    config.body.assetId = cast ? nativeId(name) : 'body_' + gender + '_' + name.toLowerCase() + '_v2';
    config.body.assetVersion = cast ? version : '2.0.0';
    config.slots.upperClothing = null;
    config.slots.lowerClothing = null;
    if (cast) Object.assign(config.slots, outfit(name));
    expect(CharacterConfigSchema.parse(config).head).toBeUndefined();
    const inst = await spawnCharacter({ config, registry, loader });
    try {
      const root = inst.object3D;
      let face!: T.Mesh, hair!: T.Mesh;
      root.traverse((m) => {
        if (m instanceof T.Mesh) {
          if (m.material.name === (cast ? name + '_face' : 'mat_body_skin')) face = m;
          if (/hair/i.test(m.material.name)) hair = m;
        }
      });
      const coords = (m: T.Mesh) => m.geometry.getAttribute('position').array;
      const orig = coords(face).slice(),
        hairStart = coords(hair).slice();
      if (process.env.HEAD_DIR) {
        const { evidence } = await import('./headEvidence');
        evidence(process.env.HEAD_DIR, name, root, face, config);
      }
      const head = (config.head = emptyHead());
      head.cut = name === 'Alex' ? 'Anya' : 'Alex';
      const apply = (n: number) => {
        head.strength = n;
        evaluateHead(root, config);
      };
      apply(0);
      expect(coords(face).every((x, i) => x === orig[i])).toBe(true);
      for (const strength of [0.25, 0.5, 0.75, 1]) {
        apply(strength);
        expect(headSafety.get(root)).toBe(1);
      }
      const full = coords(face).slice();
      expect(full.some((x, i) => x !== orig[i])).toBe(true);
      expect(coords(hair).some((x, i) => x !== hairStart[i])).toBe(true);
      apply(0.75);
      const partial = coords(face).slice();
      expect(partial.some((x, i) => x !== full[i])).toBe(true);
      const isolated = face.geometry;
      const t = performance.now();
      for (let i = 0; i < 10; i++) apply(i / 10);
      expect(face.geometry).toBe(isolated);
      console.log('HEAD_MS', name, ((performance.now() - t) / 10).toFixed(2));
      apply(0.75);
      expect(coords(face).every((x, i) => x === partial[i])).toBe(true);
      const frame = headFrame(config.body.assetId);
      const field = headField(config.body.assetId, head);
      const neck = new T.Vector3(0, frame.base - 0.06, 0);
      expect(field(neck.clone()).equals(neck)).toBe(true);
      for (const point of Object.values(headContract.landmarks)) {
        const p = new T.Vector3(...point).multiplyScalar(frame.span);
        p.y += frame.base;
        expect(field(p).toArray().every(Number.isFinite)).toBe(true);
      }
      head.strokes = [{ point: [0.24, 0.16, 0.3], radius: 0.18, delta: [0.7, 0, 0], mirror: true }];
      head.parameters = { jawWidth: 0.4, chinLength: 0.3 };
      const saved = CharacterConfigSchema.parse(JSON.parse(JSON.stringify(config)));
      evaluateHead(root, saved);
      expect(coords(face).some((x, i) => x !== partial[i])).toBe(true);
      console.log('FRACTION', name, headSafety.get(root));
      const edited = coords(face).slice();
      const originalUV = face.geometry.getAttribute('uv')?.array.slice();
      const { buffer } = await exportCharacterGlb(inst);
      const loaded = await new GLTFLoader().parseAsync(buffer, '');
      const imported = loaded.scene.getObjectByName(face.name) as T.SkinnedMesh;
      expect(imported.isSkinnedMesh).toBe(true);
      expect(coords(imported).length).toBe(edited.length);
      expect(coords(imported).every((v, i) => v === edited[i])).toBe(true);
      if (originalUV)
        expect(imported.geometry.getAttribute('uv').array.every((v, i) => v === originalUV[i])).toBe(true);
      expect(imported.skeleton.bones.map((b) => b.name)).toEqual(
        (face as T.SkinnedMesh).skeleton.bones.map((b) => b.name),
      );
      expect(Object.keys(imported.morphTargetDictionary ?? {})).toEqual(
        Object.keys(face.morphTargetDictionary ?? {}),
      );
      expect(
        imported.geometry
          .getAttribute('skinWeight')
          .array.every((v, i) => Math.abs(v - face.geometry.getAttribute('skinWeight').array[i]!) < 0.0001),
      ).toBe(true);
      const size = new DataView(buffer).getUint32(12, true);
      const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, size)));
      expect(json.nodes.some((n: { extras?: { head_v1?: unknown } }) => n.extras?.head_v1)).toBe(true);
      if (process.env.HEAD_DIR) {
        fs.writeFileSync(process.env.HEAD_DIR + '/' + name + '.glb', new Uint8Array(buffer));
        if (cast) {
          const reference = await prepareReference(
            inst,
            async (url) => new Uint8Array(fs.readFileSync(url.slice(1))).buffer,
          );
          fs.mkdirSync(process.env.HEAD_DIR + '/reference', { recursive: true });
          fs.writeFileSync(
            process.env.HEAD_DIR + '/reference/' + name + '.glb',
            new Uint8Array(await reference()),
          );
        }
      }
      for (const value of [-1, 1]) {
        head.parameters = Object.fromEntries(headKeys.map((k) => [k, value]));
        evaluateHead(root, config);
        expect(coords(face).every(Number.isFinite)).toBe(true);
        expect(headSafety.get(root)).toBeGreaterThan(0);
      }

      const check = await validateExportedGlb(buffer);
      expect(check.errors).toEqual([]);
      expect(check.boneCount).toBe(62);
      evaluateHead(root, { ...config, head: undefined });
      expect(coords(face).every((x, i) => x === orig[i])).toBe(true);
      expect(coords(hair).every((x, i) => x === hairStart[i])).toBe(true);
    } finally {
      inst.dispose();
      loader.disposeAll();
    }
  },
  60000,
);

it('rejects malformed or incompatible head edits', () => {
  const base = createDefaultCharacterConfig('male');
  for (const invalid of [
    { version: 'head_v2' },
    { strength: 1.5 },
    { parameters: { jawWidth: Infinity } },
    { strokes: [{ point: [0, 0, 0] }] },
  ]) {
    expect(CharacterConfigSchema.safeParse({ ...base, head: { ...emptyHead(), ...invalid } }).success).toBe(
      false,
    );
  }
});

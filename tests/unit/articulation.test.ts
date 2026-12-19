import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { it, expect } from 'vitest';
import { AnimationMixer, SkinnedMesh, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { AssetRegistry } from '@character-studio/asset-registry';
import { AssetLoader } from '@character-studio/asset-loader';
import { CharacterRuntime } from '@character-studio/character-runtime';
import { bindPoseCorrectives } from '@character-studio/rigging';
import { bindDynamicGarments, garmentProbe } from '@character-studio/cloth-engine';
import { exportCharacterGlb, validateExportedGlb } from '@character-studio/character-exporter';
import {
  BODY_PRESETS,
  createDefaultCharacterConfig,
  migrateMaleBodyV1ToV2,
} from '@character-studio/shared-types';
import { withAlexPreview } from '../../apps/creator/src/runtime/runtimeBridge';
import { registerArticulation, switchArticulation } from '../../apps/creator/src/runtime/articulation';

const dir = 'review/alex-v2/articulation-r1/';
const registry = registerArticulation(
  withAlexPreview(new AssetRegistry(JSON.parse(fs.readFileSync('assets/registry.json', 'utf8')))),
);
const loader = new AssetLoader({
  fetchImpl: async (url) =>
    new Response(
      fs.readFileSync(
        String(url)
          .replace('/assets/alex-preview/articulation-r1/', dir)
          .replace('/assets/alex-preview/upper-r1/', 'review/alex-v2/upper-r1/models/')
          .replace('/assets/alex-preview/', 'review/alex-v2/creator-dev/'),
      ),
    ),
});
const runtime = new CharacterRuntime(registry, loader);
function posed(mesh: SkinnedMesh) {
  const geometry = mesh.geometry.clone(),
    point = new Vector3(),
    attr = geometry.getAttribute('position');
  for (let i = 0; i < attr.count; i++) {
    mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
    if (!Number.isFinite(point.lengthSq())) throw Error('nonfinite position');
    attr.setXYZ(i, point.x, point.y, point.z);
  }
  return geometry;
}
function strain(rest: ReturnType<typeof posed>, live: ReturnType<typeof posed>) {
  const a = new Vector3(),
    b = new Vector3(),
    idx = rest.index!;
  let max = 1,
    min = 1,
    worst: number[] = [];
  for (let i = 0; i < idx.count; i++) {
    const u = idx.getX(i),
      v = idx.getX(i % 3 === 2 ? i - 2 : i + 1);
    const length = (g: typeof rest) =>
      a
        .fromBufferAttribute(g.attributes.position!, u)
        .distanceTo(b.fromBufferAttribute(g.attributes.position!, v));
    const d = length(rest);
    if (d < 0.001) continue;
    const r = length(live) / d;
    if (r > max) worst = [u, v, d];
    min = Math.min(min, r);
    max = Math.max(max, r);
  }
  return { min, max, worst };
}
it('keeps isolated arm raises below the StyleGuard stretch limit on exported neutral surfaces', async () => {
  const records = JSON.parse(fs.readFileSync(dir + 'stress.json', 'utf8'));
  for (const key of Object.keys(records)) {
    const file = dir + (key === 'motion' ? 'Alex-motion' : key) + '.glb';
    expect(createHash('sha256').update(fs.readFileSync(file)).digest('hex')).toBe(records[key].sha256);
    if (key === 'motion') continue;
    const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(fs.readFileSync(file)).buffer, '');
    let mesh!: SkinnedMesh;
    scene.traverse((o) => {
      if (o instanceof SkinnedMesh && o.morphTargetDictionary?.raiseLeft !== undefined) mesh = o;
    });
    const update = bindPoseCorrectives(scene);
    scene.updateMatrixWorld(true);
    const rest = posed(mesh);
    for (const side of ['Left', 'Right']) {
      const joint = scene.getObjectByName(side + 'UpperArm')!;
      joint.rotation.z = side === 'Left' ? 2.25 : -2.25;
      update();
      scene.updateMatrixWorld(true);
      const current = posed(mesh),
        result = strain(rest, current);
      expect(result.max, key).toBeLessThanOrEqual(1.65);
      expect(result.min, key).toBeGreaterThan(0.7);
      expect(result.max).toBeCloseTo(records[key].after[side === 'Left' ? 0 : 1].stretch, 3);
      joint.rotation.z = 0;
      update();
      scene.updateMatrixWorld(true);
      expect(mesh.morphTargetInfluences!.every((x) => x === 0)).toBe(true);
      current.dispose();
    }
    rest.dispose();
  }
}, 60000);
it('samples mounted garments, restores rest and round trips a corrected GLB', async () => {
  const rows = [];
  const { animations } = await new GLTFLoader().parseAsync(
    new Uint8Array(fs.readFileSync(dir + 'Alex-motion.glb')).buffer,
    '',
  );
  expect(animations.map((a) => a.name)).toContain('Pullover');
  const original = migrateMaleBodyV1ToV2(createDefaultCharacterConfig('male')).config;
  expect(switchArticulation(switchArticulation(original))).toEqual(original);
  for (const preset of BODY_PRESETS.filter((p) => p.gender === 'male')) {
    for (const name of ['crew_tee', 'hoodie', 'charcoal', 'gakuran', 'academy_shirt']) {
      const config = switchArticulation(original);
      Object.assign(config.body, {
        preset: preset.id,
        height: preset.defaultHeight,
        proportions: { ...preset.proportions },
        morphs: { ...preset.morphs, neckThickness: 0 },
      });
      config.slots.upperClothing = { assetId: 'alex_' + name + '_v2', assetVersion: '2.1.0' };
      const instance = await runtime.spawn({ config });
      const root = instance.object3D,
        mixer = new AnimationMixer(root);
      const fit = bindPoseCorrectives(root),
        cloth = bindDynamicGarments(root);
      try {
        expect(cloth).toBeDefined();
        let skin!: SkinnedMesh, shirt!: SkinnedMesh;
        root.traverse((o) => {
          if (o instanceof SkinnedMesh) {
            if (o.userData.anatomicalSurface) skin = o;
            if (o.userData.garmentDeformation) shirt = o;
          }
        });
        const rest = posed(shirt),
          bodyRest = posed(skin);
        const originalPositions = shirt.geometry.attributes.position!.array.slice();
        mixer.clipAction(animations.find((a) => a.name === 'Arm_Raise')!).play();
        mixer.setTime(1.875);
        fit();
        root.updateMatrixWorld(true);
        const raw = posed(shirt);
        cloth!.update();
        const a = posed(skin),
          b = posed(shirt);
        rows.push({
          preset: preset.id,
          name,
          body: strain(bodyRest, a),
          raw: strain(rest, raw),
          ...strain(rest, b),
          ...(process.env.ARM_REPORT ? garmentProbe(a)(b) : {}),
        });
        const positions = shirt.geometry.attributes.position!.array.slice();
        fit();
        cloth!.update();
        expect(positions.every((n, i) => shirt.geometry.attributes.position!.array[i] === n)).toBe(true);
        mixer.stopAllAction();
        fit();
        cloth!.update();
        expect(originalPositions.every((n, i) => shirt.geometry.attributes.position!.array[i] === n)).toBe(
          true,
        );
        if (preset.id === 'male_lean' && name === 'crew_tee') {
          const { buffer } = await exportCharacterGlb(instance);
          const reloaded = await validateExportedGlb(buffer);
          expect(reloaded.errors).toEqual([]);
          expect(reloaded.morphTargetNames).toContain('raiseRight');
        }
        a.dispose();
        b.dispose();
        rest.dispose();
        raw.dispose();
        bodyRest.dispose();
      } finally {
        cloth?.dispose();
        instance.dispose();
      }
    }
  }
  expect(rows.length).toBe(25);
  if (process.env.ARM_REPORT) fs.writeFileSync(dir + 'mounted.json', JSON.stringify(rows, null, 2));
  loader.disposeAll();
}, 180000);

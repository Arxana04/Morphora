import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { it, expect } from 'vitest';
import { AssetRegistry } from '@character-studio/asset-registry';
import { AssetLoader } from '@character-studio/asset-loader';
import { validateHumanoidRig } from '@character-studio/rigging';
import { beastBinding, revision } from '../../packages/cloth-engine/src/index';
import { SkinnedMesh } from 'three';
import { beastZoom } from '../../apps/creator/src/nonHuman/beastView';
it('loads the independent hybrid rig and refits a chest clearance probe', async () => {
  const registry = new AssetRegistry(
    JSON.parse(fs.readFileSync('assets/registry.json', 'utf8')),
  );
  const meta = registry.getById('beast_hybrid_v1', '1.0.0')!;
  expect(registry.listAvailableByCategory('body')).toContain(meta);
  for (const gender of ['male', 'female'] as const) {
    expect(registry.listAvailableByCategory('body', gender)).not.toContain(meta);
  }
  const bytes = fs.readFileSync(meta.modelUrl.slice(1));
  expect(createHash('sha256').update(bytes).digest('hex')).toBe(meta.sha256);
  const instance = await new AssetLoader({
    fetchImpl: async () => new Response(bytes),
  }).acquire(meta);
  try {
    const rig = validateHumanoidRig(instance.scene);
    expect(rig.errors).toEqual([]);
    expect(instance.discoveredMorphs.sort()).toEqual(
      [...meta.supportedMorphs].sort(),
    );
    const binding = beastBinding(instance.scene, meta.sha256!);
    const body = binding.read();
    expect(body.diagnostics).toEqual([]);
    expect(body.joints.LeftHock![1]).toBeGreaterThan(body.joints.LeftFoot![1]!);
    const garment = binding.bind({
      id: 'chest-probe',
      assetRevision: '1',
      positions: new Float32Array([0.085, 1.72, 0.285]),
      regions: ['chest'],
      maxDistanceM: 0.05,
    });
    expect(garment.bound).toBe(1);
    const mesh = instance.scene.getObjectByName(
      'BeastHybridSkin',
    ) as SkinnedMesh;
    mesh.morphTargetInfluences![mesh.morphTargetDictionary!.chestDepth!] = 0.5;
    const changed = binding.read();
    expect(revision(changed).shape).not.toBe(revision(body).shape);
    expect(() => garment.preview(changed, revision(body).shape)).toThrow();
    expect(() =>
      garment.preview(changed, revision(changed).shape),
    ).not.toThrow();
  } finally {
    instance.release();
  }
}, 30000);

it.each([
  ['wide', { width: 1280, height: 800 }, 2.2],
  ['narrow', { width: 350, height: 900 }, 2.2],
  ['low, at exactly 2 m', { width: 900, height: 400 }, 2],
  ['low, at the smallest height', { width: 900, height: 400 }, 1.3],
])('shows the whole Beast in a %s viewport', (_case, viewport, height) => {
  const zoom = beastZoom(viewport, height);
  expect(zoom).toBeGreaterThan(0);
  // The mesh is 0.65 times as wide as it is tall.
  expect(viewport.height / zoom).toBeGreaterThan(height);
  expect(viewport.width / zoom).toBeGreaterThan(height * 0.65);
});

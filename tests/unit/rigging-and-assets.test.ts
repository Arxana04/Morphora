import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { AssetLoader } from '@character-studio/asset-loader';
import { AssetRegistry } from '@character-studio/asset-registry';
import { validateHumanoidRig } from '@character-studio/rigging';

const ROOT_DIR = path.resolve(__dirname, '../..');

function createDiskFetch(): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = String(input).replace(/^\//, '');
    const filePath = path.join(ROOT_DIR, url);
    if (!fs.existsSync(filePath)) {
      return new Response(null, { status: 404, statusText: 'Not Found' });
    }
    const buf = fs.readFileSync(filePath);
    return new Response(buf, { status: 200 });
  }) as typeof fetch;
}

describe('AssetLoader & Humanoid Rig Validation', () => {
  it('loads male and female GLB assets and passes humanoid_v1 rig validation', async () => {
    const rawManifest = JSON.parse(
      fs.readFileSync(path.join(ROOT_DIR, 'assets/registry.json'), 'utf8'),
    );
    const registry = new AssetRegistry(rawManifest);
    const loader = new AssetLoader({ fetchImpl: createDiskFetch() });

    for (const gender of ['male', 'female'] as const) {
      const body = registry.listAvailableByCategory('body', gender)[0]!;
      const inst = await loader.acquire(body);

      const rig = validateHumanoidRig(inst.scene, body.boneMapping);
      expect(rig.valid).toBe(true);
      expect(rig.errors).toEqual([]);
      expect(rig.allBones.length).toBeGreaterThanOrEqual(26);
      expect(rig.skinnedMeshes.length).toBeGreaterThanOrEqual(1);
      expect(inst.discoveredMorphs).toEqual(
        expect.arrayContaining([
          'bodyMass',
          'muscularity',
          'shoulderWidth',
          'chestWidth',
          'waistWidth',
          'hipWidth',
        ]),
      );

      inst.release();
    }

    expect(loader.evictUnused()).toBe(2);
    expect(loader.getCacheStats()).toHaveLength(0);
  });

  it('keeps the standalone shirt welded with four open rims and normalized skin weights', async () => {
    const registry = new AssetRegistry(JSON.parse(
      fs.readFileSync(path.join(ROOT_DIR, 'assets/registry.json'), 'utf8'),
    ));
    const loader = new AssetLoader({ fetchImpl: createDiskFetch() });
    const inst = await loader.acquire(registry.getById('alex_crew_tee')!);
    const rig = validateHumanoidRig(inst.scene);
    expect(rig.errors).toEqual([]);
    expect(rig.skinnedMeshes).toHaveLength(1);
    const geometry = rig.skinnedMeshes[0]!.geometry;
    const weights = geometry.getAttribute('skinWeight');
    for (let i = 0; i < weights.count; i++) {
      const w = [weights.getX(i), weights.getY(i), weights.getZ(i), weights.getW(i)];
      expect(Math.min(...w)).toBeGreaterThanOrEqual(0);
      expect(w.reduce((a, b) => a + b)).toBeCloseTo(1, 5);
    }

    // Opposite directed edges cancel at welded seams. Trace the remaining rims.
    const edges = new Map<number, number>();
    const n = weights.count;
    const idx = geometry.index!.array;
    for (let i = 0; i < idx.length; i++) {
      const a = idx[i]!;
      const b = idx[i % 3 === 2 ? i - 2 : i + 1]!;
      if (!edges.delete(b * n + a)) edges.set(a * n + b, b);
    }
    const boundary = new Map([...edges].map(([edge, b]) => [Math.floor(edge / n), b]));
    expect(boundary.size).toBe(edges.size);
    const rims = [];
    while (boundary.size) {
      const start = boundary.keys().next().value!;
      let v = start;
      let count = 0;
      do {
        const next = boundary.get(v)!;
        expect(boundary.delete(v)).toBe(true);
        v = next;
        count++;
      } while (v !== start);
      rims.push(count);
    }
    expect(rims.sort((a, b) => a - b)).toEqual([16, 36, 36, 64]);
    inst.release();
    loader.disposeAll();
  });

  it('tracks reference counts safely and handles aborted requests', async () => {
    const rawManifest = JSON.parse(
      fs.readFileSync(path.join(ROOT_DIR, 'assets/registry.json'), 'utf8'),
    );
    const registry = new AssetRegistry(rawManifest);
    const loader = new AssetLoader({ fetchImpl: createDiskFetch() });
    const maleBody = registry.listAvailableByCategory('body', 'male')[0]!;

    const a = await loader.acquire(maleBody);
    const b = await loader.acquire(maleBody);
    expect(loader.getCacheStats()[0]?.refCount).toBe(2);

    a.release();
    expect(loader.getCacheStats()[0]?.refCount).toBe(1);
    expect(loader.evictUnused()).toBe(0); // Still referenced by b!

    b.release();
    expect(loader.getCacheStats()[0]?.refCount).toBe(0);
    expect(loader.evictUnused()).toBe(1);

    const ac = new AbortController();
    ac.abort();
    await expect(loader.acquire(maleBody, { signal: ac.signal })).rejects.toThrow();
  });
});

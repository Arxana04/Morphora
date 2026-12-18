import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AssetLoader } from '@character-studio/asset-loader';
import { AssetRegistry } from '@character-studio/asset-registry';
import { ModularCharacterAssembler } from '@character-studio/character-assembler';
import { exportCharacterConfigJson } from '@character-studio/character-exporter';
import { resetDefaultRuntimeCache, spawnCharacter } from '@character-studio/character-runtime';
import {
  type AssetMetadata,
  createDefaultCharacterConfig,
  isSafeAssetUrl,
  migrateFemaleBodyV1ToV2,
} from '@character-studio/shared-types';

const ROOT_DIR = path.resolve(__dirname, '../..');
const MANIFEST = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'assets/registry.json'), 'utf8'));

function createDiskFetch(log?: string[]): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = String(input).replace(/^\//, '');
    log?.push(url);
    const filePath = path.join(ROOT_DIR, url);
    if (!fs.existsSync(filePath)) return new Response(null, { status: 404 });
    return new Response(fs.readFileSync(filePath), { status: 200 });
  }) as typeof fetch;
}

function setup() {
  const registry = new AssetRegistry(structuredClone(MANIFEST));
  const loader = new AssetLoader({ fetchImpl: createDiskFetch() });
  const assembler = new ModularCharacterAssembler(registry, loader);
  return { registry, loader, assembler };
}

function totalRefs(loader: AssetLoader): number {
  return loader.getCacheStats().reduce((sum, entry) => sum + entry.refCount, 0);
}

function measuredHeight(assembler: ModularCharacterAssembler): number {
  const box = assembler.getInstance()!.getBoundingBox();
  return box.max.y - box.min.y;
}

describe('shared-types hardening', () => {
  it('rejects encoded, backslash and protocol-relative traversal in asset URLs', () => {
    expect(isSafeAssetUrl('/assets/bodies/male/alex_body.glb')).toBe(true);
    expect(isSafeAssetUrl('assets/registry.json')).toBe(true);
    for (const bad of [
      '/assets/../secrets.json',
      '/assets/%2e%2e/secrets.json',
      '/assets/%2E%2E%2Fsecrets.json',
      '/assets\\..\\secrets.json',
      '/assets//evil.example.com/x.glb',
      '/assets/a\u0000.glb',
      '/assets/%zz.glb',
      'https://evil.example.com/assets/x.glb',
      '',
    ]) {
      expect(isSafeAssetUrl(bad), bad).toBe(false);
    }
  });

  it('generates unique character ids even within the same millisecond', () => {
    const ids = new Set(Array.from({ length: 200 }, () => createDefaultCharacterConfig('male').characterId));
    expect(ids.size).toBe(200);
  });

  it('reports a versioned source id when the female migration is a no-op', () => {
    const male = createDefaultCharacterConfig('male', 'male_lean');
    const result = migrateFemaleBodyV1ToV2(male);
    expect(result.migrated).toBe(false);
    expect(result.sourceBodyVersion).toBe(`${male.body.assetId}@${male.body.assetVersion}`);
  });
});

describe('asset registry hardening', () => {
  it('lets the first id@version win and lists each asset once', () => {
    const manifest = structuredClone(MANIFEST);
    const override = { ...structuredClone(manifest.assets[0]), name: 'Override' };
    manifest.assets = [override, ...manifest.assets];
    const registry = new AssetRegistry(manifest);
    expect(registry.getById(override.id, override.version)?.name).toBe('Override');
    expect(registry.getAllAssets().filter((a) => a.id === override.id && a.version === override.version)).toHaveLength(1);
    expect(registry.listByCategory(override.category).filter((a) => a.id === override.id)).toHaveLength(1);
    expect(registry.getShadowedAssets()).toHaveLength(1);
  });

  it('surfaces a clear error for malformed registry JSON', async () => {
    const fetchImpl = (async () => new Response('{not json', { status: 200 })) as typeof fetch;
    await expect(AssetRegistry.fromUrl('/assets/registry.json', fetchImpl)).rejects.toThrow(/malformed/i);
  });
});

describe('asset loader hardening', () => {
  it('rejects an aborted waiter promptly without breaking the shared in-flight load', async () => {
    const { registry } = setup();
    let releaseFetch!: () => void;
    const gate = new Promise<void>((resolve) => (releaseFetch = resolve));
    const disk = createDiskFetch();
    const loader = new AssetLoader({
      fetchImpl: (async (input: RequestInfo | URL) => {
        await gate;
        return disk(input);
      }) as typeof fetch,
    });
    const body = registry.getById('body_male_alex')!;
    const controller = new AbortController();
    const aborted = loader.acquire(body, { signal: controller.signal });
    const survivor = loader.acquire(body);
    controller.abort();
    await expect(aborted).rejects.toMatchObject({ name: 'AbortError' });
    releaseFetch();
    const inst = await survivor;
    expect(loader.getCacheStats()[0]?.refCount).toBe(1);
    inst.release();
    loader.disposeAll();
  });

  it('does not let a stale release() decrement a reloaded cache entry', async () => {
    const { registry, loader } = setup();
    const body = registry.getById('body_male_alex')!;
    const first = await loader.acquire(body);
    loader.disposeAll(); // force-drops the entry while `first` is still held
    const second = await loader.acquire(body);
    first.release();
    expect(loader.getCacheStats()[0]?.refCount).toBe(1);
    second.release();
    loader.disposeAll();
  });

  it('rejects oversized responses from the Content-Length header before buffering', async () => {
    const { registry } = setup();
    let bodyRead = false;
    const fetchImpl = (async () => {
      const response = new Response(new Uint8Array(16), {
        status: 200,
        headers: { 'content-length': String(200 * 1024 * 1024) },
      });
      const original = response.arrayBuffer.bind(response);
      response.arrayBuffer = async () => {
        bodyRead = true;
        return original();
      };
      return response;
    }) as typeof fetch;
    const loader = new AssetLoader({ fetchImpl });
    await expect(loader.acquire(registry.getById('body_male_alex')!)).rejects.toThrow(/max file size/);
    expect(bodyRead).toBe(false);
  });
});

describe('character assembler robustness', () => {
  afterEach(() => resetDefaultRuntimeCache());

  it('normalizes to the exact requested height after skeletal proportion changes', async () => {
    const { assembler, loader } = setup();
    await assembler.loadCharacter(createDefaultCharacterConfig('male', 'male_lean'));
    assembler.setHeight(1.8);
    expect(measuredHeight(assembler)).toBeCloseTo(1.8, 2);

    const proportions = { ...assembler.getConfiguration().body.proportions, legProportion: 1.15, torsoProportion: 1.1 };
    assembler.setProportions(proportions);
    expect(measuredHeight(assembler)).toBeCloseTo(1.8, 2);

    assembler.setProportions({ ...proportions, legProportion: 0.85, neckProportion: 1.2 });
    expect(measuredHeight(assembler)).toBeCloseTo(1.8, 2);
    expect(Math.abs(assembler.getInstance()!.getBoundingBox().min.y)).toBeLessThan(1e-3);

    assembler.dispose();
    loader.disposeAll();
  });

  it('ignores non-finite slider values so the config stays exportable', async () => {
    const { assembler, loader } = setup();
    await assembler.loadCharacter(createDefaultCharacterConfig('male', 'male_lean'));
    const before = assembler.getConfiguration();
    assembler.setHeight(Number.NaN);
    assembler.setMorph('muscularity', Number.NaN);
    assembler.setProportions({ ...before.body.proportions, armProportion: Number.POSITIVE_INFINITY });
    const after = assembler.getConfiguration();
    expect(after.body.height).toBe(before.body.height);
    expect(after.body.morphs.muscularity).toBe(before.body.morphs.muscularity);
    expect(after.body.proportions.armProportion).toBe(before.body.proportions.armProportion);
    expect(() => exportCharacterConfigJson(after)).not.toThrow();
    assembler.dispose();
    loader.disposeAll();
  });

  it('releases every acquired asset when a slot asset fails to load', async () => {
    const manifest = structuredClone(MANIFEST);
    const trousers = manifest.assets.find((a: AssetMetadata) => a.id === 'alex_trousers');
    trousers.modelUrl = '/assets/clothing/male/does_not_exist.glb';
    const registry = new AssetRegistry(manifest);
    const loader = new AssetLoader({ fetchImpl: createDiskFetch() });
    const assembler = new ModularCharacterAssembler(registry, loader);
    const config = createDefaultCharacterConfig('male', 'male_lean');
    config.slots.lowerClothing = { assetId: 'alex_trousers', assetVersion: '1.0.0' };
    config.slots.upperClothing = { assetId: 'alex_academy_shirt', assetVersion: '1.0.0' };
    await expect(assembler.loadCharacter(config)).rejects.toThrow(/does_not_exist/);
    expect(totalRefs(loader)).toBe(0);
    loader.disposeAll();
  });

  it('releases the body when a superseded load is aborted mid-flight', async () => {
    const { assembler, loader } = setup();
    const first = assembler.loadCharacter(createDefaultCharacterConfig('male', 'male_lean'));
    const second = assembler.loadCharacter(createDefaultCharacterConfig('male', 'male_athletic'));
    await expect(first).rejects.toMatchObject({ name: 'AbortError' });
    await second;
    // Only the live character's body + default shirt are referenced.
    expect(totalRefs(loader)).toBe(2);
    assembler.dispose();
    expect(totalRefs(loader)).toBe(0);
    loader.disposeAll();
  });

  it('refuses to equip an asset into a slot of the wrong category', async () => {
    const { assembler, loader } = setup();
    await assembler.loadCharacter(createDefaultCharacterConfig('male', 'male_lean'));
    await expect(assembler.setAsset('lowerClothing', 'alex_crew_tee')).rejects.toThrow(/category/);
    await expect(assembler.setAsset('hair', 'body_male_alex')).rejects.toThrow(/category/);
    expect(assembler.getConfiguration().slots.lowerClothing).toBeNull();
    assembler.dispose();
    loader.disposeAll();
  });

  it('keeps the instance config handle in sync after an in-place preset switch', async () => {
    const { assembler, loader } = setup();
    const instance = await assembler.loadCharacter(createDefaultCharacterConfig('male', 'male_lean'));
    await assembler.setBody('male_muscular');
    expect(assembler.getInstance()).toBe(instance);
    expect(instance.config.body.preset).toBe('male_muscular');
    assembler.dispose();
    loader.disposeAll();
  });

  it('does not cache a rejected default registry fetch forever', async () => {
    const originalFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      calls++;
      if (calls === 1) return new Response(null, { status: 503 });
      return createDiskFetch()(input);
    }) as typeof fetch;
    try {
      const config = createDefaultCharacterConfig('male', 'male_lean');
      const loader = new AssetLoader({ fetchImpl: createDiskFetch() });
      await expect(spawnCharacter({ config, loader })).rejects.toThrow(/503/);
      const spawned = await spawnCharacter({ config, loader });
      expect(spawned.config.body.assetId).toBe('body_male_alex');
      spawned.dispose();
      loader.disposeAll();
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

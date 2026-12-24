import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { AssetLoader } from '@character-studio/asset-loader';
import { AssetRegistry } from '@character-studio/asset-registry';
import { exportCharacterGlb, validateExportedGlb } from '@character-studio/character-exporter';
import { spawnCharacter } from '@character-studio/character-runtime';
import {
  CANONICAL_HAIR_ATTRIBUTES,
  STUDIO_LIGHTING_PROFILE_V1,
  STUDIO_OUTLINE_DEFAULTS_V1,
  createDefaultCharacterConfig,
} from '@character-studio/shared-types';

const ROOT_DIR = process.cwd();

function createDiskFetch() {
  return async (url: string | URL | Request): Promise<Response> => {
    const raw = typeof url === 'string' ? url : url.toString();
    const rel = raw.replace(/^\//, '');
    const full = path.join(ROOT_DIR, rel);
    if (!fs.existsSync(full)) return new Response('Not found', { status: 404 });
    const bytes = fs.readFileSync(full);
    return new Response(bytes, { status: 200 });
  };
}

describe('Morphora Studio Visual Fidelity Export Standard', () => {
  it('defaults to studio-fidelity metadata with lighting, outlines, ramps, and hair attributes', async () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'assets/registry.json'), 'utf8'));
    const registry = new AssetRegistry(manifest);
    const loader = new AssetLoader({ fetchImpl: createDiskFetch() });
    const config = createDefaultCharacterConfig('male', 'male_lean');
    const spawned = await spawnCharacter({ config, registry, loader });

    // Default export (no exportMode specified)
    const def = await exportCharacterGlb(spawned);
    expect(def.manifest.character.rendering.profile).toBe('morphora-anime-v2');
    const params = def.manifest.character.rendering.parameters;
    expect(params.exportMode).toBe('studio-fidelity');
    expect(JSON.parse(params.lighting!)).toMatchObject({ preset: STUDIO_LIGHTING_PROFILE_V1.preset });
    expect(JSON.parse(params.outlines!)).toMatchObject({ method: STUDIO_OUTLINE_DEFAULTS_V1.method });
    expect(JSON.parse(params.hairAttributes!)).toEqual([...CANONICAL_HAIR_ATTRIBUTES]);
    expect(def.notes.length).toBeGreaterThan(0);

    // Explicit standard-glb mode strips anime studio profile metadata
    const std = await exportCharacterGlb(spawned, { exportMode: 'standard-glb' });
    expect(std.manifest.character.rendering.profile).toBe('glTF-PBR');
    expect(std.manifest.character.rendering.parameters.exportMode).toBe('standard-glb');

    // studioEffect: true bakes portable inverted-hull outline meshes into GLB
    const baked = await exportCharacterGlb(spawned, { studioEffect: true });
    expect(baked.manifest.character.rendering.parameters.studioInkBaked).toBe('true');
    const report = await validateExportedGlb(baked.buffer);
    expect(report.valid).toBe(true);
    expect(report.meshCount).toBeGreaterThan((await validateExportedGlb(def.buffer)).meshCount);

    spawned.dispose();
    loader.disposeAll();
  }, 15000);

  it('skips pre-baked _StudioInk meshes without altering the scene hierarchy', async () => {
    const THREE = await import('three');
    const { illustrateWithoutBakedInk } = await import('@character-studio/material-system');
    const scene = new THREE.Scene();
    const root = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ name: 'mat_body_skin' }),
    );
    body.name = 'Body';
    const bakedInk = new THREE.Mesh(
      new THREE.BoxGeometry(1.01, 1.01, 1.01),
      new THREE.MeshBasicMaterial({ name: 'mat_body_skin_StudioInk', side: THREE.BackSide }),
    );
    bakedInk.name = 'Body_StudioInk';
    bakedInk.userData.morphoraStudioInk = true;
    root.add(body, bakedInk);
    scene.add(root);

    const effect = illustrateWithoutBakedInk(root, scene);
    // Scene hierarchy and child order are preserved intact
    expect(root.children).toEqual([body, bakedInk]);
    expect(bakedInk.parent).toBe(root);
    // Only the base body mesh gets a Studio outline hull (never the baked ink mesh)
    const inkGroup = scene.children.find((c) => c !== root)!;
    expect(inkGroup.children).toHaveLength(1);
    effect.dispose();
    body.geometry.dispose();
    (body.material as import('three').Material).dispose();
    bakedInk.geometry.dispose();
    (bakedInk.material as import('three').Material).dispose();
  });
});

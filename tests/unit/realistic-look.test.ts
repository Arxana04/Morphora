import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import { bakePortrait, detailImage, detailNormal, portraitMaps, skinAlbedo, surfaceKind, type DetailName } from '@character-studio/material-system';
import { bakeRealistic, projectTiles } from '@character-studio/character-exporter';
import { CharacterConfigSchema, createDefaultCharacterConfig } from '@character-studio/shared-types';
import { illustrate } from '../../apps/creator/src/runtime/anime';
import { lightLoop, realize, strandFrame } from '../../apps/creator/src/runtime/realistic';
import { COMMANDS } from '../../apps/creator/src/agent/commands';
import { useCreatorStore } from '../../apps/creator/src/store/useCreatorStore';
import { TOOLS } from '../../packages/morphora-mcp/lib/mcp-server.mjs';

const initial = useCreatorStore.getState();

describe('look setting', () => {
  beforeEach(() => {
    localStorage.clear();
    useCreatorStore.setState(initial, true);
    useCreatorStore.getState().createNewCharacter('male');
    useCreatorStore.setState({ hasEnteredStudio: true, isLoadingCharacter: false });
  });

  it('is optional, so existing saves stay anime', () => {
    const config = createDefaultCharacterConfig('male');
    expect(CharacterConfigSchema.parse(config).appearance).not.toHaveProperty('look');
    config.appearance.look = 'realistic';
    expect(CharacterConfigSchema.parse(config).appearance.look).toBe('realistic');
    expect(CharacterConfigSchema.safeParse({ ...config, appearance: { ...config.appearance, look: 'photo' } }).success).toBe(false);
  });

  it('is one undo step, and choosing anime leaves the save as it was', () => {
    const store = useCreatorStore.getState();
    const before = structuredClone(store.config);
    store.setLook('anime');
    expect(useCreatorStore.getState().undoStack).toHaveLength(0);
    store.setLook('realistic');
    expect(useCreatorStore.getState().config.appearance.look).toBe('realistic');
    expect(useCreatorStore.getState().undoStack).toHaveLength(1);
    useCreatorStore.getState().undo();
    expect(useCreatorStore.getState().config.appearance.look).toBeUndefined();
    useCreatorStore.getState().redo();
    useCreatorStore.getState().setLook('anime');
    expect(useCreatorStore.getState().config.appearance).toEqual(before.appearance);
  });

  it('is available to agents and rejects unknown values', async () => {
    await COMMANDS.update_character!({ look: 'realistic' });
    expect(useCreatorStore.getState().config.appearance.look).toBe('realistic');
    expect(((await COMMANDS.get_state!({})) as { character: { look: string } }).character.look).toBe('realistic');
    await expect((async () => COMMANDS.update_character!({ look: 'photo' }))()).rejects.toThrow(/look/);
    expect(useCreatorStore.getState().config.appearance.look).toBe('realistic');
    const tool = TOOLS.find((t: { name: string }) => t.name === 'morphora_update_character') as unknown as { inputSchema: { properties: { look: { enum: string[] } } } };
    expect(tool.inputSchema.properties.look.enum).toEqual(['anime', 'realistic']);
  });
});

describe('generated detail', () => {
  const names: DetailName[] = ['skin', 'folds', 'strands', 'jersey', 'twill', 'plain', 'fleece', 'leather'];
  it.each(names)('%s wraps without a visible seam', (name) => {
    const { data, width, height } = detailImage(name);
    const step = (a: number, b: number) => [0, 1, 2, 3].reduce((sum, k) => sum + Math.abs(data[a * 4 + k]! - data[b * 4 + k]!), 0);
    const column = (x: number) => Array.from({ length: height }, (_, y) => step(y * width + x, y * width + ((x + 1) % width))).reduce((a, b) => a + b) / height;
    const row = (y: number) => Array.from({ length: width }, (_, x) => step(y * width + x, ((y + 1) % height) * width + x)).reduce((a, b) => a + b) / width;
    const inside = (f: (i: number) => number, n: number) => Math.max(...Array.from({ length: n - 1 }, (_, i) => f(i)));
    expect(column(width - 1)).toBeLessThanOrEqual(inside(column, width) * 1.1);
    expect(row(height - 1)).toBeLessThanOrEqual(inside(row, height) * 1.1);
  });

  it('is deterministic', async () => {
    const digest = async (data: Uint8Array) => Buffer.from(await crypto.subtle.digest('SHA-256', Uint8Array.from(data))).toString('hex').slice(0, 16);
    const all: Record<string, string> = {};
    for (const name of names) all[name] = await digest(detailImage(name).data);
    for (const profile of ['alex', 'anya'] as const) all[profile] = await digest(portraitMaps(profile).relief.data);
    expect(all).toMatchSnapshot();
  });

  it('exports unit normals and keeps the painted eyes', () => {
    const normal = detailNormal('jersey', 0.5).data;
    for (let i = 0; i < normal.length; i += 404) {
      const l = Math.hypot(...[0, 1, 2].map((k) => normal[i + k]! / 127.5 - 1));
      expect(Math.abs(l - 1)).toBeLessThan(0.02);
    }
    const white = { data: new Uint8Array(64 * 64 * 4).fill(255), width: 64, height: 64 };
    const baked = bakePortrait('anya', white, [0.2, 0.1, 0.05], detailImage('skin'));
    const at = (image: { data: Uint8Array }, x: number, y: number) => [...image.data.slice(4 * (y * 1024 + x), 4 * (y * 1024 + x) + 3)];
    expect(Math.min(...at(baked.color, 316, 356))).toBeGreaterThan(220); // the eye ignores skin tone
    expect(at(baked.color, 512, 200)[2]).toBeLessThan(120); // the forehead does not
    expect(at(baked.surface, 316, 356)[0]).toBe(255); // wet
    expect(at(baked.surface, 512, 200)[0]).toBe(0);
    expect(at(baked.surface, 316, 356)[2]).toBe(0); // never metal
  });

  it('keeps skin tones in order and in range', () => {
    const [light, dark] = [skinAlbedo(1, 0.64, 0.47), skinAlbedo(0.15, 0.055, 0.02)];
    for (const c of [...light, ...dark]) expect(c > 0 && c <= 1).toBe(true);
    expect(light[1]).toBeGreaterThan(dark[1]);
  });

  it('chooses surfaces from the names assets really use', () => {
    expect(['mat_hair_design', 'mat_body_skin', 'HoodieFleece', 'mat_outfit_shorts', 'mat_outfit_tshirt'].map(surfaceKind))
      .toEqual(['hair', 'skin', 'fleece', 'twill', 'jersey']);
  });
});

function lock(name = 'mat_hair_design', length = 0.2) {
  const geometry = new THREE.PlaneGeometry(0.03, length, 2, 6);
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i)); // v runs from root to tip
  return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ name }));
}
function character() {
  const root = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.1), new THREE.MeshStandardMaterial({ name: 'mat_body_skin' }));
  body.name = 'AnyaBody';
  const shirt = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.2), new THREE.MeshStandardMaterial({ name: 'mat_outfit_tshirt' }));
  const hair = lock();
  hair.castShadow = true;
  root.add(body, shirt, hair);
  return { root, body, shirt, hair, meshes: [body, shirt, hair] };
}
/** Runs a material's hook on the real standard shader and returns the generated source. */
function compile(material: THREE.Material) {
  const { vertexShader, fragmentShader, uniforms } = THREE.ShaderLib.standard;
  const shader = { vertexShader, fragmentShader, uniforms: { ...uniforms } };
  material.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
  return { ...shader, key: material.customProgramCacheKey() };
}

describe('switching looks', () => {
  it('matches the light loop of the installed three.js', () => {
    expect(lightLoop()).toContain('rlShade(');
    expect(lightLoop()).not.toMatch(/directLight\.color \*= \( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap/);
  });

  it('restores every material, flag and attribute, and disposes what it made', () => {
    const { root, meshes, hair } = character();
    const state = () => meshes.map((m) => ({
      hook: m.material.onBeforeCompile, key: m.material.customProgramCacheKey, coverage: m.material.alphaToCoverage,
      cast: m.castShadow, receive: m.receiveShadow, attributes: Object.keys(m.geometry.attributes),
    }));
    const before = state();
    for (let cycle = 0; cycle < 3; cycle++) {
      const look = realize(root);
      const uniforms = meshes.flatMap((m) => Object.values(compile(m.material).uniforms)) as { value: unknown }[];
      const textures = new Set(uniforms.map((u) => u?.value).filter((v): v is THREE.Texture => v instanceof THREE.DataTexture));
      expect(textures.size).toBeGreaterThan(3);
      expect(hair.geometry.getAttribute('rlStrand')).toBeDefined();
      let released = 0;
      for (const texture of textures) texture.addEventListener('dispose', () => released++);
      let freed = 0;
      const count = () => freed++;
      hair.geometry.addEventListener('dispose', count);
      look.update();
      look.dispose();
      hair.geometry.removeEventListener('dispose', count);
      expect(released).toBe(textures.size);
      expect(freed).toBe(1);
      expect(state()).toEqual(before);
    }
  });

  it('leaves the anime shaders byte for byte the same after a round trip', () => {
    const run = (visit: boolean) => {
      const { root, meshes } = character();
      if (visit) realize(root).dispose();
      const scene = new THREE.Scene();
      scene.add(root);
      const ink = illustrate(root, scene);
      const out = meshes.map((m) => compile(m.material));
      ink.dispose();
      return out.map(({ vertexShader, fragmentShader, key }) => ({ vertexShader, fragmentShader, key }));
    };
    expect(run(true)).toEqual(run(false));
  });

  it('follows hair edits and tells ties from locks', () => {
    const { root, hair } = character();
    const look = realize(root);
    const old = hair.geometry;
    hair.geometry = lock('mat_hair_design', 0.3).geometry;
    look.update();
    expect(old.getAttribute('rlStrand')).toBeUndefined();
    const strand = hair.geometry.getAttribute('rlStrand');
    expect(strand.getY(0)).toBeCloseTo(-1);
    expect(strand.getW(0)).toBeGreaterThan(0);
    look.dispose();
    expect(strandFrame(lock('mat_hair', 0.03).geometry).along.getW(0)).toBe(0);
  });
});

describe('realistic glTF materials', () => {
  it('writes standard physical materials without touching the source', () => {
    const { meshes, body, shirt, hair } = character();
    const sources = meshes.map((m) => m.material);
    const colors = sources.map((m) => m.color.getHex());
    const baked = bakeRealistic(meshes, { alex: false, keepTopology: false });
    for (const mesh of meshes) expect(mesh.material).toBeInstanceOf(THREE.MeshPhysicalMaterial);
    const of = (m: THREE.Mesh) => m.material as unknown as THREE.MeshPhysicalMaterial;
    expect(of(hair).anisotropy).toBeGreaterThan(0);
    expect(of(shirt).sheen).toBe(1);
    expect(of(shirt).normalMap).toBeTruthy();
    expect(of(body).normalMap).toBeTruthy();
    expect(sources.map((m) => m.color.getHex())).toEqual(colors);
    expect(baked.notes.join(' ')).toMatch(/subsurface/i);
    let disposed = 0;
    for (const texture of baked.textures.values()) texture.addEventListener('dispose', () => disposed++);
    baked.dispose();
    expect(disposed).toBe(baked.textures.size);
  });

  it('keeps the vertex order when sculpt edits depend on it', () => {
    const { meshes, body } = character();
    const { geometry } = body;
    const baked = bakeRealistic(meshes, { alex: false, keepTopology: true });
    expect(body.geometry).toBe(geometry);
    expect(baked.notes.join(' ')).toMatch(/sculpt/);
    baked.dispose();
  });

  it('projects tiles without moving, dropping or smearing a triangle', () => {
    const source = new THREE.SphereGeometry(0.5, 24, 16);
    source.morphAttributes.position = [source.getAttribute('position').clone()];
    source.morphAttributes.position[0]!.name = 'wide';
    const { geometry, channel } = projectTiles(source, 0.1);
    expect(channel).toBe(1);
    expect(geometry.index!.count).toBe(source.index!.count);
    expect(geometry.morphAttributes.position![0]!.name).toBe('wide');
    const [p, q, uv] = [source.getAttribute('position'), geometry.getAttribute('position'), geometry.getAttribute('uv1')];
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    for (let i = 0; i < source.index!.count; i++)
      expect(a.fromBufferAttribute(p, source.index!.getX(i)).distanceTo(b.fromBufferAttribute(q, geometry.index!.getX(i)))).toBe(0);
    for (let f = 0; f < geometry.index!.count; f += 3) {
      const [i, j, k] = [0, 1, 2].map((n) => geometry.index!.getX(f + n)) as [number, number, number];
      const edge = (x: number, y: number) => new THREE.Vector3().fromBufferAttribute(q, x).sub(b.fromBufferAttribute(q, y));
      const world = edge(j, i).cross(edge(k, i)).length();
      if (world < 1e-7) continue;
      const flat = Math.abs((uv.getX(j) - uv.getX(i)) * (uv.getY(k) - uv.getY(i)) - (uv.getX(k) - uv.getX(i)) * (uv.getY(j) - uv.getY(i))) * 0.01;
      expect(flat / world).toBeGreaterThan(0.5);
    }
  });

  it('is accepted by the runtime importer allow list', () => {
    const importer = fs.readFileSync(path.resolve(__dirname, '../../packages/character-runtime/src/importer.ts'), 'utf8');
    for (const name of ['clearcoat', 'sheen', 'anisotropy', 'ior', 'specular']) expect(importer).toContain('KHR_materials_' + name);
  });
});

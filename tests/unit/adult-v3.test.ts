import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { illustrate } from '@character-studio/material-system';
import { adultBodies, bodyMorphDefinitions, isAdultTemplate, isRiggedBody } from '@character-studio/shared-types';
import { hasAdultBodies } from '../fixtures/adult-bodies';

const ROOT = path.resolve(__dirname, '../..');

/** Reads a GLB without three.js, so the file itself is what is checked. */
function readGlb(file: string) {
  const bytes = fs.readFileSync(file), size = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.toString('utf8', 20, 20 + size)), bin = bytes.subarray(28 + size);
  const accessor = (index: number) => {
    const a = json.accessors[index], view = json.bufferViews[a.bufferView];
    const width = ({ SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 } as Record<string, number>)[a.type]!;
    const Type = ({ 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array } as unknown as Record<number, Float32ArrayConstructor>)[a.componentType]!;
    const start = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
    return { width, count: a.count as number, values: new Type(new Uint8Array(bin.subarray(start, start + a.count * width * Type.BYTES_PER_ELEMENT)).buffer) };
  };
  return { bytes, json, accessor };
}

describe.each(hasAdultBodies ? (['female', 'male'] as const) : [])('%s adult V3 body', (sex) => {
  const file = path.join(ROOT, `assets/bodies/${sex}/${sex}_adult_v3.glb`), glb = readGlb(file);
  const mesh = (name: string) => glb.json.meshes[glb.json.nodes.find((n: { name: string }) => n.name === name).mesh];
  const skin = glb.json.nodes.find((n: { name: string; mesh?: number }) => n.mesh !== undefined && /^Adult(Female|Male)$/.test(n.name))?.name as string;

  it('is the file its record names, and is registered', () => {
    const record = JSON.parse(fs.readFileSync(file.replace('.glb', '.json'), 'utf8'));
    expect(record.sha256).toBe(crypto.createHash('sha256').update(glb.bytes).digest('hex'));
    const { assets } = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/registry.json'), 'utf8'));
    expect(assets.filter((a: { id: string }) => a.id === record.id)).toHaveLength(1);
    expect(isAdultTemplate(record.id)).toBe(true);
    expect(isRiggedBody(record.id)).toBe(true);
expect(adultBodies[sex]).toBe(record.id);
  });

  it('has every body joint of the shared skeleton', () => {
    const names = (g: ReturnType<typeof readGlb>) => g.json.skins[0].joints.map((j: number) => g.json.nodes[j].name).sort();
    // Anya's other six joints carry her built-in hair. Designed hair brings its own.
    const shared = names(readGlb(path.join(ROOT, 'assets/bodies/female/female_base_v2.glb'))).filter((n: string) => !/^(Hair|Tie\d)$/.test(n));
    expect(names(glb)).toHaveLength(56);
    expect(names(glb)).toEqual(shared);
  });

  it('has closed skin, sound weights and no bad numbers', () => {
    expect(skin).toBeTruthy();
    const edges = new Map<string, number>(), key = new Map<string, number>();
    for (const p of mesh(skin).primitives) {
      const at = glb.accessor(p.attributes.POSITION), index = glb.accessor(p.indices).values, weights = glb.accessor(p.attributes.WEIGHTS_0);
      expect(at.values.every(Number.isFinite)).toBe(true);
      for (let i = 0; i < weights.count; i++) {
        const sum = weights.values[4 * i]! + weights.values[4 * i + 1]! + weights.values[4 * i + 2]! + weights.values[4 * i + 3]!;
        if (Math.abs(sum - 1) > 0.002) throw new Error(`Weights of point ${i} add to ${sum}`);
      }
      const id = (i: number) => { const k = `${Math.round(at.values[3 * i]! * 1e5)},${Math.round(at.values[3 * i + 1]! * 1e5)},${Math.round(at.values[3 * i + 2]! * 1e5)}`; return key.get(k) ?? (key.set(k, key.size), key.size - 1); };
      for (let i = 0; i < index.length; i += 3) for (let k = 0; k < 3; k++) {
        const a = id(index[i + k]!), b = id(index[i + ((k + 1) % 3)]!), e = a < b ? `${a}|${b}` : `${b}|${a}`;
        edges.set(e, (edges.get(e) ?? 0) + 1);
      }
    }
    expect([...edges.values()].filter((n) => n === 1)).toHaveLength(0);
  });

  it('always wears its base layer, and has every shape the sliders use', () => {
    for (const part of ['BaseTop', 'BaseShorts']) expect(mesh(`${skin}_${part}`).primitives.length).toBeGreaterThan(0);
    const names = mesh(skin).extras.targetNames as string[];
    for (const { key } of bodyMorphDefinitions(adultBodies[sex])) expect(names, key).toContain(key);
    for (const face of ['blinkLeft', 'blinkRight', 'smile', 'frown', 'jawOpen', 'browUp', 'browDown', 'visemeO', 'visemeM']) expect(names).toContain(face);
  });
});

describe('the drawn look on a V3 body', () => {
  const skinShader = (bodyName: string) => {
    const root = new THREE.Group(), mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ name: 'mat_body_skin' })), parent = new THREE.Group();
    mesh.name = bodyName; root.add(mesh); parent.add(root);
    const before = mesh.material.onBeforeCompile, effect = illustrate(root, parent);
    const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
    mesh.material.onBeforeCompile(shader as never, {} as never);
    const key = mesh.material.customProgramCacheKey();
    effect.dispose();
    expect(mesh.material.onBeforeCompile).toBe(before);
    return { key, code: shader.fragmentShader };
  };
  it('calms the face, and leaves the reviewed bodies as they are', () => {
    const v3 = skinShader('AdultFemale'), alex = skinShader('AlexBody');
    expect(v3.code).toContain('diffuse*.5+.36');
    expect(alex.code).toContain('diffuse*.74+.18');
    expect(alex.code).not.toContain('diffuse*.5+.36');
    expect(v3.key).not.toBe(alex.key);
  });
});

// The checks above read the files while they are being listed, so they cannot be skipped one by one.
describe.skipIf(hasAdultBodies)('adult V3 bodies before their release', () => {
  it('are not offered by the registry', () => {
    const { assets } = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/registry.json'), 'utf8'));
    expect(assets.filter((a: { id: string }) => isAdultTemplate(a.id))).toEqual([]);
  });
});

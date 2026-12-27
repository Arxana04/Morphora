import fs from 'node:fs';
import path from 'node:path';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { scriptEngine, tissuePresets } from '@character-studio/mo-engine';
import { SoftTissue } from '../../apps/creator/src/runtime/softTissue';
import { hasAdultBodies } from '../fixtures/adult-bodies';

const ROOT = path.resolve(__dirname, '../..');
const natural = tissuePresets.natural.controls;

/** Loads a body without its pictures, which need a browser. */
async function load(sex: string) {
  const bytes = fs.readFileSync(path.join(ROOT, `assets/bodies/${sex}/${sex}_adult_v3.glb`)), size = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.toString('utf8', 20, 20 + size));
  delete json.images; delete json.textures; json.materials = json.materials.map((m: { name: string }) => ({ name: m.name }));
  let text = Buffer.from(JSON.stringify(json)); text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 32)]);
  const bin = bytes.subarray(20 + size), head = Buffer.alloc(20);
  head.write('glTF', 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(20 + text.length + bin.length, 8); head.writeUInt32LE(text.length, 12); head.write('JSON', 16);
  return (await new GLTFLoader().parseAsync(Uint8Array.from(Buffer.concat([head, text, bin])).buffer, '')).scene;
}

describe.skipIf(!hasAdultBodies).each(['female', 'male'])('soft tissue on the %s V3 body', (sex) => {
  let body: T.Group, scene: T.Scene, skin: T.SkinnedMesh, tissue: SoftTissue, rest: Float32Array;
  const positions = () => skin.geometry.getAttribute('position').array as Float32Array;
  /** What a picture would show. */
  const draw = () => {
    const call = (hook: unknown) => (hook as (...args: unknown[]) => void).call(scene, null, scene, null, null);
    call(scene.onBeforeRender); const drawn = Float32Array.from(positions()); call(scene.onAfterRender);
    return drawn;
  };
  const furthest = (a: Float32Array, b: Float32Array) => { let far = 0; for (let i = 0; i < a.length; i++) far = Math.max(far, Math.abs(a[i]! - b[i]!)); return far; };
  const hop = (seconds: number, rate = 60) => { for (let i = 0; i <= seconds * rate; i++) { const t = i / rate; body.position.y = t < 0.5 ? 4.905 * t * (0.5 - t) : 0; body.updateMatrixWorld(true); tissue.update(1 / rate); } };

  beforeAll(async () => {
    body = await load(sex); scene = new T.Scene(); scene.add(body); scene.updateMatrixWorld(true);
    skin = body.getObjectByName(sex === 'female' ? 'AdultFemale' : 'AdultMale') as T.SkinnedMesh;
    rest = Float32Array.from(positions());
    tissue = new SoftTissue(body, scriptEngine, scene);
    tissue.configure({ chest: natural, glutes: natural });
    tissue.update(1 / 60);
  });

  it('finds both regions, the same on each side', () => {
    expect(tissue.shapes.map((s) => s.name)).toEqual(['chest', 'glutes']);
    for (const { name, shapes: [a, b] } of tissue.shapes) {
      expect(a.centre[0], name).toBeCloseTo(-b.centre[0], 2);
      expect(a.centre[1], name).toBeCloseTo(b.centre[1], 2);
      expect(a.depth, name).toBeCloseTo(b.depth, 2);
    }
  });

  it('moves the body while it is drawn, and leaves it at rest afterwards', () => {
    hop(0.6);
    const drawn = draw(), far = furthest(drawn, rest);
    expect(far).toBeGreaterThan(0.001);
    expect(far).toBeLessThan(0.05);
    expect(furthest(positions(), rest)).toBe(0);
  });

  it('keeps moving with a tuning map on, and keeps the map out of the character', () => {
    tissue.configure({ chest: natural, glutes: natural }, 'movement');
    hop(0.6);
    expect(Math.max(...tissue.readings.map((r) => r.millimetres))).toBeGreaterThan(1);
    expect(body.getObjectByName('TissueMap')).toBeUndefined();
    expect(scene.getObjectByName('TissueMap')).toBeTruthy();
    tissue.configure({ chest: natural, glutes: natural });
    tissue.update(1 / 60);
    expect(scene.getObjectByName('TissueMap')).toBeUndefined();
  });

  it('carries the base layer with the skin, and never lets the skin through it', () => {
    const top = body.getObjectByName(skin.name + '_BaseTop') as T.SkinnedMesh, cloth = top.geometry.getAttribute('position'), at = skin.geometry.getAttribute('position');
    const normal = skin.geometry.getAttribute('normal'), pairs: [number, number][] = [];
    for (let i = 0; i < cloth.count; i += 7) {
      let best = Infinity, near = 0;
      for (let v = 0; v < at.count; v++) { const d = (at.getX(v) - cloth.getX(i)) ** 2 + (at.getY(v) - cloth.getY(i)) ** 2 + (at.getZ(v) - cloth.getZ(i)) ** 2; if (d < best) { best = d; near = v; } }
      pairs.push([i, near]);
    }
    /** How far each cloth point stands off the skin, along the skin's own direction. */
    const gaps = () => pairs.map(([i, v]) => (cloth.getX(i) - at.getX(v)) * normal.getX(v) + (cloth.getY(i) - at.getY(v)) * normal.getY(v) + (cloth.getZ(i) - at.getZ(v)) * normal.getZ(v));
    const before = gaps();
    hop(0.6);
    const call = (hook: unknown) => (hook as (...args: unknown[]) => void).call(scene, null, scene, null, null);
    call(scene.onBeforeRender);
    const during = gaps();
    call(scene.onAfterRender);
    expect(Math.min(...before)).toBeGreaterThan(0);
    expect(Math.min(...during)).toBeGreaterThan(0);
    // No point loses more than a third of the 3.2 mm the cloth stands off.
    expect(Math.max(...before.map((gap, i) => gap - during[i]!))).toBeLessThan(0.0032 / 3);
  });

  it('leaves the arms alone', () => {
    tissue.reset(); hop(0.6);
    const drawn = draw(), joint = skin.geometry.getAttribute('skinIndex'), weight = skin.geometry.getAttribute('skinWeight');
    const arms = new Set(skin.skeleton.bones.flatMap((b, i) => (/Arm|Hand|Thumb|Index|Middle|Ring|Little/.test(b.name) ? [i] : [])));
    for (let v = 0; v < joint.count; v++) {
      let own = 0; for (let k = 0; k < 4; k++) if (arms.has(joint.getComponent(v, k))) own += weight.getComponent(v, k);
      if (own > 0.99) for (let a = 0; a < 3; a++) if (drawn[3 * v + a] !== rest[3 * v + a]) throw new Error(`Arm point ${v} moved`);
    }
  });

  it('puts everything back when it stops', () => {
    hop(0.6); draw();
    const before = scene.onBeforeRender;
    tissue.dispose();
    expect(scene.onBeforeRender).not.toBe(before);
    expect(furthest(positions(), rest)).toBe(0);
  });
});

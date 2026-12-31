import fs from 'node:fs';
import path from 'node:path';
import * as T from 'three';
import { describe, expect, it } from 'vitest';
import { irisPixels, ModeledFace, modeledShapeKeys, tintBrow } from '../../packages/character-assembler/src/modeledFace';
import cases from '../../styleguard/presence/face-cases.json';
import { FacialAnimation } from '../../packages/character-assembler/src/blink';
import { adultBodies, expressionIds, resolveExpression, faceControlsOf, neutralFace, supportsFaceDesign, supportsFaceMarks, type FaceDesign } from '@character-studio/shared-types';
import { hasAdultBodies } from '../fixtures/adult-bodies';

/** The head meshes of a body file as three.js meshes, without its textures. */
function body(sex: 'female' | 'male') {
  const bytes = fs.readFileSync(path.resolve(__dirname, `../../assets/bodies/${sex}/${sex}_adult_v3.glb`)), size = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.toString('utf8', 20, 20 + size)), bin = bytes.subarray(28 + size);
  const view = (index: number, offset: number, length: number) => { const v = json.bufferViews[index], start = (v.byteOffset ?? 0) + offset; return new Uint8Array(bin.subarray(start, start + length)).buffer; };
  const read = (index: number) => {
    const a = json.accessors[index], width = ({ SCALAR: 1, VEC2: 2, VEC3: 3 } as Record<string, number>)[a.type]!, Type = a.componentType === 5126 ? Float32Array : a.componentType === 5125 ? Uint32Array : Uint16Array;
    const out = a.bufferView === undefined ? new Type(a.count * width) : new Type(view(a.bufferView, a.byteOffset ?? 0, a.count * width * Type.BYTES_PER_ELEMENT));
    if (a.sparse) {
      const { count, indices, values } = a.sparse, At = indices.componentType === 5125 ? Uint32Array : Uint16Array;
      const at = new At(view(indices.bufferView, indices.byteOffset ?? 0, count * At.BYTES_PER_ELEMENT)), v = new Float32Array(view(values.bufferView, values.byteOffset ?? 0, count * width * 4));
      at.forEach((i, k) => { for (let c = 0; c < width; c++) out[i * width + c] = v[k * width + c]!; });
    }
    return new T.BufferAttribute(out, width);
  };
  const root = new T.Group();
  for (const node of json.nodes) if (node.mesh !== undefined && !/Base/.test(node.name)) {
    const mesh = json.meshes[node.mesh], p = mesh.primitives[0], g = new T.BufferGeometry();
    g.setAttribute('position', read(p.attributes.POSITION)).setAttribute('normal', read(p.attributes.NORMAL)).setAttribute('uv', read(p.attributes.TEXCOORD_0)).setIndex(read(p.indices));
    g.morphTargetsRelative=true;
    if (p.targets) g.morphAttributes.position = p.targets.map((t: { POSITION: number }) => read(t.POSITION));
    const out = new T.Mesh(g, new T.MeshStandardMaterial({ name: json.materials[p.material].name }));
    out.name = node.name;
    out.userData.expressions=!!p.targets;
    out.morphTargetDictionary = Object.fromEntries((mesh.extras?.targetNames ?? []).map((n: string, i: number) => [n, i]));
    root.add(out);
  }
  const face = new ModeledFace(root, adultBodies[sex], (mesh) => (mesh.geometry = mesh.geometry.clone()));
  return { root, face, skin: root.children[0] as T.Mesh };
}
const design = (patch: Partial<FaceDesign>): FaceDesign => ({ ...neutralFace(), ...patch });
const points = (mesh: T.Mesh) => Float32Array.from(mesh.geometry.getAttribute('position').array);

describe.skipIf(!hasAdultBodies).each(['female', 'male'] as const)('the modeled %s face', (sex) => {
  it('never folds the skin, whatever the setting', () => {
    const { face, skin } = body(sex), index = skin.geometry.index!, rest = points(skin);
    const normal = (p: ArrayLike<number>, t: number) => new T.Triangle(...([0, 1, 2].map((k) => new T.Vector3().fromArray(p as number[], index.getX(t + k) * 3)) as [T.Vector3, T.Vector3, T.Vector3])).getNormal(new T.Vector3());
    const mixed = (sign: number) => Object.fromEntries(modeledShapeKeys.map((k, i) => [k, i % 2 ? sign : -sign]));
    for (const patch of [...modeledShapeKeys.flatMap((k) => [{ [k]: 1 }, { [k]: -1 }]), mixed(0.6), mixed(-0.6)]) {
      face.shape(design(patch));
      const now = points(skin);
      let turned = 0, moved = 0;
      for (let t = 0; t < index.count; t += 3) {
        if ([0, 1, 2].every((k) => now[index.getX(t + k) * 3 + 1] === rest[index.getX(t + k) * 3 + 1] && now[index.getX(t + k) * 3] === rest[index.getX(t + k) * 3])) continue;
        moved++;
        if (normal(now, t).dot(normal(rest, t)) < 0) turned++;
      }
      expect(moved, JSON.stringify(patch)).toBeGreaterThan(20);
      expect(turned, JSON.stringify(patch)).toBe(0);
    }
  });

  it('leaves the body alone, keeps both sides alike and goes back to the exact face', () => {
    const { face, root, skin } = body(sex), before = root.children.map((m) => points(m as T.Mesh));
    face.shape(design(Object.fromEntries(modeledShapeKeys.map((k) => [k, 0.5]))));
    const now = points(skin), base = before[0]!;
    let across = 0;
    for (let i = 0; i < now.length; i += 3) {
      if (base[i + 1]! < 1.28) expect(now[i + 1]).toBe(base[i + 1]);
      across += now[i]! - base[i]!;
    }
    expect(Math.abs(across / (now.length / 3))).toBeLessThan(1e-5);
    face.shape(undefined);
    face.express();
    root.children.forEach((m, k) => expect(points(m as T.Mesh)).toEqual(before[k]));
  });

  it('retargets all configured emotions and restores the private neutral',()=>{
    const {face,root,skin}=body(sex);
    const animation=new FacialAnimation(root,adultBodies[sex]);
    for(const patch of Object.values(cases)){
      face.shape(design(patch));
      face.express();
      expect(face.anatomy?.oral.kind).toBe('modeled');
      const before=points(skin);
      for(const id of expressionIds)for(const n of [0,.25,.5,.75,1]){
        animation.pose(resolveExpression(id,n));
        expect(skin.morphTargetInfluences!.every(w=>Number.isFinite(w)&&Math.abs(w)<=1)).toBe(true);
      }
      animation.pose({});
      expect(skin.morphTargetInfluences!.every(w=>w===0)).toBe(true);
      expect(points(skin).every((v,i)=>v===before[i])).toBe(true);
    }
    animation.dispose();
    face.dispose();
  },120000);

  it('still closes an eye that was made larger', () => {
    const { face, skin } = body(sex), shape = skin.morphTargetDictionary!.blinkLeft!, delta = () => skin.geometry.morphAttributes.position![shape]!;
    const rest = points(skin), small = Float32Array.from(delta().array);
    const shut = (p: Float32Array, d: ArrayLike<number>) => p.map((c, i) => c + d[i]!);
    // Points of the two lids that meet when the eye shuts.
    const closed = shut(rest, small), upper: number[] = [], pairs: [number, number][] = [];
    for (let i = 0; i < small.length; i += 3) if (small[i + 1]! < -0.005) upper.push(i);
    for (const i of upper) for (let j = 0; j < rest.length; j += 3) if (Math.abs(small[j + 1]!) < 0.002 && Math.hypot(closed[i]! - closed[j]!, closed[i + 1]! - closed[j + 1]!, closed[i + 2]! - closed[j + 2]!) < 0.0015) pairs.push([i, j]);
    expect(pairs.length).toBeGreaterThan(3);
    face.shape(design({ eyeSize: 1, eyeOpen: 1 }));
    face.express();
    const now = points(skin), after = shut(now, delta().array);
    for (const [i, j] of pairs) {
      expect(now[i + 1]! - now[j + 1]!).toBeGreaterThan(rest[i + 1]! - rest[j + 1]!);
      expect(Math.hypot(after[i]! - after[j]!, after[i + 1]! - after[j + 1]!)).toBeLessThan(0.0026);
    }
  });
});

describe('colors of a modeled face', () => {
  it('paints the iris in the chosen color and keeps the white', () => {
    const px = irisPixels('#6A5F4E', 128), at = (x: number, y: number) => [...px.slice((y * 128 + x) * 4, (y * 128 + x) * 4 + 3)];
    const [r, g, b] = at(64, 92) as [number, number, number];
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
    expect(Math.min(...at(4, 64))).toBeGreaterThan(200);
  });

  it('recolors brow pixels only, by how much brow they hold', () => {
    const data = Uint8ClampedArray.from([255, 209, 182, 255, 84, 58, 52, 255, 170, 134, 117, 255]);
    tintBrow(data, [0, 1, 2], '#C08040', new T.Color(1, 1, 1));
    expect([...data.slice(0, 3)]).toEqual([255, 209, 182]);
    [0xc0, 0x80, 0x40].forEach((c, k) => expect(Math.abs(data[4 + k]! - c)).toBeLessThanOrEqual(1));
    expect(data[8]).toBeGreaterThan(data[4]!);
  });

  it('offers the sliders a modeled face has', () => {
    const id = adultBodies.female;
    expect(supportsFaceDesign(id)).toBe(true);
    expect(supportsFaceMarks(id)).toBe(false);
    expect(faceControlsOf(id)).not.toContain('neckWidth');
    expect(faceControlsOf('body_female_anya_v2')).toContain('neckWidth');
  });
});

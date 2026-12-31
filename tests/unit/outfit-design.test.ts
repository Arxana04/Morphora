import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { AssetLoader } from '@character-studio/asset-loader';
import { AssetRegistry } from '@character-studio/asset-registry';
import { ModularCharacterAssembler, outfitSignature } from '@character-studio/character-assembler';
import { exportCharacterGlb } from '@character-studio/character-exporter';
import { readSomaMotion, retargetSoma } from '@character-studio/motion-retarget';
import { Surface } from '@character-studio/outfit-design';
import {
  bottomKinds, CharacterConfigSchema, createDefaultCharacterConfig, defaultUpperClothing, editOutfitDesign, outfitDesignSchema, outfitPresets,
  shoeKinds, topClosures, topCollars, topKinds, type OutfitDesign,
} from '@character-studio/shared-types';
import { anyaPreviewClips, parseMotionClips } from '../../apps/creator/src/runtime/alexMotion';
import { withAlexPreview } from '../../apps/creator/src/runtime/runtimeBridge';
import manifest from '../../assets/registry.json';
import { hasAdultBodies } from '../fixtures/adult-bodies';

const registry = withAlexPreview(new AssetRegistry(manifest));
const loader = new AssetLoader({
  fetchImpl: async (input) => new Response(new Uint8Array(readFileSync(String(input)
    .replace('/assets/alex-preview/', 'review/alex-v2/creator-dev/').replace('creator-dev/upper-r1/', 'upper-r1/models/').replace(/^\//, '')))),
});
const suit: OutfitDesign = {
  version: 1,
  top: { kind: 'jacket', color: '#1C2030', accentColor: '#4A4F78', collar: 'high', collarHeight: 0.6, sleeve: 1, length: 0.5, fit: 0.3, closure: 'hidden' },
  bottom: { kind: 'trousers', color: '#1C2030', length: 1, fit: 0.2, flare: 0 },
  shoes: { kind: 'dress', color: '#121114', soleColor: '#0A0A0C' },
};
const uniform: OutfitDesign = {
  version: 1,
  top: { ...suit.top!, collar: 'cowl', closure: 'side', collarColor: '#C03030', cuffColor: '#C03030', buttonColor: '#C09030' },
  bottom: { kind: 'trousers', color: '#1C2030', length: 0.45, fit: 0.7, flare: 0.25, sockColor: '#101010' },
  shoes: { kind: 'boots', color: '#C03030', soleColor: '#202020' },
};
type Gender = 'male' | 'female';
function config(gender: Gender, outfitDesign?: OutfitDesign) {
  const c = createDefaultCharacterConfig(gender, gender === 'male' ? 'male_lean' : 'female_slim');
  c.body.assetId = gender === 'male' ? 'body_male_alex_v2' : 'body_female_anya_v2';
  c.body.assetVersion = '2.0.0';
  c.slots.upperClothing = defaultUpperClothing(c.body.assetId);
  if (outfitDesign) c.appearance.outfitDesign = outfitDesign;
  return c;
}
async function load(gender: Gender, design: OutfitDesign, change?: (c: ReturnType<typeof config>) => void) {
  const assembler = new ModularCharacterAssembler(registry, loader), c = config(gender, design);
  change?.(c);
  const instance = await assembler.loadCharacter(c);
  const root = instance.object3D, find = (name: string) => root.getObjectByName(name) as T.SkinnedMesh;
  return { assembler, instance, root, find, body: find(gender === 'male' ? 'AlexBody' : 'AnyaBody') };
}

/** Closed cloth, finite numbers, weights that sum to 1 and faces that agree with their normals. */
function inspect(mesh: T.SkinnedMesh, closed: boolean) {
  const g = mesh.geometry, p = g.getAttribute('position'), n = g.getAttribute('normal'), w = g.getAttribute('skinWeight'), index = g.index!;
  for (const name of ['position', 'normal', 'uv', 'color', 'skinWeight']) expect(Array.from(g.getAttribute(name).array).every(Number.isFinite), name).toBe(true);
  let worst = 0;
  for (let i = 0; i < w.count; i++) worst = Math.max(worst, Math.abs(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i) - 1));
  expect(worst).toBeLessThan(1e-5);
  const bones = mesh.skeleton.bones.length;
  expect(Array.from(g.getAttribute('skinIndex').array).every((j) => j < bones)).toBe(true);
  const [a, b, c, u, v] = Array.from({ length: 5 }, () => new T.Vector3()) as [T.Vector3, T.Vector3, T.Vector3, T.Vector3, T.Vector3];
  const key = (i: number) => `${Math.round(p.getX(i) * 2e6)},${Math.round(p.getY(i) * 2e6)},${Math.round(p.getZ(i) * 2e6)}`;
  const edges = new Map<string, number>();
  let flipped = 0, area = 0;
  for (let i = 0; i < index.count; i += 3) {
    const t = [index.getX(i), index.getX(i + 1), index.getX(i + 2)] as const;
    a.fromBufferAttribute(p, t[0]); b.fromBufferAttribute(p, t[1]); c.fromBufferAttribute(p, t[2]);
    u.subVectors(b, a).cross(v.subVectors(c, a));
    const size = u.length();
    area += size;
    v.fromBufferAttribute(n, t[0]);
    v.add(b.fromBufferAttribute(n, t[1])).add(c.fromBufferAttribute(n, t[2]));
    if (u.dot(v) < 0) flipped += size;
    const k = t.map(key);
    if (closed && new Set(k).size === 3) for (let e = 0; e < 3; e++) {
      const x = k[e]!, y = k[(e + 1) % 3]!;
      if (edges.get(y + '|' + x)) edges.set(y + '|' + x, edges.get(y + '|' + x)! - 1);
      else edges.set(x + '|' + y, (edges.get(x + '|' + y) ?? 0) + 1);
    }
  }
  expect(flipped / area, mesh.name + ' flipped').toBeLessThan(0.01);
  // Metres of edge without a partner. Slivers below a tenth of a millimetre collapse in the comparison.
  let open = 0;
  for (const [edge, count] of edges) if (count) {
    const [x, y] = edge.split('|').map((k) => new T.Vector3(...k.split(',').map((q) => Number(q) / 2e6))) as [T.Vector3, T.Vector3];
    if (x.distanceTo(y) > 1e-4) open += x.distanceTo(y);
  }
  return { open, triangles: index.count / 3 };
}

function posed(meshes: T.SkinnedMesh[]) {
  const position: number[] = [], index: number[] = [], p = new T.Vector3();
  for (const mesh of meshes) {
    const start = position.length / 3;
    for (let i = 0; i < mesh.geometry.getAttribute('position').count; i++) position.push(...mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld).toArray());
    for (const i of mesh.geometry.index!.array) index.push(start + i);
  }
  return { position, index };
}

const tilts = [[0, 0, 0], [0.15, 0, 0], [-0.15, 0, 0], [0, 0.15, 0], [0, -0.15, 0], [0, 0, 0.15], [0, 0, -0.15]].map(([x, y, z]) => new T.Vector3(x, y, z));
/** Square metres of skin that should be dressed but has no cloth in front of it. */
function exposed(body: T.SkinnedMesh, meshes: T.SkinnedMesh[], dressed: (rest: T.Vector3, bone: string) => boolean) {
  const cloth = posed(meshes), skin = posed([body]), shell = new Surface(cloth.position, cloth.index);
  const g = body.geometry, rest = g.getAttribute('position'), joint = g.getAttribute('skinIndex'), weight = g.getAttribute('skinWeight');
  const main = (i: number) => {
    let best = 0;
    for (let k = 1; k < 4; k++) if (weight.getComponent(i, k) > weight.getComponent(i, best)) best = k;
    return body.skeleton.bones[joint.getComponent(i, best)]!.name;
  };
  const at = (i: number) => new T.Vector3().fromArray(skin.position, i * 3), r = new T.Vector3();
  let bare = 0;
  const where: number[][] = [];
  for (let i = 0; i < skin.index.length; i += 3) {
    const t = [skin.index[i]!, skin.index[i + 1]!, skin.index[i + 2]!];
    if (!t.every((k) => dressed(r.fromBufferAttribute(rest, k), main(k)))) continue;
    const [a, b, c] = t.map(at) as [T.Vector3, T.Vector3, T.Vector3];
    const n = b.clone().sub(a).cross(c.clone().sub(a)), size = n.length() / 2;
    n.normalize();
    const from = a.add(b).add(c).divideScalar(3).addScaledVector(n, 2e-4);
    // Between the legs and under the arms the way out runs down the inside of a leg or sleeve, so look around.
    if (!shell.exit(from, n, 0.2) && tilts.filter((tilt) => !shell.exit(from, n.clone().add(tilt).normalize(), 1)).length > tilts.length / 2) { bare += size; where.push(r.fromBufferAttribute(rest, t[0]!).toArray().map((x) => +x.toFixed(3))); }
  }
  shell.dispose();
  return { bare, where };
}

describe('outfit settings', () => {
  it('accepts every preset and rejects values outside the contract', () => {
    for (const top of Object.values(outfitPresets.top)) for (const bottom of Object.values(outfitPresets.bottom)) for (const shoes of Object.values(outfitPresets.shoes))
      expect(CharacterConfigSchema.safeParse(config('male', { version: 1, top, bottom, shoes })).success).toBe(true);
    expect(outfitDesignSchema.safeParse(uniform).success).toBe(true);
    for (const top of [{ fit: 1.01 }, { sleeve: -0.1 }, { length: Number.NaN }, { color: 'red' }, { collar: 'lace' }, { glitter: 1 }])
      expect(outfitDesignSchema.safeParse({ ...suit, top: { ...suit.top, ...top } }).success).toBe(false);
    expect(outfitDesignSchema.safeParse({ ...suit, hat: {} }).success).toBe(false);
  });
  it('edits by piece, keeps colors across kinds and removes with null', () => {
    const coat = editOutfitDesign(uniform, { top: { kind: 'coat' } })!;
    expect(coat.top).toMatchObject({ kind: 'coat', color: '#1C2030', collarColor: '#C03030', length: outfitPresets.top.coat.length });
    expect(coat.bottom).toEqual(uniform.bottom);
    expect(editOutfitDesign(uniform, { top: { cuffColor: null } })!.top).not.toHaveProperty('cuffColor');
    expect(editOutfitDesign(uniform, { top: null })).not.toHaveProperty('top');
    expect(editOutfitDesign(uniform, { top: null, bottom: null, shoes: null })).toBeNull();
    expect(() => editOutfitDesign(uniform, { top: { fit: 2 } })).toThrow('top.fit');
    expect(() => editOutfitDesign(uniform, { hat: {} })).toThrow('hat');
    expect(() => editOutfitDesign(undefined, { top: { kind: 'toga' } })).toThrow('toga');
  });
  it('loads saves made before designed outfits and round-trips new ones', () => {
    expect(CharacterConfigSchema.parse(config('female')).appearance.outfitDesign).toBeUndefined();
    const saved = CharacterConfigSchema.parse(JSON.parse(JSON.stringify(config('female', uniform))));
    expect(saved.appearance.outfitDesign).toEqual(uniform);
  });
});

describe.each(['male', 'female'] as const)('generated clothing on the %s body', (gender) => {
  let motions: T.AnimationClip[];
  beforeAll(async () => {
    const source = await parseMotionClips(Uint8Array.from(readFileSync('review/alex-v2/creator-dev/Alex-motion.glb')).buffer);
    motions = (gender === 'male' ? source : anyaPreviewClips(source)).filter((c) => /^(Run_Forward|Jump)$/.test(c.name));
  });

  it.each([['suit', suit], ['uniform', uniform]] as const)('closes the %s and leaves no skin through it at rest, in runs, jumps and a Kimodo wave', async (_name, design) => {
    const { assembler, root, find, body } = await load(gender, design);
    const pieces = ['DesignedTop', 'DesignedBottom', 'DesignedShoes'].map(find);
    for (const mesh of pieces) {
      // Boots are open where the leg goes in and under overlapping leather.
      const { open, triangles } = inspect(mesh, !(mesh.name === 'DesignedShoes' && design.shoes?.kind === 'boots'));
      expect(open, mesh.name + ' open edges').toBeLessThan(0.001);
      expect(triangles).toBeLessThan(90_000);
    }
    const joint = (name: string) => new T.Vector3().setFromMatrixPosition(body.skeleton.boneInverses[body.skeleton.bones.findIndex((b) => b.name === name)]!.clone().invert());
    const wrist = joint('LeftHand'), elbow = joint('LeftLowerArm'), shoulder = joint('LeftUpperArm'), knee = joint('LeftLowerLeg'), foot = joint('LeftFoot');
    const forearm = wrist.clone().sub(elbow);
    const dressed = (p: T.Vector3, bone: string) => {
      if (/UpperArm/.test(bone)) return true;
      if (/LowerArm/.test(bone)) return p.clone().setX(Math.abs(p.x)).sub(elbow).dot(forearm) / forearm.lengthSq() < 0.8;
      if (/^(Hips|Spine|Chest|UpperChest)$/.test(bone)) return p.y < shoulder.y;
      if (/UpperLeg/.test(bone)) return true;
      return /LowerLeg/.test(bone) && p.y > (design === suit ? foot.y + 0.03 : knee.y - 0.1);
    };
    const mixer = new T.AnimationMixer(root), wave = retargetSoma(root, await readSomaMotion(Uint8Array.from(readFileSync('tests/fixtures/kimodo-wave.npz')).buffer), { name: 'Wave' });
    const check = (label: string) => {
      root.updateMatrixWorld(true);
      const { bare, where } = exposed(body, pieces, dressed);
      expect(bare * 1e4, `${label}: bare cm2 near ${JSON.stringify(where.slice(0, 6))}`).toBeLessThan(1);
    };
    check('rest');
    for (const clip of [...motions, wave]) {
      const action = mixer.clipAction(clip).play();
      for (const f of [0.2, 0.45, 0.7]) { mixer.setTime(clip.duration * f); check(`${clip.name} ${f}`); }
      action.stop();
    }
    assembler.dispose();
  }, 180_000);

  it('edits in place, follows sliders, keeps the wardrobe slots, exports and cleans up', async () => {
    const { assembler, instance, root, find } = await load(gender, suit, (c) => { c.body.morphs = { ...c.body.morphs, muscularity: 0.7, heaviness: 0.6 }; });
    const slots = config(gender).slots, top = find('DesignedTop'), shoes = find('DesignedShoes');
    expect(assembler.getInstance()!.config.slots).toEqual(slots);
    const before = top.geometry, kept = shoes.geometry;
    let disposed = 0;
    before.addEventListener('dispose', () => disposed++);
    assembler.setOutfitDesign({ ...suit, top: { ...suit.top!, length: 0.8, color: '#603040' } });
    expect(find('DesignedTop')).toBe(top);
    expect(top.geometry).not.toBe(before);
    expect(shoes.geometry).toBe(kept);
    expect(disposed).toBe(1);
    // The body's shape sliders reach the cloth, also after an edit.
    const body = find(gender === 'male' ? 'AlexBody' : 'AnyaBody');
    for (const [name, i] of Object.entries(top.morphTargetDictionary ?? {}))
      expect(top.morphTargetInfluences![i], name).toBeCloseTo(body.morphTargetInfluences![body.morphTargetDictionary![name]!]!, 6);
    expect(() => assembler.setOutfitDesign({ version: 1, top: suit.top })).toThrow('loadCharacter');
    expect(outfitSignature({ version: 1, top: suit.top })).not.toBe(outfitSignature(suit));

    const { buffer } = await exportCharacterGlb(instance, { mode: 'review' });
    const again = await new GLTFLoader().parseAsync(buffer, '');
    for (const name of ['DesignedTop', 'DesignedBottom', 'DesignedShoes']) {
      const out = again.scene.getObjectByName(name) as T.SkinnedMesh;
      expect(out?.isSkinnedMesh, name).toBe(true);
      expect(out.geometry.index!.count).toBe((find(name).geometry.index!.count));
    }
    // Nothing from the replaced slots is worn or exported.
    const names: string[] = [];
    again.scene.traverse((o) => { if (o instanceof T.Mesh) names.push(o.name); });
    root.traverseVisible((o) => { if (o instanceof T.Mesh) names.push(o.name); });
    expect(names.filter((n) => /shirt|jacket|hoodie|trouser|shorts|vest/i.test(n))).toEqual([]);

    let gone = 0;
    for (const name of ['DesignedTop', 'DesignedBottom', 'DesignedShoes']) find(name).geometry.addEventListener('dispose', () => gone++);
    const plain = await assembler.loadCharacter(config(gender));
    expect(gone).toBe(3);
    expect(plain.object3D.getObjectByName('DesignedOutfit')).toBeUndefined();
    assembler.dispose();
  }, 180_000);

  it('paints a hem band low on a skirt and nowhere else', async () => {
    const band = new T.Color('#20C040');
    const heights = async (bottom: object) => {
      const { root, assembler } = await load(gender, { version: 1, bottom: { ...outfitPresets.bottom.skirt, color: '#8A2030', ...bottom } } as OutfitDesign);
      const { color, position } = (root.getObjectByName('DesignedBottom') as T.SkinnedMesh).geometry.attributes, own: number[] = [], all: number[] = [];
      for (let i = 0; i < position!.count; i++) {
        all.push(position!.getY(i));
        if (color!.getY(i) > 1.5 * color!.getX(i) && color!.getY(i) > 0.3 * band.g) own.push(position!.getY(i));
      }
      assembler.dispose();
      const low = Math.min(...all), tall = Math.max(...all) - low;
      return own.map((y) => (y - low) / tall);
    };
    expect(await heights({})).toHaveLength(0);
    const narrow = await heights({ hemColor: '#20C040', hemWidth: 0 }), wide = await heights({ hemColor: '#20C040', hemWidth: 1 });
    expect(narrow.length).toBeGreaterThan(20);
    expect(Math.max(...narrow)).toBeLessThan(0.2);
    expect(Math.max(...wide)).toBeGreaterThan(0.35);
    expect(Math.max(...wide)).toBeLessThan(0.65);
  }, 60_000);

  it.each([...topKinds.flatMap((kind, i) => topClosures.map((closure, k) => ({ top: { ...outfitPresets.top[kind], closure, collar: topCollars[(i + k) % 5]! } }))),
    { top: { ...outfitPresets.top.coat, closure: 'open' as const, opening: 1, underlayer: 'none' as const, flare: 1, sleeve: 0.7, sashColor: '#8A2F3C' } },
    { top: { ...outfitPresets.top.coat, closure: 'wrap' as const, opening: 0.5, underlayer: 'none' as const, flare: 0.4, sleeve: 0.6, length: 0.8, buttonColor: '#C9A060', sashColor: '#8A2F3C', sashTail: 0.5, armband: { side: 'left' as const, color: '#17161C' } }, shoes: { ...outfitPresets.shoes.boots, laces: false } },
    { bottom: { ...outfitPresets.bottom.skirt, hemColor: '#C09A38', hemWidth: 0.6 } },
    { bottom: { ...outfitPresets.bottom.skirt, sockColor: '#3A3A42', sockHeight: 1 }, shoes: { ...outfitPresets.shoes.boots, height: 0.5 } },
    { top: { ...outfitPresets.top.jacket, sashColor: '#8A2F3C' }, bottom: outfitPresets.bottom.trousers, shoes: { ...outfitPresets.shoes.boots, height: 1 } },
    ...bottomKinds.map((kind) => ({ bottom: outfitPresets.bottom[kind] })), ...shoeKinds.map((kind) => ({ shoes: outfitPresets.shoes[kind] }))])('cuts sound cloth for %j', async (pieces) => {
    const { root, assembler } = await load(gender, { version: 1, ...pieces });
    const meshes: T.SkinnedMesh[] = [];
    root.getObjectByName('DesignedOutfit')!.traverse((o) => { if (o instanceof T.SkinnedMesh) meshes.push(o); });
    expect(meshes.length).toBeGreaterThan(0);
    for (const mesh of meshes) {
      const { open } = inspect(mesh, mesh.name === 'DesignedTop' || mesh.name === 'DesignedBottom');
      expect(open, mesh.name).toBeLessThan(0.001);
      mesh.geometry.computeBoundingBox();
      const box = mesh.geometry.boundingBox!;
      for (const v of [...box.min.toArray(), ...box.max.toArray()]) expect(Math.abs(v), mesh.name + ' stays near the body').toBeLessThan(2);
      if (mesh.name === 'DesignedShoes') expect(Math.max(box.max.x, -box.min.x, box.max.z, -box.min.z), 'shoe size').toBeLessThan(0.4);
    }
    assembler.dispose();
  }, 60_000);
});

describe.skipIf(!hasAdultBodies)('adult V3 base layer under a designed top', () => {
  it.each(['female', 'male'] as const)('hides only the %s straps, and only under a closed top', async (gender) => {
    const wear = (closure: 'hidden' | 'open') => load(gender, { version: 1, top: { ...outfitPresets.top.shirt, closure } }, (c) => {
      c.body.assetId = `body_${gender}_adult_v3`; c.body.assetVersion = '3.0.0'; c.slots.upperClothing = null;
    });
    const look = ({ root }: Awaited<ReturnType<typeof load>>) => {
      const top = root.getObjectByName(gender === 'female' ? 'AdultFemale_BaseTop' : 'AdultMale_BaseTop') as T.Mesh, { index } = top.geometry, at = top.geometry.getAttribute('position');
      const heights = Array.from(index!.array, (i) => at.getY(i));
      return { faces: heights.length / 3, high: heights.reduce((a, b) => Math.max(a, b)), low: heights.reduce((a, b) => Math.min(a, b)) };
    };
    const open = look(await wear('open')), closed = look(await wear('hidden'));
    expect(closed.high).toBeLessThan(open.high - 0.04);
    expect(closed.low).toBe(open.low);
    expect(closed.faces).toBeGreaterThan(0.6 * open.faces);
  });
});

it('keeps the complete inner garment when only the outer jacket is removed',async()=>{
  const top={...suit.top!,closure:'open' as const,innerColor:'#5F3013'};
  const both=await load('female',{version:1,top});
  const only=await load('female',{version:1,top:{...top,outerOff:true}});
  try{
    const inner=both.find('DesignedTopL1');
    expect(inner).toBeTruthy();
    expect(inner).not.toBe(both.find('DesignedTop'));
    expect(only.find('DesignedTopL1').geometry.getAttribute('position').array).toEqual(inner.geometry.getAttribute('position').array);
    expect(only.find('DesignedTop')).toBeUndefined();
  }finally{both.assembler.dispose();only.assembler.dispose();}
},60000);

it('mounts independent goggles against the evaluated hair and persists their contact',async()=>{
  const {universalHairPresets}=await import('@character-studio/hair-design');
  const {assembler,instance,root}=await load('female',suit,c=>{
    c.appearance.universalHairDesign=universalHairPresets.mediumLayered!();
    c.slots.accessories=[{assetId:'accessory_gaby_goggles_v1',assetVersion:'1.0.0',hairContact:{x:0,y:-1,roll:0.1}}];
  });
  try{
    const mount=root.getObjectByName('Attachment_accessories:0')!;
    expect(mount.parent?.name).toBe('Head');
    expect(mount.getObjectsByProperty('isBone',true)).toHaveLength(0);
    expect(mount.getObjectsByProperty('isSkinnedMesh',true)).toHaveLength(0);
    expect(mount.getObjectsByProperty('isMesh',true).length).toBeGreaterThan(0);
    expect(mount.visible).toBe(true);
    root.updateMatrixWorld(true);
    const frame=mount.getObjectsByProperty('isMesh',true).find(o=>o instanceof T.Mesh && /frame/i.test(o.material.name));
    expect(frame).toBeDefined();
    const center=new T.Box3().setFromObject(frame!,true).getCenter(new T.Vector3());
    const contact=new T.Vector3().fromArray(mount.userData.hairContact.point);
    expect(mount.parent!.worldToLocal(center).distanceTo(contact)).toBeLessThan(.01);
    expect(mount.userData.hairContact.normal).toHaveLength(3);
    expect(CharacterConfigSchema.parse(JSON.parse(JSON.stringify(instance.config))).slots.accessories[0]?.hairContact?.roll).toEqual(0.1);
  }finally{assembler.dispose();}
},60000);

it('keeps native waist pieces separate, attached and exportable after edits',async()=>{
  const design:OutfitDesign={...suit,top:{...suit.top!,sashColor:'#77995a',bandHeight:.6},
    equipment:[-.04,0,.04].map(offset=>({kind:'sheathedSword',side:'right',color:'#4D1527',grip:'#444444',trim:'#AB9764',size:1,angle:.6,offset}))};
  const {assembler,root,instance}=await load('male',design);
  try{
    inspect(root.getObjectByName('DesignedSash') as T.SkinnedMesh,true);
    for(let i=0;i<3;i++)expect(root.getObjectByName('Equipment_'+i+'_sheathedSword')?.parent?.name).toBe('Hips');
    const {buffer}=await exportCharacterGlb(instance,{mode:'review'});
    const copy=await new GLTFLoader().parseAsync(buffer,'');
    expect(copy.scene.getObjectByName('DesignedSash')).toBeTruthy();
    for(let i=0;i<3;i++)expect(copy.scene.getObjectByName('Equipment_'+i+'_sheathedSword_Scabbard')).toBeTruthy();
    assembler.setOutfitDesign({...design,equipment:design.equipment!.slice(0,2)});
    expect(root.getObjectByName('Equipment_2_sheathedSword')).toBeUndefined();
    expect(root.getObjectByName('Equipment_1_sheathedSword')).toBeTruthy();
    expect(outfitDesignSchema.safeParse({...design,equipment:[{...design.equipment![0],angle:Infinity}]}).success).toBe(false);
  }finally{assembler.dispose();}
},60000);

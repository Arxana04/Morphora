import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { AssetRegistry } from '@character-studio/asset-registry';
import { withAlexPreview } from '../../apps/creator/src/runtime/runtimeBridge';
import manifest from '../../assets/registry.json';
import { hasAdultBodies } from '../fixtures/adult-bodies';

function glb(file: string) {
  const data = readFileSync(file);
  const end = data.readUInt32LE(12) + 20;
  const doc = JSON.parse(data.toString('utf8', 20, end));
  const primitive = doc.meshes[0].primitives[0];
  function view(index: number) {
    const {byteLength,byteOffset=0} = doc.bufferViews[index];
    const start = end + 8 + byteOffset;
    return data.subarray(start,start+byteLength);
  }
  return { doc, primitive, view };
}

it.each(['male','female'] as const)('preserves fitted %s V2 garment bindings and morph targets', gender => {
  const registry = withAlexPreview(new AssetRegistry(manifest));
  const base = gender === 'male' ? 'alex' : 'anya';
  const preset = gender === 'male' ? 'male_lean' : 'female_slim';
  const fabrics = new Set<string>();
  for (const category of ['upperClothing','lowerClothing'] as const) {
    const pieces = registry.listAvailableByCategory(category,gender)
      .filter(item=>item.id.startsWith(base+'_studio_') && registry.isCompatibleWithPreset(item,preset));
    expect(pieces).toHaveLength(5);
    for (const piece of pieces) {
      expect(piece.compatibleBodies).toEqual(['body_'+gender+'_'+base+'_v2@2.0.0']);
      const {doc,primitive,view} = glb(piece.modelUrl.slice(1));
      const cut = doc.materials[0].name.split('_').slice(1,-1).join('_');
      expect(['crew_tee','hoodie','shorts','trousers']).toContain(cut);
      const source = glb((gender==='female' ? 'assets/clothing/female/' :
        cut==='shorts' ? 'review/alex-v2/creator-dev/' : 'review/alex-v2/upper-r1/models/')+cut+'.glb');
      expect(doc.skins).toEqual(source.doc.skins);
      expect(doc.nodes).toEqual(source.doc.nodes);
      expect(primitive.targets).toEqual(source.primitive.targets);
      expect(doc.meshes[0].extras.targetNames).toEqual(piece.supportedMorphs);
      expect(primitive.indices).toBe(source.primitive.indices);
      for (const key of ['JOINTS_0','WEIGHTS_0']) expect(primitive.attributes[key]).toBe(source.primitive.attributes[key]);
      for (let i=0;i<source.doc.bufferViews.length;i++) expect(view(i).equals(source.view(i))).toBe(true);
      fabrics.add(createHash('sha256').update(view(doc.images[0].bufferView)).digest('hex'));
    }
  }
  expect(fabrics.size).toBe(10);
});

it('excludes archived Alex body and outfits from Studio', () => {
  const registry = withAlexPreview(new AssetRegistry(manifest));
  expect(registry.listAvailableByCategory('body', 'male').map(a => a.id)).toEqual(['body_male_alex_v2', ...(hasAdultBodies ? ['body_male_adult_v3'] : [])]);
  for (const id of ['body_male_alex', 'alex_crew_tee', 'alex_hoodie', 'alex_trousers'])
    expect(registry.getById(id)).toBeFalsy();
});

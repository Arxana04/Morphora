import fs from 'node:fs';
import { it, expect } from 'vitest';
import { SkinnedMesh } from 'three';
import { AssetRegistry } from '@character-studio/asset-registry';
import { CharacterRuntime } from '@character-studio/character-runtime';
import { getPresetsForGender, migrateCharacterConfig } from '@character-studio/shared-types';
import { exportCharacterGlb, validateExportedGlb } from '@character-studio/character-exporter';
import { withAlexPreview } from '../../apps/creator/src/runtime/runtimeBridge';
import { NativeLoader, registerCast } from '../../apps/creator/src/animeModels/native';
import { equipShared, equipped, migrateLook } from '../../apps/creator/src/animeModels/shared';
import { nativeId, profiles, version, castNames } from '../../apps/creator/src/animeModels/nativeProfiles';
import { studioProject, useCreatorStore } from '../../apps/creator/src/store/useCreatorStore';

const manifest = JSON.parse(fs.readFileSync('assets/registry.json', 'utf8'));
const registry = registerCast(withAlexPreview(new AssetRegistry(manifest)));
const items = registry.getAllAssets().filter((a) => a.shared);
const loader = new NativeLoader({
  fetchImpl: async (url) =>
    new Response(
      fs.readFileSync(
        String(url)
          .replace('/assets/alex-preview/upper-r1/', 'review/alex-v2/upper-r1/models/')
          .replace('/assets/alex-preview/', 'review/alex-v2/creator-dev/')
          .replace(/^\//, ''),
      ),
    ),
});
const runtime = new CharacterRuntime(registry, loader);
it('rejects repeated component keys and dangling dependencies', () => {
  const item = manifest.assets.find((a: any) => a.shared);
  expect(() => new AssetRegistry({ ...manifest, assets: [...manifest.assets, item] })).toThrow(/Duplicate/);
  expect(
    () =>
      new AssetRegistry({ ...manifest, assets: [{ ...item, shared: { ...item.shared, requires: ['missing'] } }] }),
  ).toThrow(/reference/);
});
it('migrates split accessories without mutating historical recipients', () => {
  const old = studioProject('male', nativeId('Naruto'), version);
  delete old.sharedLook;
  old.slots.accessories = old.slots.accessories.slice(0, 1);
  const next = migrateLook(old);
  expect(next.slots.accessories.length).toBe(5);
  expect(old.slots.accessories.length).toBe(1);
  expect(migrateLook(next)).toEqual(next);
});
for (const [name, gender, body] of [
  ['Alex', 'male', 'body_male_alex_v2'],
  ['Anya', 'female', 'body_female_anya_v2'],
] as const) {
  it(
    'round trips mixed components on ' + name,
    async () => {
      const c = studioProject(gender, body, '2.0.0');
      const find = (donor: string, part: string) =>
        items.find((i) => i.shared!.donor === donor && i.shared!.part === part)!;
      const eyes = find('Sakura', 'eyes'),
        cut = find('Hinata', 'face');
      const mix = equipShared(equipShared(c, eyes), cut);
      expect(mix).toEqual(equipShared(equipShared(c, cut), eyes));
      const hair = find(name === 'Alex' ? 'Sasuke' : 'Naruto', 'hair'),
        hat = find('Naruto', 'protector');
      const config = [hair, hat, find('Naruto', 'upperClothing')].reduce((v, i) => equipShared(v, i), mix);
      expect(equipped(equipShared(config, hair, 'remove'), hat)).toBeTruthy();
      expect(equipped(equipShared(config, hat, 'remove'), hair)).toBeTruthy();
      const inst = await runtime.spawn({ config });
      try {
        const { buffer } = await exportCharacterGlb(inst);
        const report = await validateExportedGlb(buffer);
        expect(report.errors).toEqual([]);
        expect(report.boneCount).toBe(62);
        if (process.env.LIBRARY_REPORT)
          fs.writeFileSync(process.env.LIBRARY_REPORT + '/' + name + '.glb', new Uint8Array(buffer));
      } finally {
        inst.dispose();
      }
    },
    60000,
  );
  it(
    'exercises every shared item on ' + name,
    async () => {
      const failures: string[] = [],
        results = [];
      const assembler = runtime.createAssembler();
      const start = studioProject(gender, body, '2.0.0');
      for (const item of items) {
        try {
          const store = useCreatorStore.getState();
          store.loadNewConfig(start);
          store.applyLibrary(item, 'equip');
          if (item.category === 'face')
            store.setHead({ ...useCreatorStore.getState().config.head!, strength: 0.6 }, 'strength');
          else store.applyLibrary(item, 'equip', '#9bcaff');
          const edited = useCreatorStore.getState().config;
          expect(edited.body).toEqual(start.body);
          const saved = migrateCharacterConfig(JSON.parse(JSON.stringify(edited)));
          if (item.category === 'face') expect(saved.head?.strength).toBe(0.6);
          else expect(equipped(saved, item)?.tint).toBe('#9bcaff');
          store.applyLibrary(item, 'remove');
          expect(equipped(useCreatorStore.getState().config, item)).toBeFalsy();
          store.undo();
          expect(useCreatorStore.getState().config).toEqual(edited);
          store.redo();
          expect(equipped(useCreatorStore.getState().config, item)).toBeFalsy();
          const instance = await assembler.loadCharacter(saved);
          for (const value of [...getPresetsForGender(gender), 1, 0]) {
            if(typeof value !== 'number'){
              assembler.setProportions(value.proportions);
              assembler.setHeight(value.defaultHeight);
            }
            for (const channel of instance.capabilities.supportedMorphs) {
              const weight=typeof value==='number'?value:(value.morphs as Record<string,number>)[channel]??0;
              assembler.setMorph(channel,weight);
            }
            instance.object3D.updateMatrixWorld(true);
            instance.object3D.traverseVisible((node) => {
              if (!(node instanceof SkinnedMesh)) return;
              expect(node.matrixWorld.elements.every(Number.isFinite)).toBe(true);
              expect((node.morphTargetInfluences ?? []).every(Number.isFinite)).toBe(true);
            });
          }
          let bodies = 0,
            meshes = 0;
          instance.object3D.traverseVisible((node) => {
            if (!(node instanceof SkinnedMesh)) return;
            if (node.material.name === 'mat_body_skin') bodies++;
            meshes++;
            const p = node.geometry.getAttribute('position'),
              w = node.geometry.getAttribute('skinWeight');
            for (let i = 0; i < p.count; i++) {
              if (
                !Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i)) ||
                !(Math.abs(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i) - 1) < 0.0001)
              )
                throw Error('Invalid geometry ' + node.name);
            }
          });
          expect(bodies).toBe(1);
          expect(meshes).toBeGreaterThan(1);
          expect(instance.config.body.assetId).toBe(body);
          results.push({ id: item.id, donor: item.shared!.donor, passed: true });
        } catch (e) {
          failures.push(item.id + ': ' + String(e));
          results.push({ id: item.id, donor: item.shared!.donor, passed: false, error: String(e) });
        }
      }
      assembler.dispose();
      if (process.env.LIBRARY_REPORT)
        fs.writeFileSync(process.env.LIBRARY_REPORT + '/' + name + '.json', JSON.stringify(results, null, 2));
      expect(failures).toEqual([]);
    },
    600000,
  );
}
it.each(castNames)(
  'supports reverse transfer to %s',
  async (name) => {
    let config = studioProject(profiles[name].gender, nativeId(name), version);
    for (const id of ['alex_crew_tee_v2', 'anya_low_twins', 'cast_male_alex_face', 'cast_female_anya_eyes'])
      config = equipShared(config, registry.getById(id)!);
    const inst = await runtime.spawn({ config });
    try {
      expect(inst.config.body.assetId).toBe(nativeId(name));
      expect(inst.object3D.getObjectByName(name + 'Body')).toBeTruthy();
    } finally {
      inst.dispose();
    }
  },
  60000,
);
it('keeps the last recipient on a superseded load or missing component', async () => {
  const a = runtime.createAssembler();
  const alex = studioProject('male', 'body_male_alex_v2', '2.0.0');
  const anya = studioProject('female', 'body_female_anya_v2', '2.0.0');
  try {
    const results = await Promise.allSettled([a.loadCharacter(alex), a.loadCharacter(anya)]);
    expect(results[0]?.status).toBe('rejected');
    expect(results[1]?.status).toBe('fulfilled');
    const current = a.getInstance();
    const bad = structuredClone(alex);
    bad.slots.hair = { assetId: 'missing_hair', assetVersion: '1.0.0' };
    await expect(a.loadCharacter(bad)).rejects.toThrow(/Missing slot/);
    expect(a.getInstance()).toBe(current);
    expect(current?.config.body.assetId).toBe(anya.body.assetId);
  } finally {
    a.dispose();
  }
}, 30000);
import {garmentProbe} from '@character-studio/cloth-engine';
import {Mesh} from 'three';
it('measures each wardrobe component against both recipient skins',async()=>{
 const rows=[];
 for(const body of ['body_male_alex_v2','body_female_anya_v2']){
   const template=registry.getById(body)!;
   const base=await loader.acquire(template);
   const skin=base.scene.getObjectByProperty('name',body.includes('alex')?'AlexBody':'AnyaBody') as Mesh;
   const measure=garmentProbe(skin.geometry);
   for(const a of items.filter(x=>['upperClothing','lowerClothing','footwear','accessories'].includes(x.category))){
     const opts={recipient:body,template,sourceBody:registry.getById(['Alex','Shikamaru'].includes(a.shared!.donor)?'body_male_alex_v2':'body_female_anya_v2'),signal:new AbortController().signal};
     const part=await loader.acquire(a,opts);
     const checks:ReturnType<typeof measure>[]=[];
     part.scene.traverseVisible(o=>{if(o instanceof Mesh)checks.push(measure(o.geometry))});
     expect(checks.length).toBeGreaterThan(0);
     rows.push({body,id:a.id,checks});
     part.release();
   }
   base.release();
 }
 if(process.env.FIT_REPORT)fs.writeFileSync(process.env.FIT_REPORT,JSON.stringify(rows));
},120000);

it('reconstructs Shikamaru and exports one Alex skeleton', async () => {
  const { shikamaruProject } = await import('../../apps/creator/src/store/useCreatorStore');
  const original = shikamaruProject();
  const saved = migrateCharacterConfig(JSON.parse(JSON.stringify(original)));
  expect(saved.slots).toEqual(original.slots);
  expect(saved.body.preset).toBe('male_lean');
  const inventory = items.filter(i => i.shared?.donor === 'Shikamaru');
  expect(inventory.length).toBe(12);
  for(const item of inventory) expect(equipped(saved,item)).toBeTruthy();
  const instance = await runtime.spawn({config:saved});
  try {
    const {buffer}=await exportCharacterGlb(instance);
    const report=await validateExportedGlb(buffer);
    expect(report.errors).toEqual([]);
    expect(report.boneCount).toBe(62);
    if(process.env.LIBRARY_REPORT){
      fs.writeFileSync(process.env.LIBRARY_REPORT+'/Shikamaru.glb',new Uint8Array(buffer));
      fs.writeFileSync(process.env.LIBRARY_REPORT+'/Shikamaru.json',JSON.stringify(saved,null,2));
    }
  } finally {instance.dispose()}
},60000);

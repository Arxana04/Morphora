import { test,expect } from '@playwright/test';
import {readFile,writeFile} from 'node:fs/promises';
import {SkinnedMesh,Mesh,BufferGeometry,Float32BufferAttribute} from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {hairCatalog,projectHair,importHairBlueprint,silhouetteOverlap} from '@character-studio/hair-design';
import {drawFace,encodePng} from '../fixtures/drawn-face';

const dir=process.env.HAIR_PROOF;
const size=480;
async function source(id:string){
  const positions:number[]=[],indices:number[]=[];
  const asset=hairCatalog.find(a=>a.id===id);
  if(!asset) throw new Error(id);
  const loader=new GLTFLoader().register(parser=>({name:'GeometryOnly',beforeRoot(){
    for(const m of parser.json.meshes) for(const p of m.primitives) delete p.material;
    return Promise.resolve();
  }}));
  const scene=(await loader.parseAsync(Uint8Array.from(await readFile(asset.path)).buffer,'')).scene;
  for(const m of scene.getObjectsByProperty('isMesh',true) as Mesh[]){
    if('mesh' in asset && m.name!==asset.mesh) continue;
    const offset=positions.length/3,g=m.geometry;
    const pos=g.getAttribute('position');
    const local=g.clone();
    if(m instanceof SkinnedMesh && pos.getY(0)>0.7){
      const bone=m.skeleton.bones.findIndex(b=>b.name==='Head');
      local.applyMatrix4(m.skeleton.boneInverses[bone]!.clone().multiply(m.bindMatrix));
    }
    positions.push(...local.getAttribute('position').array);
    local.dispose();
    for(let i=0;i<(g.index?.count??pos.count);i++) indices.push(offset+(g.index?.getX(i)??i));
  }
  const g=new BufferGeometry();
  g.setAttribute('position',new Float32BufferAttribute(positions,3));
  g.setIndex(indices);
  return g;
}

for(const asset of ['structure','artistic','hair_gaby_half_tied_v1','luffy_template_v1','novel']){
  test('Read and equip a native plan from '+asset,async({page})=>{
    test.setTimeout(180000);
    const original=asset==='novel'?null:await source(asset);
    const input=drawFace({size,cut:original?'bald':'long',hair:'#3B307D',background:'#98ABB7',tip:'#893581'});
    if(original){
      const {mask,depth}=projectHair(original,'front',size,true);
      // Draw in the fixture's eye-to-chin frame. Preserve silhouette occlusion.
      for(let i=0;i<size*size;i++){
        const x=Math.round(size/2+(i%size-size/2)*1.2),y=Math.round(size*0.42+(Math.floor(i/size)-size*0.42)*1.2);
        const k=y*size+x;
        if(x>=0&&x<size&&mask[k]){
          const light=Math.max(0,Math.min(45,depth[k]!*270));
          input.data.set([41+light,30+light,64+light,255],4*i);
        }
      }
    } else {
      // A different outline on either side, with a two-tone finish.
      for(let y=280;y<size;y++) for(let x=0;x<180;x++) input.data.fill(0,(y*size+x)*4,(y*size+x)*4+4);
    }
    const buffer=encodePng(input);
    if(dir) await writeFile(dir+'/'+asset+'.png',buffer);
    await page.route('https://storage.googleapis.com/**',route=>route.abort());
    await page.addInitScript(()=>sessionStorage.setItem('morphora.intro.seen','1'));
    await page.goto('http://localhost:'+(process.env.CREATOR_TEST_PORT??4173)+'/#/studio');
    const id=(name:string)=>page.getByTestId(name);
    await id('home-create-character').click();
    await id('choose-archetype-female').click();
    await expect(id('render-stats-bar')).toContainText('Bones 62',{timeout:60000});
    await id('category-imageTo3d').click();
    await id('image-mode-editable').click();
    await id('reference-dropzone').locator('input[type=file]').setInputFiles({name:'portrait.png',mimeType:'image/png',buffer});
    await id('photo-character-read').click();
    await expect(id('photo-construction')).toContainText('Family',{timeout:30000});
    await page.getByText('Adjust colors and fit').click();
    if(await id('photo-refine').isVisible()) await id('photo-refine').setChecked(asset==='novel');
    await id('photo-character-apply').click();
    await expect(id('photo-character-done')).toContainText('Universal Hair draft',{timeout:110000});
    await id('category-hair').click();
    await expect(id('hair-lock')).toBeVisible();
    await id('hair-reconstruction-inspector').locator('summary').click();
    await expect(id('hair-reconstruction-inspector')).toContainText('UniversalHair');
    const saved=page.waitForEvent('download');
    await page.getByText('Export construction plan',{exact:true}).click();
    const path=await (await saved).path();
    const text=await readFile(path,'utf8');
    const plan=importHairBlueprint(text);
    expect(plan.blueprint.locks.length).toBeGreaterThan(0);
    expect(plan.recipes?.length).toBeGreaterThan(1);
    const skip=page.getByText('Skip for now',{exact:true});
    if(await skip.isVisible()) await skip.click();
    const hide=page.getByLabel('Hide reference',{exact:true});
    if(await hide.isVisible()) await hide.click();
    const file=page.waitForEvent('download',{timeout:60000});
    await id('export-glb-btn').click();
    const bytes=await readFile(await (await file).path());
    const loader=new GLTFLoader().register(parser=>({name:'GeometryOnly',beforeRoot(){
      for(const m of parser.json.meshes) for(const p of m.primitives) delete p.material;
      return Promise.resolve();
    }}));
    const exported=await loader.parseAsync(Uint8Array.from(bytes).buffer,'');
    const built=exported.scene.getObjectByName('UniversalHair') as Mesh;
    expect(built?.geometry.getAttribute('position').count).toBeGreaterThan(0);
    if(dir){
      await writeFile(dir+'/'+asset+'.json',text);
      await page.locator('canvas').first().screenshot({path:dir+'/'+asset+'-live.png'});
    }
    if(original && dir){
      const frame=192,width=frame*3,height=frame*2,data=new Uint8ClampedArray(width*height*4);
      const scores=(['front','right','back'] as const).map((view,j)=>{
        const pair=[original,built.geometry].map(g=>projectHair(g,view,frame,true));
        pair.forEach(({depth},r)=>depth.forEach((z,k)=>{
          const p=4*((r*frame+Math.floor(k/frame))*width+j*frame+k%frame);
          const c=Number.isFinite(z)?Math.min(222,Math.max(75,160+(depth[k+1]!-z)*2200+(depth[k+frame]!-z)*3400)):0;
          data.set(c?[c,c-9,c+19,255]:[21,20,29,255],p);
        }));
        return silhouetteOverlap(pair[0]!.mask,pair[1]!.mask);
      });
      await writeFile(dir+'/'+asset+'-compare.png',encodePng({width,height,data}));
      await writeFile(dir+'/'+asset+'-scores.json',JSON.stringify(scores));
      built.geometry.dispose();
    }
    await id('hair-regenerate').click();
    const regenerated=page.waitForEvent('download');
    await page.getByText('Export construction plan',{exact:true}).click();
    const second=importHairBlueprint(await readFile(await (await regenerated).path(),'utf8'));
    expect(second.blueprint.id).not.toBe(plan.blueprint.id);
    expect(second.observations).toEqual(plan.observations);
    await expect(id('hair-lock')).toBeVisible();
    await id('hair-universal-remove').click();
    await expect(id('hair-lock')).toHaveCount(0);
    await id('hair-open-blueprint').setInputFiles(path);
    await expect(id('hair-lock')).toBeVisible();
    await page.getByLabel('Tip · Depth').fill('0.06');
    await expect(page.getByLabel('Tip · Depth')).toHaveValue('0.06');
  });
}

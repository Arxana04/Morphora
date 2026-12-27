// Render transparent picker art from local GLBs, isolated from the live editor.
import fs from 'node:fs';
// TypeScript 7 has no JavaScript interface to read source with, so this uses the one of version 5.
import ts from 'typescript-api';
import { chromium } from '@playwright/test';

const models = {
  male: 'review/alex-v2/creator-dev/male_base_v2.glb',
  tee: 'review/alex-v2/upper-r1/models/crew_tee.glb',
  shorts: 'review/alex-v2/creator-dev/shorts.glb',
  female: 'assets/bodies/female/female_base_v2.glb',
  blouse: 'assets/clothing/female/crew_tee.glb',
  lower: 'assets/clothing/female/shorts.glb',
  twins: 'assets/hair/anya_low_twins.glb',
  swept: 'assets/hair/alex_swept.glb',
  anime: 'review/studio-cast/Naruto.glb',
  orbit: 'apps/creator/public/non-human/orbit.glb',
};
const out='apps/creator/public/site/studio/';
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']});
try {
  const page=await browser.newPage();
  await page.route('**/*',route=>{
    const url=new URL(route.request().url()).pathname.slice(1);
    if(url==='fit.js') return route.fulfill({contentType:'text/javascript',body:ts.transpile(
      fs.readFileSync('apps/creator/src/animeModels/trouserFit.ts','utf8'),
      {target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext})});
    if(!url) return route.fulfill({contentType:'text/html',body:'<script type="importmap">{"imports":{"three":"/build/three.module.js"}}</script>'});
    if(Object.hasOwn(models,url)) return route.fulfill({path:models[url]});
    if(/^(build|examples)\/[\w./-]+\.js$/.test(url)) return route.fulfill({path:'node_modules/three/'+url,contentType:'text/javascript'});
    return route.abort();
  });
  await page.goto('http://studio.local/');
  const images=await page.evaluate(async()=>{
    const T=await import('three');
    const {GLTFLoader}=await import('/examples/jsm/loaders/GLTFLoader.js');
    const loader=new GLTFLoader();
    const load=async id=>(await loader.loadAsync('/'+id)).scene;
    const renderer=new T.WebGLRenderer({antialias:true,alpha:true});
    renderer.setSize(900,900);
    const images={};
    function draw(model,id,angle,portrait=false) {
      model.rotation.y=angle;
      model.updateMatrixWorld(true);
      const scene=new T.Scene();
      scene.add(model,new T.HemisphereLight(0xfffbff,0xc1b8ed,1.7));
      const key=new T.DirectionalLight(0xfff4e6,2.1);
      key.position.set(4,6,4);
      const rim=new T.DirectionalLight(0xbaacff,3.2);
      rim.position.set(-3,2,-3);
      scene.add(key,rim);
      const bounds=new T.Box3().setFromObject(model,true);
      const target=bounds.getCenter(new T.Vector3());
      const size=bounds.getSize(new T.Vector3());
      let half=Math.max(size.x,size.y)*.535;
      if(portrait){
        model.getObjectByName('Head').getWorldPosition(target);
        target.y+=model.getObjectByName('AnyaBody') ? .028 : .091;
        half=model.getObjectByName('AnyaBody')?.285:.225;
      }
      const cam=new T.OrthographicCamera(-half,half,half,-half,.01,30);
      cam.position.copy(target).add(new T.Vector3(0,.05,5));
      cam.lookAt(target);
      renderer.render(scene,cam);
      images[id]=renderer.domElement.toDataURL('image/webp',.94).split(',')[1];
      scene.remove(model);
    }
    const pose=(m,joint,x,y,z)=>m.getObjectByName(joint).rotation.set(x,y,z);
    // Aim each segment in model space so bone roll and different rest
    // poses cannot twist the elbows or send a hand through the body.
    function aim(model, joint, end, x, y, z) {
      const bone=model.getObjectByName(joint);
      const q=bone.parent.getWorldQuaternion(new T.Quaternion()).invert();
      const from=model.getObjectByName(end).getWorldPosition(new T.Vector3())
        .sub(bone.getWorldPosition(new T.Vector3())).normalize().applyQuaternion(q);
      const to=new T.Vector3(x,y,z).normalize().applyQuaternion(q);
      bone.quaternion.premultiply(new T.Quaternion().setFromUnitVectors(from,to));
    }
    function arm(model,side,upper,lower) {
      aim(model,side+'UpperArm',side+'LowerArm',...upper);
      aim(model,side+'LowerArm',side+'Hand',...lower);
    }
    for(const male of [true,false]){
      const model=await load(male?'male':'female');
      const add=async id=>{
        const item=await load(id);
        item.traverse(m=>{
          if(m.isSkinnedMesh) m.bind(new T.Skeleton(m.skeleton.bones.map(b=>model.getObjectByName(b.name)),m.skeleton.boneInverses),m.bindMatrix);
        });
        model.add(item);
      };
      await add(male?'tee':'blouse');
      await add(male?'shorts':'lower');
      const base=model.getObjectByName(male?'AlexBody_Hair':'AnyaBody_Hair');
      draw(model,male?'layered':'bob',.24,true);
      base.visible=false;
      if(male){
        const hair=await load('swept');
        hair.position.y=.2;
        model.getObjectByName('Head').add(hair);
        draw(model,'swept',.24,true);
        hair.removeFromParent();
        base.visible=true;
        pose(model,'RightUpperArm',-.22,0,-.14);
        pose(model,'LeftUpperArm',.1,0,.18);
        pose(model,'LeftLowerArm',-1.12,0,-.56);
        pose(model,'RightUpperLeg',-.23,0,-.09);
        pose(model,'Head',.05,.25,0);
      }else{
        await add('twins');
        draw(model,'twins',-.22,true);
        model.rotation.y=0;
        arm(model,'Right',[-.58,-.84,.04],[-.65,.6,.65]);
        arm(model,'Left',[.29,-1,-.06],[.08,-1,.24]);
        pose(model,'Head',.03,-.22,-.1);
        pose(model,'LeftUpperLeg',-.25,0,.14);
        pose(model,'LeftLowerLeg',.42,0,0);
      }
      draw(model,male?'male':'female',male?-.46:.34);
    }
    const hero=await load('anime');
    const {fitNarutoTrousers}=await import('/fit.js');
    fitNarutoTrousers(hero);
    // Mask the covered waistband and legs just as in CastPreview.
    const skin=hero.getObjectByName('AlexBody').geometry;
    const point=skin.attributes.position;
    const triangles=[];
    for(let i=0;i<skin.index.count;i+=3){
      const tri=[0,1,2].map(j=>skin.index.getX(i+j));
      if(!tri.every(j=>point.getY(j)>.36 && point.getY(j)<1.02 && Math.abs(point.getX(j))<.19))
        triangles.push(...tri);
    }
    skin.setIndex(triangles);
    arm(hero,'Right',[-.48,-.84,.26],[.14,.65,.82]);
    arm(hero,'Left',[.62,-.72,-.36],[.42,-.95,-.08]);
    pose(hero,'LeftUpperLeg',-.34,0,.23);
    pose(hero,'LeftLowerLeg',.46,0,0);
    pose(hero,'RightUpperLeg',.18,0,-.24);
    pose(hero,'Spine',.22,0,0);
    pose(hero,'Head',-.21,-.2,0);
    draw(hero,'anime',.37);
    draw(await load('orbit'),'orbit',-.29);
    renderer.dispose();
    return images;
  });
  for(const [id,bytes] of Object.entries(images)) fs.writeFileSync(out+id+'.webp',Buffer.from(bytes,'base64'));
} finally {await browser.close()}

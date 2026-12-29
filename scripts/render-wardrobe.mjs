// Render each thumbnail from the precise skinned garment served by the studio.
import fs from 'node:fs';
import { chromium } from '@playwright/test';

// ninja_gloves.py also lays out the pair in hand-local coordinates for cards.
const gloves = process.argv.includes('--gloves');
const outfits = JSON.parse(fs.readFileSync('apps/creator/src/store/outfits.json','utf8'));
const outfit = outfits.find(entry => process.argv.includes('--' + entry.thumbnail));
const registry = JSON.parse(fs.readFileSync('assets/registry.json','utf8')).assets;
const pieces = outfit ? Object.values(outfit.slots)
  .flat().map(ref => registry.find(a => a.id === ref.assetId && a.version === ref.assetVersion))
  : registry
  .filter(a=>process.argv.includes('--slippers') ? a.id.endsWith('_home_slippers_v2') : gloves ? a.accessoryGroup==='Hands' : a.category==='footwear' || a.wardrobeLayer===2 || a.id==='alex_basic_shinobi_shirt_v2' || a.id.includes('_studio_') || a.modelUrl?.includes('/academy-r2/'));
const browser = await chromium.launch({args:['--enable-unsafe-swiftshader']});
try {
  const page = await browser.newPage();
  await page.route('**/*', route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==='/') return route.fulfill({contentType:'text/html',body:'<script type="importmap">{"imports":{"three":"/build/three.module.js"}}</script>'});
    if(pieces.some(a=>a.modelUrl===path)) return route.fulfill({path:gloves ? '.' + path.split('/').pop() : path.slice(1)});
    if(/^\/(build|examples)\/[\w./-]+\.js$/.test(path)) return route.fulfill({path:'node_modules/three'+path,contentType:'text/javascript'});
    return route.abort();
  });
  await page.goto('http://wardrobe.local/');
  const images=await page.evaluate(async ({pieces,outfit})=>{
    const T=await import('three');
    const {GLTFLoader}=await import('/examples/jsm/loaders/GLTFLoader.js');
    const loader=new GLTFLoader();
    const renderer=new T.WebGLRenderer({antialias:true,alpha:true});
    renderer.setSize(480,480);
    renderer.shadowMap.enabled=true;
    renderer.shadowMap.type=T.PCFShadowMap;
    const stage=new T.Scene();
    const key=new T.DirectionalLight(0xfff6ec,2.6);
    key.position.set(2,4,3);
    key.castShadow=true;
    key.shadow.mapSize.set(1024,1024);
    Object.assign(key.shadow.camera,{left:-.7,right:.7,top:.7,bottom:-.7,near:1,far:10});
    key.shadow.camera.updateProjectionMatrix();
    key.shadow.bias=-.00015;
    key.shadow.normalBias=.0012;
    const rim=new T.DirectionalLight(0xe1deff,2.2);
    rim.position.set(-3,2,-2);
    stage.add(new T.HemisphereLight(0xfffaff,0xaaa6c6,1.13),key,rim);
    const images=[];
    for(const item of outfit ? [pieces[0]] : pieces){
      const scene=new T.Group();
      for(const piece of outfit ? pieces : [item]){
        scene.add((await loader.loadAsync(piece.modelUrl)).scene);
      }
      scene.traverse(m=>{
        if(!m.isMesh) return;
        const index=m.morphTargetDictionary?.armFit;
        if(index!==undefined) m.morphTargetInfluences[index]=1;
        m.castShadow=m.receiveShadow=true;
        m.material.side=T.DoubleSide;
        m.material.roughness=.83;
        m.material.metalness=0;
      });
      scene.rotation.y=item.category==='footwear' ? -.58 : -.19;
      scene.rotation.x=item.category==='footwear' ? .38 : .13;
      scene.updateMatrixWorld(true);
      const bounds=new T.Box3().setFromObject(scene,true);
      const size=bounds.getSize(new T.Vector3());
      const h=Math.max(size.x,size.y)*.535;
      scene.position.sub(bounds.getCenter(new T.Vector3()));
      stage.add(scene);
      const camera=new T.OrthographicCamera(-h,h,h,-h,.01,10);
      camera.position.z=3;
      renderer.render(stage,camera);
      images.push(renderer.domElement.toDataURL('image/png').split(',')[1]);
      stage.remove(scene);
      scene.traverse(m=>{
        if(m.isMesh){m.geometry.dispose();m.material.map?.dispose();m.material.dispose();m.skeleton?.dispose()}
      });
    }
    renderer.dispose();
    return images;
  },{pieces,outfit});
  if(outfit) fs.writeFileSync('apps/creator/public/outfits/' + outfit.thumbnail + '.png',Buffer.from(images[0],'base64'));
  else for(const [i,item] of pieces.entries()) fs.writeFileSync(item.thumbnailUrl.slice(1),Buffer.from(images[i],'base64'));
}finally{await browser.close();}

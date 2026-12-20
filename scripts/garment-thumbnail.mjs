// Render standalone wardrobe GLBs in bind pose without introducing body geometry.
import { chromium } from '@playwright/test';
import { build } from '../styleguard/node_modules/esbuild/lib/main.js';
import fs from 'node:fs';
const bundle = await build({stdin:{resolveDir:process.cwd(),contents:`
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
Object.assign(window,{T,GLTFLoader});`},bundle:true,write:false});
const browser = await chromium.launch({args:['--enable-unsafe-swiftshader']});
try {
  const page = await browser.newPage();
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  for (const file of process.argv.slice(2)) {
    if (!file.endsWith('.glb')) throw Error('Expected a garment GLB');
    const png = await page.evaluate(async data=>{
      const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
      const {scene}=await new GLTFLoader().parseAsync(bytes.buffer,'');
      const renderer=new T.WebGLRenderer({alpha:true,antialias:true});
      renderer.setSize(512,512);
      scene.rotation.y=.19;
      scene.rotation.x=.105;
      scene.updateMatrixWorld(true);
      const bounds=new T.Box3().setFromObject(scene,true);
      const center=bounds.getCenter(new T.Vector3());
      const size=bounds.getSize(new T.Vector3());
      const r=Math.max(size.x,size.y)*.553;
      const camera=new T.OrthographicCamera(-r,r,r,-r,.01,10);
      camera.position.copy(center);
      camera.position.z+=3;
      scene.add(new T.HemisphereLight(0xfff5ff,0xb2a1cf,1.65));
      for(const [x,y,z,power] of [[-3,4,3,3.6],[3,2,-2,5],[3,1,3,.85]]){
        const light=new T.DirectionalLight(0xfffaff,power);
        light.position.set(x,y,z);
        scene.add(light);
      }
      renderer.render(scene,camera);
      const image=renderer.domElement.toDataURL();
      renderer.dispose();
      return image.split(',')[1];
    },fs.readFileSync(file).toString('base64'));
    fs.writeFileSync(file.replace(/\.glb$/,'.png'),Buffer.from(png,'base64'));
  }
} finally {await browser.close();}

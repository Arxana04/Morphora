import {chromium} from '@playwright/test';
import fs from 'node:fs';
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']});
const page=await browser.newPage();
await page.goto('http://localhost:5173/assets/registry.json');
const data=await page.evaluate(async()=>{
const T=await import('/node_modules/.vite/deps/three.js?v=bec92a89');
const {getCreatorAssembler}=await import('/src/runtime/runtimeBridge.ts');
const {useCreatorStore}=await import('/src/store/useCreatorStore.ts');
const config=useCreatorStore.getState().config;
config.slots.upperClothing={assetId:'alex_academy_shirt',assetVersion:'1.0.0'};
const a=await getCreatorAssembler();
const inst=await a.loadCharacter(config);
const scene=new T.Scene(),cam=new T.OrthographicCamera(-.483,.483,.483,-.483,.01,10),r=new T.WebGLRenderer({antialias:true});
r.setSize(512,512);r.setClearColor(0x1a2030);
scene.add(inst.object3D,new T.AmbientLight(0xffffff,1.34));
const l=new T.DirectionalLight(0xfffafa,1.83);l.position.set(-2,4,3);scene.add(l);
const fill=new T.DirectionalLight(0xddeaff,.79);fill.position.set(3,1,1);scene.add(fill);
const c=document.createElement('canvas');c.width=1536;c.height=1024;
cam.position.set(0,1.235,3);
for(const [i,v] of [-.71,0,.71,-Math.PI/2,Math.PI,Math.PI/2].entries()){
inst.object3D.rotation.y=v;r.render(scene,cam);c.getContext('2d').drawImage(r.domElement,i%3*512,Math.floor(i/3)*512);
}
return c.toDataURL();
});
fs.writeFileSync('/tmp/worn-arm.png',Buffer.from(data.split(',')[1],'base64'));
await browser.close();

// Bundle a self-contained, offline review of the dressed GLB.
import { build } from '../../styleguard/node_modules/esbuild/lib/main.js';
import { readFile, writeFile } from 'node:fs/promises';
const dir = new URL('../../review/alex-v2/', import.meta.url);
const bytes = await readFile(new URL('Alex-motion.glb', dir));
const js = await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: `
import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
async function main(){
const data=Uint8Array.from(atob(document.querySelector('#glb').textContent),c=>c.charCodeAt(0))
const {scene:model,animations}=await new GLTFLoader().parseAsync(data.buffer,'')
const scene=new T.Scene(),cam=new T.PerspectiveCamera(32,1,.01,50)
const renderer=new T.WebGLRenderer({antialias:true,alpha:true})
document.querySelector('main').append(renderer.domElement)
const controls=new OrbitControls(cam,renderer.domElement)
function home(){cam.position.set(0,.87,3.55);controls.target.set(0,.86,0);controls.update()}
home()
const resize=()=>{const {clientWidth:w,clientHeight:h}=document.querySelector('main');cam.aspect=w/h;cam.updateProjectionMatrix();renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.setSize(w,h)}
resize();window.onresize=resize
scene.add(model,new T.HemisphereLight(0xfffaff,0xede4f4,1.65))
for(const [x,y,z,i] of [[-3,5,4,2.1],[2,1,-3,1.4]]){const l=new T.DirectionalLight(0xffffff,i);l.position.set(x,y,z);scene.add(l)}
const helper=new T.SkeletonHelper(model)
helper.visible=false;helper.material.depthTest=false;helper.renderOrder=5;scene.add(helper)
const mixer=new T.AnimationMixer(model)
const motion=document.querySelector('select'),play=document.querySelector('#play')
for(const clip of animations)motion.add(new Option(clip.name.replace('_Forward',''),clip.name))
let action=null
motion.onchange=()=>{
 mixer.stopAllAction()
 const clip=animations.find(c=>c.name===motion.value)
 action=clip?mixer.clipAction(clip).play():null
 play.disabled=!action;play.textContent='Pause'
}
play.onclick=()=>{if(action){action.paused=!action.paused;play.textContent=action.paused?'Play':'Pause'}}
document.querySelector('#reset').onclick=home
document.querySelector('#rig').onchange=e=>helper.visible=e.target.checked
document.querySelector('#wire').onchange=e=>model.traverse(m=>{if(m.isMesh)m.material.wireframe=e.target.checked})
document.querySelector('#shirt').onchange=e=>model.getObjectByName('crew_tee').visible=e.target.checked
let prev=performance.now()
renderer.setAnimationLoop(now=>{mixer.update(Math.max(0,(now-prev)*.001));prev=now;renderer.render(scene,cam)})
}
main().catch(err=>document.querySelector('main').textContent=err.message)
`,
  },
  bundle: true,
  write: false,
  minify: true,
});
const html = `<!doctype html><html lang="en"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Alex · Morphora</title>
<style>*{box-sizing:border-box}body{margin:0;height:100dvh;display:flex;flex-direction:column;font:15px system-ui;color:#202336;background:radial-gradient(#fff,#dfe4ef)}header,footer{display:flex;align-items:center;flex-wrap:wrap;gap:12px 22px;padding:16px 4%;background:#ffffffb8}header{justify-content:space-between}b{font-size:18px}small{color:#5a6078}main{flex:1;min-height:0;display:grid;place-items:center}canvas{min-height:0;max-height:100%;display:block}footer{justify-content:center}button,select{font:inherit;background:white;border:1px solid #c6cbdc;color:inherit;padding:7px 13px;border-radius:7px;cursor:pointer}button:disabled{opacity:.42}label{cursor:pointer}input{accent-color:#57398b}</style>
<header><b>Morphora &nbsp; / &nbsp; Alex</b><small>Lean · 170 cm · v2 review</small><small>Drag to orbit · Scroll to zoom</small></header>
<main></main><footer><select aria-label="Motion"><option value="">Bind pose</option></select><button id="play" disabled>Pause</button><label><input id="shirt" type="checkbox" checked> T-shirt</label><label><input id="wire" type="checkbox"> Wireframe</label><label><input id="rig" type="checkbox"> Skeleton</label><button id="reset">Reset view</button></footer>
<script type="application/octet-stream" id="glb">${bytes.toString('base64')}</script><script>${js.outputFiles[0].text.replaceAll('</script', '<\\/script')}</script></html>`;
await writeFile(new URL('Alex.html', dir), html);

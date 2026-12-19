// Run from the repository root with Node. Source models retain their original revisions.
import fs from 'node:fs';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

globalThis.self = globalThis;
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend?.();
  }
};
async function output(model, path) {
  const result = await new GLTFExporter().parseAsync(model, {binary:true});
  fs.writeFileSync(path,Buffer.from(result));
}

const cat = new T.Group();
cat.name = 'Orbit';
const pearl = 0xf2f1ff, ink = 0x18162f, lilac = 0x8462d5, gold = 0xff982e, aqua = 0x3afbff;
const palette = new Map();
function part(parent,geo,c,x,y,z) {
  if(!palette.has(c)) palette.set(c,new T.MeshStandardMaterial({
    color:c, roughness:.36, metalness:.15, emissive:c===aqua?0x19acdc:0,
  }));
  const obj = new T.Mesh(geo,palette.get(c));
  obj.material.name = c === pearl ? 'Shell' : c === ink ? 'Frame' : c === lilac ? 'Trim' : c === gold ? 'Accents' : 'Lights';
  obj.position.set(x,y,z);
  parent.add(obj);
  return obj;
}
function oval(parent,c,x,y,z,w,h,d) {
  const o=part(parent,new T.SphereGeometry(1,28,18),c,x,y,z);
  o.scale.set(w,h,d);
  return o;
}
function box(parent,c,x,y,z,w,h,d,r) {
  return part(parent,new RoundedBoxGeometry(w,h,d,4,r),c,x,y,z);
}
function pivot(parent,x,y,z) {
  const p = new T.Group();
  p.position.set(x,y,z);
  parent.add(p);
  return p;
}
// Rounded expedition robot, raised paw and curling segmented tail.
const head=pivot(cat,0,1.41,.05);
head.name='OrbitHead';
head.rotation.z=-.12;
box(head,pearl,0,0,0,1.17,.86,.83,.35);
box(head,lilac,0,-.015,.256,1.09,.686,.39,.19);
box(head,ink,0,-.015,.279,1.04,.631,.41,.20);
for(const s of [-1,1]){
  const ear=pivot(head,s*.393,.38,0);
  ear.name=s===1?'LeftEar':'RightEar';
  ear.rotation.z=-s*.39;
  for(const [c,z,r,h] of [[pearl,0,.226,.53],[lilac,.078,.17,.436],[gold,.112,.121,.33]]) {
    const cone=part(ear,new T.ConeGeometry(r,h,4),c,0,.014,z);
    cone.rotation.y=Math.PI/4;
  }
  oval(head,aqua,s*.203,.015,.484,.054,.105,.018);
  oval(head,pearl,s*.186,.057,.502,.016,.024,.009);
  box(head,gold,s*.304,-.11,.48,.105,.027,.025,.012);
  oval(head,ink,s*.566,0,-.03,.096,.19,.19);
  oval(head,gold,s*.62,0,-.03,.06,.137,.137);
  const lip=part(head,new T.TorusGeometry(.047,.009,8,16,Math.PI),aqua,s*.047,-.087,.486);
  lip.rotation.z=Math.PI;
  const arm=pivot(cat,s*.314,.8,0);
  arm.name=s===1?'WaveArm':'RestArm';
  arm.rotation.z=s*(s===1?2.38:.54);
  oval(arm,ink,0,-.08,0,.13,.19,.13);
  box(arm,lilac,0,-.26,0,.24,.29,.25,.105);
  oval(arm,pearl,0,-.42,.044,.163,.176,.153);
  oval(arm,gold,0,-.426,.185,.073,.061,.018);
  for(let j=-1;j<=1;j++) oval(arm,ink,j*.078,-.52+Math.abs(j)*.03,.156,.03,.033,.02);
  oval(cat,ink,s*.175,.29,0,.125,.19,.135);
  box(cat,pearl,s*.19,.157,.04,.345,.278,.44,.119);
  box(cat,lilac,s*.19,.06,.04,.349,.112,.443,.049);
}
oval(cat,ink,0,.665,0,.355,.385,.296);
box(cat,pearl,0,.655,.054,.64,.57,.55,.211);
part(cat,new T.TorusGeometry(.118,.029,12,36),lilac,0,.67,.33);
oval(cat,aqua,0,.67,.33,.084,.084,.029);
part(cat,new T.TorusGeometry(.31,.088,16,40),gold,0,.96,0).rotation.x=Math.PI/2;
box(cat,gold,-.367,.84,.02,.48,.16,.13,.066).rotation.z=.32;
const tail = new T.CatmullRomCurve3([[0,.47,-.15],[-.52,.42,-.3],[-.91,.59,-.26],[-.93,.93,-.27]].map(p=>new T.Vector3(...p)));
part(cat,new T.TubeGeometry(tail,36,.066,12),ink,0,0,0);
for(let i=1;i<9;i++){
  const p=tail.getPoint(i/9);
  oval(cat,i%2?lilac:pearl,p.x,p.y,p.z,.085,.085,.085);
}
oval(cat,gold,-.93,.93,-.27,.1,.147,.1);
fs.mkdirSync('apps/creator/public/non-human',{recursive:true});
await output(cat,'apps/creator/public/non-human/orbit.glb');

// Alex's existing hair is authored in Head local space. Preserve scalp contact
// and sweep only the free ends outward, anchored at socket_head_top.
const data=fs.readFileSync('review/alex-v2/creator-dev/male_base_v2.glb');
const {scene}=await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'');
const hair=scene.getObjectByName('AlexBody_Hair').clone();
hair.name='Alex_Swept';
hair.position.y=-.2;
const g=hair.geometry.clone();
hair.geometry=g;
const pos=g.attributes.position;
const rgb=new Float32Array(pos.count*3);
for(let i=0;i<pos.count;i++){
  const v=new T.Vector3().fromBufferAttribute(pos,i);
  const lift=T.MathUtils.smoothstep(v.y,.129,.25);
  const outer=T.MathUtils.smoothstep(Math.hypot(v.x,v.z),.072,.122);
  v.x+=lift*.082+v.x*outer*.17;
  v.y+=lift*.034+outer*.024;
  v.z-=lift*.043;
  pos.setXYZ(i,v.x,v.y,v.z);
  const c=new T.Color(0x151931).lerp(new T.Color(0x6486cb),T.MathUtils.smoothstep(v.y,.07,.29));
  c.toArray(rgb,i*3);
}
g.setAttribute('color',new T.BufferAttribute(rgb,3));
g.computeVertexNormals();
g.computeBoundingBox();
g.computeBoundingSphere();
hair.material=new T.MeshStandardMaterial({vertexColors:true,roughness:.76,side:T.DoubleSide});
hair.material.name='mat_hair_alex';
await output(hair,'assets/hair/alex_swept.glb');

import fs from 'node:fs'
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
globalThis.FileReader=class{async readAsArrayBuffer(blob){this.result=await blob.arrayBuffer();this.onloadend()}}
const bytes=fs.readFileSync('review/alex-v2/creator-dev/male_base_v2.glb')
const {scene}=await new GLTFLoader().register(parser=>({name:"geometryOnly",beforeRoot(){parser.json.materials=parser.json.materials.map(()=>({}))}})).parseAsync(Uint8Array.from(bytes).buffer,'')
const body=scene.getObjectByName('AlexBody'),src=body.geometry
scene.getObjectByName('AlexBody_Hair').removeFromParent()
body.removeFromParent()
const dir='assets/shikamaru'
fs.mkdirSync(dir,{recursive:true})
const ink=0x312e39,olive=0x68715c,black=0x211e27,silver=0xd4d1c9
let parts=new Map()
function add(g,c){
 g.deleteAttribute('uv')
 if(!parts.has(c))parts.set(c,[])
 parts.get(c).push(g.index?g.toNonIndexed():g)
}
function box(c,x,y,z,w,h,d){add(new T.BoxGeometry(w,h,d).translate(x,y,z),c)}
function ball(c,x,y,z,w,h,d){add(new T.SphereGeometry(1,24,16).scale(w,h,d).translate(x,y,z),c)}
function rings(c,rows,s=1){
 const g=new T.BufferGeometry(),p=[],ix=[]
 rows.forEach(([y,w,d,x=0,z=0],j)=>{
 for(let i=0;i<32;i++){
 const a=i*Math.PI/16,k=j*32+i,l=j*32+(i+1)%32
 p.push(x*s+w*Math.sin(a),y,z+d*Math.cos(a))
 if(j)ix.push(k-32,l-32,k,k,l-32,l)
 }})
 g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setIndex(ix);g.computeVertexNormals();add(g,c)
}
async function save(id){
 const group=new T.Group();scene.add(group)
 for(const [color,list] of parts){
 const g=mergeGeometries(list),pos=g.attributes.position
 const near=[],p=src.attributes.position
 // In the relaxed bind pose the hand can be closer to thigh gear than the leg.
 const region={vest:/^(Hips|Spine|Chest|UpperChest|Neck)$/,pouch:/^RightUpperLeg$/,straps:/^RightUpperLeg$/,lowerClothing:/Hips|Spine|Leg/,armband:/^Left(Shoulder|UpperArm|LowerArm)$/}[id]
 const samples=[]
 for(let j=0;j<p.count;j++){
   if(region && [0,1,2,3].some(k=>src.attributes.skinWeight.getComponent(j,k)>0 &&
     !region.test(body.skeleton.bones[src.attributes.skinIndex.getComponent(j,k)].name)))continue
   samples.push(j)
 }
 if(!samples.length)throw Error('No matching bind region for '+id)
 for(let i=0;i<pos.count;i++){
 let min=Infinity,n=0
 for(const j of samples){
 const d=(pos.getX(i)-p.getX(j))**2+(pos.getY(i)-p.getY(j))**2+(pos.getZ(i)-p.getZ(j))**2
 if(d<min){min=d;n=j}
 }
 near.push(n)
 }
 function copy(a){
 const attr=new T.BufferAttribute(new a.array.constructor(pos.count*a.itemSize),a.itemSize)
 near.forEach((n,i)=>attr.copyAt(i,a,n));attr.name=a.name;return attr
 }
 for(const key of ['skinWeight','skinIndex'])g.setAttribute(key,copy(src.attributes[key]))
 g.morphTargetsRelative=true;g.morphAttributes.position=src.morphAttributes.position.map(copy)
 const mat=new T.MeshStandardMaterial({color,side:T.DoubleSide,roughness:.88})
 mat.name=id+color
 const m=new T.SkinnedMesh(g,mat);m.name='Field_'+mat.name
 m.bind(body.skeleton,body.bindMatrix);group.add(m)
 }
 fs.writeFileSync(dir+'/'+id+'.glb',new Uint8Array(await new GLTFExporter().parseAsync(scene,{binary:true})))
 group.removeFromParent();parts.clear()
}
rings(ink,[[.84,.148,.104],[1,.13,.095],[1.16,.168,.11],[1.215,.18,.095],[1.26,.123,.08],[1.275,.062,.063],[1.326,.059,.06]])
for(const s of [-1,1])rings(ink,[[.87,.056,.056,.218],[.92,.053,.053,.21],[1,.05,.05,.204],[1.12,.052,.055,.19],[1.2,.061,.06,.172],[1.24,.05,.05,.164],[1.26,.015,.02,.154]],s)
for(const s of [-1,1])ball(ink,s*.136,1.236,0,.083,.043,.067)
await save('upperClothing')
const shell=[[.862,.148,.11],[.874,.163,.12],[.91,.164,.12],[.92,.154,.114],[.944,.162,.117],[1,.15,.11],[1.15,.171,.132],[1.222,.168,.108],[1.265,.133,.094],[1.279,.094,.08],[1.33,.092,.081],[1.335,.078,.069]]
rings(olive,shell)
for(const s of [-1,1]){
 for(let i=0;i<3;i++){
 const x=s*(.046+i*.026)
 box(0x545c4a,x,1.105,.129-i*.005,.025,.112,.031)
 box(0x3f4537,x,1.11,.146-i*.005,.026,.013,.006)
 }
 ball(olive,s*.119,1.244,.024,.073,.042,.081)
 ball(silver,s*.119,1.242,.105,.006,.006,.004)
}
for(let i=1;i<shell.length;i++){
 const [y,,z]=shell[i-1], [end,,depth]=shell[i]
 add(new T.BoxGeometry(.006,Math.hypot(end-y,depth-z)+.001,.005).rotateX(Math.atan2(depth-z,end-y)).translate(0,(y+end)/2,(z+depth)/2+.001),silver)
}
ball(0xb53842,0,1.175,-.13,.056,.056,.014)
add(new T.TubeGeometry(new T.CatmullRomCurve3(Array.from({length:60},(_,i)=>new T.Vector3(.0008*i*Math.cos(i*.17),1.175+.0008*i*Math.sin(i*.17),-.144))),64,.002,6),black)
await save('vest')
rings(ink,[[.742,.153,.1],[.82,.162,.111],[.918,.15,.104]])
for(const s of [-1,1])rings(ink,[[.323,.055,.06,.08,-.01],[.35,.056,.061,.08,-.01],[.36,.073,.071,.08,-.01],[.4,.065,.07,.08],[.46,.061,.065,.08],[.49,.069,.065,.08],[.52,.063,.066,.08],[.6,.071,.083,.08],[.72,.081,.096,.08],[.79,.082,.1,.079],[.84,.07,.087,.073]],s)
await save('lowerClothing')
for(const y of [.62,.68])rings(silver,[[y,.079,.096,-.08],[y+.026,.081,.1,-.08]])
await save('straps')
box(black,-.17,.646,0,.033,.148,.078);box(ink,-.176,.687,0,.038,.04,.083)
await save('pouch')
rings(black,[[1.063,.059,.063,.197],[1.131,.061,.064,.19]])
box(silver,.222,1.097,.058,.062,.05,.012)
add(new T.TorusGeometry(.014,.002,6,24).translate(.222,1.097,.066),black)
await save('armband')
for(const s of [-1,1]){
 ball(black,s*.076,.01,.066,.065,.014,.142)
 rings(ink,[[.024,.057,.091,.076,.036],[.078,.058,.101,.076,.04],[.102,.04,.049,.076],[.119,.045,.05,.076],[.15,.044,.049,.076]],s)
}
await save('footwear')
for(const s of [-1,1])ball(silver,s*.079,1.404,.024,.006,.006,.006)
await save('studs')
// Crossed bias strips leave open diamonds so skin tint shows through.
for(const side of [-1,1])for(const arm of [true,false]){
 const rows=arm?[[.765,.228,.028,.031,0],[.81,.225,.035,.037,0],[.88,.217,.044,.043,0]]:[[.14,.076,.031,.037,-.006],[.23,.079,.04,.045,-.009],[.33,.08,.053,.058,-.012]]
 for(const sign of [-1,1])for(let i=0;i<10;i++){
 const points=[]
 for(let k=0;k<=20;k++){
 const j=k<10?0:1,t=k/10-j
 const [y,x,w,d,z]=rows[j].map((v,n)=>T.MathUtils.lerp(v,rows[j+1][n],t))
 const a=i*Math.PI/5+sign*k*.19
 points.push(new T.Vector3(side*x+w*Math.sin(a),y,z+d*Math.cos(a)))
 }
 add(new T.TubeGeometry(new T.CatmullRomCurve3(points),20,.00095,3),ink)
 }
}
await save('mesh')
const cap=new T.SphereGeometry(1,64,28,0,Math.PI*2,0,Math.PI/2)
const v=cap.attributes.position
for(let i=0;i<v.count;i++){
 const a=Math.atan2(v.getX(i),v.getZ(i)),t=Math.acos(v.getY(i))/1.571
 const b=t*(1.9-.67*Math.cos(a)+.065*(i%2?1:-1)*t**5)
 v.setXYZ(i,.098*Math.sin(a)*Math.sin(b),1.462+.129*Math.cos(b),.005+.112*Math.cos(a)*Math.sin(b))
}
cap.computeVertexNormals();add(cap,black)
const root=new T.Vector3(0,1.555,-.082)
for(let i=0;i<11;i++){
 const a=i*2.4,d=new T.Vector3(.105*Math.sin(a),.098+.087*Math.cos(a),-.155+.045*Math.cos(a))
 const g=new T.CylinderGeometry(.001,.043,d.length(),7)
 g.rotateX(Math.PI/2);g.lookAt(d);g.translate(...root.clone().addScaledVector(d,.5).toArray());add(g,i%2?black:0x191721)
}
ball(silver,0,1.554,-.083,.049,.042,.039)
await save('hair')

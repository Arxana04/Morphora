import {it,expect} from 'vitest';
import {readFileSync,writeFileSync} from 'node:fs';
import {SphereGeometry,type BufferGeometry} from 'three';
import {HairField,transferHair,buildHair,buildUniversalHair,universalHairPresets,projectHair,silhouetteOverlap} from '@character-studio/hair-design';
import {turnaroundPanels,analyzeHeadSheet,headOrder} from '../../apps/creator/src/photo/headSheet';
import {analyzePhoto} from '../../apps/creator/src/photo/analyze';
import {hairDesignFrom} from '../../apps/creator/src/photo/character';
import {measureHair} from '../../apps/creator/src/photo/measure';
import {reconstructPhotoHair,type HairView} from '../../apps/creator/src/photo/referenceHair';
import {drawFace,encodePng} from '../fixtures/drawn-face';
const dir=process.env.HAIR_AUDIT;
it.runIf(dir)('records fixed camera comparison for supplied sheets and additional cuts',()=>{
 const sphere=new SphereGeometry(.092,24,18).translate(0,.09,0);
 const field=new HairField({positions:sphere.getAttribute('position').array,indices:sphere.index!.array,head:Array(sphere.index!.count/3).fill(1)});
 const boxes:Record<string,number[][]>={
 zoro:[[96,98,63,75],[292,97,71,77],[472,95,73,74],[658,96,67,75],[839,94,76,79],[1015,95,73,78]],
 gaby:[[405,43,78,79],[584,43,85,77],[751,45,86,72],[941,39,89,80],[1143,44,84,73],[1327,42,91,78]]};
 const results=[];
 for(const name of [...Object.keys(boxes),...Object.keys(universalHairPresets),'shortStraight','sideSwept','asymmetric']){
 const start=performance.now();
 let views:HairView[];
 if(boxes[name]){
 const bytes=readFileSync((process.env.HAIR_AUDIT_INPUT??dir)+'/'+name+'-input.rgb'),data=new Uint8ClampedArray(1536*1024*4).fill(255);
 expect(bytes.length).toBe(1536*1024*3);
 for(let i=0;i<bytes.length;i++)data[4*Math.floor(i/3)+i%3]=bytes[i]!;
 const panels=turnaroundPanels({width:1536,height:1024,data})!;
 expect(panels.bodies).toHaveLength(6);
 expect(panels.heads).toHaveLength(6);
 expect(panels.bodies.every(p=>p.height>380&&p.y+p.height<700)).toBe(true);
 const detected=analyzeHeadSheet({width:1536,height:1024,data},panels.heads,name);
 expect(detected.views[0]?.goggles!==undefined).toBe(name==='gaby');
 expect(panels.portrait.width).toBeGreaterThan(panels.heads[0]!.width);
 views=analyzeHeadSheet({width:1536,height:1024,data},boxes[name]!.map(([x,y,width,height])=>({x:x!,y:y!,width:width!,height:height!})),name).views;
 }else{
 const blueprint=(universalHairPresets[name]??universalHairPresets.mediumLayered)!();
 if(!universalHairPresets[name])for(const r of blueprint.regions){r.length=name==='shortStraight'?.065:name==='asymmetric'&&r.azCenterDeg<0?.29:.12;if(name==='sideSwept')r.azCenterDeg+=15;}
 const source=buildUniversalHair(blueprint,field).geometry;
 views=headOrder.map(view=>({view,mask96:projectHair(source,view,96,true).mask,source:name,unit:19.2,roll:0,confidence:1,onHead:true}));
 }
 const front=views[0]!;
 const shape=measureHair(front.mask96!,96,96,{x:48,y:40.32,roll:0,turn:0,unit:19.2,width:34,method:'skin area',confidence:1,eyes:[]},new Float32Array(96*96*3));
 const analysis=analyzePhoto(drawFace({cut:'short'})).analysis;
 analysis.hair.shape.value=shape;
 const design=hairDesignFrom(analysis);
 const legacy=buildHair(design,field).geometry;
 const measure=(geometry:BufferGeometry)=>views.map(v=>silhouetteOverlap(projectHair(geometry,v.view,96,true).mask,v.mask96!));
 const path=dir+'/'+name;
 const converted=transferHair(design,field,universalHairPresets.mediumLayered!());
 const native=buildUniversalHair(converted,field).geometry;
 expect(measure(native)).toEqual(measure(legacy));
 const shots=[legacy,native];
 const row:Record<string,unknown>={name,style:design.style,legacy:measure(legacy),transfer:measure(native),shape,design};
 if(boxes[name]){
 const draft=reconstructPhotoHair(views)!.blueprint;
 const g=buildUniversalHair(draft,field).geometry;
 shots.push(g);row.draft=draft;row.uhe=measure(g);
 }
 const width=6*192,height=(shots.length+1)*192,data=new Uint8ClampedArray(width*height*4);
 views.forEach((v,j)=>{
 const layers=shots.map(g=>projectHair(g,v.view,192,true));
 for(let i=0;i<192*192;i++){
 const x=i%192,y=Math.floor(i/192),p=4*(width*y+j*192+x);
 data.set(v.mask96![Math.floor(y/2)*96+Math.floor(x/2)]?[183,161,210,255]:[21,20,30,255],p);
 layers.forEach(({depth},k)=>{
 const z=depth[i]!,c=Number.isFinite(z)?Math.max(62,Math.min(232,160+2400*(depth[i+1]!-z)+3200*(depth[i+192]!-z))):0;
 data.set(c?[c,c,c,255]:[21,20,30,255],p+4*width*192*(k+1));});
 }});
 writeFileSync(path+'.png',encodePng({width,height,data}));
 shots.forEach((g,i)=>writeFileSync(path+i+'.json',JSON.stringify(g.toJSON())));
 row.ms=performance.now()-start;results.push(row);writeFileSync(dir+'/results.json',JSON.stringify(results));
 }
},180000);

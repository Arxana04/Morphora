import { expect, it } from 'vitest';
import { readFileSync,writeFileSync } from 'node:fs';
import { SphereGeometry } from 'three';
import { diagnosticRows } from '../../apps/creator/src/photo/hairDiagnostics';
import { universalHairDesignSchema } from '@character-studio/shared-types';
import { silhouetteOverlap, buildHull, buildUniversalHair, HairField, projectHair } from '@character-studio/hair-design';
import { readHeadSheet } from '../../apps/creator/src/photo/headSheet';
import { encodePng } from '../fixtures/drawn-face';

it('rejects a missing or featureless head instead of picking a preset',()=>{
  expect(()=>readHeadSheet({width:64,height:64,data:new Uint8Array(64*64*4)},[{x:0,y:0,width:64,height:64}],'blank')).toThrow(/contrast/);
});

it.runIf(process.env.UHE_SHEET_RGB)('measures the supplied turnaround in sheet order',()=>{
  const input=readFileSync(process.env.UHE_SHEET_RGB!);
  const data=new Uint8Array(1536*1024*4);
  expect(input.length).toBe(1536*1024*3);
  for(let i=0;i<input.length/3;i++) {
    data[4*i]=input[3*i]!; data[4*i+1]=input[3*i+1]!; data[4*i+2]=input[3*i+2]!; data[4*i+3]=255;
  }
  const boxes=[[405,43,78,79],[584,43,85,77],[751,45,86,72],[941,39,89,80],[1143,44,84,73],[1327,42,91,78]]
    .map(([x,y,width,height])=>({x:x!,y:y!,width:width!,height:height!}));
  const start=performance.now();
  const {views,result}=readHeadSheet({width:1536,height:1024,data},boxes,'character.png');
  const ms=performance.now()-start;
  const sphere=new SphereGeometry(0.092,24,18).translate(0,0.09,0);
  const field=new HairField({positions:[...sphere.attributes.position!.array],indices:[...sphere.index!.array],head:Array(sphere.index!.count/3).fill(1)});
  const built=buildUniversalHair(result.blueprint,field);
  const size=192,width=size*6,height=size*2, pixels=new Uint8ClampedArray(width*height*4);
  views.forEach((view,i)=>{
    const {depth}=projectHair(built.geometry,view.view,size,true);
    depth.forEach((z,k)=>{
      const x=k%size,y=Math.floor(k/size), p=4*(y*width+i*size+x);
      const inside=view.mask96![Math.floor(y/2)*96+Math.floor(x/2)];
      pixels.set(inside?[191,172,201,255]:[22,20,32,255],p);
      const light=Math.max(0,Math.min(1,0.55+(depth[k+1]!-z)*52+(depth[k+size]!-z)*75));
      pixels.set(Number.isFinite(z)?[64+light*138,46+light*123,72+light*134,255]:[22,20,32,255],p+width*size*4);
    });
  });
  const path=process.env.UHE_REPORT;
  if (path) {
    writeFileSync(path+'.png',encodePng({width,height,data:pixels}));
    writeFileSync(path+'.json',JSON.stringify(result.blueprint,null,2));
    const hull=buildHull(views,80);
    const table=new Uint8ClampedArray(576*864*4);
    views.forEach((v,j)=>diagnosticRows(v,hull,result).forEach((frame,r)=>{
      for(let y=0;y<96;y++) table.set(frame.subarray(y*384,(y+1)*384),((r*96+y)*576+j*96)*4);
    }));
    writeFileSync(path+'-inspection.png',encodePng({width:576,height:864,data:table}));
    let baseline:number[]|undefined;
    if(process.env.UHE_BASELINE) {
      const old=universalHairDesignSchema.parse(JSON.parse(readFileSync(process.env.UHE_BASELINE,'utf8')));
      const v2=buildUniversalHair(old,field);
      baseline=views.map(v=>silhouetteOverlap(projectHair(v2.geometry,v.view,96,true).mask,v.mask96!));
      v2.geometry.dispose();
    }
    const fit={baseline,...result.proxyFit,views:result.proxyFit!.views.map(({projection,depth,...v})=>v)};
    writeFileSync(path+'-trace.json',JSON.stringify({boxes,ms,triangles:built.triangles,views:views.map(({mask96,source96,unknown96,...v})=>v),fit},null,2));
  }
  expect(result.blueprint.reconstruction?.solver).toBe(3);
  expect(result.blueprint.masses.length).toBeGreaterThan(0);
  expect(result.proxyFit!.history.every((v,i,h)=>!i || v>=h[i-1]!)).toBe(true);
  expect(result.proxyFit!.views.some(v=>v.after>v.before)).toBe(true);
  expect(result.blueprint.locks.every(l=>l.root && l.segments && l.controlPoints.length>=4)).toBe(true);
  expect(universalHairDesignSchema.parse(JSON.parse(JSON.stringify(result.blueprint)))).toEqual(result.blueprint);
  expect(result.draft).toBe(true);
  expect(result.resemblance).toBeNull();
  expect(built.geometry.attributes.position!.array.every(Number.isFinite)).toBe(true);
  expect(result.proxyFit?.views.length).toBe(6);
  expect(result.proxyFit!.trials).toBeGreaterThan(0);
  views.forEach((v,i)=>{
    const actual=projectHair(built.geometry,v.view,96,true).mask;
    expect(silhouetteOverlap(actual,v.mask96!)).toBeCloseTo(result.proxyFit!.views[i]!.after,10);
  });
  for(const bound of result.proxyFit!.fixed){
    const pair=result.proxyFit!.views.filter(m=>m.view===bound.a||m.view===bound.b);
    expect(Math.min(...pair.map(m=>m.after))).toBeLessThanOrEqual(bound.ceiling);
  }
  expect(result.blueprint.locks.length).toBeGreaterThan(0);
  expect(result.blueprint.bundles.length).toBe(1);
  built.geometry.dispose();sphere.dispose();
},60000);

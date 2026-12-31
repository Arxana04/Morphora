import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { SphereGeometry, type Mesh } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { buildUniversalHair, HairField, projectHair, reconstructHairFromViews, silhouetteOverlap, yawDegrees, type ReferenceViewName } from '@character-studio/hair-design';
import { observeHair } from '../../apps/creator/src/photo/referenceHair';
import { encodePng } from '../fixtures/drawn-face';

it.each(['gaby_half_tied_v1','short_layered_v2','windswept_layered_v1'])('recovers independently editable anchored locks from six isolated projections of %s', async (asset) => {
  const bytes=readFileSync('assets/hair/hair_'+asset+'.glb');
  const gltf=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'');
  const source=mergeGeometries(gltf.scene.getObjectsByProperty('isMesh',true).map(n=>(n as Mesh).geometry));
  const size=192, unit=size/5, views=Object.keys(yawDegrees) as ReferenceViewName[];
  const frames=views.map(view=>projectHair(source,view,size));
  const start=performance.now();
  const obs=views.map((view,i)=>observeHair(view,view,frames[i]!.mask,size,{
    x:size/2,y:2.1*unit,unit,roll:0,turn:0,eyes:[],confidence:1,width:2*unit,method:'skin area',
  },1)!);
  for (const view of obs) view.onHead=false;
  const result=reconstructHairFromViews(obs);
  const design=result.blueprint;
  expect(design.locks.length).toBeGreaterThan(3);
  expect(new Set(design.locks.map(l=>l.id)).size).toBe(design.locks.length);
  expect(design.locks.every(l=>l.root && l.controlPoints.length>2)).toBe(true);
  expect(reconstructHairFromViews(Array(6).fill(obs[0])).draft).toBe(true);
  const sphere=new SphereGeometry(0.092,24,18).translate(0,0.09,0);
  const field=new HairField({positions:[...sphere.attributes.position!.array],indices:[...sphere.index!.array],head:Array(sphere.index!.count/3).fill(1)});
  const built=buildUniversalHair(design,field);
  const ms=performance.now()-start;
  const after=views.map(view=>projectHair(built.geometry,view,size));
  const scores=frames.map((f,i)=>silhouetteOverlap(f.mask,after[i]!.mask));
  expect(scores.every(v=>v>0 && v<=1)).toBe(true);
  expect(result.proxyFit?.views).toHaveLength(6);
  if(asset==='gaby_half_tied_v1') expect(design.bundles.length).toBeGreaterThan(0);
  expect(design.reconstruction?.solver).toBe(3);
  expect(built.geometry.attributes.position!.array.every(Number.isFinite)).toBe(true);
  expect(result.resemblance).toBeNull();
  if (process.env.UHE_REPORT) {
    const width=size*6, height=size*2, data=new Uint8ClampedArray(width*height*4);
    [...frames,...after].forEach(({depth},j)=>depth.forEach((z,k)=>{
      const x=k%size,y=Math.floor(k/size);
      const p=4*((Math.floor(j/6)*size+y)*width+j%6*size+x);
      const dx=depth[k+1]!-z,dy=depth[k+size]!-z;
      const light=Number.isFinite(z) ? Math.max(0,Math.min(1,0.56+dx*42+dy*76)) : 0;
      data.set(Number.isFinite(z)?[72+light*137,55+light*124,60+light*121,255]:[21,22,32,255],p);
    }));
    const prefix=process.env.UHE_REPORT+'-'+asset;
    writeFileSync(prefix+'.png',encodePng({width,height,data}));
    const proxyFit={...result.proxyFit,views:result.proxyFit!.views.map(({projection,depth,...v})=>v)};
    writeFileSync(prefix+'.json',JSON.stringify({views,scores,proxyFit,ms,triangles:built.triangles,design},null,2));
  }
  built.geometry.dispose();
  source.dispose();
  sphere.dispose();
},60000);

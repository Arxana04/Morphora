import {it,expect} from 'vitest';
import {buildHull,projectHull,yawDegrees,silhouetteOverlap} from '@character-studio/hair-design';
import {analyzeHeadSheet} from '../../apps/creator/src/photo/headSheet';
import {readFileSync,writeFileSync} from 'node:fs';
import {encodePng} from '../fixtures/drawn-face';
it.runIf(process.env.UHE_SHEET_RGB)('projects the intermediate hair volume',()=>{
 const rgb=readFileSync(process.env.UHE_SHEET_RGB!),data=new Uint8Array(1536*1024*4).fill(255);
 for(let i=0;i<rgb.length;i++) data[Math.floor(i/3)*4+i%3]=rgb[i]!;
 const boxes=[[405,43,78,79],[584,43,85,77],[751,45,86,72],[941,39,89,80],[1143,44,84,73],[1327,42,91,78]].map(([x,y,width,height])=>({x:x!,y:y!,width:width!,height:height!}));
 const views=analyzeHeadSheet({width:1536,height:1024,data},boxes,'sheet').views;
 const h=buildHull(views,80), pixels=new Uint8ClampedArray(576*192*4);
 const scores=views.map((v,j)=>{
 const a=projectHull(h,yawDegrees[v.view],v.view==='back');
 a.mask.forEach((m,i)=>{
 const p=4*(Math.floor(i/96)*576+j*96+i%96);
 pixels.set(v.mask96![i]?[215,199,246,255]:[24,20,33,255],p);
 pixels.set(m===3?[125,199,230,255]:m===2?[186,134,90,255]:[24,20,33,255],p+576*96*4);
 });
 return silhouetteOverlap(a.mask,v.mask96!);
 });
 expect(scores).toHaveLength(6);
 if(process.env.UHE_REPORT) writeFileSync(process.env.UHE_REPORT+'-hull.png',encodePng({width:576,height:192,data:pixels}));
},60000);

it('does not inflate confidence by duplicating views or treating occlusions as negatives',()=>{
 const mask=new Uint8Array(96*96).fill(1);
 const missing=new Uint8Array(mask.length);
 const views=(['front','right','left45','left','back'] as const).map(view=>({view,mask96:mask,confidence:1}));
 const A=buildHull(views,24);
 const B=buildHull([...views,...views],24);
 expect(B.cells).toEqual(A.cells);
 const C=buildHull([...views,{view:'right45',mask96:missing,unknown96:mask,confidence:1}],24);
 expect(C.cells).toEqual(A.cells);
 const noisy=buildHull([...views,{view:'right45',mask96:missing,confidence:1}],24);
 expect(noisy.cells.filter(c=>c>=2).length).toBe(A.cells.filter(c=>c>=2).length);
 expect(buildHull([views[0]!],24).cells.some(c=>c>=2)).toBe(false);
 expect(buildHull([],24).cells.some(c=>c>=2)).toBe(false);
 expect(()=>buildHull([],256)).toThrow();
});

it('follows asymmetric evidence with opposite profile projections',()=>{
 const mask=new Uint8Array(9216);
 for(let y=14;y<62;y++) for(let x=12;x<42;x++) mask[y*96+x]=1;
 const h=buildHull([{view:'front',confidence:1,mask96:mask},{view:'back',confidence:1,mask96:mask}],48);
 const front=projectHull(h,0,false,false);
 expect(front.mask.some(Boolean)).toBe(true);
 expect(front.mask.every((m,k)=>!m||k%96<48)).toBe(true);
 const rear=projectHull(h,180,false,false);
 expect(rear.mask.every((m,k)=>!m||k%96>48)).toBe(true);
});

it('rejects a single failed view and never grants approval from a proxy',async()=>{
  const {reconstructionGuard}=await import('@character-studio/hair-design');
  const scores=(['front','left45','left','back','right','right45'] as const).map(view=>({view,after:1}));
  expect(reconstructionGuard(scores).status).toBe('unverified');
  expect(reconstructionGuard(scores.slice(1)).missing).toEqual(['front']);
  scores[2]!.after=0.899;
  expect(reconstructionGuard(scores)).toMatchObject({status:'failed',failed:['left']});
  scores[2]!.after=NaN;
  expect(reconstructionGuard(scores).status).toBe('failed');
});

it('bounds opposing projections without counting hidden pixels against the other camera',async()=>{
  const {opposedViews}=await import('../../packages/hair-design/src/opposedViews');
  const front=new Uint8Array(9216),back=new Uint8Array(9216);
  front[5]=back[5]=1;
  front[6]=1;
  back[8]=1;
  const pair=[{view:'front' as const,mask96:front,confidence:1,onHead:true},
    {view:'back' as const,mask96:back,confidence:1,onHead:true}];
  expect(opposedViews(pair)[0]).toMatchObject({conflicts:2,ceiling:2/3});
  front[38*96+48]=1;
  expect(opposedViews(pair)[0]?.conflicts).toBe(2);
  const forced=new Uint8Array(9216);
  forced[9]=1;
  expect(opposedViews(pair,[forced,forced])[0]!.ceiling).toBeLessThan(2/3);
});

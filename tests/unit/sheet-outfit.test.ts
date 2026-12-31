import {readSheetClothing} from '../../apps/creator/src/photo/sheetClothing';
import {outfitDesignSchema} from '@character-studio/shared-types';
import {analyzePhoto} from '../../apps/creator/src/photo/analyze';
import {drawFace} from '../fixtures/drawn-face';
import {expect,it} from 'vitest';
import {readFileSync,writeFileSync} from 'node:fs';
import {turnaroundPanels} from '../../apps/creator/src/photo/headSheet';
const root=process.env.SHEET_INPUT;
for(const name of ['zoro','gaby'])it.runIf(root)('measures '+name+' clothes from all panels',()=>{
 const rgb=readFileSync(root+'/'+name+'-input.rgb');
 const data=new Uint8ClampedArray(1536*1024*4).fill(255);
 for(let i=0;i<rgb.length;i++)data[i+Math.floor(i/3)]=rgb[i]!;
 const pixels={data,width:1536,height:1024};
 const panels=turnaroundPanels(pixels)!;
 expect(panels.bodies).toHaveLength(6);
 const result=readSheetClothing(pixels,panels,name,analyzePhoto(drawFace({})).analysis.outfit);
 expect(result.sheet?.views).toHaveLength(6);
 expect(result.sheet!.views.every(v=>v.masks.trousers?.length&&v.masks.shoes?.length)).toBe(true);
 const {top,bottom,shoes,equipment}=outfitDesignSchema.parse(result.design);
 expect(bottom?.kind).toBe('trousers');
 expect(bottom!.length).toBeGreaterThan(.8);
 expect(shoes?.kind).toBe('boots');
 expect(parseInt(shoes!.color.slice(1,3),16)).toBeLessThan(80);
 if(name==='zoro'){
   expect(top?.kind).toBe('shirt');
   expect(top!.sleeve).toBeGreaterThan(.05);
   expect(top!.sleeve).toBeLessThan(.35);
   expect(parseInt(top!.color.slice(1,3),16)).toBeGreaterThan(195);
   expect(parseInt(top!.sashColor!.slice(3,5),16)).toBeGreaterThan(parseInt(top!.sashColor!.slice(1,3),16));
   expect(result.sheet?.earrings?.count).toBe(3);
   expect(equipment?.filter(e=>e.kind==='sheathedSword')).toHaveLength(3);
   expect(new Set(equipment!.map(e=>e.color)).size).toBe(3);
 }else{
   expect(top?.kind).toBe('jacket');
   expect(top?.innerColor).toBeTruthy();
   expect(equipment?.map(e=>e.kind)).toContain('belt');
   expect(equipment?.map(e=>e.kind)).not.toContain('sheathedSword');
 }
 writeFileSync(root+'/'+name+'-detected.json',JSON.stringify(result));
 writeFileSync(root+'/'+name+'-panels.json',JSON.stringify(panels));
});

it('does not create assets from blank panels or partial sets',()=>{
 const image={data:new Uint8ClampedArray(400*240*4).fill(255),width:400,height:240};
 const portrait={x:0,y:0,width:60,height:160};
 const prior=analyzePhoto(drawFace({})).analysis.outfit;
 for(const n of [1,6]){
   const bodies=Array.from({length:n},(_,i)=>({...portrait,x:i*60}));
   expect(readSheetClothing(image,{bodies,portrait},'blank',prior)).toBe(prior);
 }
});

it.each([
  ['#457DA1','#282738','#593640','#171923'],
  ['#DBE6E5','#435C8B','#271E32','#F2F3F4'],
  ['#464551','#42434A','#211D29','#20202C'],
])('keeps the %s shirt separate from similar colors without inventing equipment',(shirt,legs,boots,bg)=>{
 const width=600,height=320,data=new Uint8ClampedArray(width*height*4);
 const paint=(x:number,y:number,c:string)=>{
   const rgb=parseInt(c.slice(1),16);
   data.set([rgb>>16,(rgb>>8)&255,rgb&255,255],4*(y*width+x));
 };
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
   const u=((x%100)+.5)/100,v=y/300;
   const dx=Math.abs(u-.5);
   let c=bg;
   if(dx<.33&&v>.18&&v<.39)c=shirt;
   if(dx<.26&&v>=.39&&v<.82)c=legs;
   if(dx<.3&&v>=.82&&v<.97)c=boots;
   paint(x,y,c);
 }
 const bodies=Array.from({length:6},(_,i)=>({x:100*i,y:0,width:100,height:300}));
 const result=readSheetClothing({width,height,data},{bodies,portrait:{x:0,y:0,width:0,height:0}},'test',analyzePhoto(drawFace({})).analysis.outfit);
 expect(result.design.top?.color.toUpperCase()).toBe(shirt);
 expect(result.design.bottom?.color.toUpperCase()).toBe(legs);
 expect(result.design.shoes?.color.toUpperCase()).toBe(boots);
 expect(result.design.equipment).toBeUndefined();
 expect(result.design.top?.sashColor).toBeUndefined();
});

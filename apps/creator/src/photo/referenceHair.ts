import { analyzeHairFlow, reconstructHairFromViews, type ReferenceHairObservation } from '@character-studio/character-assembler';
import type { PhotoAnalysis } from './analyze';
import { fromHead, toHead, type FaceFrame } from './regions';
import { hairPigment, isCropped } from './character';

export type HairView = ReferenceHairObservation & { source: string; source96?:Uint8ClampedArray; unit: number; roll: number };

export function observeHair(source: string, view: HairView['view'], mask: Uint8Array, width: number,
  face: FaceFrame, confidence: number, shape?: PhotoAnalysis['hair']['shape']['value']): HairView | null {
  if (face.unit < 5 || !(confidence > 0)) return null;
  const columns = Array.from({length: 65}, () => [] as number[]);
  let top = Infinity, bottom = -Infinity, left = Infinity, right = -Infinity;
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    const [x,y] = toHead(face, i % width, Math.floor(i / width));
    if (Math.abs(x) > 2 || y < -2.5 || y > 5) continue;
    top = Math.min(top,y);
    bottom = Math.max(bottom,y);
    if (y < 0.4) {
      left = Math.min(x,left);
      right = Math.max(x,right);
    }
    if (view !== 'front' || Math.abs(x) > 0.6 || y < 0.2) columns[Math.round(x*16)+32]!.push(y);
  }
  if (top > -0.4 || right-left < 0.5) return null;
  const silhouettePoints: [number,number][] = [];
  columns.forEach((ys,i) => {
    if (ys.length < 2) return;
    ys.sort((a,b) => a-b);
    silhouettePoints.push([(i-32)/16,ys[Math.floor(ys.length*0.97)]!]);
  });
  if (silhouettePoints.length < 5) return null;
  const mask96 = new Uint8Array(96*96);
  for (let i=0;i<mask96.length;i++) {
    const p=fromHead(face, (i%96-48)/19.2, Math.floor(i/96)/19.2-2.1);
    const x=Math.round(p.x), y=Math.round(p.y);
    if (x>=0 && x<width && mask[y*width+x]) mask96[i]=1;
  }
  const observation: HairView = {
    source, view, mask96, onHead:true, confidence, unit: face.unit, roll: face.roll, silhouettePoints,
    relativeLength: (bottom-top)/2, widthRatio: Math.max(0.8,(right-left)/1.8),
    crownLiftRatio: Math.min(1,Math.max(0,-top-1.1)),
  };
  // A compact tie can separate above the ears and rejoin before the jaw.
  if (view === 'left' || view === 'right') {
    let first=-1, run=0;
    for (let y=20;y<61;y++) {
      let x=0;
      const at=(u:number)=>mask96[y*96+(view==='left'?95-u:u)];
      while (x<96 && !at(x)) x++;
      const start=x;
      while (x<96 && at(x)) x++;
      const end=x;
      while (x<96 && !at(x)) x++;
      if (start<27 && end-start>=3 && x-end>=2 && x<48) {
        if (!run) first=y;
        if (++run>=6) {
          observation.tieLocation={azDeg:180,elDeg:Math.max(-30,Math.min(60,(41-first)*2.7)),compact:bottom<2};
          break;
        }
      } else run=0;
    }
  }
  if (shape) {
    observation.cropped=isCropped(shape);
    observation.shape=structuredClone(shape);
    observation.jagged=shape.jagged;
    observation.dropDifference=shape.drop[0]-shape.drop[1];
    const gaps = shape.fringe.map((v,i) => v === null ? 2 : v - Math.abs(i-10)*0.015);
    observation.fringeCoverage = shape.fringe.filter(v => v !== null && v<=0.66).length / shape.fringe.length;
    if (observation.fringeCoverage > 0.25) observation.partingOffset = gaps.indexOf(Math.max(...gaps))/10-1;
    // A wide pair of side locks alone is insufficient evidence of a tie.
    const separated=([-1,1] as const).every(sign=>{
      let run=0;
      for(let y=26;y<70;y++){
        let gap=0;
        for(let dx=15;dx<=38;dx++){
          if(!mask96[y*96+48+dx*sign]) gap++;
          else if(gap>=3) break;
          else gap=0;
          if(dx===38) gap=0;
        }
        run=gap>=3?run+1:0;
        if(run>=6) return true;
      }
      return false;
    });
    if (!observation.cropped && shape.tails.every(Boolean) && separated) observation.ambiguousTie = true;
  }
  return observation;
}

/** Sample the same face frame as the stored silhouette, including roll. */
export function observeFlow(view:HairView,rgba:ArrayLike<number>,width:number,face:FaceFrame) {
  const source=new Uint8ClampedArray(9216*4);
  for(let k=0;k<9216;k++){
    const p=fromHead(face,(k%96-48)/19.2,Math.floor(k/96)/19.2-2.1);
    const x=Math.round(p.x),y=Math.round(p.y);
    if(x<0||x>=width||y<0||y>=rgba.length/(4*width)) continue;
    for(let c=0;c<4;c++) source[4*k+c]=rgba[4*(y*width+x)+c]!;
  }
  if(view.view==='front') view.goggles=detectCrownGoggles(source);
  const flow=analyzeHairFlow(source,view.mask96!,96,96);
  const {dominantFlowDeg,flowCoherence,highlightOrientationDeg,sideSweepRatio,partingWidth,napeTipCount}=flow;
  Object.assign(view,{dominantFlowDeg,flowCoherence,highlightOrientationDeg,sideSweepRatio,partingWidth,napeTipCount});
  view.partingOffset??=flow.partingOffset;
  const edges:number[]=[];
  for(let y=36;y<96;y+=3){
    const row=view.mask96!.subarray(y*96,y*96+96);
    const l=row.indexOf(1);
    if(l>=0) edges.push(row.lastIndexOf(1)-l);
  }
  view.waveCount=edges.filter((x,i)=>i>0&&i<edges.length-1&&x-edges[i-1]!>=2&&x-edges[i+1]!>=2).length;
}

export function reconstructPhotoHair(views: HairView[],options?:Parameters<typeof reconstructHairFromViews>[1]) {
  if (!views.some(v => v.view === 'front')) return null;
  // A close-up and a full figure often share an angle. Give that camera
  // one vote, using the best supported observation for its direction.
  const byView=new Map<HairView['view'],HairView>();
  const quality=(v:HairView)=>Math.sqrt(v.unit)*v.confidence;
  for(const view of views){
    const current=byView.get(view.view);
    if(!current || quality(view)>quality(current)) byView.set(view.view,view);
  }
  const result = reconstructHairFromViews([...byView.values()],{plan:true,id:globalThis.crypto.randomUUID(),...options});
  return result.blueprint.locks.length ? result : null;
}

export function tintPhotoHair(result: ReturnType<typeof reconstructPhotoHair>, analysis: PhotoAnalysis) {
  if (!result) return null;
  const {base,tip} = analysis.hair;
  const colors = {base:hairPigment(base.value), tip:hairPigment(tip.value ?? base.value)};
  const material = {...result.blueprint.material, highlightIntensity:result.blueprint.cropFit?result.blueprint.material.highlightIntensity:.12, baseColor:colors.base, rootColor:result.blueprint.cropFit?hairPigment(colors.base,1.32):colors.base, tipColor:colors.tip, accentColor:colors.tip};
  const design=structuredClone(result.blueprint);
  design.material=material;
  const gradient=design.construction?.operations.find(o=>o.op==='applyColorGradient');
  if(gradient) gradient.params={base:colors.base,root:material.rootColor,tip:colors.tip};
  return design;
}

/** Recover connected locks below the face crop. Reject growth across broad
 * clothing or background, and leave the wardrobe reader's mask untouched. */
export function extendHairMask(mask:Uint8Array, rgba:ArrayLike<number>, width:number, face:FaceFrame){
  const out=mask.slice();
  const sum=[0,0,0];
  let count=0;
  const queue:number[]=[];
  for(let i=0;i<mask.length;i++){
    if(!mask[i]) continue;
    const [x,y]=toHead(face,i%width,Math.floor(i/width));
    if(y<0 && Math.abs(x)<1){
      for(let c=0;c<3;c++) sum[c]!+=rgba[4*i+c]!;
      count++;
    }
    if(y>0 && Math.abs(x)>0.5) queue.push(i);
  }
  if(count<20) return mask;
  const mean=sum.map(s=>s/count);
  const seen=mask.slice();
  for(let k=0;k<queue.length;k++){
    const p=queue[k]!;
    for(const j of [p-1,p+1,p-width,p+width]){
      if(j<0||j>=mask.length||seen[j]||rgba[4*j+3]!<128||Math.abs(j%width-p%width)>1) continue;
      seen[j]=1;
      const [x,y]=toHead(face,j%width,Math.floor(j/width));
      if(y<0||y>5||Math.abs(x)>2 || (y<0.8 && Math.abs(x)<0.52)) continue;
      const dr=rgba[4*j]!-mean[0]!,dg=rgba[4*j+1]!-mean[1]!,db=rgba[4*j+2]!-mean[2]!;
      if(Math.abs(dg)>40||Math.hypot(dr-dg,db-dg)>15) continue;
      if(Math.abs(x)>1.85 && y>1) return mask;
      out[j]=1;
      queue.push(j);
    }
  }
  return out;
}

/** Two compact amber lenses with a gap high on the forehead. */
export function detectCrownGoggles(source:Uint8ClampedArray,frame={width:96,height:96,x:48,y:40,unit:19.2}){
  const scale=19.2/frame.unit;
  const lenses=[-1,1].map(sign=>{
    const points:number[][]=[];
    for(let v=Math.max(0,Math.floor(frame.y-31/scale));v<Math.min(frame.height,frame.y-9/scale);v++)
      for(let i=1;i<=17/scale;i++){
      const u=Math.round(frame.x+sign*i);
      if(u<0||u>=frame.width)continue;
      const x=48+sign*i*scale,y=40+(v-frame.y)*scale,k=4*(frame.width*v+u);
      const r=source[k]!,g=source[k+1]!,b=source[k+2]!;
      if(source[k+3]!>150 && r>140 && g>65 && r-g>25 && g-b>45) points.push([x,y]);
    }
    if(points.length<9 || points.length*scale*scale>90) return;
    const xs=points.map(p=>p[0]!),ys=points.map(p=>p[1]!);
    const w=Math.max(...xs)-Math.min(...xs)+scale,h=Math.max(...ys)-Math.min(...ys)+scale;
    if(w>12||h>10||w<2.4||h<1.8||points.length*scale*scale<w*h*0.48) return;
    return {x:(Math.min(...xs)+Math.max(...xs))/2,y:(Math.min(...ys)+Math.max(...ys))/2};
  });
  const [a,b]=lenses;
  if(!a||!b||b.x-a.x<8||b.x-a.x>23||Math.abs(a.y-b.y)>4) return;
  return {x:((a.x+b.x)/2-48)/19.2,y:((a.y+b.y)/2-40)/19.2,roll:Math.atan2(a.y-b.y,b.x-a.x)};
}

import type { UniversalHairDesign } from '@character-studio/shared-types';
import type { ReferenceHairObservation } from './reconstruct.js';
import { camera } from './occupancy.js';

export interface Residual {
  view: ReferenceHairObservation;
  mask: Uint8Array;
  depth: Float32Array;
  iou:number;
  missing:number;
  excess:number;
  contour:number;
}
export function measureResidual(view:ReferenceHairObservation,mask:Uint8Array,depth:Float32Array):Residual {
  let missing=0,excess=0,common=0,edge=0,errors=0;
  for(let i=0;i<mask.length;i++){
    const a=!!view.mask96![i], b=!!mask[i];
    if(a && b) common++;
    if(a && !b) missing++;
    if(!a && b) excess++;
    if((i%96!==95 && (a!==!!view.mask96![i+1]||b!==!!mask[i+1]))||a!==!!view.mask96![i+96]||b!==!!mask[i+96]){
      edge++;
      if(a!==b) errors++;
    }
  }
  return {view,mask,depth,missing,excess,iou:common/(common+missing+excess||1),contour:errors/(edge||1)};
}

/** Back-project local silhouette disagreement into the bind-frame control cage.
 * Interior control points share the displacement of nearby exposed surfaces. */
export function correctSurfaces(design:UniversalHairDesign, maps:Residual[], radius:number, group?:string) {
  for(const lock of design.locks){
    if(group && lock.regionId!==group) continue;
    const points=lock.controlPoints;
    const offsets=points.map(([x,y,z],i)=>{
      if(!i) return [0,0,0,0];
      let dx=0,dy=0,dz=0,scale=0,total=0;
      for(const {view,mask,depth} of maps){
        const {c,s,flip}=camera(view.view);
        const col=Math.round(48+192*(x*c-z*s)*flip), row=Math.round((0.287-y)*192);
        const d=x*s+z*c;
        if(col<radius||row<radius||col>=96-radius||row>=96-radius) continue;
        let sx=0,sy=0,area=0,weight=0;
        for(let v=-radius;v<=radius;v++) for(let u=-radius;u<=radius;u++){
          const k=(row+v)*96+col+u;
          const r=Math.hypot(u,v);
          if(r>radius||view.unknown96?.[k]||depth[k]!>d+0.034) continue;
          const diff=Number(!!view.mask96![k])-Number(!!mask[k]);
          const w=1-r/(radius+1);
          sx+=diff*u*w; sy+=diff*v*w; area+=diff*w; weight+=w;
        }
        if(weight<3) continue;
        const w=view.confidence;
        dx+=w*sx*flip*c/weight;
        dz-=w*sx*flip*s/weight;
        dy-=w*sy/weight;
        scale+=w*area/weight;
        total+=w;
      }
      return [dx,dy,dz,scale].map(v=>v/(total||1));
    });
    for(let i=1;i<points.length;i++){
      const p=points[i]!;
      if (i===1 && design.reconstruction) continue;
      for(let axis=0;axis<3;axis++){
        const value=offsets[i]![axis]!;
        const delta=0.6*value+0.2*(offsets[i-1]![axis]!+(offsets[i+1]?.[axis]??value));
        p[axis]=p[axis]!+Math.min(0.009,Math.max(-0.009,delta*(lock.regionId==='frontFringe'?0.004:0.013)));
      }
      if(i>1 && p[1]>points[i-1]![1]-0.003) p[1]=points[i-1]![1]-0.003;
    }
    for(const knot of lock.crossSection.knots){
      const a=offsets[Math.round(knot.t*(offsets.length-1))]![3]!;
      knot.w=Math.max(0.0002,Math.min(0.035,knot.w*(1+0.5*a)));
      knot.d=Math.max(0.0002,Math.min(0.018,knot.d*(1+0.3*a)));
    }
  }
}

/** Trace the exposed lower edge in each camera that can see this lock.
 * Use the median column of three to reject isolated outline ink. */
export function alignTips(design:UniversalHairDesign,maps:Residual[],group:string) {
  for(const lock of design.locks){
    if(lock.regionId!==group) continue;
    const path=lock.controlPoints;
    const [x,y,z]=path.at(-1)!;
    let weight=0,sum=0;
    for(const {view,depth} of maps){
      const {c,s,flip}=camera(view.view);
      const d=x*s+z*c;
      if(d<0.015) continue;
      const u=Math.round(48+192*(x*c-z*s)*flip), row=Math.round((0.287-y)*192);
      if(u<2||u>93||row<1||row>94||depth[96*row+u]!>d+0.023) continue;
      const edges:number[]=[];
      for(let col=u-1;col<=u+1;col++){
        for(let j=row+9;j>=row-10;j--){
          const k=96*j+col;
          if(view.unknown96?.[k]) break;
          if(view.mask96![k] && view.mask96![k-96] && !view.mask96![k+96]){
            edges.push(0.287-j/192-y);
            break;
          }
        }
      }
      if(edges.length<2) continue;
      const w=view.confidence*d;
      sum+=w*edges.sort((a,b)=>a-b)[1]!;
      weight+=w;
    }
    if(!weight) continue;
    const delta=Math.min(0.025,Math.max(-0.025,sum/weight));
    for(let i=path.length-1;i>=2;i--){
      const p=path[i]!;
      p[1]=Math.min(path[i-1]![1]-0.002,p[1]+delta*(i/(path.length-1))**3);
    }
  }
}

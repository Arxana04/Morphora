import type { UniversalHairDesign } from '@character-studio/shared-types';
import type { HairField } from './field.js';
import type { ReferenceHairObservation } from './reconstruct.js';
import { headDepth,rasterize,hairlineDistances,projectHair } from './hairProjection.js';
import { renderFitPart } from './universal.js';

/** With a fixed head the exposed silhouette is the union of all visible lock
 * projections. Count contributors so a trial only has to rasterize one lock. */
export function searchLocks(design:UniversalHairDesign,field:HairField,views:Pick<ReferenceHairObservation,"view"|"mask96"|"confidence"|"onHead">[]) {
  const crop=!!design.cropFit;
  // The photo is projected onto a proxy head. Recheck temple azimuth
  // against the mounted skull before fitting any individual tips.
  const trace=design.construction?.observations.find(o=>o.view==='front')?.shape?.skinBoundary;
  const stops=design.hairline.stops;
  if(crop && trace && stops?.length===9 && design.referenceLine && design.hairline.kind===design.referenceLine.kind){
    let best=Infinity, selected=design.hairline;
    function consider(line:UniversalHairDesign['hairline']){
      const g=renderFitPart({...design,hairline:line},field);
      const distances=hairlineDistances(projectHair(g,'front',96,true).mask,trace!);
      g.dispose();
      const left=distances.leftTemple??0,right=distances.rightTemple??0;
      const cost=(distances.forehead??0)*3+left+right+Math.max(left,right);
      if(cost<best){best=cost;selected=line;}
    }
    for(const shift of [0,3,-3,6,-6,9,-9]){
      const line=structuredClone(design.hairline);
      const edges=line.stops!;
      for(const i of [2,3,4])edges[i]![0]+=shift;
      if(edges[2]![0]<=edges[1]![0] || edges[4]![0]>=edges[5]![0])continue;
      consider(line);
    }
    // Each visible temple can turn independently. Keep the original
    // attachment line so rebinding uses the same shift as the trial.
    for(const sign of [-1,1]){
      const base=selected;
      if((base.asymmetry?.length??0)>=16)break;
      for(const delta of [-12,-6,6,12,18]){
        const line=structuredClone(base);
        (line.asymmetry??=[]).push([sign*58,delta]);
        consider(line);
      }
    }
    design.hairline=selected;
  }
  const head=headDepth(96), depth=new Float32Array(9216).fill(-Infinity);
  const scratch=new Float64Array(4096);
  const cameras=views.map(v=>({
    v,target:v.mask96!,counts:new Uint16Array(9216),common:0,
    union:v.mask96!.reduce((s,x)=>s+Number(!!x),0),
  }));
  let trials=0;
  let state=design.seed>>>0;
  const uniform=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);

  function render(part:UniversalHairDesign){
    const g=renderFitPart(part,field);
    const projections=cameras.map(({v})=>{
      const pixels:number[]=[];
      rasterize(g,v.view,96,depth,pixels,scratch);
      let n=0;
      for(const k of pixels){
        if(!v.onHead || depth[k]!>=head[k]!) pixels[n++]=k;
        depth[k]=-Infinity;
      }
      pixels.length=n;
      return pixels;
    });
    g.dispose();
    return projections;
  }
  function update(maps:number[][],delta:number) {
    cameras.forEach((m,i)=>{
      for(const k of maps[i]!){
        m.counts[k]=m.counts[k]!+delta;
        if(m.counts[k]!==Number(delta>0)) continue;
        if(m.target[k]) m.common+=delta;
        else m.union+=delta;
      }
    });
  }
  // Lock edits must keep the fitted lower edge in columns where skin
  // was actually observed. The outer silhouette remains free to change.
  const protectedEdge=new Map<number,boolean>();
  const temples:{x:number;height:number}[]=[];
  function loss(maps:number[][]){
    let total=0;
    cameras.forEach((m,i)=>{
      if(m.v.view==='front' && protectedEdge.size){
        for(const [k,occupied] of protectedEdge){
          if(Boolean(m.counts[k] || maps[i]!.includes(k))!==occupied){
            total=Infinity;
            return;
          }
        }
      }
      if(m.v.view==='front' && temples.length){
        // Let short side locks improve contact in either direction, without
        // trading the measured skin edge for a larger outer silhouette.
        const trial=new Set(maps[i]);
        const covered=(k:number)=>m.counts[k] || trial.has(k);
        for(const {x,height} of temples){
          let y=41;
          while(y>=10 && !(covered(y*96+x)&&covered((y-1)*96+x)))y--;
          total+=m.v.confidence*Math.abs(height-(40.32-y)/19.2)/temples.length;
        }
      }
      let {common,union}=m;
      for(const k of maps[i]!) if(!m.counts[k]){
        if(m.target[k]) common++;
        else union++;
      }
      const error=1-common/(union||1);
      total+=m.v.confidence*(crop ? error*(m.v.view==='front'?4:1) : error**3);
    });
    return total;
  }
  const base={...design,renderScalpCap:false,renderCrownMass:false,bundles:[],masses:[]};
  const cache=design.locks.map(lock=>render({...base,locks:[lock]}));
  cache.forEach(m=>update(m,1));
  // Begin with close-fitting backing so loose locks own the contour.
  if(!crop)design.scalpCapOffset=0.0015;
  let backing=render({...design,locks:[]});
  update(backing,1);
  if(crop){
    const front=cameras.find(m=>m.v.view==='front');
    const trace=design.construction?.observations.find(o=>o.view==='front')?.shape?.skinBoundary;
    if(front)trace?.forEach((height,i)=>{
      if(height==null)return;
      const x=Math.round(48+(i-16)*.96);
      if(i<7||i>=26){
        temples.push({x,height});
        return;
      }
      for(let y=41;y>=10;y--){
        const k=y*96+x;
        protectedEdge.set(k,!!front.counts[k]);
        if(front.counts[k]&&front.counts[k-96]){
          protectedEdge.set(k-96,true);
          break;
        }
      }
    });
  }
  for(const step of crop?[.007,.004,.002]:[0.015,0.011,0.008,0.005,0.003,0.002,0.006,0.004,0.002]){
    if(!crop){
    update(backing,-1);
    let minimum=loss(backing);
    function tryBacking(next:UniversalHairDesign){
      trials++;
      const maps=render({...next,locks:[]});
      const cost=loss(maps);
      if(cost<minimum-1e-9){
        minimum=cost;
        backing=maps;
        design.bundles=next.bundles;
        if(!crop)design.scalpCapOffset=next.scalpCapOffset;
        design.hairline=next.hairline;
      }
    }
    for(const offset of [0.001,0.002,0.003]) tryBacking({...design,scalpCapOffset:offset});
    for(const index of [0,1,2,3,4]){
      const hairline=structuredClone(design.hairline);
      const stop=hairline.stops?.[index];
      if(stop && stop[1]<55){
        stop[1]=Math.min(55,stop[1]+step*850);
        tryBacking({...design,hairline});
      }
    }
    for(const sign of [-1,1]){
      if(!design.bundles.length) break;
      for(const axis of [1,2] as const){
        const bundles=structuredClone(design.bundles);
        for(const b of bundles) for(const ring of b.envelope.slice(1,-1)){
          ring[axis]=Math.min(0.2,Math.max(0.005,ring[axis]+step*sign*0.5));
        }
        tryBacking({...design,bundles});
      }
      for(const axis of [0,1,2] as const){
        const bundles=structuredClone(design.bundles);
        for(const b of bundles) b.centerline.forEach((p,i)=>{ if(i) p[axis]+=sign*step; });
        tryBacking({...design,bundles});
      }
    }
    update(backing,1);
    }
    for(let index=0;index<design.locks.length;index++){
      const initial=design.locks[index]!;
      // Preserve the measured forward tips during outline adjustments.
      if(initial.id.startsWith('observed_frontFringe'))continue;
      if(crop && initial.regionId==='frontFringe' && initial.controlPoints.at(-1)![1]<initial.controlPoints[0]![1])continue;
      let current=initial;
      let best=cache[index]!;
      update(best,-1);
      let score=loss(best);
      function trial(next:typeof initial){
        trials++;
        if(crop){
          // A better silhouette must not fold the tip back into its body.
          const path=next.controlPoints, end=path.at(-1)!, before=path.at(-2)!;
          const axial=end.reduce((sum,v,i)=>sum+(v-before[i]!)*(v-path[0]![i]!),0);
          if(axial<.00018 || !validCropLock(next))return;
        }
        const maps=render({...base,locks:[next]});
        const cost=loss(maps);
        if(cost<score-1e-9){
          score=cost;
          best=maps;
          current=next;
        }
      }
      for(const mode of crop?['tip','body']:['tip','body','crown']){
        for(const axis of [1,0,2] as const) for(const sign of [-1,1]){
          const next=structuredClone(current);
          next.controlPoints.forEach((p,i,path)=>{
            if(!i) return;
            const t=i/(path.length-1);
            const w=mode==='tip'?t**3:mode==='body'?Math.sin(Math.PI*t):Math.sin(Math.PI*Math.min(1,2*t));
            p[axis]+=step*sign*w;
          });
          trial(next);
        }
      }
      for(const axis of ['w','d'] as const) for(const sign of [-1,1]){
        const next=structuredClone(current);
        for(const k of next.crossSection.knots) {
          k[axis]=Math.max(0.0002,Math.min(axis==='w'?0.034:0.018,k[axis]*(1+sign*Math.min(0.29,step*40))));
        }
        trial(next);
      }
      for(const sign of [1,-1]){
        const next=structuredClone(current);
        for(const knot of next.crossSection.knots) knot.r+=sign*step*20*knot.t;
        trial(next);
      }
      // Move a local span with a smooth falloff to avoid a kink at
      // the nearest control point. The scalp anchor stays fixed.
      if(!crop && step<=0.008){
        for(let j=2;j<current.controlPoints.length;j+=2){
          for(const axis of [0,1,2] as const) for(const sign of [1,-1]){
            const next=structuredClone(current);
            for(let k=j-1;k<=j+1 && k<next.controlPoints.length;k++){
              next.controlPoints[k]![axis]+=sign*step*(j===k?1:0.5);
            }
            trial(next);
          }
        }
        for(let j=1;j<current.crossSection.knots.length-1;j++){
          for(const sign of [1,-1]){
            const next=structuredClone(current);
            const k=next.crossSection.knots[j]!;
            k.w=Math.min(0.034,Math.max(0.002,k.w+sign*step*0.55));
            trial(next);
          }
        }
      }
      // Joint perturbations can escape plateaus where each coordinate alone
      // changes no raster samples. Fall off smoothly towards the attachment.
      if(!crop && step<0.009) for(let n=0;n<36;n++){
        const next=structuredClone(current);
        const center=0.25+uniform()*0.75;
        const width=0.12+uniform()*0.28;
        const falloff=(t:number)=>Math.exp(-0.5*((t-center)/width)**2)*Math.min(1,3*t);
        const delta=[0,1,2].map(()=>step*(uniform()*4-2));
        const scale=uniform()*0.4-0.2;
        next.controlPoints.forEach((p,i,path)=>{
          const w=falloff(i/(path.length-1));
          for(const axis of [0,1,2] as const) p[axis]+=w*delta[axis]!;
        });
        for(const k of next.crossSection.knots){
          k.w=Math.min(0.034,Math.max(0.0002,k.w*(1+falloff(k.t)*scale)));
        }
        trial(next);
      }
      design.locks[index]=current;
      cache[index]=best;
      update(best,1);
    }
  }
  return trials;
}

// Reject folds, detached roots and very flat or broad blades before rasterization.
export function validCropLock(lock:UniversalHairDesign['locks'][number]) {
  const p=lock.controlPoints, first=p[0]!, end=p.at(-1)!;
  const distance=(a:typeof first,b:typeof first)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
  const chord=distance(first,end);
  const arc=p.slice(1).reduce((sum,v,i)=>sum+distance(v,p[i]!),0);
  const width=Math.max(...lock.crossSection.knots.map(k=>k.w))*2;
  const depth=Math.max(...lock.crossSection.knots.map(k=>k.d))*2;
  const side=/Side/.test(lock.regionId??'');
  return !!lock.root && lock.root.clearance<=.003 && chord>=.009 && arc<=chord*1.085 &&
    arc<=(side?.038:.055) && width>=.23*arc && width<=.83*arc && depth>=.32*width &&
    depth<=.78*width && (!side || end[1]>=first[1]-.018) &&
    (lock.regionId!=='frontFringe'||end[1]>=first[1]-.019);
}

import { opposedViews } from './opposedViews.js';
import { searchLocks } from './lockSearch.js';
import { reconstructionGuard } from './reconstructionGuard.js';
import { silhouetteEvidence } from './occupancy.js';
import { SphereGeometry } from 'three';
import type { UniversalHairDesign } from '@character-studio/shared-types';
import { HairField } from './field.js';
import { buildUniversalHair } from './universal.js';
import { alignTips, correctSurfaces, measureResidual } from './inverseFit.js';
import { projectHair } from './hairProjection.js';
import type { ReferenceHairObservation } from './reconstruct.js';

/** A bind-space proxy only. Never use its score to approve the assembled character. */
export function refineReference(design: UniversalHairDesign, evidence: readonly ReferenceHairObservation[],preview=false) {
  const views = silhouetteEvidence(evidence);
  if (!views.length || !design.locks.length) return null;
  const sphere=new SphereGeometry(0.092,24,18).translate(0,0.09,0);
  const field=new HairField({positions:[...sphere.attributes.position!.array], indices:[...sphere.index!.array], head:Array(sphere.index!.count/3).fill(1)});
  sphere.dispose();
  const evaluate=(candidate: UniversalHairDesign) => {
    const built=buildUniversalHair(candidate,field);
    const {geometry}=built;
    try {
      const maps=views.map(v=>{
        const {mask,depth}=projectHair(geometry,v.view,96,v.onHead);
        return measureResidual(v,mask,depth);
      });
      const scores=maps.map(m=>m.iou);
      const total=maps.reduce((sum,m)=>sum+m.view.confidence*(m.iou-0.12*m.contour),0);
      return {maps,scores,total,triangles:built.triangles};
    } finally { geometry.dispose(); }
  };
  const initial=evaluate(design);
  let best=initial;
  const history=[initial.total];
  const groups=[undefined,'frontFringe','upperRear','rightSide','leftSide'];
  // The six low-resolution masks cannot resolve the portrait's interior
  // fringe. Keep these roots, paths and widths fixed in every trial.
  const fringe=new Map(design.locks.filter(l=>l.id.startsWith('observed_frontFringe')).map(l=>[l.id,l]));
  const accept=(next:UniversalHairDesign)=>{
    if(fringe.size)next.locks=next.locks.map(l=>fringe.get(l.id)??l);
    const trial=evaluate(next);
    const improved=trial.total>best.total+0.0001 && trial.scores.every((x,i)=>x>=initial.scores[i]!-0.005 && x>=best.scores[i]!-0.015);
    if(improved) {
      design.locks=next.locks;
      design.bundles=next.bundles;
      design.scalpCapOffset=next.scalpCapOffset;
      design.hairline=next.hairline;
      best=trial;
    }
    history.push(best.total);
    return improved;
  };
  // Align the upper envelope before adjusting local residuals. The cameras
  // and their image samples remain fixed throughout the search.
  if(design.reconstruction && !preview){
    const offsets=best.maps.map(m=>(Math.floor(m.mask.indexOf(1)/96)-Math.floor(m.view.mask96!.indexOf(1)/96))/192);
    const lift=Math.min(0.032,Math.max(-0.01,offsets.sort((a,b)=>a-b)[Math.floor(offsets.length/2)]!));
    for(const k of [0.8,0.4]){
      const next=structuredClone(design);
      for(const l of next.locks) for(const p of l.controlPoints.slice(1)) p[1]+=k*lift*Math.min(1,Math.max(0,(p[1]-0.1)/0.07));
      accept(next);
    }
  }
  let stagnant=0;
  for(let step=0;step<(preview?2:design.reconstruction?18:3);step++){
    const next=structuredClone(design);
    const group=stagnant ? groups[1+(stagnant-1)%4] : undefined;
    correctSurfaces(next,best.maps,step<6?7:step<12?5:3,group);
    if(accept(next)) stagnant=0;
    else stagnant++;
    if(stagnant>=5) break;
  }
  if(design.reconstruction && !preview){
    // Local coordinate descent keeps a better side from hiding a bad fringe.
    for(const group of groups.slice(1)){
      for(const amount of [0.012,-0.012,0.006,-0.006]){
        const next=structuredClone(design);
        for(const l of next.locks) if(l.regionId===group) l.controlPoints.forEach((p,i)=>{
          const t=i/(l.controlPoints.length-1);
          p[1]+=amount*t*t;
        });
        accept(next);
      }
    }
    for(const group of groups.slice(1)){
      const next=structuredClone(design);
      alignTips(next,best.maps,group!);
      accept(next);
    }
    // Test lateral taper independently of length. Preserve asymmetric contours.
    for(const group of groups.slice(1)){
      for(const factor of [0.9,1.08]){
        const next=structuredClone(design);
        for(const l of next.locks) if(l.regionId===group) {
          for(const p of l.controlPoints.slice(2)) {
            p[0]*=factor;
            p[2]*=factor;
          }
        }
        if(accept(next)) break;
      }
    }
    for(const scale of [1.18,0.82]){
      if(!design.bundles.length) break;
      const next=structuredClone(design);
      for(const b of next.bundles) for(const p of b.centerline.slice(1)) p[2]=b.centerline[0]![2]+(p[2]-b.centerline[0]![2])*scale;
      accept(next);
    }
  }
  let trials=0;
  if(design.reconstruction && !preview){
    const next=structuredClone(design);
    trials=searchLocks(next,field,views);
    accept(next);
  }
  if(design.reconstruction) design.reconstruction.scores=best.scores;
  const measured=best.maps.map((m,i)=>({
    view:m.view.view,before:initial.scores[i]!,after:m.iou,projection:m.mask,depth:m.depth,missing:m.missing,excess:m.excess,contour:m.contour,
  }));
  const limits=opposedViews(views);
  const fixed=design.reconstruction?opposedViews(views,evaluate({...design,locks:[],bundles:[]}).maps.map(m=>m.mask)):[];
  return {limits,fixed,trials,iterations:history.length-1,history,triangles:best.triangles,views:measured,guard:reconstructionGuard(measured)};
}

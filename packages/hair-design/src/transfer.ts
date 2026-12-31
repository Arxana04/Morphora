import {Vector3} from 'three';
import {universalHairDesignSchema,type HairDesign,type UniversalHairDesign,type Vec3Tuple} from '@character-studio/shared-types';
import {growHair,type Growth} from './grow.js';
import type {HairField} from './field.js';
import {sculptedProfileKnots} from './frame.js';

/** Fit editable handles to the actual generator, including fringe and shadow tufts.
 * Keep the deterministic growth recipe for the sub-handle curve, cap and tie bands. */
export function transferHair(source:HairDesign,field:HairField,base:UniversalHairDesign){
  const growth=growHair(source,field);
  const rest=growth.locks.map(l=>({
    points:Array.from({length:5},(_,j)=>l.path[Math.round((l.path.length-1)*j/4)]!.toArray() as Vec3Tuple),
    width:l.width,anchor:l.anchor,
  }));
  const locks=growth.locks.map((l,i)=>{
    const dir=l.path[0]!.clone().sub(field.center).normalize();
    const az=Math.atan2(dir.x,dir.z)*180/Math.PI;
    const regionId=dir.y>.74?'crown':Math.abs(az)<48?'frontFringe':Math.abs(az)>123?'upperRear':az>0?'leftSide':'rightSide';
    const w=Math.min(.09,Math.max(.001,l.width));
    return {id:'grown_'+i,regionId,layerDepth:.5,controlPoints:rest[i]!.points,anchor:l.anchor,
      tier:l.undercut?'decorative':l.mass!==undefined?'secondary':'primary',
      crossSection:{sides:8,knots:sculptedProfileKnots(w,w*.4,{blunt:l.blunt})}};
  });
  const design=universalHairDesignSchema.parse({...base,cropFit:undefined,referenceLine:undefined,transfer:{source,rest},locks,regions:[],masses:[],bundles:[],
    reconstruction:undefined,comparison:undefined,renderCrownMass:false,renderScalpCap:false,renderCrownTufts:false,
    material:{...base.material,baseColor:source.baseColor,tipColor:source.tipColor,accentColor:source.accentColor,
      undercutColor:source.undercutColor,tipBlend:source.tipBlend,shade:source.shade??0}});
  if(design.construction){
    const ops=design.construction.operations;
    design.construction.operations=ops.filter(o=>o.op!=='placeRegion'&&o.op!=='constructBundle');
    for(const regionId of new Set(locks.map(l=>l.regionId)))design.construction.operations.splice(-2,0,
      {op:'placeRegion',regionId,params:{generator:source.style,locks:locks.filter(l=>l.regionId===regionId).length}});
  }
  return design;
}

/** Apply only the edits to newly evaluated growth. Zero edits preserve every vertex. */
export function editedGrowth(design:UniversalHairDesign,field:HairField):Growth{
  const {source,rest}=design.transfer!;
  const grown=growHair(source,field);
  const locks=design.locks.map(lock=>{
    if(!/^grown_\d+$/.test(lock.id)){
      return {name:lock.id,path:lock.controlPoints.map(p=>new Vector3(...p)),width:Math.max(...lock.crossSection.knots.map(k=>k.w)),
        anchor:lock.anchor,accent:lock.colorRole==='accent',blunt:lock.tipStyle==='blunt'};
    }
    const index=Number(lock.id.slice(6)),original=grown.locks[index],initial=rest[index];
    if(!original||!initial||initial.points.length!==lock.controlPoints.length)throw new Error('Invalid growth binding');
    const w=Math.min(.09,Math.max(.001,initial.width));
    const profile=sculptedProfileKnots(w,w*.4,{blunt:original.blunt});
    if(lock.layerDepth===.5&&lock.anchor===initial.anchor&&lock.tipStyle==='tapered'&&
      lock.controlPoints.every((p,i)=>p.every((v,j)=>v===initial.points[i]![j]))&&
      lock.crossSection.knots.every((k,i)=>k.w===profile[i]?.w&&k.d===profile[i]?.d&&k.r===profile[i]?.r))return original;
    const deltas=initial.points.map((p,i)=>new Vector3(...lock.controlPoints[i]!).sub(new Vector3(...p)));
    const path=original.path.map((p,i)=>{
      const u=i*(deltas.length-1)/(original.path.length-1),j=Math.min(deltas.length-2,Math.floor(u));
      return p.add(deltas[j]!.clone().lerp(deltas[j+1]!,u-j));
    });
    const width=Math.max(...lock.crossSection.knots.map(k=>k.w));
    const knots=lock.crossSection.knots;
    const depthScale=Math.max(...knots.map(k=>k.d))/(Math.max(.001,Math.min(.09,initial.width))*.4);
    const twist=knots.at(-1)!.r;
    const tip=knots.at(-1)!.w-profile.at(-1)!.w;
    for(const p of path)if(lock.layerDepth!==.5)p.addScaledVector(p.clone().sub(field.center).normalize(),(lock.layerDepth-.5)*.02);
    return {...original,path,depthScale,twist,tip,blunt:lock.tipStyle==='blunt'||original.blunt,anchor:lock.anchor===initial.anchor?original.anchor:lock.anchor,width:original.width*(width/Math.max(.001,Math.min(.09,initial.width)))};
  });
  return {locks,ties:grown.ties};
}

import {traceHairline} from './scalp.js';
import {croppedDesign} from './cropped.js';
import {hairlineDistances} from './hairProjection.js';
import {SphereGeometry} from 'three';
import {HairField as Field} from './field.js';
import {projectHair,silhouetteOverlap} from './hairProjection.js';
import {buildUniversalHair} from './universal.js';
import {buildHair} from './index.js';
import type {ReferenceHairObservation} from './reconstruct.js';

export function improvesHair(a:{error:number;views:Record<string,number>},b:{error:number;views:Record<string,number>}){
  return a.error<b.error-0.001 && Object.entries(b.views).every(([view,value])=>(a.views[view]??-1)>=value-0.005);
}

/** Offline comparison uses the same calibrated projection as refineReference.
 * Actual Studio measurements supersede this when the fitting camera is available. */
export function compareGrowth(base:UniversalHairDesign,views:readonly ReferenceHairObservation[],source:HairDesign){
  const sphere=new SphereGeometry(.092,24,18).translate(0,.09,0);
  const field=new Field({positions:sphere.getAttribute('position').array,indices:sphere.index!.array,head:Array(sphere.index!.count/3).fill(1)});
  sphere.dispose();
  const candidates:NonNullable<UniversalHairDesign['comparison']>['candidates']=[];
  const score=(name:string,g:ReturnType<typeof buildHair>['geometry'])=>{
    const values:Record<string,number>={};
    try{
      for(const v of views)if(v.mask96)values[v.view]=silhouetteOverlap(projectHair(g,v.view,96,v.onHead).mask,v.mask96);
    }finally{g.dispose();}
    const scores=Object.values(values);
    const row={name,views:values,error:1-scores.reduce((a,b)=>a+b,0)/scores.length};
    candidates.push(row);
    return row;
  };
  const original=score('Original',buildHair(source,field).geometry);
  let winner=transferHair(source,field,base);
  let best=score('Transferred locks',buildUniversalHair(winner,field).geometry);
  if(best.error>original.error+1e-6) throw new Error('Lock transfer changed the source silhouette');
  const cropped=views.some(v=>v.cropped);
  const tied=views.some(v=>v.tieLocation);
  if(!cropped){
    const direct=score('Regional',buildUniversalHair(base,field).geometry);
    if(tied&&base.bundles.length&&source.style!=='ponytail'&&source.style!=='twinTails'){
      for(const failed of candidates.slice(0,2))failed.reason='Missing observed tie';
    }
    if(improvesHair(direct,best)||candidates[0]?.reason){
      best=direct;winner=base;
    }
  }else{
    // Search the existing growth controls. Re-grow every trial from the same
    // baseline so rejected trials cannot move the scalp or accumulate edits.
    let current=source;
    for(const key of ['volume','spike','bulk','frontLength','sideLength','backLength'] as const){
      const start=current;
      for(const step of [-1,1]){
        const length=key.endsWith('Length');
        const value=Math.min(length?5:1,Math.max(length?1.5:0,(start[key]??0)+step*(length?.6:.14)));
        const next={...start,[key]:value};
        const trial=score(key+' '+value.toFixed(2),buildHair(next,field).geometry);
        if(improvesHair(trial,best)){best=trial;current=next;}
      }
    }
    if(current!==source){
      const refined=transferHair(current,field,base);
      const actual=score('Refined locks',buildUniversalHair(refined,field).geometry);
      if(improvesHair(actual,candidates[1]!)){winner=refined;best=actual;}
      else best=candidates[1]!;
    }
  }
  const front=views.find(v=>v.view==='front');
  const trace=front?.shape?.skinBoundary;
  const line=trace&&traceHairline(trace);
  if(line&&trace&&cropped&&!tied&&front?.mask96&&original.error>.01){
    // A full growth preset includes decorative strands that do not belong to a crop.
    let low=Infinity;
    const crown=front.shape?.crown??1.3;
    const rise=Math.min(.028,Math.max(.017,(crown-1)*.066));
    for(const lift of [rise-.002,rise,rise+.002]){
      const candidate=croppedDesign(base,field,line,lift,1);
      const built=buildUniversalHair(candidate,field);
      const boundary=hairlineDistances(projectHair(built.geometry,'front',96,true).mask,trace);
      const row=score('Cropped '+Math.round(lift*1000),built.geometry);
      Object.assign(row,{boundary});
      const loss=row.error+(boundary.forehead??0)*.35+((boundary.leftTemple??0)+(boundary.rightTemple??0))*.12;
      if(loss<low){winner=candidate;low=loss;best=row;}
    }
  }
  winner.comparison={space:'bind projection',selected:best.name,candidates};
  return winner;
}

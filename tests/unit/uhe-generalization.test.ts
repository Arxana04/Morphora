import { expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { SphereGeometry } from 'three';
import { buildUniversalHair, HairField, projectHair, reconstructHairFromViews, silhouetteOverlap, universalHairPresets, yawDegrees, type ReferenceViewName } from '@character-studio/hair-design';
import { observeHair } from '../../apps/creator/src/photo/referenceHair';

// Transfer only the six binary images to the solver. Neither the preset name
// nor the source lock or bundle definitions are available for reconstruction.
it('produces distinct native geometry from different silhouettes',()=>{
  const shapes=['shortSpiky','mediumLayered','longStraight','longWavy','highPonytail','twinTails','compactBun','classicBraid'];
  const fingerprints=new Set<string>();
  const views=Object.keys(yawDegrees) as ReferenceViewName[];
  const rows=shapes.map((name,index)=>{
    const sphere=new SphereGeometry(1,24,18).scale(index%2?0.087:0.094,0.093,0.095).translate(0,0.09,0);
    const field=new HairField({positions:[...sphere.attributes.position!.array],indices:[...sphere.index!.array],head:Array(sphere.index!.count/3).fill(1)});
    const original=buildUniversalHair(universalHairPresets[name]!(),field);
    const size=128,unit=size/5;
    const frames=views.map(view=>projectHair(original.geometry,view,size));
    const observations=views.map((view,i)=>{
      const sample=observeHair(view,view,frames[i]!.mask,size,{
        x:size/2,y:2.1*unit,unit,roll:0,turn:0,eyes:[],confidence:1,width:2*unit,method:'skin area',
      },1)!;
      sample.onHead=false;
      return sample;
    });
    const {blueprint,draft}=reconstructHairFromViews(observations,{preview:true});
    expect(draft).toBe(true);
    expect(blueprint.reconstruction?.solver).toBe(3);
    const built=buildUniversalHair(blueprint,field);
    expect(built.geometry.attributes.position!.array.every(Number.isFinite)).toBe(true);
    fingerprints.add(JSON.stringify(blueprint.locks.map(l=>l.controlPoints.map(p=>p.map(v=>Math.round(1000*v))))));
    const scores=views.map((view,i)=>silhouetteOverlap(frames[i]!.mask,projectHair(built.geometry,view,size).mask));
    const clipped=frames.some(frame=>frame.mask.slice(-size).some(Boolean));
    original.geometry.dispose();
    built.geometry.dispose();
    sphere.dispose();
    return {name,clipped,scores,locks:blueprint.locks.length,bundles:blueprint.bundles.map(b=>b.kind)};
  });
  if(process.env.UHE_REPORT) writeFileSync(process.env.UHE_REPORT+'-generalization.json',JSON.stringify({views,rows},null,2));
  expect(fingerprints.size).toBe(shapes.length);
},120000);

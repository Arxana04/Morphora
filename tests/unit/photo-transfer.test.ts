import {it,expect} from 'vitest';
import {SphereGeometry} from 'three';
import {croppedDesign,traceHairline,evaluateHairline,buildHair,buildUniversalHair,HairField,improvesHair,projectHair,transferHair,universalHairPresets} from '@character-studio/hair-design';
import {hairPreset,universalHairDesignSchema} from '@character-studio/shared-types';
import {isCropped,hairStyleFrom,fringeFrom} from '../../apps/creator/src/photo/character';
import {turnaroundPanels} from '../../apps/creator/src/photo/headSheet';
import {drawFace} from '../fixtures/drawn-face';
import {observeHair,reconstructPhotoHair} from '../../apps/creator/src/photo/referenceHair';
import {measureHair,type HairShape} from '../../apps/creator/src/photo/measure';

function fieldFor(radius:number){
  const s=new SphereGeometry(radius,24,18).translate(0,.09,0);
  return new HairField({positions:s.getAttribute('position').array,indices:s.index!.array,head:Array(s.index!.count/3).fill(1)});
}
const shape:HairShape={area:1.8,crown:1.4,reach:1.15,jagged:.035,fringe:Array(21).fill(.72),overSkin:1,drop:[.16,.12],tails:[false,false],lowTails:false};
const cut={...hairPreset('tousled'),frontLength:2.5,sideLength:2.5,backLength:2.5,spike:.9,density:1.4,sideburns:0,bulk:.4};
it('retains cropped evidence and rejects a long curtain, unsupported ties and extra fill',()=>{
  expect(isCropped(shape)).toBe(true);
  expect(hairStyleFrom(shape,fringeFrom(shape).fringe)).toBe('tousled');
  expect(isCropped({...shape,fringe:Array(21).fill(.22)})).toBe(false);
  expect(isCropped({...shape,drop:[.45,.15]})).toBe(false);
  const field=fieldFor(.092);
  const mask=projectHair(buildHair(cut,field).geometry,'front',96,true).mask;
  const observation=observeHair('fixture','front',mask,96,{x:48,y:40.32,unit:19.2,roll:0,turn:0,eyes:[],width:34,confidence:1,method:'skin area'},1,shape)!;
  expect(observation.fringeCoverage).toBe(0);
  observation.recognized=cut;
  const result=reconstructPhotoHair([observation])!;
  expect(result.blueprint.transfer?.source.style).toBe('tousled');
  expect(result.blueprint.regions).toHaveLength(0);
  expect(result.blueprint.bundles).toHaveLength(0);
  expect(result.blueprint.construction?.observations[0]?.shape).toEqual(shape);
  expect(result.blueprint.locks.length).toBeGreaterThan(100);
  expect(result.blueprint.locks.every(l=>l.controlPoints.at(-1)![1]>-.09)).toBe(true);
  expect(result.blueprint.locks.filter(l=>l.controlPoints.at(-1)![1]>l.controlPoints[0]![1]).length).toBeGreaterThan(30);
  expect(result.energy.silhouette).toBe(0);
  expect(result.resemblance).toBeNull();

  const contact=Array<number>(33).fill(.71);
  contact[9]=.61;
  contact[23]=.62;
  const base=structuredClone(result.blueprint);
  base.construction!.observations[0]!.shape!.skinBoundary=contact;
  const fitted=croppedDesign(base,field,traceHairline(contact)!);
  const evaluated=buildUniversalHair(fitted,field);
  expect(evaluated.totalLocks).toBe(fitted.locks.length);
  expect(fitted.locks.every(l=>l.root && l.root.clearance<=.003)).toBe(true);
  expect(fitted.locks.filter(l=>l.tier==='decorative')).toHaveLength(0);
  expect(fitted.material.highlightIntensity).toBeLessThan(.1);
  evaluated.geometry.dispose();
  const tips=fitted.locks.filter(l=>l.regionId==='frontFringe' && l.controlPoints.at(-1)![1]<l.controlPoints[0]![1]-.005);
  expect(tips).toHaveLength(2);
  expect(tips[0]!.root!.azDeg*tips[1]!.root!.azDeg).toBeLessThan(0);
  contact[23]=.71;
  const single=croppedDesign(base,field,traceHairline(contact)!);
  expect(single.locks.filter(l=>l.regionId==='frontFringe' && l.controlPoints.at(-1)![1]<l.controlPoints[0]![1]-.005)).toHaveLength(1);
});
it.each(['tousled','long','layered','ponytail','twinTails'] as const)('preserves every %s vertex, material and animation weight after reload and rebinding',style=>{
  const source=style==='tousled'?cut:hairPreset(style);
  const original=transferHair(source,fieldFor(.092),universalHairPresets.mediumLayered!());
  const doc=universalHairDesignSchema.parse(JSON.parse(JSON.stringify(original)));
  for(const field of [fieldFor(.092),fieldFor(.105)]){
    const a=buildHair(source,field),b=buildUniversalHair(doc,field);
    expect(a.locks).toBe(b.totalLocks);
    for(const attr of ['position','normal','color','_hairflex']){
      const before=a.geometry.getAttribute(attr).array,after=b.geometry.getAttribute(attr).array;
      expect(before.length===after.length && before.every((v,i)=>v===after[i]),attr).toBe(true);
    }
    const edited=structuredClone(doc);
    edited.locks[0]!.controlPoints.at(-1)![0]+=.008;
    const changed=buildUniversalHair(edited,field);
    expect(changed.geometry.getAttribute('position').array.some((v,i)=>v!==a.geometry.getAttribute('position').array[i])).toBe(true);
    a.geometry.dispose();b.geometry.dispose();changed.geometry.dispose();
  }
});
it('does not trade a worse rear view for a better average',()=>{
  const baseline={error:.2,views:{front:.8,back:.8}};
  expect(improvesHair({error:.15,views:{front:.96,back:.74}},baseline)).toBe(false);
  expect(improvesHair({error:.15,views:{front:.9}},baseline)).toBe(false);
  expect(improvesHair({error:.15,views:{front:.9,back:.8}},baseline)).toBe(true);
});
it('leaves single portraits on the existing reader',()=>expect(turnaroundPanels(drawFace({size:640}))).toBeUndefined());

const forehead=Array.from({length:33},(_,i)=>Math.abs(i-16)<13?.7:.24);
it('keeps visible temple corners and ignores occluded contact',()=>{
  expect(traceHairline(Array(33).fill(null))).toBeUndefined();
  const line=traceHairline(forehead)!;
  expect(line.kind).toBe('angular');
  expect(evaluateHairline(line,.6)-evaluateHairline(line,1.1)).toBeGreaterThan(.4);
});
it.each(['angular','rounded','widowsPeak','asymmetric','custom'] as const)('refits %s independently of cut',kind=>{
  const field=fieldFor(.092);
  const original=croppedDesign(universalHairPresets.mediumLayered!(),field,traceHairline(forehead)!);
  const hairline={kind,elevationOffsetDeg:0,...(kind==='custom'?{stops:[[0,19],[50,28],[90,-10],[180,-42]]}:{})};
  const saved=universalHairDesignSchema.parse(JSON.parse(JSON.stringify({...original,hairline})));
  expect(saved.hairline).toMatchObject(hairline);
  expect(saved.locks).toEqual(original.locks);
  for(const radius of [.087,.1]){
    const built=buildUniversalHair(saved,fieldFor(radius));
    expect(built.coverageRatio).toBeGreaterThan(.95);
    expect(built.resolvedLocks.at(-1)?.root).toEqual(original.locks.at(-1)?.root);
    built.geometry.dispose();
  }
});

it.each([true,false])('measures contact only above visible skin (%s)',visible=>{
  const mask=new Uint8Array(96*96),lab=new Float32Array(mask.length*3);
  for(let i=0;i<mask.length;i++){
    const x=i%96,y=Math.floor(i/96);
    if(y>=9&&y<27&&Math.abs(x-48)<18)mask[i]=1;
    else if(visible)lab.set([70,15,20],3*i);
  }
  const shape=measureHair(mask,96,96,{x:48,y:40.32,unit:19.2,roll:0,turn:0,method:'skin area',eyes:[],width:34,confidence:1},lab);
  if(visible)expect(shape.skinBoundary?.[16]).toBeCloseTo(.72,1);
  else expect(shape.skinBoundary).toBeUndefined();
});

it('keeps the fitted perimeter while restoring the recognized cut density',()=>{
  const field=fieldFor(.092),line=traceHairline(forehead)!;
  const base=universalHairPresets.mediumLayered!();
  const count=transferHair(cut,field,base).locks.length;
  const guides=croppedDesign(base,field,line,.03);
  const dense=croppedDesign(base,field,line,.03,1,count);
  expect(dense.hairline).toEqual(guides.hairline);
  expect(dense.locks).toEqual(guides.locks);
  const saved=universalHairDesignSchema.parse(JSON.parse(JSON.stringify(dense)));
  const built=buildUniversalHair(saved,field);
  expect(built.resolvedLocks.length).toBe(count);
  expect(built.resolvedLocks.slice(0,90)).toEqual(guides.locks);
  expect(built.coverageRatio).toBeGreaterThan(.95);
  built.geometry.dispose();
});

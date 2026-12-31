import React from 'react';
import {hairlineKinds,type HairlineDefinition,type UniversalHairDesign} from '@character-studio/shared-types';
import {evaluateHairline} from '@character-studio/character-assembler';
import {useCreatorStore} from '../store/useCreatorStore';

export function HairlineControls({design}:{design:UniversalHairDesign}){
  const save=useCreatorStore(s=>s.setUniversalHairDesign);
  const line=design.hairline;
  const reference=design.referenceLine??line;
  const write=(next:HairlineDefinition,key:string)=>{
    const construction=structuredClone(design.construction);
    const op=construction?.operations.find(o=>o.op==='defineHairline');
    if(op)op.params={kind:next.kind,elevationOffsetDeg:next.elevationOffsetDeg};
    save({...design,construction,comparison:undefined,hairline:next,referenceLine:reference},'hairline:'+key);
  };
  const stops=line.stops??[0,22,42,56,68,84,106,137,180].map(a=>
    [a,evaluateHairline({...line,elevationOffsetDeg:0,asymmetry:undefined},a*Math.PI/180)*180/Math.PI] as [number,number]);
  const slider=(name:string,min:number,max:number,value:number,onChange:(v:number)=>void)=>
    <label className="block" key={name}>{name} · {+value.toFixed(2)}
      <input className="block w-full" type="range" aria-label={name} min={min} max={max} step=".1" value={value} onChange={e=>onChange(e.target.valueAsNumber)}/>
    </label>;
  const point=(index:number,name:string)=>slider(name,-65,78,stops[index]![1],v=>
    write({...line,stops:stops.map(([az,el],i)=>[az,i===index?v:el])},name));
  const offset=(angle:number,name:string)=>slider(name,-18,18,line.asymmetry?.find(([a])=>a===angle)?.[1]??0,v=>
    write({...line,asymmetry:[...(line.asymmetry??[]).filter(([a])=>a!==angle).slice(0,15),[angle,v]]},name));
  const nearest=(a:number)=>stops.reduce((best,[x],i)=>Math.abs(x-a)<Math.abs(stops[best]![0]-a)?i:best,0);
  const corner=nearest(48);
  return <details className="col-span-2 rounded-lg border border-[#39334b] p-2 text-xs space-y-2" data-testid="hairline-controls">
    <summary className="cursor-pointer">Hairline · {line.kind}</summary>
    <select aria-label="Hairline family" className="w-full bg-[#14111d]" value={line.kind}
      onChange={e=>write({kind:e.target.value as HairlineDefinition['kind'],elevationOffsetDeg:0,...(e.target.value==='custom'?{stops}:{}),...(e.target.value==='asymmetric'?{asymmetry:[[-40,6],[40,-3]] as [number,number][]}:{})},'family')}>
      {hairlineKinds.map(k=><option key={k}>{k}</option>)}
    </select>
    {offset(0,'Frontal height')}
    {corner>0&&corner<stops.length-1&&slider('Frontal width',stops[corner-1]![0]+.1,stops[corner+1]![0]-.1,stops[corner]![0],v=>
      write({...line,stops:stops.map(([a,b],i)=>[i===corner?v:a,b])},'width'))}
    {offset(51,'Left temple recession')}
    {offset(-51,'Right temple recession')}
    {slider('Corner sharpness',0,1,line.sharpness??0,v=>write({...line,sharpness:v},'corner'))}
    {point(0,'Central peak')}
    {point(nearest(68),'Sideburn elevation')}
    {point(stops.length-1,'Nape height')}
    {slider('Edge irregularity',0,4,line.irregularity??0,v=>write({...line,irregularity:v},'edge'))}
    <details><summary>Scalp points</summary>{stops.map(([a],i)=>point(i,'Elevation at '+a.toFixed(1)+'°'))}</details>
    <button type="button" className="text-violet-300" onClick={()=>write(reference,'reset')}>Reset to reference</button>
  </details>;
}

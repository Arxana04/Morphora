import React from 'react';
import { tipStyles, type UniversalHairDesign, type HairLockDefinition } from '@character-studio/shared-types';
import { useCreatorStore } from '../store/useCreatorStore';

export function HairLockControls({design}:{design:UniversalHairDesign}) {
  const save=useCreatorStore(s=>s.setUniversalHairDesign);
  const [selected,select]=React.useState('');
  const [point,setPoint]=React.useState(-1);
  const lock=design.locks.find(l=>l.id===selected) ?? design.locks[0];
  function edit(key:string,change:(item:HairLockDefinition)=>void) {
    if (!lock) return;
    const next=structuredClone(lock);
    change(next);
    save({...design,comparison:undefined,locks:design.locks.map(l=>l===lock?next:l)},lock.id+':'+key);
  }
  function add(copy?:HairLockDefinition) {
    const id=crypto.randomUUID();
    const next:HairLockDefinition=copy ? {...structuredClone(copy),id} : {
      id, regionId:'frontFringe', tier:'primary', curveType:'catmullRom',
      root:{azDeg:0,elDeg:56,clearance:0.003},controlPoints:[[0,0.17,0.055],[0.014,0.145,0.092],[0,0.085,0.1]],
      crossSection:{sides:10,edgeSharpness:0.3,knots:[{t:0,w:0.009,d:0.004,r:0,c:0},{t:0.5,w:0.015,d:0.006,r:0,c:0},{t:1,w:0.001,d:0.0005,r:0,c:0}]},
      layerDepth:0.5,shadeWeight:0.5,tipStyle:'tapered',mirror:false,colorRole:'base',anchor:0.2,
    };
    if (copy && next.root) next.root.azDeg=next.root.azDeg>175?next.root.azDeg-5:next.root.azDeg+5;
    save({...design,locks:[...design.locks,next]},'add:'+id);
    select(id);
    setPoint(-1);
  }
  const slider=(label:string,value:number,min:number,max:number,step:number,apply:(l:HairLockDefinition,v:number)=>void)=>
    <label className="block" key={label}>{label}
      <input className="w-full" type="range" min={min} max={max} step={step} value={value}
        onChange={e=>edit(label,l=>apply(l,e.target.valueAsNumber))}/>
    </label>;
  const knots=lock?.crossSection.knots;
  const index=lock && point>0 && point<lock.controlPoints.length ? point : -1;
  return <fieldset className="col-span-2 space-y-2 rounded-lg border border-[#39334b] p-2">
    <legend>Individual lock</legend>
    {lock && knots && <>
      <select aria-label="Hair lock" data-testid="hair-lock" className="w-full bg-[#14111D]" value={lock.id} onChange={e=>{select(e.target.value);setPoint(-1);}}>
        {design.locks.map(l=><option key={l.id} value={l.id}>{l.id}</option>)}
      </select>
      <select aria-label="Control point" className="w-full bg-[#14111D]" value={index} onChange={e=>setPoint(Number(e.target.value))}>
        <option value={-1}>Tip</option>
        {lock.controlPoints.slice(1,-1).map((_,i)=><option key={i} value={i+1}>Bend {i+1}</option>)}
      </select>
      {['Across','Height','Depth'].map((label,axis)=>slider((index<0?'Tip':'Bend '+index)+' · '+label,
        lock.controlPoints.at(index)![axis]!,-1.5,1.5,0.001,(l,v)=>{l.controlPoints.at(index)![axis]=v;}))}
      <details className="space-y-2">
        <summary>Root, shape and layering</summary>
        {lock.root && <>
          {slider('Root angle',lock.root.azDeg,-180,180,1,(l,v)=>{l.root!.azDeg=v;})}
          {slider('Root height',lock.root.elDeg,-90,90,1,(l,v)=>{l.root!.elDeg=v;})}
        </>}
        {slider('Layer',lock.layerDepth,0,1,0.01,(l,v)=>{l.layerDepth=v;})}
        {slider('Width',Math.max(...knots.map(k=>k.w)),0.001,0.09,0.001,(l,v)=>{
          const peak=Math.max(...knots.map(k=>k.w));
          l.crossSection.knots.forEach(k=>{k.w=Math.min(0.09,Math.max(0.0001,k.w*v/peak));});
        })}
        {slider('Thickness',Math.max(...knots.map(k=>k.d)),0.001,0.06,0.001,(l,v)=>{
          const peak=Math.max(...knots.map(k=>k.d));
          l.crossSection.knots.forEach(k=>{k.d=Math.min(0.06,Math.max(0.0001,k.d*v/peak));});
        })}
        {slider('Twist',knots.at(-1)!.r,-6.28,6.28,0.01,(l,v)=>{l.crossSection.knots.forEach(k=>{k.r=k.t*v;});})}
        {slider('Tip width',knots.at(-1)!.w,0.0001,0.09,0.0001,(l,v)=>{l.crossSection.knots.at(-1)!.w=v;})}
        <select aria-label="Tip shape" className="w-full bg-[#14111D]" value={lock.tipStyle}
          onChange={e=>edit('tip',l=>{l.tipStyle=e.target.value as HairLockDefinition['tipStyle'];})}>
          {tipStyles.map(t=><option key={t}>{t}</option>)}
        </select>
      </details>
    </>}
    <div className="flex justify-between text-violet-300">
      <button type="button" disabled={design.locks.length>=(design.transfer?512:240)} onClick={()=>add()}>Add lock</button>
      {lock && <>
        <button type="button" disabled={design.locks.length>=(design.transfer?512:240)} onClick={()=>add(lock)}>Duplicate</button>
        <button type="button" onClick={()=>save({...design,locks:design.locks.filter(l=>l!==lock).map(l=>l.parentId===lock.id?{...l,parentId:undefined}:l)},'remove:'+lock.id)}>Remove</button>
      </>}
    </div>
  </fieldset>;
}

import React,{useState} from 'react';
import {outfitDesignSchema,topDesignSchema,type OutfitDesign,type OutfitPiece} from '@character-studio/shared-types';
import {useCreatorStore} from '../store/useCreatorStore';

const key='morphora.clothing.parts.v1';
const pieces=['top','bottom','shoes'] as const;
const layerSchema=topDesignSchema.pick({sashColor:true,bandHeight:true,sashTail:true,innerColor:true,innerCrop:true});
type Layer={layer:'sash'|'lining';values:ReturnType<typeof layerSchema.parse>};
type Item=OutfitDesign|Layer;
function decode(raw:unknown):Item{
  if(raw && typeof raw==='object' && 'layer' in raw && 'values' in raw){
    const values=layerSchema.parse(raw.values);
    if(raw.layer==='sash'&&values.sashColor&&!values.innerColor)return {layer:'sash',values};
    if(raw.layer==='lining'&&values.innerColor&&!values.sashColor)return {layer:'lining',values:{innerColor:values.innerColor,innerCrop:values.innerCrop}};
    throw Error('Invalid layer');
  }
  return outfitDesignSchema.parse(raw);
}
const label=(item:Item)=>'layer' in item?item.layer:item.top?.kind??item.bottom?.kind??item.shoes?.kind??item.equipment?.[0]?.kind??'Outfit';
function readLibrary():Item[]{
  try{return JSON.parse(localStorage.getItem(key)??'[]').map(decode);}
  catch{return [];}
}
const button='text-[#b7acff] hover:underline';
export function ClothingAssets(){
  const design=useCreatorStore(s=>s.config.appearance.outfitDesign);
  const set=useCreatorStore(s=>s.setOutfitDesign);
  const [library,update]=useState(readLibrary);
  const [message,show]=useState('');
  const save=(list:Item[])=>{
    try{localStorage.setItem(key,JSON.stringify(list));update(list);show('Library updated on this device.');}
    catch{show('Could not save to device storage. Export the asset instead.');}
  };
  const apply=(item:Item)=>{
    if('layer' in item){
      if(!design?.top)return show('Wear a generated top before attaching this layer.');
      if(item.layer==='lining'&&!['open','wrap'].includes(design.top.closure))return show('Open the jacket before attaching a lining.');
      const base=item.layer==='sash'?{sashTail:undefined,bandHeight:undefined}:{underlayer:'shirt' as const};
      set({...design,top:{...design.top,...base,...item.values}},'layer:'+Date.now());
      return;
    }
    const equipment=[...(design?.equipment??[]),...(item.equipment??[])];
    if(equipment.length>16)return show('Remove an accessory before adding another.');
    set({...design,...item,equipment},'wear:'+Date.now());
  };
  const actions=(item:Item,remove:()=>void)=><div className="flex gap-3">
    <button type="button" className={button} onClick={()=>save([...library,item])}>Save</button>
    <a className={button} download={label(item)+'.json'} href={'data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify(item))}>Export</a>
    <button type="button" className={button} onClick={remove}>Remove</button>
  </div>;
  const change=(part:OutfitPiece,value:OutfitDesign[OutfitPiece])=>{
    const result={...design!,[part]:value};
    set(result.top||result.bottom||result.shoes||result.equipment?.length?result:null,part+':'+Date.now());
  };

  return <details data-testid="clothing-assets" className="space-y-2 text-[11px] text-[#cdc8df]">
    <summary className="cursor-pointer">Clothing &amp; accessory library · {library.length} saved</summary>
    {pieces.map(part=>{
      const piece=design?.[part];
      if(!piece)return null;
      return <div key={part} className="border-t border-white/10 pt-2">
        <label className="flex items-center gap-2"><input type="color" value={piece.color} onChange={e=>change(part,{...piece,color:e.target.value})}/>{piece.kind}</label>
        {actions({version:1,[part]:piece},()=>change(part,undefined))}
      </div>;
    })}
    {design?.top?.sashColor&&<div>Sash
      <input type="color" value={design.top.sashColor} onChange={e=>change('top',{...design.top!,sashColor:e.target.value})}/>
      {design.top.bandHeight!==undefined&&<input aria-label="Band height" type="range" min="0" max="1" step=".01" value={design.top.bandHeight} onChange={e=>change('top',{...design.top!,bandHeight:Number(e.target.value)})}/>}
      {actions({layer:'sash',values:{sashColor:design.top.sashColor,bandHeight:design.top.bandHeight,sashTail:design.top.sashTail}},()=>change('top',{...design.top!,sashColor:undefined,sashTail:undefined,bandHeight:undefined}))}
    </div>}
    {design?.top?.sleeveVolume!==undefined&&<label>Sleeve volume
      <input type="range" min="0" max="1" step=".01" value={design.top.sleeveVolume} onChange={e=>change('top',{...design.top!,sleeveVolume:Number(e.target.value)})}/>
    </label>}
    {design?.top?.innerColor&&<div>Inner shirt
      <input type="range" aria-label="Crop length" min="0" max="1" step=".01" value={design.top.innerCrop??0} onChange={e=>change('top',{...design.top!,innerCrop:Number(e.target.value)})}/>
      {actions({layer:'lining',values:{innerColor:design.top.innerColor,innerCrop:design.top.innerCrop}},()=>change('top',{...design.top!,innerColor:undefined,innerCrop:undefined,underlayer:'none',outerOff:false}))}
    </div>}
    {design?.equipment?.map((item,i)=>{
      const edit=(patch:Partial<typeof item>|null)=>set({...design,equipment:design.equipment!.flatMap((v,j)=>j!==i?[v]:patch?[{...v,...patch}]:[])},'equipment:'+i+':'+Date.now());
      return <div key={i} className="border-t border-white/10 pt-2 space-y-1">
        <p>{i+1} · {item.kind} · <button type="button" className={button} onClick={()=>edit({side:item.side==='left'?'right':'left'})}>{item.side}</button></p>
        <div className="flex gap-2">{(['color','trim','grip'] as const).map(k=><input key={k} aria-label={item.kind+' '+k} type="color" value={item[k]} onChange={e=>edit({[k]:e.target.value})}/>)}</div>
        {(['angle','offset','size'] as const).map(k=><label key={k} className="flex justify-between">{k}
          <input type="range" min={k==='size'?.35:k==='angle'?-1.5:-.2} max={k==='size'?1.6:k==='angle'?1.5:.2} step=".005" value={item[k]} onChange={e=>edit({[k]:Number(e.target.value)})}/>
        </label>)}
        {actions({version:1,equipment:[item]},()=>edit(null))}
      </div>;
    })}
    {library.map((item,i)=><div key={i} className="flex gap-3">
      <button type="button" className={button} onClick={()=>apply(item)}>Wear saved {label(item)} {i+1}</button>
      <button type="button" className={button} onClick={()=>save(library.filter((_,j)=>i!==j))}>Delete</button>
    </div>)}
    <label className="block">Import native outfit or piece
      <input type="file" accept=".json" className="block w-full" onChange={async e=>{
        const file=e.target.files?.[0];if(!file)return;
        try{if(file.size>100000)throw Error();apply(decode(JSON.parse(await file.text())));}
        catch{show('Invalid clothing document.');}
      }}/>
    </label>
    <p role="status">{message}</p>
  </details>;
}

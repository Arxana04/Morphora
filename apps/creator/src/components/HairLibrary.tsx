import { useState } from 'react';
import { universalHairDesignSchema } from '@character-studio/shared-types';
import { useCreatorStore } from '../store/useCreatorStore';

const prefix='morphora.hairLibrary.v1.';
function entries(){
  return Object.keys(localStorage).filter(k=>k.startsWith(prefix)).sort().reverse().map(key=>{
    const stored=JSON.parse(localStorage.getItem(key)??'null');
    return {key,label:String(stored?.label??'Unnamed hair')};
  });
}

export function HairLibrary(){
  const design=useCreatorStore(s=>s.config.appearance.universalHairDesign);
  const [name,setName]=useState('');
  const [items,setItems]=useState<ReturnType<typeof entries>>([]);
  const [message,setMessage]=useState('');
  function refresh(){
    try {setItems(entries());} catch {setMessage('Local hair library unavailable. Export the blueprint as JSON.');}
  }
  function save(){
    if(!design || !name.trim()) return;
    try {
      const id=crypto.randomUUID(), label=name.trim();
      const data=universalHairDesignSchema.parse({...design,id,label});
      localStorage.setItem(prefix+Date.now()+id,JSON.stringify(data));
      refresh();
      setMessage('Saved on this device.');
      setName('');
    } catch {setMessage('Could not save locally. Export the blueprint as JSON.');}
  }
  function load(key:string){
    try {
      const stored=universalHairDesignSchema.parse(JSON.parse(localStorage.getItem(key)??'null'));
      useCreatorStore.getState().setUniversalHairDesign(stored,'library:'+key);
      setMessage('Applied '+stored.label);
    } catch {setMessage('This saved hairstyle could not be opened.');}
  }
  return <details className="col-span-2 space-y-2 rounded-md border border-[#39334b] p-2" onToggle={e=>{if(e.currentTarget.open) refresh();}}>
    <summary className="cursor-pointer">Hair Library</summary>
    {design && <div className="flex gap-1">
      <input aria-label="Hairstyle name" className="min-w-0 flex-1 rounded bg-[#171421] p-1" placeholder="Hairstyle name" maxLength={80} value={name} onChange={e=>setName(e.target.value)}/>
      <button type="button" disabled={!name.trim()} className="text-violet-300 disabled:opacity-40" onClick={save}>Save hair</button>
    </div>}
    {items.map(({key,label})=><button type="button" className="block w-full truncate text-left text-violet-300" key={key} onClick={()=>load(key)}>Use {label}</button>)}
    {message && <div role="status">{message}</div>}
  </details>;
}

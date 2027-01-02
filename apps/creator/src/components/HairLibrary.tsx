import { useEffect, useRef, useState } from 'react';
import { universalHairDesignSchema } from '@character-studio/shared-types';
import { useCreatorStore } from '../store/useCreatorStore';
import { ConfirmDelete } from './ConfirmDelete';

const prefix='morphora.hairLibrary.v1.';
const maxNameLength=80;
function entries(){
  return Object.keys(localStorage).filter(k=>k.startsWith(prefix)).sort().reverse().map(key=>{
    let label='Unnamed hair';
    try {
      const stored=JSON.parse(localStorage.getItem(key)??'null');
      if(typeof stored?.label==='string' && stored.label.trim()) label=stored.label;
    } catch { /* Keep the entry listed so it can still be deleted. */ }
    return {key,label};
  });
}

export function HairLibrary(){
  const design=useCreatorStore(s=>s.config.appearance.universalHairDesign);
  const [name,setName]=useState('');
  const [items,setItems]=useState<ReturnType<typeof entries>>([]);
  const [message,setMessage]=useState('');
  const [renaming,setRenaming]=useState<string|null>(null);
  const [renameDraft,setRenameDraft]=useState('');
  const [deleting,setDeleting]=useState<string|null>(null);
  const renameInput=useRef<HTMLInputElement>(null);
  const renameButtons=useRef(new Map<string,HTMLButtonElement>());
  const summary=useRef<HTMLElement>(null);
  const focusRenameFor=useRef<string|null>(null);

  useEffect(()=>{
    if(renaming) {
      renameInput.current?.focus();
      renameInput.current?.select();
    } else if(focusRenameFor.current) {
      renameButtons.current.get(focusRenameFor.current)?.focus();
      focusRenameFor.current=null;
    }
  },[renaming,items]);

  function refresh(){
    try {setItems(entries());} catch {setMessage('Local hair library unavailable. Export the blueprint as JSON.');}
  }
  function save(){
    if(!design || !name.trim()) return;
    try {
      const id=crypto.randomUUID(), label=name.trim().slice(0,maxNameLength);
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
  function startRename(key:string,label:string){
    setDeleting(null);
    setRenameDraft(label);
    setRenaming(key);
    setMessage('');
  }
  function cancelRename(key:string){
    focusRenameFor.current=key;
    setRenaming(null);
    setRenameDraft('');
  }
  function saveRename(key:string){
    const label=renameDraft.trim();
    if(!label || label.length>maxNameLength) return;
    try {
      const stored=universalHairDesignSchema.parse(JSON.parse(localStorage.getItem(key)??'null'));
      const data=universalHairDesignSchema.parse({...stored,label});
      localStorage.setItem(key,JSON.stringify(data));
      focusRenameFor.current=key;
      setRenaming(null);
      setRenameDraft('');
      refresh();
      setMessage('Renamed to '+label+'.');
    } catch {setMessage('This saved hairstyle could not be renamed.');}
  }
  function remove(key:string,label:string){
    try {
      localStorage.removeItem(key);
      if(renaming===key) {setRenaming(null); setRenameDraft('');}
      refresh();
      setMessage('Deleted '+label+'.');
      summary.current?.focus();
    } catch {setMessage('This saved hairstyle could not be deleted.');}
  }
  return <details className="col-span-2 space-y-2 rounded-md border border-[#39334b] p-2" onToggle={e=>{if(e.currentTarget.open) refresh();}}>
    <summary ref={summary} className="cursor-pointer">Hair Library</summary>
    {design && <div className="flex gap-1">
      <input aria-label="Hairstyle name" className="min-w-0 flex-1 rounded bg-[#171421] p-1" placeholder="Hairstyle name" maxLength={maxNameLength} value={name} onChange={e=>setName(e.target.value)}/>
      <button type="button" disabled={!name.trim()} className="text-violet-300 disabled:opacity-40" onClick={save}>Save hair</button>
    </div>}
    {items.map(({key,label})=>renaming===key
      ? <form key={key} className="flex flex-wrap items-center gap-1" onSubmit={e=>{e.preventDefault(); saveRename(key);}}>
          <input ref={renameInput} aria-label={'Rename '+label} className="min-w-0 flex-1 rounded bg-[#171421] p-1" maxLength={maxNameLength} value={renameDraft}
            onChange={e=>setRenameDraft(e.target.value)}
            onKeyDown={e=>{
              if(e.nativeEvent.isComposing || e.keyCode===229) return;
              if(e.key==='Escape'){e.preventDefault(); e.stopPropagation(); cancelRename(key);}
              else if(e.key==='Enter'){e.preventDefault(); saveRename(key);}
            }}/>
          <button type="submit" disabled={!renameDraft.trim()} className="text-violet-300 disabled:opacity-40">Save name</button>
          <button type="button" onClick={()=>cancelRename(key)}>Cancel</button>
        </form>
      : <ConfirmDelete key={key} name={label} label={'Delete '+label} open={deleting===key}
          onOpen={()=>{setRenaming(null); setDeleting(key);}} onClose={()=>setDeleting(null)} onDelete={()=>remove(key,label)}
          className="flex items-center gap-1" triggerClassName="shrink-0 text-red-300" trigger="Delete"
          openClassName="flex flex-wrap items-center gap-2">
          <button type="button" className="min-w-0 flex-1 truncate text-left text-violet-300" onClick={()=>load(key)}>Use {label}</button>
          <button type="button" ref={el=>{if(el) renameButtons.current.set(key,el); else renameButtons.current.delete(key);}}
            aria-label={'Rename '+label} className="shrink-0 text-violet-300" onClick={()=>startRename(key,label)}>Rename</button>
        </ConfirmDelete>)}
    {message && <div role="status">{message}</div>}
  </details>;
}

import { useEffect, useRef, useState } from 'react';
import { Archive, LoaderCircle, X } from 'lucide-react';
import { durationOf } from '@character-studio/puppet';
import { app, inMacApp } from '../../desktop/app';
import { download } from '../../runtime/capture';
import { usePuppet } from '../session';

const url='/__morphora/agent/live/export';
export async function formats() {
  try {
    if(inMacApp()) return JSON.parse(await app.live('formats',''));
    if(!['127.0.0.1','[::1]','localhost'].includes(location.hostname))return;
    const response=await fetch(url,{cache:'no-store'});
    if (response.ok) return await response.json();
  } catch { /* The portable kit is always available. */ }
}

async function convert(kit:Blob,signal:AbortSignal) {
  signal.throwIfAborted();
  if (kit.size>96*1024*1024) throw Error('This model exceeds the 96 MB direct export limit. Save the PuppetLoom kit instead.');
  if (inMacApp()) {
    const stop=()=>void app.stopLive().catch(()=>{});
    const parts:string[]=[],data=new Uint8Array(await kit.arrayBuffer());
    for(let i=0;i<data.length;i+=24576)parts.push(btoa(String.fromCharCode(...data.subarray(i,i+24576))));
    signal.throwIfAborted();
    signal.addEventListener('abort',stop,{once:true});
    try {
      const bytes=await app.liveExport(parts.join(''));
      if (new DataView(bytes).getUint32(0,true)!==0x04034b50) throw Error(JSON.parse(new TextDecoder().decode(bytes)).error);
      return new Blob([bytes],{type:'application/zip'});
    } finally { signal.removeEventListener('abort',stop); }
  }
  const response=await fetch(url,{method:'POST',body:kit,signal});
  if(!response.ok || response.headers.get('content-type')!=='application/zip')
    throw Error((await response.json().catch(()=>null))?.error || 'The local PuppetLoom exporter did not return a project.');
  return response.blob();
}

export function ExportModel() {
  const [ready,set]=useState<{puppetloom:boolean;cubism:boolean}>(),[progress,report]=useState('');
  const [error,fail]=useState('');
  const job=useRef<AbortController|null>(null);
  useEffect(()=>{
    void formats().then(set);
    return ()=>job.current?.abort();
  },[]);
  if(!ready?.puppetloom)return null;
  const name=ready.cubism?'Cubism + PuppetLoom':'PuppetLoom project';
  const save=async()=>{
    const {puppet,take}=usePuppet.getState();
    if(!puppet || job.current)return;
    const abort=new AbortController(), {signal}=abort;
    job.current=abort;
    try {
      fail(''); report('Drawing layers…');
      const {renderArtwork}=await import('../artwork');
      const kit=await renderArtwork(puppet,{loom:true,take:durationOf(take)>0 && take.keys.length>=2?take:undefined,
        progress:(t)=>{signal.throwIfAborted();report('Drawing layers · '+Math.round(t*100)+'%');}});
      report('Building '+name+'…');
      const archive=await convert(kit,signal);
      signal.throwIfAborted();
      const title=puppet.header.name.replace(/[^\p{L}\p{N}_ -]/gu,'').trim().slice(0,64)||'Puppet';
      download(archive,title+'-Live.zip');
    } catch (e){if(!signal.aborted)fail(e instanceof Error?e.message:String(e));}
    finally{job.current=null;report('');}
  };
  return <div className="rounded-lg border border-[#55467a] bg-[#241e35] p-2">
    <div className="flex gap-1">
      <button data-testid="live-export" onClick={()=>void save()} disabled={!!progress}
        className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-[#8057ec] p-2 text-xs font-semibold text-white hover:bg-[#946ef4] disabled:opacity-70">
        {progress?<LoaderCircle size={15} className="animate-spin"/>:<Archive size={15}/>}{progress || 'Export '+name}</button>
      {progress && <button className="cursor-pointer p-1" aria-label="Stop export" onClick={()=>job.current?.abort()}><X size={16}/></button>}
    </div>
    <p className="mt-2 text-[10.5px] leading-relaxed text-[#c0b6d5]">{ready.cubism?'PSD, .cmo3, .moc3 and the PuppetLoom project. Cubism rebuilds the rig. Keep the puppet file for articulated hands.':'PSD, editable project and portable model. Runs on this device.'}</p>
    {error && <p role="alert" className="mt-1 text-[11px] text-[#ffba9d]">{error}</p>}
  </div>;
}

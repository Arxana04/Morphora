import { useEffect, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, FileImage, LoaderCircle, RefreshCw, Unplug, X } from 'lucide-react';
import { download } from '../../runtime/capture';
import { available, draw, liveRig, status, type Connection, type RigResult } from './client';
import { LivePreview } from './LivePreview';
import './live.css';

const example='A young adult sky courier with gold hairpins, wavy blonde hair with pink tips, loose braids, luminous blue eyes, a cropped navy jacket with white cuffs, a black pleated skirt, utility belts and dark lace-up boots.';
const errorMessage=(e:unknown) => e instanceof Error ? e.message : String(e);
const imageTypes=['image/jpeg','image/png','image/webp'];
interface Props {
  open:(result:RigResult,save:boolean)=>void;
  guard:(action:()=>void)=>void;
  onBusy:(state:boolean)=>void;
}

export function LiveStudio({open,guard,onBusy}:Props) {
  const [connection,connect]=useState<Connection>({state:'checking',message:'Checking Antigravity'});
  const [reference,select]=useState<File>(), preview=useRef<HTMLCanvasElement>(null);
  const [prompt,describe]=useState(''),[name,setName]=useState('');
  const [step,report]=useState(''), [seconds,elapsed]=useState(0), [error,warn]=useState('');
  const [art,keep]=useState<Blob>(), [drag,over]=useState(false), [reading,load]=useState(false);
  const input=useRef<HTMLInputElement>(null),active=useRef<AbortController|null>(null),revision=useRef(0);
  const busy=!!step || reading;
  const refresh=()=>void status().then(connect);
  useEffect(()=>{ refresh();return ()=>{revision.current++;active.current?.abort();}; },[]);
  useEffect(()=>{
    const canvas = preview.current;
    if (!reference || !canvas) return;
    canvas.getContext('2d')?.clearRect(0, 0, 108, 108);
    let active = true;
    void createImageBitmap(reference).then(bitmap => {
      try {
        if (!active) return;
        const scale = 108 / Math.max(bitmap.width, bitmap.height);
        const w = bitmap.width * scale, h = bitmap.height * scale;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(bitmap, (108 - w) / 2, (108 - h) / 2, w, h);
      } finally { bitmap.close(); }
    }).catch(() => { if (active) warn('Could not preview the selected image.'); });
    return () => { active = false; };
  },[reference]);
  useEffect(()=>{
    if (!step) return;
    const start=performance.now();elapsed(0);
    const timer=setInterval(()=>elapsed(Math.floor((performance.now()-start)/1000)),1000);
    return ()=>clearInterval(timer);
  },[step]);
  const add=async(file?:File)=>{
    if (!file || busy) return;
    const id=++revision.current;
    warn('');load(true);
    try {
      const image=/\.charakit$/i.test(file.name)?await (await import('./charakit')).charakitReference(file):file;
      if (!imageTypes.includes(image.type) || image.size>12*1024*1024) throw Error('Choose a PNG, JPEG or WebP image up to 12 MB.');
      const bitmap=await createImageBitmap(image);
      const large=bitmap.width*bitmap.height>36_000_000;bitmap.close();
      if (large) throw Error('Choose a picture up to 36 megapixels.');
      if (id===revision.current) {select(image);keep(undefined);}
    } catch (e) { if(id===revision.current)warn(errorMessage(e)); }
    finally { if(id===revision.current)load(false); }
  };
  const build=async(local?:Blob)=>{
    if (busy||active.current) return;
    const abort=new AbortController(),{signal}=abort;
    active.current=abort;onBusy(true);warn('');
    try {
      report(local?'Opening drawing':'Drawing with Antigravity');
      // Only provider output needs a recovery download. Local files already
      // belong to the user and must never enter the generated-art download.
      keep(undefined);
      let image = local;
      if (!image) {
        const generated = await draw(prompt.trim(), reference, signal);
        signal.throwIfAborted();
        keep(generated);
        image = generated;
      }
      signal.throwIfAborted();
      const title=name.trim() || reference?.name.replace(/\.[^.]*$/,'').slice(0,48) || 'Live character';
      const result=await liveRig(image,title,signal,report);
      signal.throwIfAborted();
      open(result,true);
    } catch (err) { if(!signal.aborted)warn(errorMessage(err)); }
    finally {
      if (active.current===abort) active.current=null;
      if (!signal.aborted) { report('');onBusy(false);refresh(); }
    }
  };
  const stop=()=>{active.current?.abort();report('');onBusy(false);};
  const ready=available(connection);
  return <section className="live-studio" data-testid="live-studio" onPaste={e=>{
    const image=e.clipboardData.files[0]; if(image){e.preventDefault();void add(image);}
  }} onDragOver={e=>{e.preventDefault();over(true);}} onDragLeave={e=>{ if(!e.currentTarget.contains(e.relatedTarget as Node|null))over(false); }}
    onDrop={e=>{e.preventDefault();over(false);void add(e.dataTransfer.files[0]);}}>
    <LivePreview busy={busy} choose={result=>guard(()=>open(result,false))}/>
    <div className="live-scroll">
    <form className="live-form" onSubmit={e=>{e.preventDefault(); if(ready && (prompt.trim()||reference))guard(()=>void build());}}>
      <div className="live-connection" data-ready={ready} role="status">
        {ready?<CheckCircle2 size={15}/>:<Unplug size={15}/>}<span>{connection.message}</span>
        <button type="button" aria-label="Check Antigravity connection" disabled={busy} onClick={refresh}><RefreshCw size={14}/></button>
      </div>
      <h2>Bring a character to life</h2>
      <p>Describe your character or add a reference. Get an editable model with a wave, blinking eyes and moving hair.</p>
      <fieldset disabled={busy}>
        <div className="live-fields">
          <label htmlFor="live-prompt">Character description</label>
          <button type="button" onClick={()=>describe(example)}>Use example</button>
        </div>
        <textarea id="live-prompt" data-testid="live-prompt" placeholder="An inventor with silver braids, amber eyes and a midnight-blue flight jacket…" value={prompt}
          maxLength={2400} onChange={e=>describe(e.target.value)}/>
        <input ref={input} type="file" hidden data-testid="live-file" accept=".charakit,image/png,image/jpeg,image/webp" onChange={e=>{
          void add(e.target.files?.[0]); e.target.value='';
        }}/>
        <div className="live-drop" data-drag={drag}>
          <button type="button" onClick={()=>input.current?.click()}>
            {reference?<canvas ref={preview} width={108} height={108} role="img" aria-label="Selected reference"/>:<FileImage size={23} strokeWidth={1.5}/>}
            <span><strong>{reading?'Opening drawing…':reference?.name||'Drop, paste or choose a reference'}</strong>
              <small>{reference?'Choose another drawing':'PNG, JPEG, WebP or Charakuru .charakit'}</small></span>
          </button>
          {reference && <button type="button" aria-label="Remove reference" onClick={()=>{select(undefined);keep(undefined);}}><X size={16}/></button>}
        </div>
        <input className="live-name" aria-label="Character name" placeholder="Character name (optional)" maxLength={64} value={name} onChange={e=>setName(e.target.value)}/>
      </fieldset>
      {error && <div role="alert" className="live-warning">{error}</div>}
      {step ? <div className="live-busy"><span role="status"><LoaderCircle size={16}/> {step} · {seconds}s</span>
        <button type="button" onClick={stop}>Stop</button></div> :
        <>
          {ready && <button type="submit" data-testid="live-generate" className="live-generate" disabled={busy||(!prompt.trim()&&!reference)}>
            {connection.state==='available'?'Connect and generate':'Generate with Antigravity'}<ArrowRight size={17}/></button>}
          {reference && <button type="button" className={ready?'live-local':'live-generate'} data-testid="live-local" disabled={busy}
            onClick={()=>guard(()=>void build(reference))}>Rig this T-pose locally</button>}
          {art && error && <button type="button" className="live-local" onClick={()=>download(art,'Drawing.'+art.type.split('/')[1])}>Save generated drawing</button>}
        </>}
      <small className="live-note">{ready?'Generate shares your brief and selected image with your Antigravity account. It uses your image quota. ':''}
        {connection.state==='available'?'The first run adds Morphora Live to your MCP tools. ':''}Rigging and project saves stay on this device.</small>
    </form>
    </div>
  </section>;
}

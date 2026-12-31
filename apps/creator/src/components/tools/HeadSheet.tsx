import { HairVolume, type Inspection } from './HairVolume';
import { buildHull } from '@character-studio/character-assembler';
import { useEffect, useRef, useState } from 'react';
import { headOrder, analyzeHeadSheet, type solveHeadSheet, type HeadBox } from '../../photo/headSheet';
import { photoProblem, sizeProblem } from '../../photo/readPhoto';
import { useCreatorStore } from '../../store/useCreatorStore';

const labels = ['Front','¾ right','Right','Back','Left','¾ left'];
const button = 'rounded-md border border-[#50495e] px-3 py-2 disabled:opacity-40 hover:bg-[#392658]';

export function HeadSheet({source}:{source:{id:string;url:string;name:string;blob:Blob}}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const image=useRef<HTMLImageElement>(null);
  const start=useRef<number[] | null>(null);
  const [boxes,setBoxes]=useState<HeadBox[]>([]);
  const [drag,setDrag]=useState<HeadBox>();
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [inspection,setInspection]=useState<Inspection>();
  const [preview,setPreview]=useState(false);
  const [duration,setDuration]=useState(0);
  const worker=useRef<Worker|null>(null);
  useEffect(()=>()=>worker.current?.terminate(),[]);
  const [draft,setDraft]=useState<ReturnType<typeof solveHeadSheet>>();
  const [group,setGroup]=useState('all');
  const current=useCreatorStore(s=>s.config.appearance.universalHairDesign);
  function point(e: React.PointerEvent) {
    const img=image.current!, rect=img.getBoundingClientRect();
    return [Math.round(img.naturalWidth*Math.max(0,Math.min(1,(e.clientX-rect.left)/rect.width))),
      Math.round(img.naturalHeight*Math.max(0,Math.min(1,(e.clientY-rect.top)/rect.height)))] as const;
  }
  function bounds(e:React.PointerEvent) {
    const [x,y]=point(e), a=start.current![0]!, b=start.current![1]!;
    return {x:Math.min(x,a),y:Math.min(y,b),width:Math.abs(x-a),height:Math.abs(y-b)};
  }
  function correct(view:number,k:number) {
    if (!inspection || busy || draft) return;
    const views=structuredClone(inspection.evidence.views);
    const v=views[view]!, value=v.mask96![k]?0:1;
    for(const d of [0,-1,1,-96,96]){
      if(k+d<0||k+d>=9216 || Math.abs((k+d)%96-k%96)>1) continue;
      v.mask96![k+d]=value;
      if(v.unknown96) v.unknown96[k+d]=0;
    }
    setInspection({evidence:{...inspection.evidence,views},hull:buildHull(views,preview?48:80)});
  }
  function solve() {
    if(!inspection || busy) return;
    const task=new Worker(new URL('../../photo/hair.worker.ts',import.meta.url),{type:'module'});
    worker.current=task;
    setBusy(true);
    setError('');
    function finish(){task.terminate();worker.current=null;setBusy(false);}
    task.onmessage=({data})=>{
      if(data.error) setError(data.error);
      else { setDraft(data.draft);setDuration(data.ms); }
      finish();
    };
    task.onerror=()=>{setError('Could not fit hair. Your measurements are preserved.');finish();};
    task.postMessage({...inspection,preview});
  }
  async function fit() {
    setBusy(true);
    setError('');
    try {
      const img=image.current!;
      const problem=photoProblem(new Uint8Array(await source.blob.slice(0,32).arrayBuffer()),source.blob.size) || sizeProblem(img.naturalWidth,img.naturalHeight);
      if (problem) throw new Error(problem);
      await new Promise(resolve=>setTimeout(resolve,30));
      const canvas=document.createElement('canvas');
      canvas.width=img.naturalWidth;
      canvas.height=img.naturalHeight;
      const ctx=canvas.getContext('2d')!;
      ctx.drawImage(img,0,0);
      const evidence=analyzeHeadSheet(ctx.getImageData(0,0,canvas.width,canvas.height),boxes,source.name);
      setInspection({evidence,hull:buildHull(evidence.views,preview?48:80)});
    } catch(e) { setError(e instanceof Error ? e.message : 'Could not read the sheet.'); }
    finally {setBusy(false);}
  }
  function apply() {
    if (!draft) return;
    const store=useCreatorStore.getState();
    const next=draft.result.blueprint;
    if (group!=='all' && current) {
      const locks=next.locks.filter(l=>l.regionId===group);
      const regions=next.regions.filter(r=>r.id===group);
      if (!locks.length || !regions.length) return;
      store.setUniversalHairDesign({...current,locks:[...current.locks.filter(l=>l.regionId!==group),...locks],
        regions:[...current.regions.filter(r=>r.id!==group),...regions]},'reference:'+group+':'+Date.now());
    } else store.setUniversalHairDesign(next,'sheet:'+Date.now());
    dialog.current?.close();
    store.setSelectedCategory('hair');
  }
  return <>
    <button type="button" data-testid="head-sheet" className={button+' text-[11px]'} onClick={()=>dialog.current?.showModal()}>Reconstruct hair from six heads</button>
    <dialog ref={dialog} className="m-auto w-[94vw] max-w-[1550px] rounded-xl bg-[#171421] p-4 text-[13px] text-white backdrop:bg-black/75">
      <div className="flex items-center justify-between gap-3">
        <strong>Universal Hair · {boxes.length}/6</strong>
        <p>{boxes.length<6 ? 'Drag a box around '+labels[boxes.length]+'. Include the whole hair width, from crown to chin.' : 'Review the six boxes before fitting.'}</p>
        <button type="button" className={button} onClick={()=>dialog.current?.close()}>Close</button>
      </div>
      {inspection ? <HairVolume inspection={inspection} draft={draft} correct={correct}/> :
      <div className="relative mx-auto my-3 w-fit touch-none select-none cursor-crosshair"
        onPointerDown={e=>{if (busy || boxes.length===6 || !e.isPrimary) return; e.currentTarget.setPointerCapture(e.pointerId);start.current=[...point(e)];}}
        onPointerMove={e=>{if (start.current) setDrag(bounds(e));}}
        onPointerCancel={()=>{start.current=null;setDrag(undefined);}}
        onPointerUp={e=>{
          if (!start.current) return;
          const box=bounds(e);
          setDrag(undefined);start.current=null;
          if (box.width<20 || box.height<20) return setError('Each head needs at least 20 pixels in both directions.');
          setError('');setBoxes([...boxes,box]);
        }}>
        <img ref={image} alt="Select six heads" draggable={false} className="block max-h-[65vh] max-w-full" src={source.url}/>
        {[...boxes,...(drag?[drag]:[])].map((b,i)=>{
          const w=image.current!.naturalWidth,h=image.current!.naturalHeight;
          return <div key={i} className="pointer-events-none absolute border border-violet-300" style={{left:100*b.x/w+'%',top:100*b.y/h+'%',width:100*b.width/w+'%',height:100*b.height/h+'%'}}>
            <span className="absolute top-full whitespace-nowrap bg-[#492c89] px-1 text-[11px]">{labels[i]}</span>
          </div>;
        })}
      </div>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={button} disabled={!boxes.length || busy} onClick={()=>{if(!inspection) setBoxes(boxes.slice(0,-1));setInspection(undefined);setDraft(undefined);setGroup('all');setError('');}}>{inspection?'Back to boxes':'Undo box'}</button>
        {!inspection && <select aria-label="Fit quality" value={preview?'preview':'quality'} className="bg-[#272037]" onChange={e=>setPreview(e.target.value==='preview')}>
          <option value="quality">High quality</option><option value="preview">Quick preview</option>
        </select>}
        {!draft && <button type="button" className={button} disabled={boxes.length!==headOrder.length || busy} onClick={()=>inspection?solve():void fit()}>{busy?'Working…':inspection?'Fit hair':'Inspect volume'}</button>}
        {draft && <button type="button" className={button} onClick={()=>{setDraft(undefined);setGroup('all');}}>Correct masks</button>}
        {draft && <>
          <p>{preview?'Preview':'Draft'} · {duration} ms · {draft.result.proxyFit?.iterations} full trials · {draft.result.proxyFit?.trials} local trials · {draft.result.blueprint.locks.length} locks · {draft.result.blueprint.bundles.length} {draft.result.blueprint.bundles.length===1?'tie':'ties'} · visual match unverified</p>
          {current && <select aria-label="Replace hair group" className="bg-[#272037]" value={group} onChange={e=>setGroup(e.target.value)}>
            <option value="all">Whole hairstyle</option>
            {draft.result.blueprint.regions.filter(r=>draft.result.blueprint.locks.some(l=>l.regionId===r.id)).map(r=><option key={r.id} value={r.id}>{r.id}</option>)}
          </select>}
          <button type="button" className={button+' bg-[#6433b7]'} onClick={apply}>Apply and edit hair</button>
        </>}
      </div>
      {draft && <p className="mt-2 text-xs">{draft.result.proxyFit?.guard.status==='failed'?'Below 90% target':'Unverified'} · Estimated silhouette overlap on a generic head · {draft.result.proxyFit?.views.map(v=>v.view+' '+Math.round(v.after*100)+'%').join(' · ')}</p>}
      {draft?.result.proxyFit?.fixed.filter(pair=>pair.ceiling<0.9).map(pair=>
        <p key={pair.a} className="mt-1 text-xs text-amber-200">{pair.a} / {pair.b} · {pair.conflicts} conflicting pixels. With this scalp cap, at least one view is limited to {(pair.ceiling*100).toFixed(1)}% overlap. Review mask alignment.</p>)}
      {error && <p role="alert">{error}</p>}
    </dialog>
  </>;
}

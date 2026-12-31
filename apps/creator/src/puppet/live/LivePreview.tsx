import { useEffect, useRef, useState } from 'react';
import { Pause, Play, ArrowUpRight } from 'lucide-react';
import { ease, PuppetPlayer, readPuppet, samplePerformance } from '@character-studio/puppet';
import { helloTake, type RigResult } from './client';

export function LivePreview({choose,busy}: { choose:(result:RigResult)=>void; busy:boolean }) {
  const [list,setList]=useState<string[]>([]);
  const [name,select]=useState(''), [clip,show]=useState<RigResult>();
  const [failed,fail]=useState(false), [playing,setPlaying]=useState(!matchMedia('(prefers-reduced-motion: reduce)').matches);
  const run=useRef(playing), holder=useRef<HTMLDivElement>(null);
  const root=import.meta.env.BASE_URL+'live-examples/';
  useEffect(()=>{
    if (!['127.0.0.1','localhost','[::1]'].includes(location.hostname)) return;
    const controller=new AbortController();
    void fetch(root+'library.json',{signal:controller.signal}).then(r=>r.json()).then(data=>{
      if (!Array.isArray(data)) return;
      const names = data.filter(v=>typeof v==='string' && /^[a-zA-Z0-9 _-]{1,32}$/.test(v)).slice(0,8);
      setList(names); select(names[0]||'');
    }).catch(()=>{});
    return () => controller.abort();
  },[root]);
  useEffect(()=>{
    if (!name || !holder.current) return;
    const controller=new AbortController();
    const canvas=document.createElement('canvas'), take=helloTake();
    holder.current.append(canvas);
    let player:PuppetPlayer|undefined,frame=0,clock=run.current?0:1.4,previous=0,dirty=true;
    const render=(now:number)=>{
      if (!player || controller.signal.aborted) return;
      frame=requestAnimationFrame(render);
      const dt=previous?Math.min(.06,(now-previous)/1000):0;
      previous=now;
      const width=Math.round(canvas.clientWidth*Math.min(2,devicePixelRatio)),height=Math.round(canvas.clientHeight*Math.min(2,devicePixelRatio));
      if (!width || !height) return;
      if (width!==canvas.width || height!==canvas.height) {canvas.width=width;canvas.height=height;dirty=true;}
      if (!run.current && !dirty) return;
      if (run.current) clock=(clock+dt)%4.4;
      const { canvas:c, eyes }=player.puppet.header, scale=(c.top-c.bottom)/2;
      // Leave room for the hand at the widest part of the lift and return.
      const out = (a:number,b:number,c:number,d:number) => ease((clock-a)/(b-a))*(1-ease((clock-c)/(d-c)));
      const wide = out(.05,.53,.62,1.18)+out(2.26,2.83,2.93,3.51);
      player.view={x:(.108+.092*wide)*scale,y:eyes[0][1]-.244*scale,height:Math.max(1.08,(1.08+.31*wide)*height/width)*scale};
      player.values=samplePerformance(take,clock); player.draw(dt);
      dirty=false;
    };
    show(undefined);fail(false);
    void (async()=>{
      const r=await fetch(root+encodeURIComponent(name)+'.mopuppet',{signal:controller.signal});
      if (!r.ok) throw Error();
      const file=new Uint8Array(await r.arrayBuffer());
      const puppet=readPuppet(file);
      player=await PuppetPlayer.open(canvas,puppet);
      if (controller.signal.aborted) { player.dispose(); return; }
      show({file,notes:['Local example. Raise both arms to 65° for the source T-pose.']});
      frame=requestAnimationFrame(render);
    })().catch(()=>{if(!controller.signal.aborted)fail(true);});
    return ()=>{controller.abort(); cancelAnimationFrame(frame);player?.dispose();canvas.remove();};
  },[name,root]);
  return <div className="live-preview" aria-label="Live character preview">
    {(!name || failed) && <img className="live-cover" alt="" src={import.meta.env.BASE_URL+'site/studio/layered.webp'}/>}
    <div className="live-canvas" ref={holder}/>
    <div className="live-examples">
      {list.map(title=><button key={title} aria-pressed={name===title} onClick={()=>select(title)}>{title}</button>)}
      {clip && <button className="live-play" aria-label={playing?'Pause preview':'Play preview'} onClick={()=>{run.current=!playing;setPlaying(!playing);}}>
        {playing?<Pause size={14}/>:<Play size={14}/>}</button>}
    </div>
    {clip && <button className="live-open" disabled={busy} onClick={()=>choose(clip)}>Edit {name}<ArrowUpRight size={14}/></button>}
  </div>;
}

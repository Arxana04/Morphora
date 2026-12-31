import {useEffect,useMemo,useRef,useState} from 'react';
import { diagnosticRows,inspectionRows,pixels } from '../../photo/hairDiagnostics';
import { projectHull, type Hull } from '@character-studio/character-assembler';
import type {analyzeHeadSheet,solveHeadSheet} from '../../photo/headSheet';

export type Inspection={evidence: ReturnType<typeof analyzeHeadSheet>; hull:Hull};
type Draft=ReturnType<typeof solveHeadSheet>;

function Raster({data,paint}:{data:Uint8ClampedArray;paint?:(i:number)=>void}) {
  const canvas=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{canvas.current?.getContext('2d')?.putImageData(new ImageData(new Uint8ClampedArray(data),96,96),0,0);},[data]);
  return <canvas width={96} height={96} ref={canvas} className="w-full rounded-md bg-black"
    onPointerDown={e=>{
      const r=e.currentTarget.getBoundingClientRect();
      paint?.(Math.floor((e.clientY-r.top)*96/r.height)*96+Math.floor((e.clientX-r.left)*96/r.width));
    }}/>;
}

const bg=[19,18,28],supported=[104,198,216],inferred=[203,142,75];

export function HairVolume({inspection,draft,correct}:{inspection:Inspection;draft?:Draft;correct:(view:number,k:number)=>void}){
  const {hull,evidence}=inspection;
  const [yaw,setYaw]=useState(0);
  const [selected,setSelected]=useState(0);
  const [overlay,setOverlay]=useState(true);
  const orbit=useMemo(()=>projectHull(hull,yaw,false,overlay),[hull,yaw,overlay]);
  const panels=useMemo(()=>evidence.views.map(v=>diagnosticRows(v,hull,draft?.result)),[hull,evidence,draft]);
  const rows=inspectionRows;
  return <div className="my-3 max-h-[62vh] overflow-y-auto grid grid-cols-[1fr_240px] gap-4 text-xs">
    <div className="grid grid-cols-[60px_repeat(6,1fr)] items-center gap-1">
      <span/>{evidence.views.map(v=><span key={v.view} className="text-center">{v.view}</span>)}
      {rows.slice(0,panels[0]!.length).map((row,r)=><div className="contents" key={row}>
        <span>{row}</span>
        {panels.map((view,j)=><button type="button" key={j} aria-label={row+' '+evidence.views[j]!.view}
          className="hover:ring-1 hover:ring-violet-300" onClick={()=>setSelected(j*9+r)}><Raster data={view[r]!}/></button>)}
      </div>)}
    </div>
    <div className="sticky top-0 self-start space-y-2">
      <Raster data={pixels(i=>orbit.mask[i]===3?supported:orbit.mask[i]?inferred:overlay && ((i%96-48)**2+(Math.floor(i/96)-38)**2<312)?[72,73,88]:bg)}/>
      <label>Orbit · {yaw}°<input className="w-full" type="range" min={-180} max={180} value={yaw} onChange={e=>setYaw(+e.target.value)}/></label>
      <label><input type="checkbox" checked={overlay} onChange={()=>setOverlay(!overlay)}/> Show proxy head</label>
      <p>Cyan shows stronger support. Amber shows inferred volume.</p>
      <Raster data={panels[Math.floor(selected/9)]![selected%9]??panels[0]![0]!}
        paint={!draft && selected%9===1 ? i=>correct(Math.floor(selected/9),i):undefined}/>
      <p>{draft?'Blue marks missing hair. Red marks excess.':'Select a mask and click the enlarged view to correct it.'}</p>
    </div>
  </div>;
}

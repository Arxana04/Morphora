import { app, inMacApp } from '../../desktop/app';
import { blinkAt, greeting, type Performance2D } from '@character-studio/puppet';

const endpoint='/__morphora/agent/live';
export interface Connection { state:string; message:string }
export interface RigResult { file:Uint8Array<ArrayBuffer>; source?:Blob; notes:string[] }
export const available=(status:Connection)=>status.state==='ready'||status.state==='available';

export async function status():Promise<Connection> {
  try {
    if (inMacApp()) return JSON.parse(await app.live('status',''));
    if (!['127.0.0.1','[::1]','localhost'].includes(location.hostname)) throw Error();
    const response=await fetch(endpoint,{cache:'no-store'});
    if (response.ok) {
      const data=await response.json();
      if (typeof data.state==='string' && typeof data.message==='string') return data;
    }
  } catch { /* Keep on-device import available on static hosts. */ }
  return {state:'offline',message:'Open the local studio or Mac app for Antigravity. T-pose rigging works here.'};
}
const dataURL=(file:Blob) => new Promise<string>((resolve,reject)=>{
  const reader=new FileReader();
  reader.onload=()=>resolve(String(reader.result));
  reader.onerror=()=>reject(Error('Could not open this reference.'));
  reader.readAsDataURL(file);
});
export async function draw(prompt:string, file:Blob|undefined, signal:AbortSignal):Promise<Blob> {
  const reference=file ? await dataURL(file) : undefined;
  signal.throwIfAborted();
  const payload=JSON.stringify({prompt,reference});
  if (inMacApp()) {
    const stop=()=>void app.stopLive().catch(()=>{});
    signal.addEventListener('abort',stop,{once:true});
    try {
      const result=JSON.parse(await app.live('draw',payload));
      signal.throwIfAborted();
      if (result.error) throw Error(result.error);
      return new Blob([Uint8Array.from(atob(result.image),c=>c.charCodeAt(0))],{type:result.type});
    } finally { signal.removeEventListener('abort',stop); }
  }
  const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},signal,body:payload});
  if (!response.ok) throw Error((await response.json().catch(()=>null))?.error||'The local Antigravity bridge could not draw this character.');
  if (!/^image\/(jpeg|png|webp)$/.test(response.headers.get('content-type')||'')) throw Error('The drawing service is unavailable.');
  return response.blob();
}

export function liveRig(image:Blob,name:string,signal:AbortSignal,step:(label:string)=>void):Promise<RigResult> {
  return new Promise((resolve,reject)=>{
    signal.throwIfAborted();
    const worker=new Worker(new URL('./rig.worker.ts',import.meta.url),{type:'module'});
    const end=()=>{ worker.terminate(); signal.removeEventListener('abort',abort); };
    const abort=()=>{ end(); reject(signal.reason); };
    signal.addEventListener('abort',abort,{once:true});
    worker.onerror=()=>{ end(); reject(Error('The rig worker stopped. Try a smaller image.')); };
    worker.onmessage=({data})=>{
      if (data.step) return step(data.step);
      end();
      if (data.error) reject(Error(data.error));
      else resolve(data);
    };
    worker.postMessage({image,name});
  });
}

export function helloTake(): Performance2D {
  const seconds=4.4;
  return { mode:'linear',keys:Array.from({length:265},(_,i)=>{
    const time=i/60, phase=2*Math.PI*time/seconds;
    const blink=Math.max(blinkAt(time-.36),blinkAt(time-3.24));
    return {time,values:{...greeting(time-.17),'body.breath':.44-.44*Math.cos(phase),
      'gaze.x':.105*Math.sin(phase*2),'gaze.y':.095*Math.sin(phase),
      'eye.left':blink,'eye.right':blinkAt(time-.373)+blinkAt(time-3.255)}};
  })};
}

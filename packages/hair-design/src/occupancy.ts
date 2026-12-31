import type { ReferenceHairObservation, ReferenceViewName } from './reconstruct.js';
import { yawDegrees } from './hairProjection.js';

export const voxel = { empty:0, uncertain:1, inferred:2, supported:3 } as const;
export type Hull = { n:number; step:number; cells:Uint8Array; support:Uint8Array; views:ReferenceViewName[] };
export function camera(view:ReferenceViewName) {
  const yaw=yawDegrees[view]*Math.PI/180;
  return {c:Math.cos(yaw),s:Math.sin(yaw),flip:view==='back'?-1:1};
}
export const rowOf=(y:number)=>Math.round((0.287-y)*192);
export function silhouetteEvidence(observations:readonly ReferenceHairObservation[]) {
  const best=new Map<ReferenceViewName,ReferenceHairObservation>();
  for (const v of observations) if (v.mask96?.length===9216 && v.confidence>(best.get(v.view)?.confidence??0)) best.set(v.view,v);
  return [...best.values()];
}

/** Combine signed support outside the skull. A missing view never casts a negative vote. */
export function buildHull(observations:readonly ReferenceHairObservation[], n=64):Hull {
  if (!Number.isInteger(n)||n<16||n>128) throw new RangeError('Invalid hair grid resolution');
  const step=0.44/n, cells=new Uint8Array(n**3),support=new Uint8Array(cells.length);
  const cameras=silhouetteEvidence(observations).map(v=>{
    const evidence=new Float32Array(9216);
    for(let k=97;k<9216-97;k++) {
      const mask=v.mask96!;
      let hits=0;
      for(let r=-1;r<=1;r++) for(let q=-1;q<=1;q++) hits+=Number(!!mask[k+r*96+q]);
      evidence[k]=v.unknown96?.[k]?0:mask[k]?0.55+hits/20:hits>=5?0.2:hits>=2?-0.32:-1;
    }
    return {...camera(v.view),v,evidence};
  });
  for(let j=0;j<n;j++){
    const y=(j+0.5-n/2)*step+0.07, row=rowOf(y);
    if (row<1||row>94) continue;
    for(let k=0;k<n;k++) for(let i=0;i<n;i++) {
      const x=(i+0.5-n/2)*step,z=(k+0.5-n/2)*step, idx=(j*n+k)*n+i;
      if (x*x+(y-0.09)**2+z*z<0.091**2) continue;
      let pos=0,neg=0,hits=0,count=0;
      for(const {c,s,flip,v,evidence} of cameras) {
        const u=x*c-z*s, d=x*s+z*c;
        if(v.onHead && d<0 && u*u+(y-0.09)**2<0.092**2) continue;
        const col=Math.round(48+u*flip*192);
        if(col<1||col>94) continue;
        const w=evidence[row*96+col]!*Math.min(1,v.confidence);
        if(w>0){pos+=w;hits++;} else neg-=w;
        if(w) count++;
      }
      const ratio=pos/(pos+neg||1);
      support[idx]=Math.round(255*ratio);
      cells[idx]=hits>=2 && ratio>=0.74 ? (hits>=3 && ratio>0.87 ? voxel.supported:voxel.inferred)
        : count<2 || ratio>0.35 ? voxel.uncertain : voxel.empty;
    }
  }
  return {n,step,cells,support,views:cameras.map(a=>a.v.view)};
}

/** Orthographic diagnostic projection. Kept independent of lock tessellation. */
export function projectHull(h:Hull,degrees:number,flip=false,head=true){
  const {n,step,cells,support}=h, a=degrees*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
  const mask=new Uint8Array(9216),confidence=new Uint8Array(9216),depth=new Float32Array(9216).fill(-Infinity);
  const half=step*96;
  for(let idx=0;idx<cells.length;idx++){
    if(cells[idx]!<voxel.inferred) continue;
    const x=(idx%n+0.5-n/2)*step,z=(Math.floor(idx/n)%n+0.5-n/2)*step,y=(Math.floor(idx/n/n)+0.5-n/2)*step+0.07;
    const d=x*s+z*c, u=48+(flip?-1:1)*(x*c-z*s)*192,v=(0.287-y)*192;
    for(let r=Math.ceil(v-half);r<=v+half;r++) for(let q=Math.ceil(u-half);q<=u+half;q++){
      if(q<0||q>=96||r<0||r>=96) continue;
      const p=r*96+q;
      if(d<=depth[p]! || (head && d<0 && ((q-48)/192)**2+(0.197-r/192)**2<0.092**2)) continue;
      mask[p]=cells[idx]!;confidence[p]=support[idx]!;depth[p]=d;
    }
  }
  return {mask,depth,confidence};
}

import type { BufferGeometry } from 'three';
import type { ReferenceViewName } from './reconstruct.js';

export const yawDegrees = { front:0, left45:45, left:90, back:180, right:-90, right45:-45 } as const;

/** Orthographic head coordinates. The rear is mirrored to match readBack. */
export function projectHair(geometry: BufferGeometry, view: ReferenceViewName, size = 128, occludeHead = false) {
  const depth = new Float32Array(size*size).fill(-Infinity);
  rasterize(geometry,view,size,depth);
  // Compare a photograph to exposed hair using the bind sphere.
  if(occludeHead){
    const head=headDepth(size);
    for(let k=0;k<depth.length;k++) if(depth[k]!<head[k]!) depth[k]=-Infinity;
  }
  return {depth, mask:Uint8Array.from(depth,z=>Number.isFinite(z)?1:0)};
}

export function headDepth(size:number) {
  const unit=size/5;
  return Float64Array.from({length:size*size},(_,k)=>{
    const x=(k%size-size/2)/(unit*10), y=(2.1-Math.floor(k/size)/unit)/10+0.077-0.09;
    const z2=0.092**2-x*x-y*y;
    return z2>0?Math.sqrt(z2):-Infinity;
  });
}

export function rasterize(geometry:BufferGeometry,view:ReferenceViewName,size:number,depth:Float32Array,touched?:number[],scratch?:Float64Array){
  const yaw = yawDegrees[view]*Math.PI/180, c = Math.cos(yaw), s = Math.sin(yaw);
  const pos = geometry.getAttribute('position'), index = geometry.index;
  const unit = size/5;
  const vertices=scratch && scratch.length>=3*pos.count?scratch:new Float64Array(3*pos.count);
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i), y=pos.getY(i), z=pos.getZ(i);
    vertices[i*3]=size/2+(x*c-z*s)*10*unit*(view==='back'?-1:1);
    vertices[i*3+1]=(2.1+(0.077-y)*10)*unit;
    vertices[i*3+2]=x*s+z*c;
  }
  const indices=index?.array;
  for(let i=0;i<(index?.count??pos.count);i+=3){
    const a=3*(indices?indices[i]!:i),b=3*(indices?indices[i+1]!:i+1),d=3*(indices?indices[i+2]!:i+2);
    const ax=vertices[a]!,ay=vertices[a+1]!;
    const bx=vertices[b]!-ax,by=vertices[b+1]!-ay,dx=vertices[d]!-ax,dy=vertices[d+1]!-ay;
    const area=bx*dy-by*dx;
    if(Math.abs(area)<1e-8) continue;
    const x0=Math.max(0,Math.ceil(Math.min(ax,vertices[b]!,vertices[d]!))),x1=Math.min(size-1,Math.max(ax,vertices[b]!,vertices[d]!));
    const y0=Math.max(0,Math.ceil(Math.min(ay,vertices[b+1]!,vertices[d+1]!))),y1=Math.min(size-1,Math.max(ay,vertices[b+1]!,vertices[d+1]!));
    for(let y=y0;y<=y1;y++) for(let x=x0;x<=x1;x++){
      const u=((x-ax)*dy-(y-ay)*dx)/area,v=((y-ay)*bx-(x-ax)*by)/area;
      if (u<0 || v<0 || u+v>1) continue;
      const z=vertices[a+2]!*(1-u-v)+vertices[b+2]!*u+vertices[d+2]!*v;
      if(touched && depth[y*size+x]===-Infinity) touched.push(y*size+x);
      depth[y*size+x]=Math.max(depth[y*size+x]!,z);
    }
  }
}

export function silhouetteOverlap(a: Uint8Array,b: Uint8Array) {
  if (a.length !== b.length) throw new Error('Hair masks must have equal dimensions.');
  let both=0, either=0;
  for (let i=0;i<a.length;i++) {
    if (a[i] && b[i]) both++;
    if (a[i] || b[i]) either++;
  }
  return either ? both/either : 0;
}

/** Paired vertical distances in eye-to-chin units, only across exposed skin. */
export function hairlineDistances(mask:Uint8Array,trace:readonly (number|null)[]){
  const result:Record<string,number>={};
  for(const [name,start,end] of [['rightTemple',0,7],['forehead',7,26],['leftTemple',26,33]] as const){
    const distances:number[]=[];
    for(let i=start;i<end;i++){
      const expected=trace[i];
      if(expected==null)continue;
      const x=Math.round(48+(i-16)*.96);
      let y=41;
      while(y>=10&&(!mask[96*y+x]||!mask[96*(y-1)+x]))y--;
      distances.push(Math.abs(expected-(40.32-y)/19.2));
    }
    if(distances.length>=2)result[name]=distances.reduce((a,b)=>a+b,0)/distances.length;
  }
  return result;
}

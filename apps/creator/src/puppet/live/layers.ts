import type { PictureLayer } from '../picture/split';
import { clamp, smooth, type Art } from '../picture/pixels';
import { delta, luma, pixel, rgb, type Features, type Layout, type Limb, type RGB } from './locate';

type Color = [number,number,number,number];
type Box = readonly [number,number,number,number];
export const source = (art: Art, x: number, y: number): Color => {
  const at = pixel(art,x,y);
  return [art.data[at]!,art.data[at+1]!,art.data[at+2]!,art.data[at+3]!];
};

export function cut(kind: PictureLayer['kind'], [l,t,r,b]: Box, get: (x:number,y:number) => Color | undefined, side?: 0|1): PictureLayer {
  const x=Math.floor(l),y=Math.floor(t),width=Math.ceil(r)-x+1,height=Math.ceil(b)-y+1;
  const data = new Uint8ClampedArray(width*height*4);
  for (let j=0;j<height;j++) for (let i=0;i<width;i++) {
    const color=get(x+i,y+j);
    if (color) data.set(color,(j*width+i)*4);
  }
  return { kind,x,y,width,height,data,...(side!==undefined && {side}) };
}

const tint = (a: RGB,b: RGB,t: number): RGB => [0,1,2].map(i=>a[i]!*(1-t)+b[i]!*t) as RGB;
const range = (a:number,b:number) => Array.from({length:Math.max(0,Math.floor(b)-Math.ceil(a)+1)},(_,i)=>Math.ceil(a)+i);

/** Measure a sleeve from the unobstructed outside in. Where the arm crosses
 * hair, follow the two outline strokes nearest the last good cross section. */
function sleeve(art:Art, arm:Limb) {
  const {dir,shoulder:s,elbow:e,tip,band} = arm;
  const radius=band(e.x).radius;
  const bounds=new Map<number,[number,number]>();
  let prev:[number,number]=[e.y-radius,e.y+radius];
  for (let x=tip;dir*(x-s.x)>=-radius-3;x-=dir) {
    const b=band(x);
    const extend=dir*(x-s.x) < (e.x-s.x)*dir*.63;
    const next: [number,number]=[b.y-b.radius,b.y+b.radius];
    if (extend) for (const k of [0,1] as const) {
      const sign=k ? 1 : -1, center=prev[k];
      let best=-Infinity;
      for (const y of range(center-2.8,center+2.8)) {
        const distance=Math.abs(y-center), fade=source(art,x,y+sign)[3]<80 ? 90 : 0;
        const edge=delta(rgb(art,x,y-sign*2),rgb(art,x,y+sign))*.55;
        const rank=fade+edge-luma(rgb(art,x,y))*.6-distance*24-Math.abs(y-(e.y+radius*sign))*3;
        if (rank>best && (y-e.y)*sign>radius*.5 && (y-e.y)*sign<radius*1.7) {
          next[k]=y; best=rank;
        }
      }
    }
    bounds.set(x,next); prev=next;
  }
  const inside = (x:number,y:number) => {
    if ((x-s.x)*dir<0 || (x-tip)*dir>0) return false;
    if ((x-arm.wrist.x)*dir>=-8) return Math.abs(y-e.y)<Math.max(radius*1.6,arm.length*.52);
    const [a,b]=bounds.get(x)!;
    return y>=a-1 && y<=b+1;
  };
  const armLayer=(lower:boolean) => {
    const x0=lower ? e.x : s.x, x1=lower ? tip : e.x;
    const pad=Math.max(radius*1.8,arm.length*.52)+4;
    return cut('body',[Math.min(x0,x1)-pad, e.y-pad,Math.max(x0,x1)+pad,e.y+pad],(x,y) => {
      if (inside(x,y) && (lower ? (x-e.x)*dir>=0 : (x-e.x)*dir<=0)) return source(art,x,y);
      const isShoulder = !lower && (x-s.x)*dir<0;
      const pivot = isShoulder ? s : e;
      if (!isShoulder && (x-e.x)*dir*(lower?1:-1)>0) return;
      const edge=bounds.get(pivot.x)!;
      const center=(edge[0]+edge[1])/2,r=(edge[1]-edge[0])*.5;
      const d=Math.hypot(x-pivot.x,y-center);
      if (d>r+.6) return;
      // Continue each cloth stripe over a round, overlapping joint. Clamp the
      // sample inside its outline to keep the cap opaque at every flexion.
      const insideX = pivot.x+dir*(lower || isShoulder ? 3 : -3);
      const repeat = rgb(art,insideX,clamp(y,edge[0]+2,edge[1]-2));
      const rim=tint(repeat,[35,25,44],.68*smooth(r-1.8,r-.25,d));
      return [...rim,255*smooth(r+.6,r-.55,d)];
    });
  };
  return { inside, bounds, upper:armLayer(false), lower:armLayer(true) };
}

/** Restore only paint that a raised arm had hidden. Keep the original alpha
 * between strands when the upper and lower ends are both clear. */
export function clothing(art: Art, layout: Layout, face: Features) {
  const {mid,height:h,bottom,arms,line} = layout;
  const sleeves = arms.map(a=>sleeve(art,a));
  const headBase=face.chin;
  const halfNeck=.022*h;
  const torso=(y:number)=>h*(.078-.013*smooth(line,line+.111*h,y)+.047*smooth(line+.133*h,line+.22*h,y));
  // Interpolate between two clear cross sections outside the sleeve.
  // Follow the taper of the hair across the occlusion, including its alpha.
  const bridges = arms.map(arm=>{
    const dir=arm.dir, r=arm.band(arm.elbow.x).radius;
    const a=Math.round(arm.elbow.y-r*1.64),b=Math.round(arm.elbow.y+r*1.64);
    const start=Math.round(.068*h), end=Math.round(.268*h);
    const at=(offset:number,y:number)=>source(art,mid+dir*offset,y);
    const extent=(y:number)=>{
      for (let i=end;i>start;i--) if (at(i,y)[3]>170 && at(i-1,y)[3]>140) return i;
      return start;
    };
    const from=extent(a),to=extent(b);
    return (i:number,y:number):Color|undefined=>{
      const t=(y-a)/(b-a);
      const width=from+(to-from)*t+.007*h*Math.sin(t*Math.PI);
      if (i>width+1) return;
      const u=clamp((i-start)/Math.max(1,width-start));
      const p=at(start+u*(from-start),a),q=at(start+u*(to-start),b);
      const mix=(j:number)=>p[j]!*(1-t)+q[j]!*t;
      const alpha=mix(3)*smooth(width+1,width-.5,i);
      if (alpha<1) return;
      const rgb=(j:number)=>(p[j]!*p[3]*(1-t)+q[j]!*q[3]*t)/Math.max(1,mix(3));
      return [rgb(0),rgb(1),rgb(2),alpha];
    };
  });
  const hair = cut('back hair',[mid-h*.34,face.y,mid+h*.34,line+h*.32],(x,y) => {
    const i=x<mid?0:1,d=Math.abs(x-mid);
    if (x<0 || x>=art.width || d<torso(y)-.015*h || y>line+h*.29) return;
    const a=arms[i]!,r=a.band(a.elbow.x).radius;
    if (Math.abs(y-a.elbow.y)<r*1.64) {
      if (d<.069*h) return;
      return bridges[i]!(d,y);
    }
    const c=source(art,x,y);
    if (y<face.chin) c[3]*=smooth(face.y+.3*face.halfGap, face.chin-.45*face.halfGap,y);
    return c;
  });
  const body=cut('body',[mid-h*.32,face.y+.32*face.halfGap,mid+h*.32,bottom],(x,y) => {
    if (x<0 || x>=art.width || y>bottom) return;
    const d=Math.abs(x-mid);
    if (y<headBase) {
      if (d>torso(y)+.001*h) return;
      if (d<halfNeck) return [...tint(face.cheek,[120,68,66],.16),255];
      const margin=halfNeck+1.2*face.halfGap*smooth(headBase,face.y,y);
      const sample=d>margin?x:mid+Math.sign(x-mid)*margin;
      return source(art,sample,y);
    }
    if (y<line+h*.29 && d>Math.max(torso(y),.091*h)) return;
    if ((x<mid?sleeves[0]:sleeves[1])!.inside(x,y)) return;
    if (y<line+h*.19 && d>torso(y) && y>line+.032*h) return;
    return source(art,x,y);
  });
  return { body, hair, sleeves };
}

function eyeLayers(art:Art, face:Features, side:0|1) {
  const d=face.halfGap, dir=side?1:-1, approx=face.x+dir*d, y=face.y;
  let total=0, weighted=0;
  for (const j of range(face.lash+1,face.lash+.48*d)) for (const i of range(approx-.43*d,approx+.43*d)) {
    const shade=rgb(art,i,j);
    const w=Math.max(0,174-luma(shade)) + Math.max(0,shade[2]-shade[0])*1.2;
    total+=w; weighted+=i*w;
  }
  const x=total?weighted/total:approx;
  const half=.565*d, upper=face.lash-.054*d, lower=y+.316*d, box:Box=[x-half*1.4,upper-.16*d,x+half*1.4,lower+.12*d];
  const lid=(px:number,low:boolean) => {
    const t=clamp((px-x)/half,-1,1);
    return low ? lower-.28*d*t*t-.042*d*dir*t : upper+.232*d*t*t-.08*d*dir*t;
  };
  const eye = { x0:x-half, x1:x+half,
    upper:Array.from({length:21},(_,k)=>lid(x-half+k*half/10,false)),
    lower:Array.from({length:21},(_,k)=>lid(x-half+k*half/10,true)),
    iris:{x,y,rx:.36*d,ry:.38*d} };
  const dist=(i:number,j:number) => Math.hypot((i-x)/eye.iris.rx,(j-y)/eye.iris.ry);
  const amount=(i:number,j:number) => Math.min(i-eye.x0,eye.x1-i,j-lid(i,false),lid(i,true)-j);
  const white=cut('eye white',box,(i,j)=>{
    const a=amount(i,j);
    if (a<-.5) return;
    const color = tint([255,249,246],[177,161,180],smooth(upper+.35*d,upper,j)*.62);
    return [...color,255*clamp(.55+a)];
  },side);
  const iris=cut('iris',box,(i,j)=>{
    const r=dist(i,j);
    if (r>1.06) return;
    return [...rgb(art,i,j),255*smooth(1.06,.91,r)];
  },side);
  const lashes=cut('lashes',box,(i,j)=>{
    const a=amount(i,j);
    if (a>0 && j>face.lash+.11*d && dist(i,j)<1.03) return;
    const col=rgb(art,i,j),contrast=luma(face.cheek)-luma(col);
    if (j>lid(i,true)+.06*d || j<upper-.13*d || contrast<12 || (a>0 && j>face.lash+.12*d && contrast<80)) return;
    return [...col,255*smooth(12,49,contrast)];
  },side);
  const clear=(i:number,j:number) => {
    const u=(i-x)/(.9*d),v=(j-y+.04*d+dir*(i-x)*.075)/(.61*d);
    const silhouette = Math.hypot(u,v);
    return smooth(1,.73,silhouette);
  };
  return { white,iris,lashes,eye,clear };
}

export function portrait(art:Art, layout:Layout, face:Features) {
  const {x:cx,y:cy,halfGap:d,mouthY:my,chin,cheek} = face;
  const half=.42*d, mx=cx;
  const line=(i:number)=>my-.055*d*Math.min(1,((i-mx)/half)**2);
  const mouth={x0:mx-half,x1:mx+half,line:Array.from({length:19},(_,i)=>line(mx-half+i*half/9)),dark:[90,34,50] as RGB};
  const eyes=[eyeLayers(art,face,0),eyeLayers(art,face,1)] as const;
  const lip=(upper:boolean) => cut(upper?'upper lip':'lower lip',[mx-half*1.11,my-.17*d,mx+half*1.11,my+.25*d],(x,y)=>{
    const dist=Math.abs(x-cx)/half;
    if (dist>1.15 || (y<=line(x))!==upper) return;
    const c=rgb(art,x,y);
    const a=clamp((delta(c,cheek)-8)/32)*smooth(1.15,.92,dist);
    return [...c,255*a];
  });
  const head=cut('face',[cx-4.5*d, layout.top,cx+4.5*d,chin+.032*layout.height],(x,y)=>{
    const dx=Math.abs(x-cx)/d;
    if (dx>3.45 || y>chin-.45*d*smooth(.07,1.82,dx)+.11*d) return;
    const c=source(art,x,y);
    if (!c[3]) return;
    const eye=eyes[x<cx?0:1], around=eye.clear(x,y);
    const lips=smooth(.6,.44,dx)*smooth(.28,.135,Math.abs(y-my)/d);
    if (around || lips) {
      const outer=smooth(.34,1.68,dx);
      const fill=tint(cheek,[212,129,128],outer*(around?.08:.03));
      return [...tint([c[0],c[1],c[2]],fill,Math.max(around,lips)),c[3]];
    }
    // Feather only the overlapping side locks. The central jaw keeps its outline.
    const end=chin-.45*d*smooth(.07,1.82,dx)+.11*d;
    c[3]*=1-smooth(1.56,2.05,dx)*smooth(end-.68*d,end,y);
    return c;
  });
  return { head, eyes, mouth, lips:[lip(false),lip(true)] };
}

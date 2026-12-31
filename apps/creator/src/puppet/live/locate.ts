import { clamp, smooth, parts, touching, type Art } from '../picture/pixels';
import type { Point } from '../../photo/regions';

export type RGB = [number, number, number];
type Band = { y: number; radius: number };
export type Limb = {
  dir: number; shoulder: Point; elbow: Point; wrist: Point; tip: number;
  band: (x: number) => Band; skin: RGB; length: number;
};

export function pixel({data,width,height}: Art, x: number, y: number) {
  return (clamp(Math.round(y),0,height-1)*width+clamp(Math.round(x),0,width-1))*4;
}
export function rgb(art: Art, x: number, y: number): RGB {
  const k = pixel(art,x,y);
  return [art.data[k]!,art.data[k+1]!,art.data[k+2]!];
}
export const luma = ([r,g,b]: RGB) => r*.27 + g*.62 + b*.11;
export const delta = (p: RGB, q: RGB) => Math.hypot(p[0]-q[0],p[1]-q[1],p[2]-q[2]);
const median = (v: number[]) => v.sort((a,b) => a-b)[Math.floor(v.length/2)]!;
const strip = (a: number,b: number) => Array.from({length:Math.max(0,Math.floor(b)-Math.ceil(a)+1)},(_,i) => i+Math.ceil(a));

/** Prefer existing alpha. A studio drawing may instead be JPEG on a key colour.
 * Suppress the chroma fringe as well as removing the background between strands.
 * For a neutral backdrop only the exterior flood is safe to remove. */
export function isolate(art: Art) {
  const { data, width:w, height:h } = art;
  const corners = [[2,2],[w-3,2],[2,h-3],[w-3,h-3]] as const;
  if (corners.every(([x,y]) => data[pixel(art,x,y)+3]! < 40)) return;
  const colors = corners.map(([x,y]) => rgb(art,x,y));
  const bg = [0,1,2].map(k => median(colors.map(c => c[k]!))) as RGB;
  if (colors.some(color => delta(bg, color)>65)) throw Error('The drawing needs a transparent or plain background. Generate a front view to isolate this character.');
  const channel = bg.indexOf(Math.max(...bg));
  const a = (channel+1)%3, b = (channel+2)%3;
  const key = bg[channel]! - Math.max(bg[a]!,bg[b]!);
  if (key > 100) {
    for (let i = 0; i < data.length; i+=4) {
      const major = data[i+channel]!, second = Math.max(data[i+a]!,data[i+b]!);
      const amount = clamp((major-second-7)/(key-7));
      data[i+3]! *= 1-smooth(.07,.85,amount);
      if (amount>0) data[i+channel] = Math.min(major, second+3);
      if (data[i+3]! > 0 && amount>.13) {
        for (let c=0;c<3;c++) data[i+c]! /= Math.max(.65,1-amount*.73);
      }
    }
  } else {
    const similar = new Uint8Array(w*h), edge = new Uint8Array(w*h);
    for (let i=0; i<w*h; i++) {
      similar[i] = Number(Math.hypot(data[4*i]!-bg[0],data[4*i+1]!-bg[1],data[4*i+2]!-bg[2])<52);
      edge[i] = Number(i<w || i>=w*(h-1) || i%w===0 || i%w===w-1);
    }
    touching(similar,edge,w).forEach((v,i) => { if (v) data[4*i+3]=0; });
  }
}

export function locate(art: Art) {
  const {width:w,height:h,data} = art;
  const mask = new Uint8Array(w*h);
  for (let i=0;i<mask.length;i++) mask[i] = Number(data[4*i+3]!>96);
  const components = parts(mask,w);
  if (!components.length || components[0]!.length < w*h*.025) throw Error('No full character found. Use a single centered T-pose.');
  const primary = components[0]!;
  const rows = new Uint32Array(h), left = new Int32Array(h).fill(w), right = new Int32Array(h);
  let top=h,bottom=0;
  for (const i of primary) {
    const y=Math.floor(i/w), x=i%w;
    top=Math.min(y,top); bottom=Math.max(y,bottom);
    rows[y]!++; left[y]=Math.min(left[y]!,x); right[y]=Math.max(right[y]!,x);
  }
  const height=bottom-top+1;
  let line=top;
  for (const y of strip(top+height*.11,top+height*.35)) if (rows[y]!>rows[line]!) line=y;
  const span = strip(line-height*.033,line+height*.033).filter(y => rows[y]!>rows[line]!*.78);
  if (height<380 || span.length<height*.008 || rows[line]!<height*.53 || bottom>=h-1 || top<1)
    throw Error('A complete front T-pose with clear horizontal arms is required. Generate a new drawing from this reference.');
  const y = Math.round(median(span));
  const tips = [Math.min(...span.map(j=>left[j]!)),Math.max(...span.map(j=>right[j]!))];
  const crown = strip(top+.22*(y-top),top+.55*(y-top)).map(j=>(left[j]!+right[j]!)*.5);
  const mid = Math.round(.7*median(crown)+.15*(tips[0]!+tips[1]!));
  if (tips[0]!<1 || tips[1]!>=w-1 || Math.min(mid-tips[0]!,tips[1]!-mid)<.30*height)
    throw Error('Both hands must fit inside the drawing. Try a wider front view with space around the fingertips.');
  const alpha = (x:number,y:number) => !!mask[y*w+x];
  function arm(side: 0|1): Limb {
    const dir = side ? 1 : -1, tip=tips[side]!;
    const raw = (px:number): Band => {
      const x=Math.round(px);
      let start=y, end=y;
      for (let k=0; k<height*.038 && !alpha(x,start); k++) start=end=alpha(x,y-k) ? y-k : y+k;
      if (!alpha(x,start)) return {y,radius:0};
      while(start>0 && alpha(x,start-1)) start--;
      while(end<h-1 && alpha(x,end+1)) end++;
      return { y:(start+end)/2,radius:(end-start+1)/2 };
    };
    const plain = strip(height*.205,height*.295).map(d=>raw(mid+dir*d)).filter(s=>s.radius>2 && s.radius<height*.07);
    if (plain.length<5) throw Error('Could not separate the sleeves. Keep hair and accessories behind the arms.');
    const cy=median(plain.map(b=>b.y)), radius=median(plain.map(b=>b.radius));
    const band = (x:number) => {
      const b=raw(x);
      if (b.radius<height*.045 && Math.abs(b.y-cy)<radius*.83 && b.radius<=radius*1.55) return b;
      return {y:cy,radius};
    };
    const pivot = Math.round(mid + dir*height*.09);
    let separation = -Infinity, wristX = Math.round(tip-dir*.084*height);
    const handBase = raw(tip-dir*.048*height);
    const skin = rgb(art,tip-dir*.048*height,handBase.y);
    for (const d of strip(height*.055, height*.114)) {
      const x = tip-dir*d, far=raw(x+dir*3), near=raw(x-dir*3);
      const change = (near.radius-far.radius)/radius;
      const color = (delta(rgb(art,x-dir*3,near.y),skin)-delta(rgb(art,x+dir*3,far.y),skin))/260;
      const score = change + color*.48 - Math.abs(d/height-.083)*10;
      if (score>separation) { separation=score; wristX=x; }
    }
    const elbowX = Math.round(pivot*.505+wristX*.495);
    return { dir, tip, shoulder:{x:pivot,y:cy}, elbow:{x:elbowX,y:band(elbowX).y},
      wrist:{x:wristX,y:band(wristX+dir*3).y}, band, skin, length:Math.abs(tip-wristX) };
  }
  const arms: [Limb,Limb] = [arm(0),arm(1)];
  return { top,bottom,line:y,mid,height,arms };
}

export type Layout = ReturnType<typeof locate>;

/** Paired lash line contrast, cheek continuity, and the darker pupil beneath.
 * Search proportions relative to crown-to-shoulder length, independently of
 * canvas margins. A single hairpin cannot win the bilateral score. */
export function features(art: Art, {mid,top,line}: Layout) {
  const size = line-top;
  const light = (x:number,y:number) => luma(rgb(art,x,y));
  let best = -Infinity, x0=mid, y0=top, halfGap=0;
  const score = (x:number,y:number) => {
    const brow=light(x,y-size*.032), cheek=light(x,y+size*.101);
    const lash=light(x,y)*.5+.25*(light(x-size*.031,y)+light(x+size*.031,y));
    const iris=(light(x,y+size*.022)+light(x-size*.017,y+size*.026)+light(x+size*.017,y+size*.026))/3;
    return .53*brow + .59*cheek - lash*.75 - iris*.37;
  };
  for (const cy of strip(top+size*.33,top+size*.57)) for (const d of strip(size*.08,size*.155)) {
    for (const cx of strip(mid-.026*size,mid+.026*size)) {
      const l=score(cx-d,cy),r=score(cx+d,cy);
      const rank=(l+r)*.5-Math.abs(l-r)*.18-Math.abs(d/size-.112)*210-Math.abs((cy-top)/size-.425)*140-Math.abs(cx-mid)*.8;
      if (rank>best) { best=rank; x0=cx; y0=cy; halfGap=d; }
    }
  }
  if (best<22 || halfGap<6) throw Error('Could not find two open eyes. Try a larger, front-facing character without obstructions.');
  const eyeY = y0 + halfGap*.28;
  const cheek = rgb(art,x0+halfGap*.43,eyeY+halfGap*.72);
  let mouthY = eyeY+halfGap*1.44, mark=-Infinity;
  for (const y of strip(eyeY+halfGap*1.06,eyeY+halfGap*1.81)) {
    let value=0;
    for (const x of strip(x0-halfGap*.34,x0+halfGap*.34)) {
      const c=rgb(art,x,y);
      value+=Math.max(0,(light(x,y-3)+light(x,y+3))*.5-luma(c))+.08*Math.max(0,c[0]-c[1]);
    }
    const rank=value/halfGap-Math.abs((y-eyeY)/halfGap-1.45)*15;
    if (rank>mark) { mark=rank; mouthY=y; }
  }
  const chin = Math.min(line-.105*size,mouthY+.88*halfGap);
  return { x:x0,y:eyeY,unit:chin-eyeY,halfGap,lash:y0,chin,mouthY,cheek,score:best };
}
export type Features = ReturnType<typeof features>;

import { detectCrownGoggles, observeHair, reconstructPhotoHair, type HairView } from './referenceHair';
import type { Pixels } from './color';

export const headOrder = ['front','right45','right','back','left','left45'] as const;
export type HeadBox = { x:number; y:number; width:number; height:number };

/** The box spans the whole hairstyle horizontally and the crown to the chin
 * vertically. The projected skull centre is displaced toward the visible face. */
export function analyzeHeadSheet(image:Pixels, boxes:HeadBox[], name:string) {
  const views: HairView[]=[];
  const palette:number[][]=[];
  for (const [i,box] of boxes.entries()) {
    const view=headOrder[i]!;
    const {x,y,width:w,height:h}=box;
    if (!view || w<20 || h<20 || x<0 || y<0 || x+w>image.width || y+h>image.height)
      throw new Error('Choose a larger head area inside the picture.');
    const px=(u:number,v:number)=>{
      const k=4*((v+y)*image.width+u+x);
      return [image.data[k]!,image.data[k+1]!,image.data[k+2]!,image.data[k+3]!] as const;
    };
    const corners=[px(0,0),px(w-1,0),px(0,h-1),px(w-1,h-1)];
    const mask=new Uint8Array(w*h), excluded=new Uint8Array(w*h);
    const profile=view==='left'||view==='right';
    const flip=view==='back';
    const orientation=view.startsWith('left') ? -1 : view.startsWith('right') ? 1 : 0;
    const unit=h/2.35;
    const center=w/2+orientation*(profile?0.24:0.16)*unit;
    for (let v=0;v<h;v++) for(let u=0;u<w;u++) {
      const [r,g,b,a]=px(u,v);
      if (a<100 || corners.some(([R,G,B,A])=>A>100 && Math.hypot(r-R,g-G,b-B)<12)) continue;
      // Ignore exposed skin and saturated warm metal. Dark specular rims
      // remain uncertain, so do not build accessory geometry from this mask.
      if (v<h*0.45 && r>110 && r>g*1.12 && g>b*1.22) {
        excluded[v*w+(flip?w-1-u:u)]=1;
        continue;
      }
      if ((r>92 && r>g*1.13 && g>b*1.07) || (r>168 && g>130 && b>95)) continue;
      const dx=(u-center)/unit;
      if (view==='front' && v>h*0.59 && Math.abs(dx)<0.63) continue;
      if (profile && orientation*dx>0.57 && v>h*0.48) continue;
      if (v>h*0.87 && Math.abs(dx)<0.52) continue;
      mask[v*w+(flip?w-1-u:u)]=1;
      if (v<h*0.55 && v>h*0.24 && Math.abs(dx)<0.88) palette.push([r,g,b]);
    }
    // Recover narrow dark ink channels between adjacent locks.
    const outline=mask.slice();
    for (let v=1;v<h-1;v++) for(let u=1;u<w-1;u++) {
      const k=v*w+u;
      if (outline[k]) continue;
      const neighbours=outline[k-w]!+outline[k+w]!+outline[k-1]!+outline[k+1]!;
      if (neighbours>=3) mask[k]=1;
    }
    // Fill short enclosed gaps in both directions without extending the outline.
    const gapLimit=Math.round(unit*0.22);
    for (let v=1;v<h-1;v++) for (let u=1;u<w-1;u++) {
      const k=v*w+u;
      if (mask[k] || excluded[k]) continue;
      const enclosed=(stride:number,limit:number)=>{
        let a=1,b=1;
        while(a<=limit && !outline[k-stride*a]) a++;
        while(b<=limit && !outline[k+stride*b]) b++;
        return a+b<=limit+1;
      };
      if (enclosed(1,Math.min(gapLimit,u,w-1-u)) && enclosed(w,gapLimit)) mask[k]=1;
    }
    if (view==='front') {
      // Stop the fringe at the first continuous forehead gap. The brow and
      // lash ink below it must not pull the locks over the eyes.
      for (let u=0;u<w;u++) {
        if (Math.abs(u-center)>unit*0.6) continue;
        let gap=0;
        for (let v=Math.floor(h*0.34);v<h;v++) {
          const k=v*w+u;
          if (gap>=Math.max(2,unit*0.06)) mask[k]=0;
          else gap=mask[k]?0:gap+1;
        }
      }
    }
    const obs=observeHair(name+' · '+view,view,mask,w,{method:'skin area', x:center,y:h-unit,unit,roll:0,turn:profile?1:0,eyes:[],width:unit*1.8,confidence:0.5},0.5);
    if (!obs) throw new Error('Insufficient hair contrast in '+view+'. Redraw the box with background at the corners.');
    obs.source96=new Uint8ClampedArray(9216*4);
    obs.unknown96=new Uint8Array(9216);
    for(let p=0;p<9216;p++){
      const u=Math.round(center+(p%96-48)*unit/19.2), v=Math.round(h-unit+(Math.floor(p/96)/19.2-2.1)*unit);
      if(u<0||u>=w||v<0||v>=h) continue;
      obs.source96.set(px(flip?w-1-u:u,v),p*4);
      if(excluded[v*w+u]) obs.unknown96[p]=1;
    }
    if(view==='front'){
      // Preserve narrow lenses that would vanish in the 96px resampling.
      const original=new Uint8ClampedArray(w*h*4);
      for(let row=0;row<h;row++){
        const k=4*((y+row)*image.width+x);
        original.set(image.data.subarray(k,k+4*w),row*w*4);
      }
      obs.goggles=detectCrownGoggles(original,{width:w,height:h,x:center,y:h-unit,unit});
    }
    if (profile) {
      const ends=obs.silhouettePoints!.filter(([u])=>u*orientation < -1.04);
      if (ends.length>=3 && ends.some(([,v])=>v<0.4)) {
        const low=Math.max(...ends.map(p=>p[1]));
        obs.tieLocation={azDeg:180,elDeg:Math.max(10,Math.min(53,35-low*18)),compact:low<1.2};
      }
    }
    views.push(obs);
  }
  if (views.length!==6 || !palette.length) throw new Error('Mark all six views with the crown and chin visible.');
  return {views,palette};
}
export function readHeadSheet(image:Pixels,boxes:HeadBox[],name:string) {
  return solveHeadSheet(analyzeHeadSheet(image,boxes,name));
}

export function solveHeadSheet({views,palette}:ReturnType<typeof analyzeHeadSheet>,options?:Parameters<typeof reconstructPhotoHair>[1]) {
  const result=reconstructPhotoHair(views,options);
  if (!result) throw new Error('Could not resolve individual locks. Keep the current hair and adjust the boxes.');
  const color=[0,1,2].map(i=>palette.map(p=>p[i]!).sort((a,b)=>a-b)[Math.floor(palette.length/2)]!);
  const hex='#'+color.map(n=>n.toString(16).padStart(2,'0')).join('');
  Object.assign(result.blueprint.material,{baseColor:hex,rootColor:hex,tipColor:hex,accentColor:hex});
  return {views,result};
}

/** Look for a regularly spaced row of six tall figures. Reject ambiguous
 * layouts rather than treating accessory swatches as additional people. */
/** Tall six-figure row with a separate portrait column. Find shoulders
 * first, then validate a common boot line, independently of the labels. */
function tallRow({width:w,height:h,data}:Pixels){
  const light=(x:number,y:number)=>{
    const k=4*(Math.round(y)*w+Math.round(x));
    return data[k+3]!>128?Math.max(data[k]!,data[k+1]!,data[k+2]!):0;
  };
  const runs:{left:number;right:number}[]=[];
  for(let x=0;x<w;x++){
    let n=0;
    for(let y=.18*h;y<.44*h;y+=h/240)if(light(x,y)>90)n++;
    if(n<8)continue;
    const last=runs.at(-1);
    if(last&&x-last.right<h*.018)last.right=x;
    else runs.push({left:x,right:x});
  }
  const cols=runs.filter(c=>c.right-c.left>h*.08&&c.right-c.left<h*.31);
  for(let i=0;i+6<=cols.length;i++){
    const centers=cols.slice(i,i+6).map(c=>(c.left+c.right)/2);
    const stride=(centers[5]!-centers[0]!)/5;
    if(stride<h*.29||stride>h*.52||centers.some((x,j)=>Math.abs(x-centers[0]!-j*stride)>.12*stride))continue;
    const bounds=centers.map(cx=>{
      const line=(y:number,t:number)=>{
        let n=0;
        for(let x=cx-.31*stride;x<cx+.31*stride;x+=stride/100)if(light(x,y)>t)n++;
        return n>=5;
      };
      let top=Math.round(.02*h),bottom=Math.floor(.90*h);
      while(top<h*.18&&!line(top,60))top++;
      while(bottom>h*.7&&!line(bottom,104))bottom--;
      return {top,bottom};
    });
    if(bounds.some(b=>b.bottom<h*.75||b.top>h*.12))continue;
    const top=Math.min(...bounds.map(b=>b.top)),bottom=Math.max(...bounds.map(b=>b.bottom));
    const height=bottom-top+Math.round(h*.018);
    const boxes=(width:number,height:number)=>centers.map(cx=>({
      x:Math.round(cx-width/2),y:Math.round(top-.009*h),width:Math.round(width),height:Math.round(height)
    }));
    const bodies=boxes(height*.33,height),heads=boxes(height*.27,height*.172);
    const end=bodies[5]!.x+bodies[5]!.width;
    const left=bodies[0]!.x>w-end;
    const space=left?bodies[0]!.x:w-end;
    if(space<stride*.78||bodies[0]!.x<0||end>w)continue;
    const size=Math.round(Math.min(space*.92,h*.32));
    const x=Math.round((left?0:end)+(space-size)/2);
    const portrait={x,y:Math.round(h*.008),width:size,height:size};
    let skin=0,sumX=0;
    for(let u=x;u<x+size;u++)for(let y=0;y<size;y++){
      const k=4*(y*w+u);
      if(data[k]!>140&&data[k]!>data[k+1]!*1.08&&data[k+1]!>data[k+2]!){skin++;sumX+=u;}
    }
    if(skin>size*size*.025){
      portrait.x=Math.max(0,Math.min(w-size,Math.round(sumX/skin-size/2)));
      // Opposite rear projections above the neck identify the profile order.
      const projection=(cx:number,sign:number)=>{
        let n=0;
        for(let y=top;y<top+.16*height;y+=2)for(let d=.07*height;d<.14*height;d+=2)
          if(light(cx+sign*d,y)>54)n++;
        return n;
      };
      const bias=(x:number)=>projection(x,1)-projection(x,-1);
      if(bias(centers[2]!)>0&&bias(centers[4]!)<0){
        heads.splice(1,5,...heads.slice(1).reverse());
        bodies.splice(1,5,...bodies.slice(1).reverse());
      }
      return {heads,bodies,portrait};
    }
  }
}

export function turnaroundPanels(image:Pixels){
  const {width:w,height:h,data}=image;
  if(w<h*1.18||h<400)return;
  if(w>2*h){
    const row=tallRow(image);
    if(row)return row;
  }
  const step=Math.max(1,Math.round(h/256));
  const foreground=(x:number,y:number)=>{
    const p=(Math.round(y)*w+Math.round(x))*4;
    return data[p+3]!>128 && Math.max(data[p]!,data[p+1]!,data[p+2]!)>46;
  };
  const runs:{left:number;right:number}[]=[];
  for(let x=step;x<w;x+=step){
    let on=0;
    for(let y=.094*h;y<.5*h;y+=step) if(foreground(x,y))on++;
    if(on<.073*h/step)continue;
    const prev=runs.at(-1);
    if(prev&&x-prev.right<=step*2)prev.right=x;
    else runs.push({left:x,right:x});
  }
  const columns=runs.filter(r=>r.right-r.left>h*.045&&r.right-r.left<h*.18);
  const mid=(r:typeof runs[number])=>(r.left+r.right)/2;
  const groups=columns.map((_,i)=>columns.slice(i,i+6)).filter(g=>g.length===6).map(g=>{
    const stride=(mid(g[5]!)-mid(g[0]!))/5;
    const deviation=Math.max(...g.map((r,i)=>Math.abs(mid(r)-mid(g[0]!)-stride*i)/stride));
    return {g,stride,deviation};
  }).filter(o=>o.deviation<.15&&o.stride>h*.12&&o.stride<h*.27).sort((a,b)=>a.deviation-b.deviation);
  if(!groups.length)return;
  const {g,stride}=groups[0]!;
  const heads:HeadBox[]=[],bodies:HeadBox[]=[];
  // Horizontal edges persist in dark trousers and shoes even on a dark sheet.
  let bottom=Math.floor(.44*h),empty=0;
  for(;bottom<h*.74;bottom+=step){
    let edges=0;
    for(let x=g[0]!.left;x<g[5]!.right-step;x+=step){
      const p=(bottom*w+x)*4;
      if([0,1,2].some(c=>Math.abs(data[p+c]!-data[p+4*step+c]!)>9))edges++;
    }
    empty=edges<6?empty+1:0;
    if(empty>=2)break;
  }
  if(!empty||bottom>=h*.74)return;
  for(const col of g){
    const center=mid(col);
    const line=(y:number)=>{let n=0;
      for(let x=center-stride*.31;x<center+stride*.31;x+=step)if(foreground(x,y))n++;
      return n*step>stride*.09;
    };
    let top=Math.round(h*.24);
    while(top>h*.028&&line(top))top-=step;
    // Narrow neck gaps are common in profile.
    for(let y=top;y>h*.035;y-=step)if(line(y)&&top-y<.025*h)top=y;
    if(bottom-top<h*.36||top<h*.03)return;
    const height=Math.round((bottom-top)*.163);
    const width=Math.round(Math.min(stride*.7,height*1.09));
    heads.push({x:Math.round(center-width/2),y:Math.max(0,top-step*2),width,height});
    bodies.push({x:Math.max(0,Math.round(center-stride*.49)),y:top-step*2,width:Math.floor(stride*.98),height:bottom-top+step*4});
  }
  const start=bodies[0]!.x,end=bodies[5]!.x+bodies[5]!.width;
  const left=start>w-end;
  const space=left?start:w-end;
  if(space<stride*.8)return;
  // The largest contiguous skin area outside the turnarounds is the portrait.
  const x0=left?0:end;
  const bands:{y:number;x:number;size:number}[]=[];
  for(let y=0;y<.36*h;y++){
    let run=0;
    for(let x=x0;x<x0+space;x+=step){
      const p=4*(y*w+x),r=data[p]!,green=data[p+1]!,b=data[p+2]!;
      run=r>142&&r>green*1.08&&green>b*1.06&&b>102?run+step:0;
      if(run>space*.19)bands.push({y,x:x-run/2,size:run});
    }
  }
  if(!bands.length)return;
  const peak=bands.filter(b=>b.y<bands[0]!.y+h*.095).sort((a,b)=>b.size-a.size)[0]!;
  const side=Math.round(Math.min(space,Math.max(peak.size*1.8,bands[0]!.y>h*.18?space:stride)));
  const portrait={x:Math.round(Math.max(x0,Math.min(x0+space-side,peak.x-side/2))),y:Math.max(0,Math.round(bands[0]!.y-side*(side===space?.46:.36))),width:side,height:Math.round(side*1.08)};
  return {heads,bodies,portrait};
}

/** Decode once at source resolution. A failed layout check leaves ordinary
 * portraits on the existing single-image path. */
export async function extractTurnaround(blob:Blob,name:string,order?:number[]){
  if(typeof createImageBitmap!=='function')return;
  const {photoProblem,sizeProblem}=await import('./readPhoto');
  if(photoProblem(new Uint8Array(await blob.slice(0,32).arrayBuffer()),blob.size))return;
  const image=await createImageBitmap(blob,{imageOrientation:'from-image'});
  try{
    if(image.width<image.height*1.18||sizeProblem(image.width,image.height))return;
    const canvas=document.createElement('canvas');
    canvas.width=image.width; canvas.height=image.height;
    const ctx=canvas.getContext('2d')!;
    ctx.drawImage(image,0,0);
    const pixels=ctx.getImageData(0,0,image.width,image.height);
    const panels=turnaroundPanels(pixels);
    if(!panels)return;
    if(order){
      if(order.length!==6||new Set(order).size!==6||order.some(i=>!Number.isInteger(i)||i<0||i>5))
        throw new Error('Assign each figure to one view.');
      panels.bodies=order.map(i=>panels.bodies[i]!);
      panels.heads=order.map(i=>panels.heads[i]!);
    }
    const crop=({x,y,width,height}:HeadBox)=>new Promise<Blob>((resolve,reject)=>{
      const part=document.createElement('canvas');
      part.width=width;part.height=height;
      part.getContext('2d')!.drawImage(image,x,y,width,height,0,0,width,height);
      part.toBlob(b=>b?resolve(b):reject(new Error('Could not extract panel')));
    });
    const {views,palette}=analyzeHeadSheet(pixels,panels.heads,name);
    // A high projection behind both profiles with a single rear mass
    // indicates one central gathering. Locate its upper shoulder, not the
    // lower gap between the hanging ends and the neck.
    const profiles=views.filter(v=>v.view==='left'||v.view==='right');
    const peaks=profiles.map(v=>{
      const sign=v.view==='left'?1:-1;
      for(let y=12;y<37;y++){
        let n=0;
        for(let dx=22;dx<38;dx++)n+=v.mask96![96*y+48+sign*dx]!;
        if(n>=4)return y;
      }
      return 96;
    });
    if(peaks.every(y=>y<31)&&profiles.some(v=>v.tieLocation)){
      const elDeg=Math.min(55,Math.round((40-Math.max(...peaks))*2.4));
      for(const v of profiles)v.tieLocation={azDeg:180,elDeg,compact:true};
    }
    const pigment='#'+[0,1,2].map(i=>palette.map(p=>p[i]!).sort((a,b)=>a-b)[palette.length>>1]!.toString(16).padStart(2,'0')).join('');
    views.forEach((v,i)=>{v.panel=panels.heads[i];});
    return {pixels,panels,views,pigment,body:await crop(panels.bodies[0]!),portrait:await crop(panels.portrait)};
  }finally{image.close();}
}

/** Landmark-free fallback for paired narrow drawn eyes. Require pale sclera
 * on both sides of a small dark pupil, with matching scale across the face. */
export function sheetEyes(image:Pixels,box:HeadBox){
  const {width:w,height:h}=box;
  if(w<100)return;
  const rgb=(x:number,y:number)=>{
    const k=4*((box.y+y)*image.width+box.x+x);
    return [image.data[k]!,image.data[k+1]!,image.data[k+2]!] as const;
  };
  const pair=[-1,1].map(sign=>{
    const rows=[];
    for(let y=Math.round(.38*h);y<.68*h;y++){
      const white:number[]=[];
      for(let x=Math.round(.5*w+sign*.15*w-.113*w);x<.5*w+sign*.15*w+.113*w;x++){
        const c=rgb(x,y);
        if(Math.min(...c)>160&&Math.max(...c)-Math.min(...c)<29)white.push(x);
      }
      if(white.length<w*.055)continue;
      const l=white[0]!,r=white.at(-1)!;
      if(r-l<.085*w)continue;
      const dark=[];
      for(let x=l+1;x<r;x++)if(Math.max(...rgb(x,y))<112)dark.push(x);
      rows.push({y,l,r,dark});
    }
    const pupils=rows.filter(({dark,l,r})=>dark.length>=2 && dark[0]!>l+2 && dark.at(-1)!<r-2);
    if(!pupils.length)return;
    const peak=pupils.sort((a,b)=>b.dark.length-a.dark.length)[0]!;
    const band=rows.filter(r=>Math.abs(r.y-peak.y)<w*.055);
    const width=Math.max(...band.map(r=>r.r-r.l));
    const diameter=peak.dark.at(-1)!-peak.dark[0]!+1;
    if(band.length<3||diameter/width>.8||band.length/width>1)return;
    const cx=Math.round((peak.l+peak.r)/2);
    // Sample the brow independently of the eyelid.
    const slopes:number[]=[];
    for(let dx=Math.round(width*.16);dx<=width*.44;dx++){
      const brow=(side:number)=>{
        const x=cx+side*sign*dx;
        for(let y=Math.round(peak.y-width*.78);y<peak.y-width*.12;y++){
          if(Math.max(...rgb(x,y))<165)return y;
        }
      };
      const inner=brow(-1),outer=brow(1);
      if(inner!=null&&outer!=null)slopes.push((inner-outer)/(2*dx));
    }
    slopes.sort((a,b)=>a-b);
    return {cx,y:peak.y,diameter,width,open:band.length/width,
      slope:slopes.length>=3?slopes[slopes.length>>1]!:0};
  });
  const [a,b]=pair;
  if(!a||!b||Math.abs(a.y-b.y)>.04*h||Math.abs(a.width-b.width)>.04*w||b.cx-a.cx<w*.18)return;
  const ratio=(a.diameter/a.width+b.diameter/b.width)/2;
  const open=(a.open+b.open)/2;
  const slope=Math.min(a.slope,b.slope);
  const limit=(v:number)=>Math.round(100*Math.max(-1,Math.min(1,v)))/100;
  // Measure the jaw relative to the cheek at the same scale as the eyes.
  // Stop at the first outline on each side to exclude ears and hair.
  const cx=Math.round((a.cx+b.cx)/2),cy=Math.round((a.y+b.y)/2),span=b.cx-a.cx;
  const lowerFace=traceLowerFace(image,box,cx,cy,span);
  // Larger irises can still anchor the jaw. Leave their eye style alone.
  if(pair.some(eye=>eye && (eye.diameter/eye.width>.37||eye.open>.45))){
    return lowerFace?{lowerFace}:undefined;
  }
  // Sclera omits the inked corners and both lids. Account for the
  // vertical scaling already applied by eyeSize before narrowing the lids.
  const eyeSize=limit(((a.width+b.width)*1.2/(2*(b.cx-a.cx))-.6)*2);
  const height=1+eyeSize*(eyeSize<0?.28:.32);
  const eyeOpen=limit(((open+.09)/.4/height-1)/.36);
  return {lowerFace,eyeStyle:'angular_portrait' as const,eyeTilt:0,irisColor:'#14110F',irisSize:limit((ratio-.4)/.25),eyeOpen,eyeSize,
    browAngle:limit(Math.max(0,slope-.06)*2.1),browHeight:limit(-Math.max(0,slope)*1.3),browThickness:limit(-Math.max(0,slope)),
    lashWeight:limit((open-.46)*3)};
}

/** Trace paired ink edges at several heights. Distances use the measured
 * eye-to-chin length, so cropping and resolution don't change the fit. */
export function traceLowerFace(image:Pixels,box:HeadBox,cx:number,cy:number,span:number){
  const {width:w,height:h}=box;
  if(span<22||cx<span||cx+span>=w||cy+span>=h)return;
  const red=(x:number,y:number)=>image.data[4*((box.y+y)*image.width+box.x+x)]!;
  const median=(xs:number[])=>xs.sort((a,b)=>a-b)[xs.length>>1]!;
  const skin=median([-.44,-.33,.33,.44].map(f=>red(cx+Math.round(f*span),cy+Math.round(.32*span))));
  const ink=(x:number,y:number)=>red(x,y)<skin*.68;
  // A chin ends a pair of converging contours. A lip or a collar alone
  // cannot provide the scale for a face.
  function breadth(y:number,start:number){
    const pair=[-1,1].map(sign=>{
      for(let d=Math.round(start*span);d<span*1.18;d++){
        const x=cx+sign*d;
        if(x<0||x>=w)break;
        if(ink(x,y))return d;
      }
      return 0;
    });
    const [l,r]=pair as [number,number];
    return l&&r&&Math.abs(l-r)<span*.23?l+r:0;
  }
  for(let bottom=cy+Math.round(.98*span);bottom<Math.min(h-1,cy+span*1.75);bottom++){
    if(!ink(cx,bottom))continue;
    const unit=bottom-cy;
    const width=(f:number,start:number)=>median([-1,0,1].map(d=>breadth(cy+Math.round(unit*f)+d,start)));
    const cheek=width(.3,.42),jaw=width(.65,.39),chin=width(.9,.095);
    if(cheek<1.15*unit||cheek>1.85*unit||jaw<.54*cheek||jaw>cheek||chin<.16*cheek||chin>.8*jaw)continue;
    // Follow the lower edge, not the union of the ink rows. The row
    // above the tip already contains the sloping sides of the jaw.
    const tolerance=Math.max(1,Math.round(unit*.012));
    const reach=(sign:number)=>{
      let d=0;
      while(d<chin/2){
        let found=false;
        for(let dy=0;dy<tolerance;dy++){
          if(bottom+dy<h && ink(cx+sign*(d+1),bottom+dy)){found=true;break;}
        }
        if(!found)break;
        d++;
      }
      return d;
    };
    const left=reach(-1),right=reach(1);
    const base=left+right+1;
    const flatness=Math.abs(left-right)<.08*unit && base<chin && unit>=48
      ? Math.max(-1,Math.min(1,(base/chin-Math.sqrt(tolerance/(unit*.1)))/.21))
      : undefined;
    // Estimate the lateral slope across the lower jaw-to-chin
    // transition. This separates the lateral taper from the flat base.
    const middle=width(.80,.25);
    const taper=middle>chin && middle<jaw
      ? (middle-chin)/(.2*unit) : undefined;
    // Track the uppermost connected mouth stroke through the centre.
    // Separate lower lip shadows and reject disconnected facial marks.
    let mouth:{width:number;curve:number;height:number;thickness:number}|undefined;
    for(let y=cy+Math.round(unit*.51);y<cy+unit*.78;y++){
      if(!ink(cx,y))continue;
      const ends=[-1,1].map(sign=>{
        let row=y,last=0,tip=y;
        for(let d=1;d<Math.min(unit*.39,jaw*.42);d++){
          const next=[row,row-1,row+1].find(v=>ink(cx+sign*d,v));
          if(next==null){if(d-last>1)break;continue;}
          row=tip=next;last=d;
        }
        return {last,tip};
      });
      const left=ends[0]!,right=ends[1]!;
      const length=left.last+right.last+1;
      if(length<unit*.16||Math.min(left.last,right.last)<length*.3||Math.abs(left.tip-right.tip)>unit*.06)continue;
      let thick=1;
      while(y+thick<bottom&&ink(cx,y+thick))thick++;
      if(thick>unit*.075)continue;
      const curve=(y-(left.tip+right.tip)/2)/length;
      if(!mouth||length>mouth.width*unit)mouth={width:length/unit,curve,height:(bottom-y)/unit,thickness:thick/unit};
    }
    return {jaw:jaw/cheek,cheek:cheek/unit,chin:chin/cheek,flatness,taper,mouth};
  }
}

/** Find the lower edge of bangs above paired dark eyelids. Require
 * matching light cheeks below both eyes, excluding dark background. */
export function portraitFringe(image:Pixels,box:HeadBox){
  const {width:w,height:h}=box;
  const red=(x:number,y:number)=>image.data[4*((box.y+Math.round(y))*image.width+box.x+Math.round(x))]!;
  const cx=w/2;
  const paired=(y:number)=>[-1,1].map(sign=>{
    let count=0;
    for(let d=.055*w;d<.21*w;d++)
      if(red(cx+sign*d,y)<108 && red(cx+sign*d,y+.08*h)>152)count++;
    return count;
  });
  let cy=0,best=.055*w;
  for(let y=Math.round(.43*h);y<.61*h;y++){
    const score=Math.min(...paired(y));
    if(score>best){cy=y;best=score;}
  }
  if(!cy)return;
  const unit=w*.25;
  const trace=Array.from({length:21},(_,i)=>{
    const x=cx+(i-10)*unit*.06;
    for(let d=.72;d>.025;d-=.018){
      if(red(x,cy-unit*d)>139&&red(x,cy-unit*d+2)>139)return d;
    }
    return .035;
  });
  if(Math.max(...trace)-Math.min(...trace)<.12)return;
  return trace;
}

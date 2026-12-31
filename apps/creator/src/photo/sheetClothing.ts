import type { EquipmentDesign } from '@character-studio/shared-types';
import {distance, hexToLab, labToHex, rgbToLab, type Pixels} from './color';
import type {HeadBox} from './headSheet';
import type {OutfitReading} from './outfit';

type Observation={view:string;box:HeadBox;colors:Record<string,string>;masks:Record<string,number[]>;anchors:number[]};
export interface SheetEvidence{
  source:string; views:Observation[]; unresolved:string[];elapsed:number;
  earrings?:{count:number;style:'drop';side:'left'|'right';color:string};
}
const median=(a:number[])=>a.sort((x,y)=>x-y)[a.length>>1]??0;
const delta=(a:string,b:string)=>distance(hexToLab(a),hexToLab(b));
const consensus=(colors:string[])=>colors.map(color=>({color,cost:colors.reduce((s,c)=>s+Math.min(25,delta(color,c)),0)}))
  .sort((a,b)=>a.cost-b.cost)[0]!.color;
const skin=(c:string)=>{const [l,a,b]=hexToLab(c);return l>38&&a>9&&b>12&&a<b*2.4;};
const clamp=(v:number)=>Math.max(0,Math.min(1,v));

/** Keep in source coordinates until the final mask pass. A dark boot can have
 * less luminance than its background, so never threshold it as empty. */
export function readSheetClothing(image:Pixels,panels:{bodies:HeadBox[];portrait:HeadBox},source:string,prior:OutfitReading){
  if(panels.bodies.length!==6)return prior;
  if(panels.bodies.some(b=>b.width<32||b.height<100||b.x<0||b.y<0||b.x+b.width>image.width||b.y+b.height>image.height))return prior;
  const started=performance.now();
  const {data,width,height}=image;
  const at=(x:number,y:number)=>4*(Math.round(x)+width*Math.round(y));
  const color=(x:number,y:number)=>{
    const i=at(x,y);
    return labToHex(rgbToLab(data[i]!,data[i+1]!,data[i+2]!));
  };
  const sample=(x:number,y:number,r:number)=>{
    const channels=[[],[],[]] as number[][];
    for(let j=-r;j<=r;j++)for(let k=-r;k<=r;k++){
      const i=at(x+j,y+k);
      if(!data[i+3])continue;
      channels.forEach((c,n)=>c.push(data[i+n]!));
    }
    return '#'+channels.map(c=>median(c).toString(16).padStart(2,'0')).join('');
  };
  const views:Observation[]=panels.bodies.map((box,index)=>{
    const {x,y,width:w,height:h}=box;
    const side=index===2||index===4;
    const pick=(u:number,v:number)=>sample(x+w*u,y+h*v,Math.max(1,Math.round(w*.024)));
    const foot=(v:number)=>{
      const bg=pick(.03,v);
      const options=Array.from({length:19},(_,i)=>pick(.14+i*.04,v));
      const visible=options.filter(c=>delta(c,bg)>5);
      return consensus(visible.length?visible:options);
    };
    const colors={
      chest:pick(.55,.25),midriff:pick(.55,.33),arm:pick(.8,.24),forearm:pick(.8,.355),
      waist:pick(.55,.365),hip:pick(.56,.45),thigh:pick(side?.5:.67,.54),
      calf:pick(side?.5:.72,.734),foot:foot(.935),sole:foot(.951),
      shaft:foot(.87),neck:pick(.5,.17),
    };
    // Locate the strongest vertical transitions around the torso and ankle.
    const transition=(low:number,high:number,u:number)=>{
      let best=-1,t=low;
      for(let f=low;f<high;f+=.005){
        const score=delta(pick(u,f-.014),pick(u,f+.014));
        if(score>best){best=score;t=f;}
      }
      return t;
    };
    return {view:['front','right45','right','back','left','left45'][index]!,box,colors,masks:{},
      anchors:[transition(.14,.21,.55),transition(.29,.36,.56),transition(.37,.435,.55),transition(.77,.88,side?.5:.7)]};
  });
  const front=views[0]!.colors,back=views[3]!.colors;
  const vote=(key:string)=>consensus(views.map(v=>v.colors[key]!));
  const chest=front.chest!,waist=vote('waist'),legs=vote('thigh'),boots=vote('foot');
  // A dropped jacket exposes the shoulder blades. Sample its lower
  // back only when both sleeves agree with that band.
  const arm=front.forearm!;
  const dropped=delta(arm,back.waist!)<16&&delta(arm,back.forearm!)<16&&delta(chest,arm)>22;
  const rear=dropped?back.waist!:back.chest!;
  const layered=delta(chest,rear)>22&&delta(arm,rear)<16&&!skin(arm);
  const band=!layered&&!skin(waist)&&delta(waist,chest)>16&&delta(waist,legs)>13&&
    views.filter(v=>delta(v.colors.waist!,waist)<16).length>=3;
  const long=views.filter(v=>!skin(v.colors.calf!)&&delta(v.colors.calf!,legs)<17).length>=4;
  // Reject uniform/background panels and chronic occlusion, including bare
  // legs under shorts. The single-image reader retains its own supported cuts.
  const distinct=views.filter(v=>Object.keys(v.colors).some(k=>delta(v.colors[k]!,v.colors.foot!)>14)).length;
  if(distinct<4||prior.barefoot||!long||skin(chest)||skin(boots)||views.filter(v=>delta(v.colors.thigh!,legs)<15).length<3)return prior;
  const equipment:EquipmentDesign[]=[];
  const sheet:SheetEvidence={source,views,unresolved:[],elapsed:0};
  const hem=median(views.map(v=>v.anchors[3]!));
  const sleeve=layered?.92:skin(arm)||delta(chest,arm)>18?(delta(front.arm!,chest)<18?.185:0):.95;
  const topColor=layered?consensus([arm,rear,back.arm!]):chest;
  const midriff=front.midriff!;
  const crop=layered&&(skin(midriff)||(dropped&&hexToLab(midriff)[1]>8&&hexToLab(midriff)[2]>0))&&delta(chest,midriff)>22;
  const volume=views.filter(v=>delta(v.colors.forearm!,topColor)<16).length/6;
  const design:OutfitReading['design']={version:1,
    top:{kind:layered?'jacket':'shirt',color:topColor,accentColor:chest,fit:layered?.78:.36,
      closure:layered?'open':'hidden',collar:layered?'cowl':'crew',collarHeight:layered?.36:.1,
      sleeve,length:layered?.25:.08,...(layered?{innerColor:chest,opening:.91,innerCrop:crop?.92:0,sleeveVolume:clamp(volume*1.5)}:{}),
      ...(band?{sashColor:waist,bandHeight:clamp((views[0]!.anchors[2]!-views[0]!.anchors[1]!)*10-.1)}:{})},
    bottom:{kind:'trousers',color:legs,length:clamp((hem-.69)/.16),fit:.68,flare:.08},
    shoes:{kind:hem<.856?'boots':'dress',color:boots,soleColor:vote('sole'),height:clamp((.93-hem)/.22),laces:delta(boots,vote('shaft'))>6}};
  const metal=(x:number,y:number)=>{
    const i=at(x,y),r=data[i]!,g=data[i+1]!,b=data[i+2]!;
    return r>145&&g>90&&r>g&&b<g*.74;
  };
  const runs=(n:number,yes:(i:number)=>boolean)=>{
    const spans:number[][]=[];
    for(let i=0;i<n;i++)if(yes(i)){
      const start=i;
      while(i+1<n&&yes(i+1))i++;
      spans.push([start,i]);
    }
    return spans;
  };
  // Search breakdown panels for aligned metal guard / pommel pairs. A
  // palette swatch alone has neither a narrow guard nor an extended shaft.
  const bottom=Math.max(...views.map(v=>v.box.y+v.box.height));
  const step=Math.max(1,Math.round(width/1500));
  const guards:{x:number;y:number;start:number}[]=[];
  for(let y=bottom+height*.05;y<height*.96;y+=step){
    const peaks=runs(Math.floor(width/step),i=>metal(i*step,y)).filter(([a,b])=>b!-a!>=3&&b!-a!<width*.017/step);
    for(const [a] of peaks)for(const [b] of peaks){
      const span=(b!-a!)*step,x=b!*step;
      if(span<width*.04||span>width*.073||x+span*3>=width||guards.some(g=>Math.abs(g.y-y)<height*.026))continue;
      if(![1.6,2.2,2.8].every(k=>{
        const xx=x+span*k;
        return [-4,0,4,8].some(d=>delta(color(xx,y+d*step),color(xx,y-20*step))>5);
      }))continue;
      guards.push({x,y,start:a!*step});
    }
  }
  const aligned=guards.filter(g=>guards.some(o=>o!==g&&Math.abs(o.x-g.x)<width*.014));
  const f=panels.bodies[0]!;
  const goldSide=(u:number)=>{
    let count=0;
    for(let y=.28;y<.445;y+=.004)for(let x=u;x<u+.22;x+=.01)if(metal(f.x+x*f.width,f.y+y*f.height))count++;
    return count;
  };
  const l=goldSide(.08),r=goldSide(.7);
  if(Math.max(l,r)>3)for(const [i,g] of aligned.slice(0,6).entries()){
    const span=g.x-g.start;
    const offset=i-(aligned.length-1)/2;
    equipment.push({kind:'sheathedSword',side:l>r?'right':'left',size:clamp(span*4.5/f.height*1.35)+.025,
      color:sample(g.x+span*1.35,g.y+4*step,3*step),trim:sample(g.x+2*step,g.y,2*step),
      grip:sample(g.start+span*.45,g.y+3*step,3*step),angle:.68-offset*.143,offset:offset*.04});
  }
  // Distinct vertical drops beside the portrait jaw, excluding the eye line.
  const p=panels.portrait;
  for(const side of ['left','right'] as const){
    const start=side==='left'?.71:.1;
    const cols=runs(Math.floor(p.width*.19),i=>{
      let n=0;
      for(let y=.64;y<.83;y+=.004)if(metal(p.x+p.width*start+i,p.y+p.height*y))n++;
      return n>=9;
    });
    if(cols.length&&cols.length<=3){
      const x=p.x+p.width*start+cols[0]![0]!;
      const ys=Array.from({length:44},(_,i)=>p.y+p.height*(.64+i*.004)).filter(y=>metal(x,y));
      if(ys.length>8)sheet.earrings={side,count:cols.length,color:color(x,ys[ys.length>>1]!),style:'drop'};
    }
  }
  // An ear inset may separate overlapping drops. Only use thin vertical
  // metal streaks outside the turnaround row and the main portrait.
  if(sheet.earrings){
    const start=p.x>width/2?p.x+p.width:0,end=p.x>width/2?width:p.x;
    const peaks=runs(end-start,i=>{
      let run=0;
      for(let j=0;j<bottom;j++){
        const k=at(start+i,j);
        run=metal(start+i,j)&&data[k+2]!<data[k+1]!*.67?run+1:0;
        if(run>height*.016)return true;
      }
      return false;
    }).filter(([a,b])=>b!>a!&&b!-a!<width*.008);
    for(const [x] of peaks){
      const group=peaks.filter(([a])=>a!>=x!&&a!-x!<width*.023);
      if(group.length<=sheet.earrings.count||group.length>3)continue;
      for(let y=0;y<bottom;y++){
        const xs=group.map(([a,b])=>start+(a!+b!)/2);
        if(xs.every(u=>metal(u,y)&&metal(u,y+step*7))){
          sheet.earrings.count=xs.length;
          sheet.earrings.color=xs.map(u=>color(u,y+step*4)).sort((a,b)=>hexToLab(b)[0]-hexToLab(a)[0])[0]!;
          break;
        }
      }
    }
  }
  // Detect a bright rectangular buckle on a narrow dark band.
  const around=(u:number,v:number)=>sample(f.x+u*f.width,f.y+v*f.height,2);
  const bright=(u:number,v:number)=>{
    const [light,a,b]=hexToLab(color(f.x+u*f.width,f.y+v*f.height));
    return light>55&&Math.hypot(a,b)<15;
  };
  const buckles=runs(Math.round(f.width*.32),i=>{
    let count=0;
    for(let t=.34;t<.41;t+=.002)if(bright(.4+i/f.width,t))count++;
    return count>8;
  });
  const pair=buckles.flatMap(([a])=>buckles.map(([b])=>[.4+a!/f.width,.4+b!/f.width] as const))
    .find(([a,b])=>b-a>.055&&b-a<.145&&hexToLab(around((a+b)/2,.37))[0]<34);
  if(!band&&pair){
    const [u]=pair;
    let t=.34;
    while(t<.41&&!bright(u,t))t+=.002;
    const trim=color(f.x+u*f.width,f.y+t*f.height);
    equipment.push({kind:'belt',color:around(.46,.37),trim,grip:legs,size:1,angle:0,offset:0,side:'left'});
    for(const side of ['right','left'] as const){
      const dir=side==='right'?-1:1;
      const clasp=around(.5+dir*.26,.575);
      const wrist=around(.5+dir*.29,.49);
      if([.21,.23,.25,.27,.29,.31].some(dx=>Array.from({length:28},(_,j)=>bright(.5+dir*dx,.51+j*.004)).some(Boolean))){
        equipment.push({kind:'pouch',side,color:clasp,grip:legs,trim,size:1,angle:0,offset:0});
      }
      if(!skin(wrist)&&delta(wrist,legs)<16&&[.27,.3,.325].some(d=>skin(around(.5+dir*d,.47))))
        equipment.push({kind:'wristband',side,color:wrist,grip:wrist,trim,size:1,angle:0,offset:0});
    }
    if(!skin(front.neck!)&&delta(front.neck!,chest)<22&&skin(around(.5,.157)))
      equipment.push({kind:'choker',side:'left',color:front.neck!,grip:chest,trim,size:1,angle:0,offset:0});
  }
  if(equipment.length)design.equipment=equipment;
  for(const v of views){
    const {x,y,width:w,height:h}=v.box;
    const [neck,mid,hip,ankle]=v.anchors as [number,number,number,number];
    for(let j=0;j<128;j++)for(let i=0;i<48;i++){
      const u=(i+.5)/48,t=(j+.5)/128;
      if(t<neck||t>.97)continue;
      const c=color(x+w*u,y+h*t);
      if(delta(c,color(x+w*.01,y+h*t))<4||skin(c))continue;
      const key=t>=ankle?'shoes':band&&t>=mid&&t<hip&&delta(c,waist)<22?'sash':
        layered&&t<.46&&delta(c,topColor)<26?'outer':t<hip?(layered?'inner':'shirt'):'trousers';
      (v.masks[key]??=[]).push(j*48+i);
    }
  }
  sheet.elapsed=performance.now()-started;
  sheet.unresolved.push('Small fittings and occluded details need review. Garment fit and attachment angles are estimates.');
  const swatch=(c:string)=>[{color:hexToLab(c),share:1}];
  const support=(key:string,c:string)=>views.filter(v=>delta(v.colors[key]!,c)<16).length/views.length;
  return {design,sheet,barefoot:false,topColors:swatch(topColor),bottomColors:swatch(legs),shoeColors:swatch(boots),
    confidence:{top:support('chest',topColor),bottom:support('thigh',legs),shoes:support('foot',boots)},
    measured:['top.color','top.sleeve','bottom.color','bottom.length','shoes.color','shoes.height',...(band?['top.sashColor']:[])]} satisfies OutfitReading;
}

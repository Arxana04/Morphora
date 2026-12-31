import { hairLockDefinitionSchema, type UniversalHairDesign, type Vec3Tuple } from '@character-studio/shared-types';
import type { Hull } from './occupancy.js';
import type { ReferenceHairObservation } from './reconstruct.js';

const clamp=(v:number,l:number,h:number)=>Math.min(h,Math.max(l,v));
const rad=Math.PI/180;
const quantile=(values:number[],q:number)=>values.sort((a,b)=>a-b)[Math.floor((values.length-1)*q)]!;

/** Follow radial ridges in horizontal hull slices. Unseen roots are attached to
 * the scalp. A control point is retained only at a change of slope or scale. */
export function fitHull(design:UniversalHairDesign,hull:Hull,views:readonly ReferenceHairObservation[]) {
  const {n,cells,step}=hull;
  const cloud: {x:number;y:number;z:number;r:number;az:number}[]=[];
  for(let k=0;k<cells.length;k++) if(cells[k]!>=2){
    const x=(k%n+0.5-n/2)*step,z=(Math.floor(k/n)%n+0.5-n/2)*step,y=(Math.floor(k/n/n)+0.5-n/2)*step+0.07;
    cloud.push({x,y,z,r:Math.hypot(x,z),az:Math.atan2(x,z)/rad});
  }
  if(cloud.length<100) return false;
  const top=quantile(cloud.map(p=>p.y),0.995);
  const front=views.find(v=>v.view==='front');
  const fringe=front?.silhouettePoints?.filter(([x,y])=>Math.abs(x)<0.6&&y<0.2);
  const part=fringe?.slice().sort((a,b)=>a[1]-b[1])[0]?.[0]??0;
  const line=fringe?.length ? clamp(-quantile(fringe.map(p=>p[1]),0.4)*55+14,10,52):30;
  const locks:UniversalHairDesign['locks']=[];
  const width=quantile(cloud.map(p=>Math.abs(p.x)),0.98);
  const count=clamp(Math.round(Math.PI*2*width/0.029),16,36);
  const tie=design.bundles[0];
  for(let i=0;i<count;i++){
    const az=(i+0.5)*360/count-180, abs=Math.abs(az);
    const sector=cloud.filter(p=>Math.abs(((p.az-az+540)%360)-180)<210/count && p.r>0.018);
    if(sector.length<6) continue;
    const regionId=abs<46?'frontFringe':abs<110?az>0?'leftSide':'rightSide':'upperRear';
    const isFront=regionId==='frontFringe';
    const isSide=regionId.endsWith('Side');
    const low=quantile(sector.map(p=>p.y),0.035);
    const rays=front?.silhouettePoints?.filter(([x])=>Math.abs(x-Math.sin(az*rad))<0.11);
    const observed=rays?.length ? 0.077-0.1*quantile(rays.map(p=>p[1]),0.85) : low;
    const end=isFront?clamp(observed,0.064,0.158):isSide?Math.min(low,observed):low;
    const rootEl=clamp(84-abs*0.036,70,85);
    const rootAz=az*(isFront?0.59:0.9)+(isFront?part*25:0);
    const rootR=0.094*Math.cos(rootEl*rad);
    const points:Vec3Tuple[]=[[rootR*Math.sin(rootAz*rad),0.09+0.094*Math.sin(rootEl*rad),rootR*Math.cos(rootAz*rad)]];
    const levels=clamp(Math.round((top-end)/0.021),5,12);
    const span=clamp(quantile(sector.map(p=>p.r),0.8)*Math.PI/count*1.35,0.009,0.026);
    const depth=clamp((quantile(sector.map(p=>p.r),0.87)-quantile(sector.map(p=>p.r),0.35))*0.32,0.004,0.009);
    for(let j=1;j<=levels;j++){
      const t=(j-1)/(levels-1), y=(top-0.006)*(1-t)+end*t;
      if(j===1){
        const r=0.021;
        points.push([Math.sin(az*rad)*r,y,Math.cos(az*rad)*r]);
        continue;
      }
      const band=sector.filter(p=>Math.abs(p.y-y)<Math.max(0.012,step*2));
      const scalp=Math.sqrt(Math.max(0,0.092**2-(y-0.09)**2));
      const sampled=band.length?quantile(band.map(p=>p.r),0.78):scalp;
      const radius=clamp(sampled-depth*0.45,scalp+0.005,scalp+0.045+0.1*Math.max(0,(0.08-y)/0.08));
      const direction=band.length?Math.atan2(band.reduce((v,p)=>v+p.x,0),band.reduce((v,p)=>v+p.z,0))/rad:az;
      const turn=((direction-az+540)%360)-180;
      const angle=(rootAz*(1-t)+(az+turn)*t)*rad;
      points.push([Math.sin(angle)*radius,y,Math.cos(angle)*radius]);
    }
    const smooth=points.map((p,j)=>j<=1||j===levels?p:p.map((v,k)=>0.5*v+0.25*(points[j-1]![k]!+points[j+1]![k]!)));
    const peak=clamp((top-quantile(sector.map(p=>p.y),0.55))/(top-end),0.3,0.68);
    const twist=(az-rootAz)*rad;
    locks.push(hairLockDefinitionSchema.parse({
      id:regionId+'_'+i,regionId,root:{azDeg:rootAz,elDeg:rootEl,clearance:0.002},controlPoints:smooth,
      segments:clamp(levels*3,12,36),anchor:0.22,layerDepth:clamp(depth*60,0.25,0.82),
      crossSection:{sides:span>0.017?12:8,edgeSharpness:0.32,
        knots:[0,peak*0.5,peak,(1+peak)/2,1].map(t=>{
          const f=t<peak?0.54+0.46*t/peak:1-0.94*((t-peak)/(1-peak))**1.6;
          return {t,w:span*f,d:depth*Math.sqrt(f),c:span*f*0.16,r:t === 0 ? 0 : twist*t};
        })},
    }));
  }
  if(locks.length<5) return false;
  const fringeLocks=design.locks.filter(l=>l.id.startsWith('observed_frontFringe'));
  if(fringeLocks.length){
    for(let i=locks.length-1;i>=0;i--)if(locks[i]!.regionId==='frontFringe')locks.splice(i,1);
    locks.push(...fringeLocks);
  }
  design.locks=locks;
  design.renderCrownMass=!!fringeLocks.length;
  if(!fringeLocks.length)design.hairline.stops=[[0,line],[45,line*0.85],[90,-5],[136,-28],[180,-40]];
  design.partings[0]!.curve=[[part*32,72],[part*55,line+8]];
  design.partings[0]!.kind=Math.abs(part)<0.12?'center':part>0?'left':'right';
  design.masses=design.regions.flatMap(r=>{
    const paths=locks.filter(l=>l.regionId===r.id);
    if(!paths.length) return [];
    const ends=paths.map(p=>p.controlPoints.at(-1)!);
    const bounds=([0,2] as const).map(k=>ends.map(p=>p[k]));
    return [{id:r.id+'Mass',regionId:r.id,centerline:paths[Math.floor(paths.length/2)]!.controlPoints.slice(0,12),
      halfWidth:Math.max(0.01,(Math.max(...bounds[0]!)-Math.min(...bounds[0]!))/2),
      halfDepth:Math.max(0.01,(Math.max(...bounds[1]!)-Math.min(...bounds[1]!))/2),
      renderShell:false,shellOffset:0.004,layerDepth:0.2,envelopeMargin:0.018,colorRole:'base' as const}];
  });
  if(tie && !tie.mirror){
    const tail=cloud.filter(p=>p.z < -0.108 && Math.abs(p.x)<0.082);
    if(tail.length>15){
      const tipZ=quantile(tail.map(p=>p.z),0.06),tipY=quantile(tail.map(p=>p.y),0.08);
      const x=quantile(tail.map(p=>p.x),0.5);
      const root=tie.centerline[0]!;
      tie.centerline=[root,[x,root[1]+0.012,(root[2]+tipZ)/2],[x,(root[1]+tipY)/2,tipZ],[x,tipY,tipZ+0.009]];
      const thickness=clamp(quantile(tail.map(p=>Math.abs(p.x-x)),0.65),0.012,0.046);
      tie.envelope=[[0,0.012,0.01],[0.35,thickness,thickness*0.76],[0.72,thickness*0.81,thickness*0.6],[1,0.006,0.005]];
      tie.primaryLockCount=Math.ceil(thickness*250);
      tie.outerLockCount=Math.ceil(thickness*120);
    }
  }
  design.reconstruction={solver:3,views:hull.views,resolution:n,source:views.map(v=>v.source??v.view),verified:false};
  return true;
}

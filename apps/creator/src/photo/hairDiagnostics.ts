import type { UniversalHairDesign } from '@character-studio/shared-types';
import { projectHull,yawDegrees,type Hull,type ReconstructionResult } from '@character-studio/character-assembler';
import type { HairView } from './referenceHair';

const bg=[19,18,28], supported=[104,198,216], inferred=[203,142,75];
export const inspectionRows=['Source','Mask','Volume','Groups','Guides','Neutral','Overlay','Errors','Shading'];
export function pixels(fn:(i:number)=>number[]) {
  const out=new Uint8ClampedArray(96*96*4);
  for(let i=0;i<96*96;i++) out.set([...fn(i),255],i*4);
  return out;
}

function guideMap(view:HairView,design:UniversalHairDesign){
  const angle=yawDegrees[view.view]*Math.PI/180, c=Math.cos(angle),s=Math.sin(angle);
  const result=pixels(()=>bg);
  const zBuffer=new Float32Array(9216).fill(-Infinity);
  for(const l of [...design.locks,...design.bundles]){
    const points='controlPoints' in l?l.controlPoints:l.centerline;
    const color='regionId' in l ? l.regionId==='frontFringe'?[255,166,85]:l.regionId==='upperRear'?[189,151,255]:[77,205,195]:[255,107,150];
    for(let j=1;j<points.length;j++){
      const a=points[j-1]!,b=points[j]!;
      for(let k=0;k<=32;k++){
        const x=a[0]+(b[0]-a[0])*k/32,y=a[1]+(b[1]-a[1])*k/32,z=a[2]+(b[2]-a[2])*k/32;
        const u=x*c-z*s,d=x*s+z*c;
        const col=Math.round(48+192*u*(view.view==='back'?-1:1)), row=Math.round((0.287-y)*192);
        if(col<0||col>=96||row<0||row>=96||d<0&&u*u+(y-0.09)**2<0.092**2) continue;
        const p=row*96+col;
        if(zBuffer[p]!>d) continue;
        zBuffer[p]=d;
        result.set(color,p*4);
      }
    }
  }
  return result;
}

export function diagnosticRows(v:HairView,hull:Hull,result?:ReconstructionResult) {
  const volume=projectHull(hull,yawDegrees[v.view],v.view==='back');
  const fit=result?.proxyFit?.views.find(f=>f.view===v.view);
  const rows=[
    v.source96??pixels(()=>bg),
    pixels(i=>v.unknown96?.[i]?[235,181,88]:v.mask96![i]?[201,183,241]:bg),
    pixels(i=>volume.mask[i]===3?supported:volume.mask[i]?inferred:bg),
  ];
  if (!result || !fit) return rows;
  const a=yawDegrees[v.view]*Math.PI/180;
  const base=result.blueprint.material.baseColor;
  const shade=(i:number)=>{
    const z=fit.depth[i]!;
    if(!Number.isFinite(z)) return 0;
    const dx=fit.depth[i+1]!-z,dy=fit.depth[i+96]!-z;
    return 0.55+Math.max(-0.37,Math.min(0.43,dx*10+dy*14));
  };
  rows.push(
    pixels(i=>{
      if(!volume.mask[i]) return bg;
      const d=volume.depth[i]!,u=(i%96-48)/192*(v.view==='back'?-1:1);
      const z=d*Math.cos(a)-u*Math.sin(a);
      return z< -0.11 && result.blueprint.bundles.length?[255,107,150]:Math.floor(i/96)<25?[112,160,233]:
        z>0.061?[255,166,85]:z< -0.045?[189,151,255]:[77,205,195];
    }),
    guideMap(v,result.blueprint),
    pixels(i=>fit.projection[i]?[1,1,1].map(()=>shade(i)*255):bg),
    pixels(i=>fit.projection[i]?v.mask96![i]?[129,203,184]:[245,104,94]:v.mask96![i]?[117,169,255]:bg),
    pixels(i=>fit.projection[i]?v.mask96![i]?bg:[245,104,94]:v.mask96![i]?[117,169,255]:bg),
    pixels(i=>fit.projection[i]?[1,3,5].map(j=>parseInt(base.slice(j,j+2),16)*(0.4+shade(i)*1.6)+shade(i)*35):bg),
  );
  return rows;
}

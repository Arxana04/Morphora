import type { ReferenceHairObservation } from './reconstruct.js';
import { headDepth } from './hairProjection.js';

/** Outside the occluder, opposite orthographic views see the same hair along
 * each ray. Relax all other constraints to obtain an upper bound on the
 * weaker view. The optional fixed component cannot be removed by lock edits. */
export function opposedViews(views:ReferenceHairObservation[],fixed?:Uint8Array[]){
  const head=headDepth(96);
  return ([['front','back'],['right','left']] as const).flatMap(([a,b])=>{
    const i=views.findIndex(v=>v.view===a),j=views.findIndex(v=>v.view===b);
    const A=views[i]?.mask96,B=views[j]?.mask96;
    if(!A||!B) return [];
    let na=0,nb=0,x=0,y=0,fa=0,fb=0,conflicts=0;
    for(let k=0;k<A.length;k++){
      // The side reflection is about column 48. Column 0 has no partner.
      if(a==='right' && k%96===0){na+=Number(!!A[k]);nb+=Number(!!B[k]);continue;}
      const r=a==='front'?k:k+96-2*(k%96);
      const u=!!A[k],v=!!B[r];
      na+=Number(u);
      nb+=Number(v);
      const tied=head[k]===-Infinity||(!views[i]!.onHead&&!views[j]!.onHead);
      const p=!!fixed?.[i]?.[k],q=!!fixed?.[j]?.[r];
      if(tied && u!==v) conflicts++;
      if(tied && !p && !q){
        if(u&&!v) x++;
        if(v&&!u) y++;
      } else {
        if((p||(tied&&q))&&!u) fa++;
        if((q||(tied&&p))&&!v) fb++;
      }
    }
    // On the two sets of disputed rays, selecting more A-only rays
    // helps A and hurts B. Search the crossing for each B-only count.
    let ceiling=0;
    for(let h=0;h<=y;h++){
      const scoreA=(n:number)=>(na-x+n)/(na+fa+h||1);
      const scoreB=(n:number)=>(nb-y+h)/(nb+fb+n||1);
      let lo=0,hi=x;
      while(lo<hi){
        const m=(lo+hi)>>1;
        if(scoreA(m)<scoreB(m)) lo=m+1;
        else hi=m;
      }
      for(const n of [lo,Math.max(0,lo-1)]) ceiling=Math.max(ceiling,Math.min(scoreA(n),scoreB(n)));
    }
    return [{a,b,conflicts,ceiling}];
  });
}

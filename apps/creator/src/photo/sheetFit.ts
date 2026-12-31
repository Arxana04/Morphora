import type {BufferGeometry} from 'three';
import type {CharacterAssembler} from '@character-studio/character-assembler';
import type {OutfitDesign} from '@character-studio/shared-types';
import type {SheetEvidence} from './sheetClothing';

const parts=['top','bottom','shoes','inner','sash'] as const;
const names=['DesignedTop','DesignedBottom','DesignedShoes','DesignedTopL1','DesignedSash'];
const width=48,height=128;
type Shapes=Record<string,BufferGeometry>;

/** Rasterize indexed bind-space triangles. A shared depth buffer prevents a
 * jacket and the shirt behind it from both getting credit for one pixel. */
export function projectClothes(shapes:Shapes,angle:number,aspect:number){
  const depth=new Float32Array(width*height).fill(-Infinity);
  const labels=new Uint8Array(depth.length);
  const cos=Math.cos(angle),sin=Math.sin(angle);
  const range=(key:string)=>{
    const g=shapes[key]!;
    if(!g.boundingBox)g.computeBoundingBox();
    return g.boundingBox!;
  };
  const base=range('shoes').min.y;
  const scale=100/(range('top').max.y-base);
  for(const [id,key] of parts.entries()){
    const g=shapes[key];
    if(!g?.index)continue;
    const pos=g.getAttribute('position'),index=g.index.array;
    const x=new Float32Array(pos.count),y=new Float32Array(pos.count),z=new Float32Array(pos.count);
    for(let i=0;i<pos.count;i++){
      const a=pos.getX(i),b=pos.getZ(i);
      x[i]=24+(cos*a+sin*b)*scale*aspect*width/height;
      y[i]=124-(pos.getY(i)-base)*scale;
      z[i]=cos*b-sin*a;
    }
    for(let i=0;i<index.length;i+=3){
      const a=index[i]!,b=index[i+1]!,c=index[i+2]!;
      const ax=x[a]!,ay=y[a]!,bx=x[b]!,by=y[b]!,cx=x[c]!,cy=y[c]!;
      const d=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy);
      if(Math.abs(d)<1e-7)continue;
      const l=Math.max(0,Math.floor(Math.min(ax,bx,cx))),r=Math.min(width,Math.ceil(Math.max(ax,bx,cx)));
      const t=Math.max(0,Math.floor(Math.min(ay,by,cy))),u=Math.min(height,Math.ceil(Math.max(ay,by,cy)));
      for(let j=t;j<u;j++)for(let k=l;k<r;k++){
        const p=((by-cy)*(k+.5-cx)+(cx-bx)*(j+.5-cy))/d;
        const q=((cy-ay)*(k+.5-cx)+(ax-cx)*(j+.5-cy))/d;
        if(p<0||q<0||p+q>1)continue;
        const f=j*width+k,v=p*z[a]!+q*z[b]!+(1-p-q)*z[c]!;
        if(v>depth[f]!){depth[f]=v;labels[f]=id+1;}
      }
    }
  }
  return {labels,depth};
}

export function scoreClothes(shapes:Shapes,sheet:SheetEvidence){
  return sheet.views.map((v,i)=>{
    const {labels}=projectClothes(shapes,[0,-1,-2,4,2,1][i]!*Math.PI/4,v.box.height/v.box.width);
    const scores:Record<string,number>={};
    for(const [index,key] of ['top','trousers','shoes','inner','sash'].entries()){
      const mask=v.masks[key==='top'?(shapes.inner?'outer':'shirt'):key];
      if(!mask?.length)continue;
      let intersection=0,area=0;
      for(const p of mask)if(labels[p]===index+1)intersection++;
      for(const value of labels)if(value===index+1)area++;
      scores[key]=intersection/(area+mask.length-intersection);
    }
    return scores;
  });
}

export function fitSheetClothes(assembler:CharacterAssembler,design:OutfitDesign,sheet:SheetEvidence){
  const root=assembler.getInstance()?.object3D;
  if(!root||!assembler.measureOutfit||!design.top||!design.bottom||!design.shoes)return;
  const mounted:Shapes={};
  for(const [i,name] of names.entries()){
    const mesh=root.getObjectByName(name);
    if(mesh && 'geometry' in mesh && mesh.visible)mounted[parts[i]!]=mesh.geometry as BufferGeometry;
  }
  if(!mounted.top||!mounted.bottom||!mounted.shoes||!!mounted.inner!==!!design.top.innerColor||
      !!mounted.sash!==!!design.top.sashColor)return;
  const initial=scoreClothes(mounted,sheet);
  let best=initial,winner=design;
  const trials=[initial];
  // Compare both directions on the same field. No credit for dropping a
  // layer, losing a view, or reducing any object's mean overlap.
  for(const direction of [-1,1]){
    const candidate={...design,bottom:{...design.bottom,fit:Math.max(0,Math.min(1,design.bottom.fit+direction*.15))}};
    const scores=assembler.measureOutfit(candidate,parts=>scoreClothes(parts,sheet));
    trials.push(scores);
    if(scores.every((s,i)=>Object.entries(best[i]!).every(([key,val])=>(s[key]??-1)>=val))&&
      scores.some((s,i)=>(s.trousers??0)>(best[i]!.trousers??0))){
      winner=candidate;best=scores;
    }
  }
  return {winner,trials,selected:trials.indexOf(best),best};
}

import {Vector3} from 'three';
import {growHair} from "./grow.js";
import {hairLockDefinitionSchema,universalHairDesignSchema,type UniversalHairDesign,type HairlineDefinition} from '@character-studio/shared-types';
import {direction,type HairField} from './field.js';
import {evaluateHairline} from './scalp.js';
import {sculptedProfileKnots} from './frame.js';

const rad=Math.PI/180;
/** Staggered courses progress from the exposed boundary to the whorl. */
function courses(base:UniversalHairDesign,field:HairField,line:HairlineDefinition,lift:number,width:number,sourceCount:number,fill:boolean){
  const locks=[];
  // A narrow dip with visible skin on both sides is a loose tip. The
  // underlying boundary uses median samples and stays behind that tip.
  const trace=base.construction?.observations.find(o=>o.view==='front')?.shape?.skinBoundary;
  const tips=new Map<number,number>();
  trace?.forEach((v,i)=>{
    const left=trace[i-1],right=trace[i+1];
    if(v==null||left==null||right==null||Math.abs(i-16)>10)return;
    const depth=Math.min(left,right)-v;
    if(depth<.055||depth>.19)return;
    const az=Math.asin((i-16)*.05/.8);
    tips.set(Math.round(14+az*28/(2*Math.PI)),depth);
  });
  // Keep the traced perimeter and the existing silhouette guides stable.
  // Distribute the previous cut's remaining locks between the guide rows,
  // proportional to their circumference, without adding a second cap.
  const detail=base.construction?.observations.find(o=>o.view==='front')?.shape?.jagged;
  const density=detail==null||fill ? 1 : Math.min(1,.72+detail*6);
  const counts=[28,...[24,19,13,6].map(n=>Math.round(n*density))];
  const elevations=[.035,.24,.455,.68,.88];
  const extra=Math.max(0,sourceCount-90);
  let allocated=0;
  for(const [i,share] of [.25,.50,.71,.86,.95,1].entries()){
    const through=Math.round(extra*share);
    counts.push(through-allocated);
    allocated=through;
    elevations.push([.135,.335,.54,.625,.775,.94][i]!);
  }
  for(const [row,count] of counts.entries()){
    const infill=row>=5;
    if(infill!==fill)continue;
    for(let i=0;i<count;i++){
      const noise=Math.sin(i*37+row*13+base.seed);
      const az=(i+(row%2)*.5+noise*.1)*360/count-180;
      const a=az*rad,side=Math.abs(az);
      const floor=evaluateHairline(line,a)/rad;
      const el=floor+(87-floor)*(elevations[row]!+(row===0?0:.046*noise));
      const n=direction(a,el*rad);
      const up=new Vector3(0,1,0).addScaledVector(n,-n.y).normalize();
      const rear=new Vector3(0,0,-1).addScaledVector(n,n.z);
      // Sweep away from the frontal part, then down behind the ears.
      // The lower course follows the temple instead of sprouting horizontally.
      const lateral=new Vector3(Math.cos(a),0,-Math.sin(a));
      const fan=Math.tanh(az/18)*Math.max(0,1-side/100);
      const down=Math.min(1,Math.max(0,(side-55)/49));
      const boundary=row===0&&side>=50;
      const tangent=up.multiplyScalar(1-down*(boundary?1.65:1.45))
        .addScaledVector(rear,side<50?.42:1.15)
        .addScaledVector(lateral,fan*1.62+.14*noise).normalize();
      const root=field.scalp(n,.001);
      const tip=row===0?tips.get(i):undefined;
      if(tip)tangent.set(0,-1,0).addScaledVector(n,n.y).addScaledVector(lateral,.28*Math.sign(a)).normalize();
      const sideburn=boundary&&side>57&&side<73;
      if(sideburn)tangent.set(0,-1,0).addScaledVector(n,n.y).addScaledVector(lateral,-.16*Math.sign(a)).normalize();
      const ear=side>=73&&side<108&&el<9;
      if(ear)tangent.copy(lateral).multiplyScalar(Math.sign(a));
      const temple=side>=50&&side<115;
      const length=sideburn ? .014 : ear ? .014 : tip ? .006+tip*.09 :
        (boundary?.018:temple?.027:side>115?.029+.009*elevations[row]!:.037)*(1+.1*noise)*(infill?.86:1);
      const rise=sideburn||ear ? .004 : tip ? .006 : lift*(boundary?.48:1)*(1+.09*noise)*(1-.32*Math.max(0,n.y)**3)
        *(side<50?.85:side>115?.72:.75)*(infill?.59:1);
      const w=sideburn ? .007 : tip ? .0055 : (.0115+.0009*noise)*width*(boundary?.52:temple?.76:infill?.61:1);
      // Follow skull curvature along the path. Root and tip share the same
      // local frame when the character changes head shape.
      const points=[0,.33,.7,1].map(t=>{
        const dir=n.clone().addScaledVector(tangent,t*length/Math.max(.04,field.radius(n))).normalize();
        // Keep the outer third above the neighbouring layer so the
        // tapered end remains visible instead of exposing just its shoulder.
        const exposed=!infill&&!boundary&&!tip;
        const clearance=.001+rise*(exposed ? .98*t+.12*t*t : t+.09*Math.sin(Math.PI*t));
        const point=field.scalp(dir,clearance);
        if(exposed)point.x+=.002*Math.tanh(az/15)*Math.max(0,1-side/100)*t*t;
        return point.toArray();
      });
      // On a steep temple a short angular step can span a long surface
      // distance. Bound the actual arc in head space before fitting.
      if(temple){
        const start=new Vector3().fromArray(points[0]!);
        const arc=points.slice(1).reduce((s,p,i)=>s+new Vector3().fromArray(p).distanceTo(new Vector3().fromArray(points[i]!)),0);
        if(arc>.035)for(const p of points.slice(1))new Vector3().fromArray(p).lerp(start,1-.035/arc).toArray(p);
      }
      locks.push({id:'crop_'+row+'_'+i,regionId:elevations[row]!>=.68?'crown':side<50?'frontFringe':side<115?(az>0?'leftSide':'rightSide'):'upperRear',
        tier:row===0||infill?'secondary':'primary',root:{azDeg:az< -180?az+360:az,elDeg:el,clearance:.001},
        controlPoints:points,segments:6,anchor:.82,shadeWeight:.32,
        crossSection:{sides:10,knots:sculptedProfileKnots(w,w*.52,{rootScale:.78,peakAt:.29,crescent:w*.035}).map(k=>({...k,w:k.w*(1-.34*k.t),d:k.d*(1-.32*k.t)}))}});
    }
  }
  return locks;
}

// Fill belongs to the backing during silhouette search. Keep the 90 fitted
// handles editable and regenerate the intervening locks on the actual head.
export function cropFill(design:UniversalHairDesign,field:HairField){
  const fit=design.cropFit;
  if(!fit||!design.renderCrownMass)return [];
  const source=design.construction?.observations.find(o=>o.view==='front')?.recognized;
  const count=fit.sourceCount??(source ? growHair(source,field).locks.length : 90);
  if(count<=90)return [];
  return courses(design,field,design.hairline,fit.lift,fit.width,count,true)
    .map(lock=>hairLockDefinitionSchema.parse(lock));
}

export function croppedDesign(base:UniversalHairDesign,field:HairField,line:HairlineDefinition,lift=.025,width=1,sourceCount?:number){
  const locks=courses(base,field,line,lift,width,90,false);
  const design=universalHairDesignSchema.parse({...base,transfer:undefined,comparison:undefined,reconstruction:undefined,
    cropFit:{lift,width,sourceCount:sourceCount??locks.length},hairline:line,referenceLine:line,renderScalpCap:false,renderCrownMass:true,renderCrownTufts:false,
    crownMassThickness:.018,regions:[],bundles:[],masses:[],locks,
    material:{...base.material,shade:.42,tipBlend:.09,highlightIntensity:.035}});
  if(design.construction){
    const ops=design.construction.operations.filter(o=>o.op!=='placeRegion'&&o.op!=='constructBundle');
    for(const op of ops)if(op.op==='defineHairline')op.params={kind:line.kind,elevationOffsetDeg:line.elevationOffsetDeg};
    for(const regionId of new Set(locks.map(l=>l.regionId)))ops.splice(-2,0,{op:'placeRegion',regionId,params:{generator:'cropped',locks:locks.filter(l=>l.regionId===regionId).length}});
    design.construction.operations=ops;
  }
  return design;
}

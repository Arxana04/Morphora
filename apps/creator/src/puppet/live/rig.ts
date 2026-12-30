import { checkPuppet, readPuppet, writePuppet, type LayerInput } from '@character-studio/puppet';
import type { Point } from '../../photo/regions';
import { rigPicture } from '../picture/rigPicture';
import { clamp, smooth, type Art } from '../picture/pixels';
import type { PictureSplit } from '../picture/split';
import { clothing, portrait } from './layers';
import { features, isolate, locate, type Features, type Layout, type RGB } from './locate';

const hex=(color:RGB, factors:RGB) => '#'+color.map((v,i)=>Math.round(clamp(v*factors[i]!,0,255)).toString(16).padStart(2,'0')).join('');
type Joint = [number, number, number];

/** Each sleeve has its own upper-arm and forearm mesh with a shared hinge.
 * Bake the inverse of the T-pose into rest so that a zero pose hangs naturally. */
export function rigLive(art: Art, layout: Layout, face: Features, name: string) {
  const { height, bottom, line, arms } = layout;
  const { head, eyes, mouth, lips } = portrait(art, layout, face);
  const { body,hair,sleeves } = clothing(art,layout,face);
  const { x, y, unit, halfGap, chin } = face;
  const layered: PictureSplit = {
    width:art.width,height:art.height,cutout:art,arms:[null,null],
    frame:{x,y,unit,eyes:eyes.map(e=>e.eye.iris),method:'skin area',turn:0,roll:0,width:halfGap*3.9,confidence:.6},
    eyes:[eyes[0].eye,eyes[1].eye],mouth,half:halfGap*1.9,hairHalf:halfGap*3.2,chin,bottom,
    neck:{x,y:line-.019*height,half:height*.023}, notes:[],
    layers:[hair,body,...sleeves.flatMap(a=>[a.upper,a.lower]),head,...eyes.flatMap(e=>[e.white,e.iris,e.lashes]),...lips],
  };
  const {input,atlas} = rigPicture(layered,name);
  const scale=.1/unit;
  const toRig = (p:Point): Joint => [(p.x-x)*scale,(bottom-p.y)*scale,0];
  const centerY=(bottom-y)*scale;
  input.resolution={width:art.width,height:art.height};
  input.canvas={left:-x*scale,right:(art.width-x)*scale,top:bottom*scale,bottom:(bottom-art.height)*scale};
  const attach=(side:0|1):[Joint,Joint]=>{
    const arm=arms[side],s=toRig(arm.shoulder),angle=-arm.dir*65*Math.PI/180;
    const sin=Math.sin(angle),cos=Math.cos(angle);
    const rotate=([u,v,z]: Joint):Joint => [s[0]+(u-s[0])*cos-(v-s[1])*sin,s[1]+(u-s[0])*sin+(v-s[1])*cos,z];
    for (const j of [0,1]) {
      const layer=input.layers[2+side*2+j]!, { points,weights }=layer, limb=new Uint8Array(points.length/3*4);
      layer.id=(side?'Right':'Left')+(j?' forearm':' upper arm');
      layer.shapes=[]; layer.limb=limb;
      for (let i=0; i<points.length; i+=3) {
        points.set(rotate([points[i]!,points[i+1]!,.048]),i);
        weights.set([255,0,0],i);
        limb.set([255,j*255],4*i/3+2*side);
      }
      if (j) {
        const skin=arm.skin.map((v,i)=>v*.52+face.cheek[i]!*.48) as RGB;
        layer.hand={side,wrist:rotate(toRig(arm.wrist)),length:clamp(arm.length*scale*1.04,.04,.45),
          skin:hex(skin,[1.04,1.04,1.06]),shadow:hex(skin,[.92,.69,.68]),ink:hex(skin,[.29,.15,.2])};
      }
    }
    return [s,rotate(toRig(arm.elbow))];
  };
  input.arms=[attach(0),attach(1)];
  const depth=(a:number,b:number) => {
    const u=a/(halfGap*scale*2.2),v=(b-centerY+.012)/.125;
    return .084*Math.exp(-.63*u*u-.43*v*v)+.012*Math.exp(-((a/.017)**2)-(((b-centerY+.049)/.019)**2));
  };
  for (const layer of input.layers) {
    const {points,weights}=layer;
    if (layer.role==='hair') {
      for (let i=0;i<points.length;i+=3) {
        const v=centerY-points[i+1]!;
        // Let the roots follow the head and the long tips follow the torso.
        const head=Math.round(255*(1-smooth(.003,.33,v))*.48);
        weights.set([255-head,0,head],i);
        layer.sway![i/3]=Math.round(135*smooth(.1,.46,v));
      }
    } else if (layer.role==='body' && !layer.limb) {
      for (let i=0;i<points.length;i+=3) {
        const v = points[i+1]!;
        const trunk=smooth(input.joints[0][1]-.12,input.joints[1][1]-.19,v);
        const neck=smooth(input.joints[1][1],centerY-.035,v)*smooth(.072,.025,Math.abs(points[i]!));
        weights.set([Math.round(255*trunk*(1-neck)),Math.round(255*neck),0],i);
      }
    } else if (!layer.limb) {
      // Keep all facial paint on the same smoothly curved surface during turns.
      for (let i=0;i<points.length;i+=3) points[i+2]=layer.role==='mouth' ? depth(0,centerY-.064) : depth(points[i]!,points[i+1]!);
      if (layer.role==='lashes' && layer.id.endsWith('closed lid')) {
        layer.fade={channel:layer.id.startsWith('Left')?'eye.left':'eye.right',reverse:false,range:[.5,.94]};
      }
    }
  }
  for (const joint of input.eyes) joint[2]=depth(joint[0],joint[1])-.061;
  // Discard empty optional paint (e.g. a razor-thin lower lip). Required parts
  // are checked before the project replaces anything in the editor.
  input.layers=input.layers.filter((layer:LayerInput)=>layer.points.length>0);
  if (input.layers.filter(l=>l.hand).length!==2 || input.layers.filter(l=>l.eye!==undefined).length!==2)
    throw Error('Could not attach both hands and eyes. Use a full front drawing with open eyes.');
  return {input,atlas};
}

export async function buildLive(image: Blob, name:string, step:(label:string)=>void) {
  step('Reading the silhouette');
  const bitmap = await createImageBitmap(image);
  const ratio=Math.min(1,2048/Math.max(bitmap.width,bitmap.height));
  const width=Math.round(bitmap.width*ratio), height=Math.round(bitmap.height*ratio);
  const surface = new OffscreenCanvas(width,height);
  const draw = surface.getContext('2d')!;
  try { draw.drawImage(bitmap,0,0,width,height); } finally { bitmap.close(); }
  const art = draw.getImageData(0,0,width,height);
  isolate(art);
  const layout=locate(art), face=features(art,layout);
  draw.putImageData(art,0,0);
  const source=await surface.convertToBlob({type:'image/png'});
  step('Separating the face, hair and sleeves');
  const {input,atlas} = rigLive(art,layout,face,name);
  step('Binding joints and fingers');
  const texture = new OffscreenCanvas(atlas.size,atlas.size);
  texture.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(atlas.art.data),atlas.size,atlas.size),0,0);
  const bytes=new Uint8Array(await (await texture.convertToBlob({type:'image/png'})).arrayBuffer());
  step('Checking movement');
  const file=writePuppet({...input,pictures:[{type:'image/png',bytes,size:atlas.size}]});
  const findings=checkPuppet(readPuppet(file));
  if (findings.length) throw Error('Rig check failed. '+findings[0]!.problem+' during '+findings[0]!.pose+'. Try a new front view.');
  return { file, source, notes:['Automatic fit from one drawing. Inspect the eyes, cuffs and hidden hair. Use both arm sliders at 65° to return to the T-pose.'] };
}

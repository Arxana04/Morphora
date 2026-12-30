import type { FaceDesign } from '@character-studio/shared-types';

export const ashEyes = {
  id: 'male_ash_half_lidded_v1',
  name: 'Ash Grey Half-Lidded Eyes',
  version: '1.0.0',
  body: 'body_male_alex_v2',
} as const;
const ink = '#09090b';
function pair(ctx: CanvasRenderingContext2D, paint: (mirror: boolean) => void) {
  for (const mirror of [false, true]) {
    ctx.save();
    if (mirror) {
      ctx.translate(1024, 0);
      ctx.scale(-1, 1);
    }
    paint(mirror);
    ctx.restore();
  }
}
// Compensate for FaceDesign stretching the aperture around the iris.
export function ashIrisRadii(d: Partial<FaceDesign>) {
  const eye = d.eyeSize ?? 0,
    open = d.eyeOpen ?? 0;
  const sx = (1 + eye * (eye > 0 ? 0.13 : 0.16)) * (1 - open * (open > 0 ? 0.12 : 0.05));
  const sy = (1 + eye * (eye > 0 ? 0.32 : 0.28)) * (1 + open * (open > 0 ? 0.5 : 0.36));
  const radius = 51 * (1 + 0.24 * (d.irisSize ?? 0));
  return [radius, (radius * 0.94 * sx) / sy] as const;
}
// Horizontal travel is in screen space. Spacing moves the pair in opposite directions.
export function ashIrisPlacement(d: Partial<FaceDesign>) {
  return [348 - 14 * (d.irisSpacing ?? 0), 345 - 10 * (d.irisShiftY ?? 0), 22 * (d.irisShiftX ?? 0)] as const;
}
export function drawAshEyes(ctx: CanvasRenderingContext2D, d: Partial<FaceDesign> = {}) {
  const fill = (path: string, color = ink) => {
    ctx.fillStyle = color;
    ctx.fill(new Path2D(path));
  };
  const ellipse = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  pair(ctx, (mirror) => {
    // The inner and outer corners stay fixed as the lash gains weight.
    const weight = 6 * (d.lashWeight ?? 0);
    // Alex V2 portrait colours. Keep the crease parallel to the dropped lid.
    fill('M230 314 Q322 295 397 308 L427 318 Q342 301 231 318Z', '#a96758');
    fill('M236 390 L269 401 Q319 404 359 401 L309 406 L269 405Z', 'rgba(196,119,104,.55)');
    const lid = 'M181 349 Q293 335 391 338 Q435 339 451 348';
    const aperture = new Path2D(lid + ' Q443 395 413 397 L260 397 Z');
    ctx.save();
    ctx.clip(aperture);
    ctx.fillStyle = '#fffaf5';
    ctx.fillRect(155, 300, 310, 110);
    fill('M181 364 Q293 350 391 352 Q435 353 451 357 L457 300 H167Z', '#c5bfc2');
    const [rx, ry] = ashIrisRadii(d);
    const [cx, cy, shift] = ashIrisPlacement(d);
    ctx.translate(cx + (mirror ? -shift : shift), cy);
    ctx.scale(rx / 53, ry / 53);
    ellipse(0, 0, 53, 53, '#18191a');
    ctx.beginPath();
    ctx.ellipse(0, 0, 50, 50, 0, 0, 2 * Math.PI);
    ctx.clip();
    ellipse(0, 0, 51, 51, '#555856');
    fill('M-53 0 Q0 14 53 0 V-55 H-53Z', '#343535');
    ellipse(2, 46, 30, 15, '#858885');
    if (d.irisColor) {
      ctx.globalCompositeOperation = 'color';
      ctx.fillStyle = d.irisColor;
      ctx.fillRect(-54, -54, 108, 108);
      ctx.globalCompositeOperation = 'source-over';
    }
    ellipse(0, 0, 15.5, 15.5, '#080909');
    ellipse(16, -3, 4.5, 2, '#f1f1f1');
    ctx.restore();
    fill('M158 337 Q181 328 259 327 L193 347 L257 396 Q191 365 158 346 Q152 341 158 337Z', '#7c232c');
    fill(
      `M165 340 Q260 ${321 - weight} 393 ${324 - weight} Q437 ${325 - weight} 459 349 Q435 339 391 338 Q293 335 181 349 L260 397 Q197 366 165 345Z`,
    );
    fill('M395 333 Q435 333 456 356 Q434 341 395 337', '#282326');
    fill('M206 365 L261 394 Q349 398 431 393 Q389 400 260 398Z');
  });
}

// Ease the cheek fold into the lower contour without a pointed displacement
// at the iris centre. Sample from below, processing rows from top to bottom.
export function alignAshLowerLid(pixels: Uint8ClampedArray) {
  for (let x = 294; x < 362; x++) {
    const t = (x + 0.5 - 328) / 34;
    const lift = 3.6 * (1 - t * t) ** 2;
    for (let y = 369; y < 422; y++) {
      const offset = lift * Math.min(1, (y + 0.5 - 369) / 22, (422 - y - 0.5) / 12);
      const whole = Math.floor(offset);
      const target = (1024 * y + x) * 4;
      const source = target + whole * 4096;
      for (let c = 0; c < 3; c++) {
        const value = pixels[source + c]!;
        pixels[target + c] = value + (pixels[source + c + 4096]! - value) * (offset - whole);
      }
    }
  }
}

// Atlas coordinates after undoing the FaceDesign transform. The neutral frame
// is the original texture. Only the aperture changes as the lids converge.
export const ashLids = `
if(ashProfile>0.5) {
  float aa=clamp(.52*fwidth(y),.8,3.);
  if(x>149. && x<464. && y>309. && y<422.){
    // Use the same Bezier parameters as the painted lid and its shadow.
    float t=(224.-sqrt(50176.-56.*clamp(x-181.,0.,210.)))/28.;
    float v=(88.-sqrt(7744.-112.*clamp(x-391.,0.,60.)))/56.;
    float top=349.-28.*t+17.*t*t+2.*v+8.*v*v;
    float corner=clamp((x-160.)/100.,0.,1.);
    // Invert the inner quadratic from the painted aperture.
    float end=(60.-sqrt(3600.-88.*clamp(x-413.,0.,38.)))/44.;
    float bottom=397.-54.*(1.-corner)-4.*end-45.*end*end;
    // Match alignAshLowerLid so the animated rim follows the corrected ink.
    float fold=clamp((x-328.)/34.,-1.,1.);
    if(vMapUv.x<.5) bottom-=3.6*(1.-fold*fold)*(1.-fold*fold);
    top=min(top,bottom);
    float interior=min(min(y-top,bottom-y),min(x-181.,451.-x));
    // Only the iris tracks gaze. Reconstruct the stationary sclera and cast
    // shadow where movement exposes pixels hidden by the neutral iris.
    if(interior>0. && dot(eyeLook,eyeLook)>0.){
      float side=vMapUv.x>.5?-1.:1.;
      vec2 offset=vec2(-side*eyeLook.x*14.,-eyeLook.y*8.);
      vec2 pupil=vec2(x-side*ashPlacement.z,y)-ashPlacement.xy;
      float radius=length((pupil+offset)/ashRadii);
      float region=min(radius,length(pupil/ashRadii));
      float shadowEdge=364.-28.*t+16.*t*t+2.*v+3.*v*v;
      float shade=smoothstep(shadowEdge-aa,shadowEdge+aa,y);
      vec3 sclera=mix(vec3(.558,.521,.539),vec3(1.,.956,.913),shade);
      vec2 sampleAt=vec2(x,y)+offset;
      sampleAt.y=clamp(sampleAt.y,top+3.,392.);
      mat2 inv=mat2(faceEye.x,faceEye.z,faceEye.y,faceEye.w);
      vec2 delta=sampleAt-vec2(x,y);
      if(faceShift>0.)delta=inverse(inv)*delta;
      vec2 lookUV=vMapUv+vec2(side*delta.x,delta.y)/1024.;
      vec3 iris=texture2D(map,lookUV).rgb;
      iris=mix(iris,vec3(.009,.010,.010),smoothstep(.93,.97,radius));
      vec3 paint=mix(iris,sclera,smoothstep(.98,1.02,radius));
      float zone=(1.-smoothstep(1.02,1.09,region))*smoothstep(1.,4.,interior);
      diffuseColor.rgb=mix(diffuseColor.rgb,diffuse*paint,zone);
    }
    vec2 action=vMapUv.x>.5?frEye.xz:frEye.yw;
    float activity=max(max(closure,frRelax),max(action.x,action.y));
    if(activity>0.){
      float height=bottom-top;
      float neutralTop=top;
      top+=height*(.06225*frRelax-.13*action.x);
      bottom-=height*(.01275*frRelax+.09*action.y);
      // Repaint the part of the iris clipped away by the authored upper lash.
      if(top<neutralTop && y<neutralTop+aa && y>top-aa){
        float side=vMapUv.x>.5?-1.:1.;
        vec2 center=ashPlacement.xy+vec2(side*(ashPlacement.z+14.*eyeLook.x),8.*eyeLook.y);
        vec2 pos=53.*(vec2(x,y)-center)/ashRadii;
        float r=length(pos);
        float blur=aa*53./ashRadii.y;
        vec3 paint=mix(vec3(.0024,.0027,.0027),ashUpper,smoothstep(15.5-blur,15.5+blur,r));
        float glint=length((pos-vec2(16.,-3.))/vec2(4.5,2.));
        paint=mix(vec3(.88),paint,smoothstep(1.-blur*.5,1.+blur*.5,glint));
        paint=mix(paint,vec3(.009,.010,.010),smoothstep(50.-blur,50.+blur,r));
        paint=mix(paint,vec3(.558,.521,.539),smoothstep(53.-blur,53.+blur,r));
        diffuseColor.rgb=mix(diffuse*paint,diffuseColor.rgb,smoothstep(neutralTop,neutralTop+aa,y));
      }
      float seam=mix(top,bottom,.86);
      float upper=mix(top,seam,closure);
      float lower=mix(bottom,seam,closure);
      float gap=smoothstep(-aa,aa,min(y-upper,lower-y))*smoothstep(0.,2.*aa,lower-upper);
      float tip=smoothstep(153.,169.,x)*(1.-smoothstep(428.,460.,x));
      float weight=mix(6.8*lashSize,2.7,closure)*tip;
      float line=abs(y-upper+weight*.9);
      float outer=1.-smoothstep(165.,248.,x);
      float red=1.-smoothstep(weight+outer*5.-aa,weight+outer*5.+aa,line);
      float black=(1.-smoothstep(weight-aa,weight+aa,line))*(1.-smoothstep(445.,451.,x));
      float rim=(1.-smoothstep(1.-aa,1.+aa,abs(y-lower)))*(1.-closure);
      float edge=smoothstep(153.,161.,x)*(1.-smoothstep(449.,460.,x));
      vec3 skin=diffuse*vec3(1.,.638,.468);
      vec3 lid=mix(skin,diffuseColor.rgb,gap);
      lid=mix(lid,diffuse*vec3(.20,.017,.024),red*outer*edge);
      lid=mix(lid,diffuse*vec3(.003,.003,.004),max(black,rim)*edge);
      float mask=smoothstep(top-23.,top-17.,y)*(1.-smoothstep(bottom+10.,bottom+16.,y));
      mask*=smoothstep(149.,155.,x)*(1.-smoothstep(459.,464.,x));
      diffuseColor.rgb=mix(diffuseColor.rgb,lid,mask*browClear*smoothstep(0.,.08,activity));
    }
  }
} else
`;

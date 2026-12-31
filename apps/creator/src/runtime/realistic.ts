import * as T from 'three';
import {
  dataTexture,
  detailTexture,
  DIFFUSION_CURVATURE,
  DIFFUSION_SIZE,
  diffusionTexture,
  EYE_SPAN,
  FABRICS,
  PORE_TILE,
  portraitLayout,
  portraitMaps,
  surfaceKind,
  type DetailName,
  type PortraitProfile,
} from '@character-studio/material-system';
import type { FaceMode } from './anime';

// Physically based counterpart of illustrate(). It extends the materials that are
// already on the character instead of replacing them, so blinking, gaze, skin tone
// and saves keep working, and dispose() puts everything back.
//
// Skin diffusion and transmission, eye optics, the yarn lobe and the fibre lobes are
// adapted from Humanoit, Copyright (c) 2026 Avetis Zakharyan and Humanoit contributors,
// MIT License. See THIRD_PARTY_NOTICES.md.

const FOLD_TILE = 0.44;

const vertexPars = `
varying vec3 rlPoint; varying vec3 rlBindNormal; varying mat3 rlBasis; varying float rlBend;
#ifdef RL_HAIR
  attribute vec4 rlStrand; varying vec3 rlAlong; varying float rlTail;
#endif
#ifdef RL_SKIN
  attribute vec2 rlTissue; varying vec2 rlOptics;
#endif
#ifdef RL_UV
  varying vec2 rlUv;
#endif
#ifdef RL_ZONE_ATTRIBUTE
  attribute float _facezone;
#endif
#ifdef RL_PORTRAIT
  varying float rlFace;
#endif
`;
const vertexMain = `
#include <defaultnormal_vertex>
  rlPoint=position; rlBindNormal=normal; rlBasis=normalMatrix; rlBend=0.;
  #ifdef USE_SKINNING
    rlBasis=normalMatrix*mat3(skinMatrix);
    // Cloth gathers where several bones share a vertex.
    rlBend=1.-max(max(skinWeight.x,skinWeight.y),max(skinWeight.z,skinWeight.w));
  #endif
  #ifdef RL_HAIR
    rlAlong=rlBasis*rlStrand.xyz; rlTail=rlStrand.w;
  #endif
  #ifdef RL_SKIN
    rlOptics=rlTissue;
  #endif
  #ifdef RL_UV
    rlUv=uv;
  #endif
  #ifdef RL_PORTRAIT
    #ifdef RL_ZONE_ATTRIBUTE
      rlFace=clamp(_facezone,0.,1.);
    #else
      // The body samples one flat swatch. Everything else on the front of the head is portrait.
      rlFace=step(.001,distance(uv,vec2(.032,.05)))*smoothstep(1.279,1.300,position.y)*smoothstep(-.02,.045,position.z);
    #endif
  #endif
`;

const fragmentPars = `
varying vec3 rlPoint; varying vec3 rlBindNormal; varying mat3 rlBasis; varying float rlBend;
uniform float rlClay;
vec3 rlAxes(){ vec3 w=pow(abs(normalize(rlBindNormal)),vec3(4.)); return w/(w.x+w.y+w.z); }
// Projects a tile along the three bind axes. The body and most garments have no usable UVs.
void rlTile(sampler2D tile, vec3 p, vec3 w, out vec3 lean, out vec2 extra){
  // Explicit gradients allow skipping the axes that do not contribute.
  vec3 dx=dFdx(p), dy=dFdy(p);
  vec4 a=vec4(.5), b=a, c=a;
  if(w.x>.02) a=textureGrad(tile,p.zy,dx.zy,dy.zy);
  if(w.y>.02) b=textureGrad(tile,p.xz,dx.xz,dy.xz);
  if(w.z>.02) c=textureGrad(tile,p.xy,dx.xy,dy.xy);
  lean=2.*(vec3(0.,a.y-.5,a.x-.5)*w.x+vec3(b.x-.5,0.,b.y-.5)*w.y+vec3(c.x-.5,c.y-.5,0.)*w.z);
  extra=a.ba*w.x+b.ba*w.y+c.ba*w.z;
}
float rlOpen=1.;   // light reaching the surface from the shadowed studio lights
float rlOpenSum=0.;
float rlCavity=1.;
#ifdef RL_HAIR
  varying vec3 rlAlong; varying float rlTail;
  uniform sampler2D rlStrands; uniform float rlStrandScale;
  vec3 rlT; float rlJitter; float rlRoot; float rlScreen=0.; // share of the light that reached neighbouring strands first
#endif
#ifdef RL_UV
  varying vec2 rlUv;
#endif
#ifdef RL_SKIN
  varying vec2 rlOptics; // curvature in 1/mm, thickness in mm
  uniform sampler2D rlPores; uniform sampler2D rlDiffusion;
  vec3 rlSoft; float rlOil; float rlFilm; float rlCurve;
#endif
#ifdef RL_PORTRAIT
  varying float rlFace;
  uniform sampler2D rlRelief; uniform sampler2D rlPigment; uniform sampler2D rlFibre;
  uniform sampler2D rlGlobe; uniform sampler2D rlLips;
  vec4 rlPaint=vec4(0.); vec4 rlForm=vec4(.5,.5,1.,0.);
  float rlEye=0.; float rlInk=0.; vec3 rlEyeN=vec3(0.,0.,1.);
  float rlCornea=0.; vec3 rlCap=vec3(0.,0.,1.); vec2 rlIris=vec2(0.); float rlTear=0.; float rlLid=1.; vec4 rlLipForm=vec4(0.);
#endif
#ifdef RL_CLOTH
  uniform sampler2D rlWeave; uniform sampler2D rlFolds;
  uniform vec4 rlFabric; // 1/tile, sheen, roughness, drape
#endif
`;

/** Replaces the plain map lookup on the shared portrait. Runs before the blink overlay. */
const portraitMap = (profile: PortraitProfile) => {
  const { mouthY, corner, halfMouth, lipUp, lipLow, lidCorner, lidTop } = portraitLayout[profile];
  return `
  {
    vec2 px=vMapUv*1024.;
    // The painted lash line is one solid stroke. Grow tapered lashes out of its upper edge.
    float side=px.x>512.?1024.-px.x:px.x, over=clamp((side-216.)/230.,0.,1.);
    float lidLine=mix(${lidCorner.toFixed(1)},378.,over)-4.*over*(1.-over)*${lidTop.toFixed(1)};
    float rise=lidLine-px.y;
    vec4 texel=texture2D(map,vMapUv);
    if(rlFace>.5&&rise>-14.&&rise<44.&&side>190.&&side<452.){
      float spikes=0.;
      for(int i=0;i<2;i++){
        // Lashes fan out toward the temple.
        float s=(side+rise*(.75-over)*.9)/(9.+3.7*float(i))+float(i)*.4, id=floor(s);
        float seed=fract(sin(id*12.9898+float(i)*4.1)*43758.5453), at=abs(fract(s)-.5-.24*(seed-.5))*2.;
        spikes=max(spikes,(7.+13.*seed)*sqrt(max(0.,1.-at*1.25)));
      }
      vec4 lash=texture2D(map,vMapUv+vec2(0.,spikes*(1.-.55*over)/1024.));
      texel=mix(texel,lash,step(dot(lash.rgb,vec3(1.)),dot(texel.rgb,vec3(1.))));
    }
    vec4 relief=rlForm=texture2D(rlRelief,vMapUv);
    rlPaint=texture2D(rlPigment,vMapUv);
    vec3 bare=vec3(1.,.638,.468);
    // Line art for the nose, cheeks and chin gives way to modelled light.
    // A painted blush disc is replaced by the softer flush in the pigment map.
    texel.rgb=mix(texel.rgb,bare,relief.a*rlFace);
    float dark=1.-smoothstep(.03,.22,dot(texel.rgb,vec3(.3,.59,.11)));
    // Brows: break the solid shape into hairs that thin out toward its edge.
    float brow=rlPaint.a*rlFace;
    vec2 gx=dFdx(px), gy=dFdy(px);
    if(brow>.002){
      vec2 slant=vec2(side*.0062+px.y*.0105,px.y*.004), cross2=vec2(side*.0047+px.y*.0046+.37,px.y*.005);
      vec2 fx=vec2(gx.x*.0062+gx.y*.0105,gx.y*.004), fy=vec2(gy.x*.0062+gy.y*.0105,gy.y*.004);
      float hair=.55*textureGrad(rlFibre,slant,fx,fy).r+.45*textureGrad(rlFibre,cross2,fx*.7,fy*.7).r;
      hair=clamp(.5+(hair-.5)*1.5,0.,1.);
      float soft=1.-smoothstep(.04,.42,dot(textureLod(map,vMapUv,2.2).rgb,vec3(.3,.59,.11)));
      // Real brows start sparse near the nose instead of at a cut edge.
      soft*=mix(1.,smoothstep(52.,100.,abs(px.x-512.)+(hair-.5)*70.),brow);
      vec3 browInk=mix(texel.rgb*1.4+vec3(.014,.008,.006),bare*.34,smoothstep(.4,.85,hair)*.3);
      texel.rgb=mix(texel.rgb,mix(bare,browInk,smoothstep(.22,.86,soft*1.12-.85*(hair-.35))),brow);
    }
    // The mouth line becomes a warm shadow between the lips.
    float mouth=rlFace*smoothstep(650.,660.,px.y)*(1.-smoothstep(712.,722.,px.y));
    texel.rgb=mix(texel.rgb,mix(texel.rgb,vec3(.13,.028,.03),.85),mouth*dark);
    rlInk=rlFace*dark*(1.-brow)*(1.-mouth);
    float lip=rlPaint.r*rlFace*(1.-dark*mouth);
    texel.rgb*=mix(vec3(1.),vec3(.78,.40,.42),lip);
    if(lip>.01){
      float across=(px.x-512.)/${(halfMouth + 4).toFixed(1)}, t2=min(1.,across*across);
      float seam=${mouthY.toFixed(1)}+${corner.toFixed(1)}*t2, off=px.y-seam;
      vec2 at=vec2(.5+.5*across,.5+.5*clamp(off/(off<0.?${lipUp.toFixed(1)}*pow(1.-t2,.75)+1.:${lipLow.toFixed(1)}*pow(1.-t2,.9)+1.),-1.,1.));
      vec4 crease=texture2D(rlLips,at);
      rlLipForm=vec4((crease.x-.5)*1.5,(.5-crease.y)*.6,crease.z,1.)*lip;
    }
    diffuseColor*=texel;
  }
`;
};

/** Wet eye: sclera curvature, iris fibres and a separate corneal normal. */
function eyes(profile: PortraitProfile, composed: boolean) {
  const { iris } = portraitLayout[profile];
  const wide = profile === 'anya';
  return `
  {
    vec2 px=vMapUv*1024.;
    float x=min(px.x,1024.-px.x), y=px.y;
    float closure=0.; vec2 look=vec2(0.);
    #ifdef RL_BLINK
      closure=vMapUv.x>.5?blinkLR.x:blinkLR.y; look=eyeLook*vec2(15.4,9.2);
    #endif
    float u=clamp(${composed ? '(x-199.)/251.' : '(x-216.)/230.'},0.,1.), arch=4.*u*(1.-u);
    float corner=mix(${wide ? '315.' : composed ? '317.' : '327.'},378.,u);
    float top=corner-arch*${wide ? '69.' : composed ? '19.' : '42.'}, bottom=corner+arch*${wide ? '98.' : composed ? '78.' : '76.'};
    float seam=mix(top,bottom,.87);
    top=mix(top,seam,closure); bottom=mix(bottom+${wide ? '2.' : '5.'},seam,closure);
    float aa=clamp(fwidth(y),1.5,8.);
    // The painted iris reaches a little below the lid curve.
    vec2 ball=(vec2(x,y)-vec2(${iris[0].toFixed(1)},${iris[1].toFixed(1)}))/vec2(${iris[2].toFixed(1)},${iris[3].toFixed(1)});
    bottom+=${wide ? '4.' : '9.'}*(1.-smoothstep(.45,1.7,abs(ball.x)))*(1.-closure);
    float open=smoothstep(-aa,aa,min(y-top,bottom-y))*smoothstep(0.,2.*aa,bottom-top)*smoothstep(${wide ? '196.,206.' : '196.,208.'},x)*(1.-smoothstep(440.,450.,x));
    rlEye=open*rlFace;
    // The atlas paints white and the iris ring a little past the lids. Outside the modelled opening it becomes skin.
    float box=smoothstep(176.,184.,x)*(1.-smoothstep(462.,470.,x))*smoothstep(280.,290.,y)*(1.-smoothstep(466.,476.,y));
    vec3 paint=diffuseColor.rgb/max(diffuse,vec3(.02));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.,.638,.468)*diffuse,max(smoothstep(.5,.62,paint.b)*box,(1.-smoothstep(1.14,1.26,length(ball)))*smoothstep(-2.,2.,y-bottom)*(1.-smoothstep(0.,.1,closure)))*rlFace*(1.-rlEye));
    // After the blink overlay, so moving lids carry the same flush as the cheek.
    diffuseColor.rgb*=mix(vec3(1.),vec3(1.02,.76,.74),rlPaint.g*rlFace*(1.-rlInk)*(1.-rlEye));
    if(rlEye>.002){
      // Head space, in iris radii, with y up.
      vec2 socket=vec2(vMapUv.x>.5?${(1024 - iris[0]).toFixed(1)}:${iris[0].toFixed(1)},${iris[1].toFixed(1)});
      vec2 radii=vec2(${iris[2].toFixed(1)},${iris[3].toFixed(1)});
      vec2 q=(px-socket-look)/radii*vec2(1.,-1.);
      float rr=length(q);
      rlCornea=1.-smoothstep(.86,1.14,rr);
      // One effective refracting interface: the iris is a plane inside a domed chamber.
      vec3 eyeward=normalize(normalize(vViewPosition)*rlBasis);
      vec2 dome=q/1.39;
      rlCap=normalize(vec3(dome,sqrt(max(.01,1.-dot(dome,dome)))));
      vec3 ray=refract(-eyeward,rlCap,1./1.336), axial=refract(vec3(0.,0.,-1.),rlCap,1./1.336);
      float chamber=.43*max(0.,1.-rr*rr);
      vec2 travel=(ray.xy/max(.32,-ray.z)-axial.xy/max(.32,-axial.z))*chamber;
      rlIris=q+travel;
      float inner=length(rlIris);
      vec4 tissue=texture2D(rlGlobe,rlIris*${(0.5 / EYE_SPAN).toFixed(5)}+.5);
      vec4 deep=texture2D(rlGlobe,(rlIris-travel*.105)*${(0.5 / EYE_SPAN).toFixed(5)}+.5);
      float fibre=mix(tissue.r,deep.r,.33*deep.a);
      // The authored eye chooses the pigment: average its iris below the painted lid shadow, favouring vivid samples.
      vec4 pick=vec4(0.);
      for(int i=0;i<6;i++){
        float a=-.1+float(i)*.67;
        vec3 one=textureLod(map,(socket+radii*.66*vec2(cos(a),sin(a)))/1024.,2.).rgb;
        float strong=max(one.r,max(one.g,one.b));
        pick+=vec4(one,1.)*(strong*(strong-min(one.r,min(one.g,one.b)))+.002);
      }
      vec3 dye=pick.rgb/pick.a;
      float level=max(.02,dot(dye,vec3(.2126,.7152,.0722)));
      dye=max(vec3(.004),mix(vec3(level),dye,1.12))*clamp(.16/level,.55,1.9);
      vec3 iris=mix(dye*2.1+vec3(.035,.022,.010),dye*1.15,smoothstep(.22,.62,tissue.b));
      iris*=(.28+1.5*fibre)*mix(.45,1.,tissue.g);
      iris*=mix(1.,.16,smoothstep(.70,.98,inner));
      iris=mix(vec3(.0035,.003,.003),iris,smoothstep(${wide ? '.43,.49' : '.36,.42'},inner));
      // Whites keep their own colour whatever the skin tone.
      float vein=rr>1.04?texture2D(rlGlobe,q*${(0.5 / EYE_SPAN).toFixed(5)}+.5).r:0.;
      float rim=smoothstep(.45,1.,abs(u*2.-1.));
      vec3 white=mix(vec3(.56,.535,.52),vec3(.52,.36,.33),rim*.62);
      white*=1.-vein*vec3(.06,.30,.28)*(.35+.65*rim);
      vec3 c=mix(white,iris,1.-smoothstep(.93,1.05,rr));
      // Lids and lashes shade the ball where they touch it. Lengths are in millimetres.
      float above=(y-top)*.171-${wide ? '1.2' : '2.4'}, below=(bottom-y)*.171;
      rlLid=(.20+.80*smoothstep(-.6,5.4,above))*(.45+.55*smoothstep(-.13,1.87,below));
      c*=rlLid*mix(vec3(1.10,.80,.76),vec3(1.),smoothstep(0.,.10,u)*(1.-smoothstep(.90,1.,u)));
      float soft=max(.05,.55*fwidth(below));
      float line=(below-.34)/(.10+soft);
      rlTear=exp(-line*line)*.13/(.10+soft)*smoothstep(.06,.2,u)*(1.-smoothstep(.8,.94,u));
      diffuseColor.rgb=mix(diffuseColor.rgb,c,rlEye);
      rlInk*=1.-rlEye;
    }
  }
`;
}

const common = `
  if(rlClay>.5) diffuseColor.rgb=vec3(.42);
`;

const skinSurface = (portrait: boolean) => `
  {
    vec3 w=rlAxes(), lean=vec3(0.); vec2 pore=vec2(1.,.5), tone;
    // Pores smaller than a pixel become roughness instead of noise, and cost no lookups.
    float footprint=max(length(dFdx(rlPoint)),length(dFdy(rlPoint)));
    float near=1.-smoothstep(.00038,.0012,footprint);
    if(near>0.) rlTile(rlPores,rlPoint*${(1 / PORE_TILE).toFixed(3)},w,lean,pore);
    tone=texture2D(rlPores,(rlPoint.xy+rlPoint.z*vec2(.7,.45))*${(1 / (PORE_TILE * 5.3)).toFixed(3)}).ba;
    float live=1.-rlClay;
    vec3 slope=lean*(.62*near);
    rlSoft=normalize(normal);
    rlOil=mix(.85,1.15,tone.y);
    rlCavity=mix(1.,pore.x,.5*live*near);
    rlCurve=rlOptics.x;
    vec3 form=vec3(0.);
    ${
      portrait
        ? `
      vec4 relief=rlForm;
      form=vec3(relief.x-.5,.5-relief.y,0.)*2.*rlFace*live*(1.-rlEye);
      slope*=1.-max(rlEye,rlInk);
      rlCavity*=mix(1.,relief.b,rlFace*live*(1.-rlEye));
      rlOil+=rlFace*(rlPaint.b*.9+rlPaint.r*1.2);
      slope=mix(slope,slope*.45,rlPaint.r*rlFace);
      form+=vec3(rlLipForm.xy,0.)*live;
      rlCavity*=mix(1.,.62+.76*rlLipForm.z,rlLipForm.w*live);
      // The modelled nose and lips bend more tightly than the mesh under them.
      rlCurve=max(rlCurve,min(.22,length(fwidth(form))/max(1e-5,1000.*footprint)*.7)*(1.-rlEye));
      rlSoft=normalize(rlSoft+rlBasis*form*1.15);
      // The film over the eye is convex; the iris under it is slightly concave.
      vec3 globe=normalize(normalize(normal)+rlBasis*vec3(rlIris*.34,0.));
      rlEyeN=normalize(mix(globe,rlBasis*rlCap,rlCornea));
      vec3 bowl=normalize(rlBasis*vec3(-rlIris*.294,1.));
      rlSoft=normalize(mix(rlSoft,mix(globe,bowl,rlCornea),rlEye));
    `
        : ''
    }
    normal=normalize(rlSoft+rlBasis*slope*live);
    // Melanin and blood vary slowly across real skin.
    float patchy=(tone.y-.5)*live${portrait ? '*(1.-max(rlEye,rlInk))' : ''};
    diffuseColor.rgb*=1.+patchy*vec3(.10,.17,.16);
    // Painted skin is brighter than any real albedo. Bring it into range before lighting.
    diffuseColor.rgb*=mix(vec3(1.),vec3(.90,.82,.79),live${portrait ? '*(1.-rlEye)' : ''});
    // The tone picker gives screen colours: deep ones are more saturated and darker than skin is.
    float luma=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
    float calm=live${portrait ? '*(1.-max(rlEye,rlInk))' : ''};
    diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(luma),diffuseColor.rgb,.94)*(1.+.55*pow(1.-luma,6.)),calm);
    diffuseColor.rgb*=mix(1.,rlCavity,.3);
    float hidden=.00865*(1.-near);
    roughnessFactor=clamp(.60-.11*(rlOil-1.)+1.6*hidden,.36,.7);
    rlFilm=clamp(.47-.13*(rlOil-1.)+2.8*hidden,.27,.55);
  }
`;

const hairSurface = `
  {
    vec2 st=vec2(rlUv.x*rlStrandScale,rlUv.y*.9);
    vec4 s=texture2D(rlStrands,st);
    vec4 far=texture2D(rlStrands,vec2(st.x*.23+.31,rlUv.y*.5));
    // Bands and other small parts share the hair material but are not strands.
    float lock=step(.001,rlTail), live=(1.-rlClay)*lock;
    rlRoot=lock<.5?1.:smoothstep(0.,.32,rlUv.y);
    rlJitter=(s.r-.5)*live;
    vec3 N=normalize(normal);
    rlT=normalize(rlAlong-N*dot(N,rlAlong)+vec3(1e-5));
    vec3 side=normalize(cross(rlT,N));
    // Rounded strands and wider clumps, both running along the lock.
    normal=normalize(N+side*((s.g-.5)*1.5+(far.g-.5)*.9)*live);
    rlT=normalize(rlT+side*(far.r-.5)*.22*live);
    #ifdef USE_MAP
      // Painted shine is replaced by real shine, so keep only the slow colour of the map.
      diffuseColor.rgb*=mix(vec3(1.),textureLod(map,vMapUv,6.).rgb/max(texture2D(map,vMapUv).rgb,vec3(.01)),.75*live);
    #endif
    float shade=mix(1.,(.62+.76*s.r)*(.74+.52*far.r),live);
    diffuseColor.rgb*=shade*mix(.62,1.,rlRoot);
    rlCavity=mix(.55,1.,rlRoot)*mix(.75,1.,s.r);
    #ifdef RL_FRAY
    // Strands end at different lengths, so tips break up instead of ending in one spike.
    float left=(1.-rlUv.y)/max(.001,rlTail);
    float keep=mix(1.,left-s.b*1.05+.12,live);
    diffuseColor.a*=clamp(keep/max(.02,fwidth(keep))+.5,0.,1.);
    if(diffuseColor.a<.02) discard;
    #endif
    roughnessFactor=.42;
  }
`;

const clothSurface = (metal: boolean, hem: boolean) => `
  {
    vec3 w=rlAxes(), lean, drape; vec2 yarn, fall;
    float live=1.-rlClay;
    rlTile(rlWeave,rlPoint*rlFabric.x,w,lean,yarn);
    rlTile(rlFolds,rlPoint*${(1 / FOLD_TILE).toFixed(3)},w,drape,fall);
    float gather=rlFabric.w*(.6+2.2*smoothstep(.08,.5,rlBend));
    rlSoftCloth=normalize(normalize(normal)+rlBasis*drape*gather*live);
    float weaveGain=${metal ? '.05' : '.5'};
    vec3 slope=lean*weaveGain;
    float seam=0.;
    ${
      hem
        ? `
      // The authored hem distance is stored in U on the base garments.
      float hem=rlUv.x, line=.0085;
      float on=step(.5,rlUv.y);
      float edge=clamp(fwidth(hem),.0004,.003);
      seam=on*(1.-smoothstep(.0004,.0011+edge,abs(hem-line)));
      float stitch=smoothstep(.25,.45,abs(fract((rlPoint.x+rlPoint.z)*210.)-.5)*2.);
      seam*=.55+.45*stitch;
    `
        : ''
    }
    normal=normalize(rlSoftCloth+rlBasis*slope*live);
    rlCavity=mix(1.,yarn.x*(.72+.28*fall.x),${metal ? '.2' : '.62'}*live)*(1.-.4*seam*live);
    diffuseColor.rgb*=mix(1.,rlCavity,.6)*mix(1.,.93+.14*yarn.y,live)*mix(1.,.86,live);
    roughnessFactor=${metal ? 'clamp(rlFabric.z+(yarn.y-.5)*.25,.12,.7); metalnessFactor=max(metalnessFactor,.85)' : 'clamp(rlFabric.z+(yarn.y-.5)*.16,.2,1.)'};
  }
`;

// More taps than the default five: self-shadowed faces show the pattern of a sparse disk.
// Strands hide it, and hair covers many layers of pixels, so it gets fewer. The count is a
// constant on purpose. With a variable bound Metal cannot unroll the loop, and one tap costs
// more than eight unrolled ones.
const shadowTaps = `
#ifdef RL_HAIR
  #define RL_TAPS 8
#else
  #define RL_TAPS 12
#endif
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  #if defined( SHADOWMAP_TYPE_PCF )
    float rlShadowMap(sampler2DShadow map, vec2 size, float intensity, float bias, float radius, vec4 coord){
      coord.xyz/=coord.w; coord.z+=bias;
      if(any(lessThan(coord.xy,vec2(0.)))||any(greaterThan(coord.xy,vec2(1.)))||coord.z>1.) return 1.;
      #ifdef RL_HAIR
      // Four samples decide whether this pixel is in a penumbra at all. Thin shadows can slip
      // through, which strands hide and smooth skin would not.
      vec2 rim=.8*radius/size;
      float probe=texture(map,vec3(coord.xy+rim,coord.z))+texture(map,vec3(coord.xy-rim*.5,coord.z))+texture(map,vec3(coord.xy+vec2(rim.x,-rim.y)*.5,coord.z))+texture(map,vec3(coord.xy+vec2(-rim.x,rim.y),coord.z));
      if(probe<.001) return 1.-intensity;
      if(probe>3.999) return 1.;
      #endif
      float phi=interleavedGradientNoise(gl_FragCoord.xy)*PI2, sum=0.;
      mat2 turn=mat2(cos(phi),sin(phi),-sin(phi),cos(phi))*radius;
      for(int i=0;i<RL_TAPS;i++) sum+=texture(map,vec3(coord.xy+turn*vogelDiskSample(i,RL_TAPS,0.)/size,coord.z));
      return mix(1.,sum/float(RL_TAPS),intensity);
    }
  #else
    #define RL_PLAIN_SHADOWS
    #define rlShadowMap(map,size,intensity,bias,radius,coord) getShadow(map,size,intensity,bias,radius,coord)
  #endif
#endif
`;

const lighting = `
float rlGGX(vec3 L, vec3 V, vec3 N, float rough, float f0){
  vec3 H=normalize(L+V);
  float a=rough*rough, a2=a*a, nh=saturate(dot(N,H)), nl=saturate(dot(N,L)), nv=saturate(dot(N,V))+1e-4, vh=saturate(dot(V,H));
  float d=nh*nh*(a2-1.)+1.;
  float D=a2*RECIPROCAL_PI/(d*d);
  float vis=.5/(nl*sqrt(nv*nv*(1.-a2)+a2)+nv*sqrt(nl*nl*(1.-a2)+a2)+1e-4);
  return D*vis*(f0+(1.-f0)*pow(1.-vh,5.));
}
#ifdef RL_SKIN
vec3 rlDiffuse(float cosine, vec3 curvature){
  vec3 row=(sqrt(clamp(curvature*${(1 / DIFFUSION_CURVATURE).toFixed(5)},0.,1.))*${(DIFFUSION_SIZE[1] - 1).toFixed(1)}+.5)/${DIFFUSION_SIZE[1].toFixed(1)};
  float x=(cosine*${((DIFFUSION_SIZE[0] - 1) / 2).toFixed(1)}+${(DIFFUSION_SIZE[0] / 2).toFixed(1)})/${DIFFUSION_SIZE[0].toFixed(1)};
  return vec3(texture2D(rlDiffusion,vec2(x,row.r)).r,texture2D(rlDiffusion,vec2(x,row.g)).g,texture2D(rlDiffusion,vec2(x,row.b)).b);
}
#endif
#ifdef RL_PORTRAIT
// Studio lamps are soft boxes, so the wet eye mirrors a rounded panel with a narrow side strip.
void rlEyeLight(vec3 L, vec3 V, vec3 power, vec3 albedo, inout ReflectedLight result){
  vec3 up=viewMatrix[1].xyz, R=reflect(-V,rlEyeN);
  float fresnel=min(.22,.022+.978*pow(1.-saturate(dot(rlEyeN,V)),5.));
  float aa=clamp(.45*length(fwidth(R)),.008,.23);
  vec3 right=normalize(cross(up,L)+vec3(1e-5));
  vec2 panel=vec2(dot(R,right),dot(R,cross(L,right))+.061);
  float box=1.-smoothstep(-aa,aa+.011,length(max(abs(panel)-vec2(.092,.053),0.))-.051);
  box*=.68+.32*smoothstep(-.08,.08,panel.y);
  float bar=(panel.x+.201)/(.016+aa), high=panel.y/.088;
  float shine=smoothstep(.5,.95,dot(R,L))*(box*25.+exp(-bar*bar-high*high)*9.+exp(-11.*dot(panel,panel))*1.92);
  // The film along the lower lid catches any lamp from above.
  float filmGlow=dot(R-L,right)/.28;
  float film=rlTear*max(0.,dot(L,up))*(.044+.33*exp(-filmGlow*filmGlow));
  result.directSpecular+=power*rlEye*(shine*fresnel*mix(.18,1.,rlCornea)*rlLid+film*.68);
  // The cornea focuses the lamp into a soft crescent on the far side of the iris.
  vec3 source=normalize(L*rlBasis);
  float ring=(length(rlIris)-.68)/.21;
  float caustic=smoothstep(.08,.48,-dot(rlIris,source.xy))*max(0.,source.z)*exp(-ring*ring)*rlCornea;
  result.directDiffuse+=power*albedo*rlEye*(BRDF_Lambert(vec3(1.))*(saturate(dot(rlSoft,L)*.75+.25))+caustic*.34);
}
#endif
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
#ifdef RL_PLAIN_SHADOWS
  #define RL_SHADOW_MAP sampler2D
#else
  #define RL_SHADOW_MAP sampler2DShadow
#endif
// Per-channel visibility of one light. The studio's shadow boxes are 2.7 m wide and 11.5 m deep.
vec3 rlVisible(int index, vec3 N, vec3 L, RL_SHADOW_MAP map, vec2 size, float intensity, float bias, float radius, vec4 coord){
  float nl=dot(N,L);
  #ifdef RL_HAIR
    // Light filters through the outer few millimetres of hair.
    float s=rlShadowMap(map,size,intensity,bias-.0004,radius,coord);
    if(index==1||index==2){ rlOpen+=mix(1.,s,smoothstep(.02,.45,nl)); rlOpenSum+=1.; }
    rlScreen=1.-sqrt(s);
    return vec3(s);
  #else
    float s=nl<-.15?0.:rlShadowMap(map,size,intensity,bias,radius,coord);
    #ifdef RL_SKIN
      if(nl<-.15&&rlOptics.y>30.) return vec3(0.);
    #endif
    // The two softer lights double as ambient occlusion.
    if(index==1||index==2){ rlOpen+=mix(1.,s,smoothstep(.02,.45,nl)); rlOpenSum+=1.; }
    #ifdef RL_SKIN
      float thin=rlOptics.y;
      if(nl<0.){
        // Behind thin parts, look for the lamp on their far side.
        float through=thin<30.?rlShadowMap(map,size,intensity,bias-(thin*.001+.008)/11.5,radius,coord):0.;
        s=mix(mix(1.,s,smoothstep(-.12,.2,nl)),through,smoothstep(0.,-.12,nl));
        return vec3(s);
      }
      s=mix(1.,s,smoothstep(-.12,.2,nl));
      #ifdef RL_PORTRAIT
        s=mix(s,max(s,.35),rlEye);
      #endif
      #ifndef RL_PLAIN_SHADOWS
      if(index==0){
        // Light spreads under the skin into the edge of a shadow, and red travels furthest.
        vec3 at=coord.xyz/coord.w, du=dFdx(at), dv=dFdy(at), dx=dFdx(vViewPosition), dy=dFdy(vViewPosition);
        float along=dot(dx,dy)/max(dot(dx,dx),1e-14);
        vec3 sx=du/max(length(dx),1e-7), sy=(dv-along*du)/max(length(dy-along*dx),1e-7);
        float broad=0.;
        for(int i=0;i<8;i++){
          float a=float(i)*2.399963;
          vec3 o=at+(sx*cos(a)+sy*sin(a))*(.0011+float(i)*.0006);
          broad+=texture(map,vec3(o.xy,o.z+bias));
        }
        broad=mix(1.,broad*.125,intensity);
        #ifndef RL_PORTRAIT
          // Beside thin locks the lit side would lose so much red that it turns green.
          broad=max(broad,s-.12);
        #endif
        return max(vec3(0.),vec3(s)+(broad-s)*vec3(.85,.30,.14)*smoothstep(0.,.35,nl));
      }
      #endif
    #endif
    return vec3(s);
  #endif
}
#endif
void RE_Direct_Realistic(const in IncidentLight light, const in vec3 p, const in vec3 N, const in vec3 V, const in vec3 cc, const in PhysicalMaterial material, inout ReflectedLight result){
  vec3 L=light.direction;
  #ifdef RL_SKIN
    float t=clamp(dot(rlSoft,L),-1.,1.), fine=saturate(dot(N,L));
    // Soft boxes light a little past the terminator; tissue then diffuses it by curvature.
    float soft=clamp((t+.07)/1.07,-1.,1.);
    vec3 lit=max(vec3(0.),vec3(max(soft,0.))+rlDiffuse(soft,rlCurve*vec3(4.5,2.4,1.8)));
    // Blue and green leave close to where they entered, so they keep the pores.
    lit+=(fine-max(t,0.))*vec3(.25,.6,.8)*(1.-rlClay);
    // Light through ears, nostrils and fingers.
    float back=max(0.,-t), thin=clamp(rlOptics.y,0.,32.);
    float depth=thin/(7.*(.62+.38*back));
    lit+=exp(-depth*vec3(1.,2.45,3.65))*vec3(.86,.46,.32)*back*(1.-smoothstep(19.,31.,thin))*1.5*(1.-rlClay);
    float own=1.;
    #ifdef RL_PORTRAIT
      own=1.-rlEye;
      if(rlEye>.002&&rlClay<.5) rlEyeLight(L,V,light.color,material.diffuseContribution,result);
      else own=1.;
    #endif
    result.directDiffuse+=max(lit,vec3(0.))*light.color*BRDF_Lambert(material.diffuseContribution)*own;
    // Two complete lobes: rough tissue under a thinner film of oil.
    float s=mix(rlGGX(L,V,N,material.roughness,.028),rlGGX(L,V,N,min(material.roughness,rlFilm),.028),clamp(.42*rlOil,0.,.8));
    float spec=s*fine*rlOil*rlCavity;
    float edge=1.-saturate(dot(rlSoft,V));
    spec+=edge*edge*edge*(.14+.86*max(t,0.))*.035; // fine down along the silhouette
    #ifdef RL_PORTRAIT
      spec*=1.-.85*rlInk;
    #endif
    result.directSpecular+=spec*light.color*(1.-rlClay*.7)*own;
  #elif defined( RL_HAIR )
    // Project lamp and eye into the cross-section of a fibre: reflection off the cuticle,
    // light passing through, and light returned from inside with the pigment's colour.
    float nl=dot(N,L), tl=clamp(dot(rlT,L),-1.,1.), tv=clamp(dot(rlT,V),-1.,1.);
    float cl=sqrt(max(0.,1.-tl*tl)), cv=sqrt(max(0.,1.-tv*tv));
    float phi=clamp((dot(L,V)-tl*tv)/max(.065,cl*cv),-1.,1.);
    float front=.5+.5*phi, transmit=(1.-front)*(1.-front);
    float h=(tl+tv)*inversesqrt(max(.08,2.*(1.+tl*tv+cl*cv)));
    float seed=rlJitter+.5, gloss=.6;
    float spread=(.102+.060*(1.-gloss)+.027*seed)*.62; // our locks are coarser than single fibres, so keep the band tight
    vec3 theta=(vec3(h)+vec3(.078,-.039,-.117)+.2*rlJitter)/(spread*vec3(.55,.73,1.6));
    vec3 lobes=exp2(-.72135*theta*theta);
    vec3 pigment=material.diffuseContribution, pale=sqrt(pigment);
    float wrap=clamp(.49+.61*nl,.02,1.), facing=smoothstep(-.25,.4,nl);
    vec3 body=pigment*(.86*wrap*cl);
    vec3 bounce=pigment*pale*(.26+.61*clamp(.49+.52*nl,0.,1.));
    vec3 reflectance=vec3(.235*lobes.x)*(.28+.72*front)*mix(vec3(1.),pale/max(.05,max(pale.r,max(pale.g,pale.b))),.35);
    vec3 through=pale*transmit*lobes.y*1.16;
    vec3 internal=pigment*(.26+.74*front)*lobes.z*.51;
    vec3 power=light.color*RECIPROCAL_PI;
    result.directDiffuse+=power*(body+bounce*rlScreen/max(.15,1.-rlScreen));
    result.directSpecular+=power*cl*rlCavity*(1.-rlClay)*(through*.8+gloss*(1.2*internal+1.5*reflectance)*facing*(.55+.9*seed));
  #else
    float nl=dot(N,L), broad=dot(rlSoftCloth,L);
    float lit=mix(saturate(nl),saturate((broad+.12)/1.12),.4);
    vec3 F=material.specularColorBlended;
    result.directDiffuse+=lit*light.color*BRDF_Lambert(material.diffuseContribution);
    float g=rlGGX(L,V,N,material.roughness,1.)*saturate(nl);
    result.directSpecular+=g*light.color*mix(F,F*.7,step(.75,material.roughness))*rlCavity;
    // Charlie distribution: loose fibres catch light at the silhouette.
    vec3 H=normalize(L+V);
    float nh=saturate(dot(N,H)), sinH=sqrt(max(0.,1.-nh*nh));
    float fuzz=(2.+2.5)*pow(sinH,2.5)*.5*RECIPROCAL_PI/(4.*(saturate(nl)+saturate(dot(N,V))-saturate(nl)*saturate(dot(N,V)))+.05);
    result.directSpecular+=rlFabric.y*mix(vec3(.6),sqrt(material.diffuseColor),.7)*fuzz*saturate(nl)*light.color;
    #ifdef RL_WOVEN
      // Woven yarns return a broad highlight across the warp, tinted by their dye.
      vec3 warp=normalize(rlBasis*vec3(0.,1.,0.)+N*.0176);
      float q=dot(warp,H), width=.28*(1.-.6*material.roughness);
      float yarnLobe=exp(-mix(7.,135.,width*width)*q*q)*pow(saturate(dot(H,N)),2.+5.*width);
      result.directSpecular+=light.color*(.029+.075*sqrt(material.diffuseColor))*yarnLobe*saturate(nl)*rlCavity*(1.-rlClay);
    #endif
  #endif
}
#undef RE_Direct
#define RE_Direct RE_Direct_Realistic
`;

/** The stock loop with one extra step: shadows keep their value so each surface can colour them. */
export function lightLoop() {
  const stock = T.ShaderChunk.lights_fragment_begin;
  const pattern =
    /directLight\.color \*= \( directLight\.visible && receiveShadow \) \? getShadow\( (directionalShadowMap\[ i \][^;]*) \) : 1\.0;/;
  if (!pattern.test(stock)) throw Error('Unsupported three.js light loop');
  return stock.replace(
    pattern,
    'directLight.color *= receiveShadow ? rlVisible( UNROLLED_LOOP_INDEX, geometryNormal, directLight.direction, $1 ) : vec3( 1.0 );',
  );
}

const ambient = `
  rlOpen=rlOpenSum>0.?(rlOpen-1.)/rlOpenSum:1.;
  float rlAmbient=mix(.34,1.,rlOpen)*mix(1.,rlCavity,.75);
  // three.js adds a reflection of the ambient and sky lights since r188. This look was tuned without it.
  irradiance*=rlAmbient; radiance=vec3(0.);
  #ifdef USE_CLEARCOAT
    clearcoatRadiance=vec3(0.);
  #endif
  #if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM )
    #ifdef RL_SKIN
      irradiance+=getIBLIrradiance(rlSoft)*pow(vec3(rlAmbient),vec3(.72,1.,1.1));
      radiance+=getIBLRadiance(geometryViewDir,geometryNormal,material.roughness)*rlAmbient*rlOil*.8;
      #ifdef RL_PORTRAIT
        radiance*=1.-max(rlEye,rlInk*.85);
        float wetFresnel=.035+.6*pow(1.-saturate(dot(rlEyeN,geometryViewDir)),5.);
        if(rlEye>.002) reflectedLight.indirectSpecular+=getIBLRadiance(geometryViewDir,rlEyeN,.07)*wetFresnel*rlEye*rlLid*(1.-rlClay);
      #endif
    #elif defined( RL_HAIR )
      irradiance+=getIBLIrradiance(geometryNormal)*rlAmbient;
      // Reflections stretch across the strands, not along them.
      vec3 bent=normalize(cross(cross(rlT,geometryViewDir),rlT));
      bent=normalize(mix(geometryNormal,bent,.55)+rlT*rlJitter*.35);
      radiance+=getIBLRadiance(geometryViewDir,bent,.38)*rlAmbient*rlAmbient*(.3+.8*(rlJitter+.5))*.55*sqrt(material.diffuseColor/max(.02,max(material.diffuseColor.r,max(material.diffuseColor.g,material.diffuseColor.b))))*(1.-rlClay);
    #else
      vec3 rlAround=getIBLIrradiance(rlSoftCloth)*rlAmbient;
      irradiance+=rlAround;
      radiance+=getIBLRadiance(geometryViewDir,geometryNormal,material.roughness)*rlAmbient;
      float rimFuzz=pow(1.-saturate(dot(geometryNormal,geometryViewDir)),3.);
      reflectedLight.indirectSpecular+=rlAround*RECIPROCAL_PI*rlFabric.y*rimFuzz*mix(vec3(.6),sqrt(material.diffuseColor),.7)*1.6;
    #endif
  #endif
`;

/** Floor under the character: darker where the overhead light is blocked. */
export function groundContact(material: T.MeshStandardMaterial) {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = 'float rlContact=1.;\n' + insert(shader.fragmentShader, 'lights_fragment_begin', lightLoop())
      .replace('#include <shadowmap_pars_fragment>', () => `#include <shadowmap_pars_fragment>
        ${shadowTaps}
        #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
        #ifdef RL_PLAIN_SHADOWS
          #define RL_SHADOW_MAP sampler2D
        #else
          #define RL_SHADOW_MAP sampler2DShadow
        #endif
        vec3 rlVisible(int index, vec3 N, vec3 L, RL_SHADOW_MAP map, vec2 size, float intensity, float bias, float radius, vec4 coord){
          float s=rlShadowMap(map,size,intensity,bias,radius,coord);
          if(index==2) rlContact=s;
          return vec3(s);
        }
        #endif`)
      .replace('#include <opaque_fragment>', 'outgoingLight*=mix(.4,1.,rlContact);\n#include <opaque_fragment>');
  };
  material.customProgramCacheKey = () => 'morphora-realistic-floor-2';
  return material;
}

function insert(source: string, chunk: string, text: string) {
  const include = `#include <${chunk}>`;
  if (!source.includes(include)) throw Error('Unsupported shader: missing ' + chunk);
  return source.replace(include, () => text);
}

/** Vertices split at UV seams share one id, the first at that position. */
function weld(position: T.BufferAttribute | T.InterleavedBufferAttribute) {
  const ids = new Uint32Array(position.count);
  const seen = new Map<string, number>();
  for (let i = 0; i < position.count; i++) {
    const key = [position.getX(i), position.getY(i), position.getZ(i)].map((c) => Math.round(c * 1e5)).join();
    ids[i] = seen.get(key) ?? i;
    if (ids[i] === i) seen.set(key, i);
  }
  return ids;
}

const SOLID = 32;
const measured = new WeakMap<object, Float32Array<ArrayBuffer>>();
/**
 * Per vertex: surface curvature in 1/mm and the distance to the opposite side in mm, capped at 32.
 * Both are measured once on the bind pose, so they stay put while the character moves.
 */
export function tissueFrame(geometry: T.BufferGeometry) {
  const position = geometry.getAttribute('position'),
    normal = geometry.getAttribute('normal'),
    index = geometry.index;
  const known = measured.get(position);
  if (known) return new T.BufferAttribute(known, 2);
  const { count } = position;
  const id = weld(position);
  const p = new Float32Array(count * 3),
    n = new Float32Array(count * 3);
  for (let i = 0; i < count; i++)
    for (let k = 0; k < 3; k++) {
      p[i * 3 + k] = position.getComponent(i, k) * 1000;
      n[id[i]! * 3 + k]! += normal.getComponent(i, k);
    }
  for (let i = 0; i < count * 3; i += 3) {
    const l = Math.hypot(n[i]!, n[i + 1]!, n[i + 2]!) || 1;
    for (let k = 0; k < 3; k++) n[i + k]! /= l;
  }
  const bend = new Float32Array(count),
    depth = new Float32Array(count).fill(SOLID),
    links = new Uint16Array(count);
  const edges: number[] = [];
  const corners = index?.count ?? count;
  for (let f = 0; f + 2 < corners; f += 3)
    for (let k = 0; k < 3; k++) {
      const a = id[index?.getX(f + k) ?? f + k]!,
        b = id[index?.getX(f + ((k + 1) % 3)) ?? f + ((k + 1) % 3)]!;
      if (a === b) continue;
      let dot = 0,
        length = 0;
      for (let c = 0; c < 3; c++) {
        const d = p[b * 3 + c]! - p[a * 3 + c]!;
        dot += (n[b * 3 + c]! - n[a * 3 + c]!) * d;
        length += d * d;
      }
      const curve = Math.min(1.5, Math.abs(dot) / Math.max(0.01, length));
      bend[a]! += curve;
      bend[b]! += curve;
      links[a]!++;
      links[b]!++;
      edges.push(a, b);
    }
  for (let i = 0; i < count; i++) if (links[i]) bend[i]! /= links[i]!;
  // Opposite skin: the nearest vertex behind this one that faces the other way.
  const CELL = 12;
  const cells = new Map<number, number[]>();
  const cell = (i: number, k: number) => Math.floor(p[i * 3 + k]! / CELL);
  const address = (x: number, y: number, z: number) => ((x + 512) * 1024 + y + 512) * 1024 + z + 512;
  for (let i = 0; i < count; i++) {
    if (id[i] !== i) continue;
    const key = address(cell(i, 0), cell(i, 1), cell(i, 2));
    const list = cells.get(key);
    if (list) list.push(i);
    else cells.set(key, [i]);
  }
  for (let i = 0; i < count; i++) {
    if (id[i] !== i) continue;
    const visited = new Set<number>();
    for (let step = 0; step <= SOLID; step += CELL / 2) {
      const at = [0, 1, 2].map((k) => Math.floor((p[i * 3 + k]! - n[i * 3 + k]! * step) / CELL)) as [number, number, number];
      for (let c = 0; c < 27; c++) {
        const key = address(at[0] + (c % 3) - 1, at[1] + (Math.floor(c / 3) % 3) - 1, at[2] + Math.floor(c / 9) - 1);
        if (visited.has(key)) continue;
        visited.add(key);
        for (const j of cells.get(key) ?? []) {
          let facing = 0,
            down = 0,
            far = 0;
          for (let k = 0; k < 3; k++) {
            const d = p[j * 3 + k]! - p[i * 3 + k]!;
            facing += n[i * 3 + k]! * n[j * 3 + k]!;
            down -= d * n[i * 3 + k]!;
            far += d * d;
          }
          if (facing < -0.2 && down > 0.4 && down < depth[i]! && far - down * down < 36) depth[i] = down;
        }
      }
    }
  }
  // One step along the edges hides the vertex grid.
  for (const field of [bend, bend, depth]) {
    const sum = Float32Array.from(field),
      weight = new Float32Array(count).fill(1);
    for (let e = 0; e < edges.length; e += 2) {
      const a = edges[e]!,
        b = edges[e + 1]!;
      sum[a]! += field[b]!;
      sum[b]! += field[a]!;
      weight[a]!++;
      weight[b]!++;
    }
    for (let i = 0; i < count; i++) field[i] = sum[i]! / weight[i]!;
  }
  const out = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    out[i * 2] = bend[id[i]!]!;
    out[i * 2 + 1] = depth[id[i]!]!;
  }
  measured.set(position, out);
  return new T.BufferAttribute(out, 2);
}

/** Bounding size in metres of the connected piece each vertex belongs to. Hair ties are far smaller than locks. */
function lockSizes(geometry: T.BufferGeometry) {
  const position = geometry.getAttribute('position'),
    index = geometry.index;
  const parent = weld(position);
  const find = (i: number) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!;
    return i;
  };
  const count = index?.count ?? position.count;
  for (let f = 0; f + 2 < count; f += 3) {
    const a = find(index?.getX(f) ?? f);
    for (const k of [1, 2]) parent[find(index?.getX(f + k) ?? f + k)] = a;
  }
  const boxes = new Map<number, T.Box3>();
  const p = new T.Vector3();
  for (let i = 0; i < position.count; i++) {
    const id = find(i);
    let box = boxes.get(id);
    if (!box) boxes.set(id, (box = new T.Box3()));
    box.expandByPoint(p.fromBufferAttribute(position, i));
  }
  const sizes = new Map([...boxes].map(([id, box]) => [id, box.getSize(p).length() / 1.2]));
  return Float32Array.from(parent, (_, i) => sizes.get(find(i))!);
}

/** Per-vertex root-to-tip direction from the UV layout, plus how many metres one unit of U spans. */
export function strandFrame(geometry: T.BufferGeometry, tail = 0.1) {
  const position = geometry.getAttribute('position'),
    uv = geometry.getAttribute('uv'),
    index = geometry.index;
  const along = new Float32Array(position.count * 4);
  const size = lockSizes(geometry);
  const widths: number[] = [];
  const p = [0, 1, 2].map(() => new T.Vector3());
  const e1 = new T.Vector3(),
    e2 = new T.Vector3(),
    v = new T.Vector3();
  const count = index?.count ?? position.count;
  for (let f = 0; uv && f + 2 < count; f += 3) {
    const ids = [0, 1, 2].map((k) => index?.getX(f + k) ?? f + k) as [number, number, number];
    ids.forEach((id, k) => p[k]!.fromBufferAttribute(position, id));
    e1.subVectors(p[1]!, p[0]!);
    e2.subVectors(p[2]!, p[0]!);
    const u1 = uv.getX(ids[1]) - uv.getX(ids[0]),
      u2 = uv.getX(ids[2]) - uv.getX(ids[0]);
    const v1 = uv.getY(ids[1]) - uv.getY(ids[0]),
      v2 = uv.getY(ids[2]) - uv.getY(ids[0]);
    const det = u1 * v2 - u2 * v1;
    if (Math.abs(det) < 1e-9) continue;
    v.copy(e2).multiplyScalar(u1).addScaledVector(e1, -u2).divideScalar(det);
    const area = e1.clone().cross(e2).length();
    if (!(v.lengthSq() > 1e-12) || !area) continue;
    v.normalize().multiplyScalar(area);
    for (const id of ids) {
      along[id * 4]! += v.x;
      along[id * 4 + 1]! += v.y;
      along[id * 4 + 2]! += v.z;
    }
    if (widths.length < 4000) widths.push(v.copy(e1).multiplyScalar(v2).addScaledVector(e2, -v1).divideScalar(det).length());
  }
  for (let i = 0; i < position.count; i++) {
    v.fromArray(along, i * 4);
    if (v.lengthSq() < 1e-20) v.set(0, -1, 0);
    v.normalize().toArray(along, i * 4);
    along[i * 4 + 3] = size[i]! < 0.06 ? 0 : tail;
  }
  widths.sort((a, b) => a - b);
  return { along: new T.BufferAttribute(along, 4), width: widths[widths.length >> 1] ?? 0.15 };
}

interface Hooked {
  material: T.MeshStandardMaterial;
  restore: () => void;
}

export function realize(root: T.Object3D) {
  const clay = { value: 0 };
  const textures = new Map<string, T.Texture>();
  const own = (key: string, make: () => T.Texture) => {
    let texture = textures.get(key);
    if (!texture) textures.set(key, (texture = make()));
    return { value: texture };
  };
  const detail = (name: DetailName) => own(name, () => detailTexture(name));
  const hooked = new Map<T.Material, Hooked>();
  const flags = new Map<T.Mesh, { cast: boolean; receive: boolean }>();
  const hairCopies = new Map<T.Mesh, T.Material>();
  const strands = new Map<T.Mesh, { geometry: T.BufferGeometry; scale: { value: number } }>();
  const tissue = new Map<T.Mesh, T.BufferGeometry>();

  function hook(material: T.MeshStandardMaterial, mesh: T.Mesh) {
    // Modeled eyes, lashes and teeth are finished as they are. Cloth fibres do not belong on them.
    if (/^mat_(eyes|lashes|mouth)$/.test(material.name)) return;
    const kind = surfaceKind(material.name);
    const portrait = kind === 'skin' && !!material.map && !!mesh.geometry.getAttribute('uv');
    const blink = mesh.userData.blinkAtlas as string | undefined;
    const profile: PortraitProfile = root.getObjectByName('AlexBody') || blink === 'alex' ? 'alex' : 'anya';
    // The first Anya atlas is twice as tall and does not follow the shared layout.
    const mapped = portrait && blink !== 'anyaTall' && (blink !== undefined || (!!mesh.geometry.getAttribute('_facezone') && !mesh.userData.expressions));
    const uv = kind === 'hair' || /^mat_outfit_(tshirt|shorts)$/.test(material.name);
    const hem = profile === 'alex' && /^mat_outfit_(tshirt|shorts)$/.test(material.name);
    // Frayed tips need discard, which makes the GPU shade every hidden lock as well.
    // Authored locks already end in a point, so only generated hair pays for it.
    const fray = kind === 'hair' && /design/.test(material.name);
    const composed = material.map?.name === 'AlexComposedEyes';
    const zone = mapped && !!mesh.geometry.getAttribute('_facezone');
    const previous = material.onBeforeCompile,
      key = material.customProgramCacheKey;
    const base = key.call(material);
    const coverage = material.alphaToCoverage;
    const fabric = kind === 'skin' || kind === 'hair' ? null : FABRICS[kind];
    const uniforms: Record<string, { value: unknown }> = { rlClay: clay };
    if (kind === 'skin') {
      uniforms.rlPores = detail('skin');
      uniforms.rlDiffusion = own('diffusion', diffusionTexture);
    }
    if (mapped) {
      uniforms.rlRelief = own('relief-' + profile, () => dataTexture(portraitMaps(profile).relief, 'portrait_relief', false));
      uniforms.rlPigment = own('pigment-' + profile, () => dataTexture(portraitMaps(profile).pigment, 'portrait_pigment', false));
      uniforms.rlFibre = detail('strands');
      uniforms.rlGlobe = detail('eye');
      uniforms.rlLips = detail('lips');
    }
    if (kind === 'hair') {
      uniforms.rlStrands = detail('strands');
      uniforms.rlStrandScale = strands.get(mesh)!.scale;
    }
    if (fabric) {
      uniforms.rlWeave = detail(kind === 'metal' ? 'leather' : (kind as DetailName));
      uniforms.rlFolds = detail('folds');
      uniforms.rlFabric = { value: new T.Vector4(1 / fabric[0], fabric[1], fabric[2], fabric[3]) };
    }
    material.customProgramCacheKey = () => ['morphora-realistic-2', kind, mapped && profile, zone, composed, uv, hem, fray, base].join('|');
    material.onBeforeCompile = (shader, renderer) => {
      previous.call(material, shader, renderer);
      Object.assign(shader.uniforms, uniforms);
      const defines = [
        kind === 'skin' ? '#define RL_SKIN' : kind === 'hair' ? '#define RL_HAIR' : '#define RL_CLOTH',
        fray && '#define RL_FRAY',
        (kind === 'twill' || kind === 'plain') && '#define RL_WOVEN',
        uv && '#define RL_UV',
        mapped && '#define RL_PORTRAIT',
        zone && '#define RL_ZONE_ATTRIBUTE',
        shader.uniforms.blinkLR && '#define RL_BLINK',
      ].filter(Boolean).join('\n') + '\n';
      shader.vertexShader = defines + insert(vertexPars + shader.vertexShader, 'defaultnormal_vertex', vertexMain);
      let code = shader.fragmentShader;
      if (mapped) code = insert(code, 'map_fragment', portraitMap(profile));
      code = insert(code, 'color_fragment', '#include <color_fragment>\n' + (mapped ? eyes(profile, composed) : '') + common);
      const surface = kind === 'skin' ? skinSurface(mapped) : kind === 'hair' ? hairSurface : clothSurface(kind === 'metal', hem);
      code = insert(code, 'normal_fragment_maps', '#include <normal_fragment_maps>\n' + surface);
      code = insert(code, 'shadowmap_pars_fragment', '#include <shadowmap_pars_fragment>\n' + shadowTaps + (fabric ? 'vec3 rlSoftCloth;\n' : '') + lighting);
      code = insert(code, 'lights_fragment_begin', lightLoop());
      code = insert(code, 'lights_fragment_maps', ambient);
      shader.fragmentShader = defines + fragmentPars + code;
    };
    if (fray) material.alphaToCoverage = true;
    material.needsUpdate = true;
    hooked.set(material, {
      material,
      restore() {
        material.onBeforeCompile = previous;
        material.customProgramCacheKey = key;
        material.alphaToCoverage = coverage;
        // Drops the compiled programs. three.js would otherwise keep one per look and
        // rebind it later with the other look's uniforms.
        material.dispose();
        material.needsUpdate = true;
      },
    });
  }

  /** Freeing the geometry first matters: three.js only deletes buffers of attributes that are still attached. */
  function strip(geometry: T.BufferGeometry, name: 'rlStrand' | 'rlTissue') {
    geometry.dispose();
    geometry.deleteAttribute(name);
  }

  function measure(mesh: T.Mesh) {
    const known = tissue.get(mesh);
    if (known === mesh.geometry) return;
    if (known) strip(known, 'rlTissue');
    if (!mesh.geometry.getAttribute('rlTissue')) mesh.geometry.setAttribute('rlTissue', tissueFrame(mesh.geometry));
    tissue.set(mesh, mesh.geometry);
  }

  function comb(mesh: T.Mesh) {
    const geometry = mesh.geometry;
    const known = strands.get(mesh);
    if (known?.geometry === geometry) return;
    if (known) strip(known.geometry, 'rlStrand');
    const frame = strandFrame(geometry, /design/.test(([mesh.material].flat()[0] as T.Material).name) ? 0.26 : 0.1);
    geometry.setAttribute('rlStrand', frame.along);
    // About half a millimetre per visible strand, whatever the UV density.
    const scale = T.MathUtils.clamp(frame.width / (170 * 0.00052), 0.4, 14);
    if (known) {
      known.geometry = geometry;
      known.scale.value = scale;
    } else strands.set(mesh, { geometry, scale: { value: scale } });
  }

  root.traverse((node) => {
    if (!(node instanceof T.Mesh)) return;
    flags.set(node, { cast: node.castShadow, receive: node.receiveShadow });
    node.castShadow = node.receiveShadow = true;
    // Classic actors share one unnamed material across hair and clothes.
    if (node.userData.layer === 'hair' && !Array.isArray(node.material) && !/hair/i.test(node.material.name)) {
      hairCopies.set(node, node.material);
      node.material = node.material.clone();
      node.material.name = 'studio_hair';
    }
    for (const material of [node.material].flat() as T.Material[]) {
      if (!(material instanceof T.MeshStandardMaterial)) continue;
      if (surfaceKind(material.name) === 'hair') comb(node);
      if (surfaceKind(material.name) === 'skin') measure(node);
      if (!hooked.has(material)) hook(material, node);
    }
  });

  return {
    inspect(mode: FaceMode) {
      clay.value = mode === 'Neutral' ? 1 : 0;
    },
    update() {
      // Hair edits swap the geometry under a surviving mesh.
      for (const mesh of strands.keys()) comb(mesh);
      for (const mesh of tissue.keys()) measure(mesh);
    },
    dispose() {
      for (const { restore } of hooked.values()) restore();
      for (const { geometry } of strands.values()) strip(geometry, 'rlStrand');
      for (const geometry of tissue.values()) strip(geometry, 'rlTissue');
      for (const [mesh, flag] of flags) {
        mesh.castShadow = flag.cast;
        mesh.receiveShadow = flag.receive;
      }
      for (const [mesh, original] of hairCopies) {
        (mesh.material as T.Material).dispose();
        mesh.material = original;
      }
      for (const texture of textures.values()) texture.dispose();
      hooked.clear();
      strands.clear();
      tissue.clear();
      flags.clear();
      hairCopies.clear();
      textures.clear();
    },
  };
}

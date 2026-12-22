import * as T from 'three';
import {
  dataTexture,
  detailTexture,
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

const FOLD_TILE = 0.44;

const vertexPars = `
varying vec3 rlPoint; varying vec3 rlBindNormal; varying mat3 rlBasis; varying float rlBend;
#ifdef RL_HAIR
  attribute vec4 rlStrand; varying vec3 rlAlong; varying float rlTail;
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
  vec4 a=texture2D(tile,p.zy), b=texture2D(tile,p.xz), c=texture2D(tile,p.xy);
  lean=2.*(vec3(0.,a.y-.5,a.x-.5)*w.x+vec3(b.x-.5,0.,b.y-.5)*w.y+vec3(c.x-.5,c.y-.5,0.)*w.z);
  extra=a.ba*w.x+b.ba*w.y+c.ba*w.z;
}
float rlOpen=1.;   // light reaching the surface from the shadowed studio lights
float rlOpenSum=0.;
float rlCavity=1.;
#ifdef RL_HAIR
  varying vec3 rlAlong; varying float rlTail;
  uniform sampler2D rlStrands; uniform float rlStrandScale;
  vec3 rlT; float rlJitter; float rlRoot;
#endif
#ifdef RL_UV
  varying vec2 rlUv;
#endif
#ifdef RL_SKIN
  uniform sampler2D rlPores;
  vec3 rlSoft; float rlOil;
#endif
#ifdef RL_PORTRAIT
  varying float rlFace;
  uniform sampler2D rlRelief; uniform sampler2D rlPigment; uniform sampler2D rlFibre;
  float rlEye=0.; float rlInk=0.; vec3 rlEyeOffset=vec3(0.); vec3 rlEyeN=vec3(0.,0.,1.);
#endif
#ifdef RL_CLOTH
  uniform sampler2D rlWeave; uniform sampler2D rlFolds;
  uniform vec4 rlFabric; // 1/tile, sheen, roughness, drape
#endif
`;

/** Replaces the plain map lookup on the shared portrait. Runs before the blink overlay. */
function portraitMap(profile: PortraitProfile) {
  const { iris } = portraitLayout[profile];
  return `
  vec4 rlPaint=vec4(0.);
  {
    vec2 px=vMapUv*1024.;
    vec2 centre=vec2(vMapUv.x>.5?${(1024 - iris[0]).toFixed(1)}:${iris[0].toFixed(1)},${iris[1].toFixed(1)});
    vec2 d=px-centre;
    // Refraction: the iris sits behind the cornea, so it slides against the view.
    vec3 eyeward=normalize(vViewPosition)*rlBasis;
    eyeward/=max(1e-4,length(eyeward));
    float inside=1.-smoothstep(.72,1.02,length(d/vec2(${iris[2].toFixed(1)},${iris[3].toFixed(1)})));
    vec2 slip=vec2(eyeward.x,-eyeward.y)/max(.35,eyeward.z)*-9.*inside*rlFace;
    vec4 texel=texture2D(map,vMapUv+slip/1024.);
    vec4 relief=texture2D(rlRelief,vMapUv);
    rlPaint=texture2D(rlPigment,vMapUv);
    vec3 bare=vec3(1.,.638,.468);
    // Line art for the nose, cheeks and chin gives way to modelled light.
    // A painted blush disc is replaced by the softer flush in the pigment map.
    texel.rgb=mix(texel.rgb,bare,relief.a*rlFace);
    float dark=1.-smoothstep(.03,.22,dot(texel.rgb,vec3(.3,.59,.11)));
    // Brows: break the solid shape into hairs that thin out toward its edge.
    vec2 browUv=vec2((px.x>512.?1024.-px.x:px.x)*.0085+px.y*.013,px.y*.003);
    float hair=texture2D(rlFibre,browUv).r;
    float soft=1.-smoothstep(.04,.42,dot(texture2D(map,vMapUv,2.5).rgb,vec3(.3,.59,.11)));
    float brow=rlPaint.a*rlFace;
    // Real brows start sparse near the nose instead of at a cut edge.
    soft*=mix(1.,smoothstep(52.,100.,abs(px.x-512.)+(hair-.5)*70.),brow);
    vec3 browInk=mix(texel.rgb*1.5+vec3(.012,.007,.006),bare*.42,smoothstep(.45,.75,hair)*.42);
    texel.rgb=mix(texel.rgb,mix(bare,browInk,smoothstep(.2,.8,soft+.55*(hair-.5))),brow);
    // The mouth line becomes a warm shadow between the lips.
    float mouth=rlFace*smoothstep(650.,660.,px.y)*(1.-smoothstep(712.,722.,px.y));
    texel.rgb=mix(texel.rgb,mix(texel.rgb,vec3(.13,.028,.03),.85),mouth*dark);
    rlInk=rlFace*dark*(1.-brow)*(1.-mouth);
    float lip=rlPaint.r*rlFace*(1.-dark*mouth);
    texel.rgb*=mix(vec3(1.),vec3(.78,.40,.42),lip);
    diffuseColor*=texel;
  }
`;
}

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
    top=mix(top,seam,closure); bottom=mix(bottom,seam,closure);
    float aa=clamp(fwidth(y),1.5,8.);
    float open=smoothstep(-aa,aa,min(y-top,bottom-y))*smoothstep(0.,2.*aa,bottom-top)*smoothstep(${wide ? '196.,206.' : '196.,208.'},x)*(1.-smoothstep(440.,450.,x));
    rlEye=open*rlFace;
    // After the blink overlay, so moving lids carry the same flush as the cheek.
    diffuseColor.rgb*=mix(vec3(1.),vec3(1.02,.76,.74),rlPaint.g*rlFace*(1.-rlInk)*(1.-rlEye));
    if(rlEye>.002){
      vec2 centre=vec2(vMapUv.x>.5?${(1024 - iris[0]).toFixed(1)}:${iris[0].toFixed(1)},${iris[1].toFixed(1)})+look;
      vec2 d=px-centre;
      vec2 r=d/vec2(${iris[2].toFixed(1)},${iris[3].toFixed(1)});
      float rr=length(r);
      float disc=1.-smoothstep(.93,1.02,rr);
      vec3 c=diffuseColor.rgb;
      float glint=smoothstep(.62,.9,min(c.r,min(c.g,c.b))/max(.05,max(diffuse.r,max(diffuse.g,diffuse.b))))*disc;
      // Skin tone tints the shared atlas. Whites and irises keep their own colour.
      c/=max(diffuse,vec3(.05));
      float fibre=texture2D(rlFibre,vec2(atan(r.y,r.x)*.31831,rr*.35)).r;
      float ring=smoothstep(.35,.55,rr)*(1.-smoothstep(.8,1.,rr));
      vec3 iris=c*mix(1.,.55+.95*fibre,ring*(1.-glint));
      iris*=1.+.55*smoothstep(-.1,.9,r.y)*smoothstep(.95,.5,abs(rr-.55)*1.6)*(1.-glint);
      vec3 white=c*vec3(.80,.775,.76);
      // Blood shows through toward the corners; the lid shades the top of the ball.
      float rim=smoothstep(.55,1.,max(abs(u*2.-1.),abs((y-top)/max(1.,bottom-top)*2.-1.)));
      white*=mix(vec3(1.),vec3(.93,.74,.70),rim*.8);
      c=mix(white,iris,disc);
      c*=mix(.42,1.,smoothstep(0.,26.,y-top));
      diffuseColor.rgb=mix(diffuseColor.rgb,c,rlEye);
      totalEmissiveRadiance+=vec3(.55)*glint*rlEye*(1.-rlClay);
      float ball=mix(1./150.,1./95.,1.-smoothstep(.75,1.15,rr));
      rlEyeOffset=vec3(d.x,-d.y,0.)*ball;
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
    vec3 w=rlAxes(), lean; vec2 pore, tone;
    rlTile(rlPores,rlPoint*${(1 / PORE_TILE).toFixed(3)},w,lean,pore);
    tone=texture2D(rlPores,(rlPoint.xy+rlPoint.z*vec2(.7,.45))*${(1 / (PORE_TILE * 5.3)).toFixed(3)}).ba;
    float live=1.-rlClay;
    vec3 slope=lean*.30;
    rlSoft=normalize(normal);
    rlOil=mix(.85,1.15,tone.y);
    rlCavity=mix(1.,pore.x,.22*live);
    vec3 form=vec3(0.);
    ${
      portrait
        ? `
      vec4 relief=texture2D(rlRelief,vMapUv);
      form=vec3(relief.x-.5,.5-relief.y,0.)*2.*rlFace*live*(1.-rlEye);
      slope*=1.-max(rlEye,rlInk);
      rlCavity*=mix(1.,relief.b,rlFace*live*(1.-rlEye));
      rlOil+=rlFace*(rlPaint.b*.9+rlPaint.r*1.5);
      slope=mix(slope,slope*.45,rlPaint.r*rlFace);
      rlSoft=normalize(rlSoft+rlBasis*form*.95);
      rlEyeN=normalize(normalize(normal)+rlBasis*rlEyeOffset);
      rlSoft=normalize(mix(rlSoft,rlEyeN,rlEye*.8));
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
    diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(luma),diffuseColor.rgb,.84)*(1.+.55*pow(1.-luma,6.)),calm);
    diffuseColor.rgb*=mix(1.,rlCavity,.3);
    roughnessFactor=clamp(.60-.11*(rlOil-1.),.36,.7);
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
// Strands hide it, and hair covers many layers of pixels, so it gets fewer.
const shadowTaps = `
#ifdef RL_HAIR
  #define RL_KEY_TAPS 5
  #define RL_SOFT_TAPS 3
#else
  #define RL_KEY_TAPS 9
  #define RL_SOFT_TAPS 5
#endif
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  #if defined( SHADOWMAP_TYPE_PCF )
    float rlShadowMap(int taps, sampler2DShadow map, vec2 size, float intensity, float bias, float radius, vec4 coord){
      coord.xyz/=coord.w; coord.z+=bias;
      if(any(lessThan(coord.xy,vec2(0.)))||any(greaterThan(coord.xy,vec2(1.)))||coord.z>1.) return 1.;
      float phi=interleavedGradientNoise(gl_FragCoord.xy)*PI2, sum=0.;
      for(int i=0;i<taps;i++) sum+=texture(map,vec3(coord.xy+vogelDiskSample(i,taps,phi)*radius/size,coord.z));
      return mix(1.,sum/float(taps),intensity);
    }
  #else
    #define rlShadowMap(taps,map,size,intensity,bias,radius,coord) getShadow(map,size,intensity,bias,radius,coord)
  #endif
#endif
`;

// GGX, wrapped diffuse and shadow colour are shared by the three lobes below.
const lighting = `
float rlGGX(vec3 L, vec3 V, vec3 N, float rough, float f0){
  vec3 H=normalize(L+V);
  float a=rough*rough, a2=a*a, nh=saturate(dot(N,H)), nl=saturate(dot(N,L)), nv=saturate(dot(N,V))+1e-4, vh=saturate(dot(V,H));
  float d=nh*nh*(a2-1.)+1.;
  float D=a2*RECIPROCAL_PI/(d*d);
  float vis=.5/(nl*sqrt(nv*nv*(1.-a2)+a2)+nv*sqrt(nl*nl*(1.-a2)+a2)+1e-4);
  return D*vis*(f0+(1.-f0)*pow(1.-vh,5.));
}
vec3 rlShade(float s, vec3 N, vec3 L, int index){
  float nl=dot(N,L);
  // The two softer lights double as ambient occlusion.
  if(index==1||index==2){ rlOpen+=mix(1.,s,smoothstep(.02,.45,nl)); rlOpenSum+=1.; }
  #ifdef RL_SKIN
    // Light bleeds across a shadow edge, and red travels furthest.
    s=mix(1.,s,smoothstep(-.12,.2,nl));
    return pow(vec3(s),vec3(.55,1.05,1.25));
  #else
    return vec3(s);
  #endif
}
void RE_Direct_Realistic(const in IncidentLight light, const in vec3 p, const in vec3 N, const in vec3 V, const in vec3 cc, const in PhysicalMaterial material, inout ReflectedLight result){
  vec3 L=light.direction;
  #ifdef RL_SKIN
    float broad=dot(rlSoft,L), fine=dot(N,L);
    vec3 nl=vec3(broad,mix(broad,fine,.55),mix(broad,fine,.8));
    vec3 wrap=vec3(.38,.16,.10);
    vec3 lit=saturate((nl+wrap)/(1.+wrap));
    lit=lit*lit*(1.6-.6*lit);
    lit=mix(lit,saturate(nl),.35);
    #ifdef RL_PORTRAIT
      lit=mix(lit,vec3(saturate(dot(rlEyeN,L)*.7+.3)),rlEye);
    #endif
    result.directDiffuse+=lit*light.color*BRDF_Lambert(material.diffuseContribution);
    float gloss=rlOil*rlCavity;
    float s=.62*rlGGX(L,V,N,material.roughness,.028)+.38*rlGGX(L,V,N,material.roughness*.62,.028);
    float spec=s*saturate(fine)*gloss;
    #ifdef RL_PORTRAIT
      spec*=1.-.85*rlInk;
      spec=mix(spec,rlGGX(L,V,rlEyeN,.11,.04)*saturate(dot(rlEyeN,L))*1.1,rlEye);
    #endif
    result.directSpecular+=spec*light.color*(1.-rlClay*.7);
  #elif defined( RL_HAIR )
    // Marschner's three paths with Scheuermann's shifted tangents.
    float nl=dot(N,L);
    vec3 H=normalize(L+V);
    vec3 t1=normalize(rlT+N*(.07+rlJitter*.22)), t2=normalize(rlT+N*(-.13+rlJitter*.30));
    float h1=dot(t1,H), h2=dot(t2,H);
    float r=pow(max(0.,1.-h1*h1),150.), trt=pow(max(0.,1.-h2*h2),17.);
    float facing=smoothstep(-.12,.45,nl);
    float fresnel=.045+.5*pow(1.-saturate(dot(V,H)),5.);
    vec3 tint=pow(max(material.diffuseColor,vec3(.004)),vec3(.62));
    float glitter=.55+.9*(rlJitter+.5);
    // Coloured hair keeps some of its hue even in the white highlight.
    vec3 gleam=mix(vec3(1.),tint/max(.05,max(tint.r,max(tint.g,tint.b))),.45);
    vec3 spec=(gleam*r*fresnel*1.6+tint*trt*.075*glitter)*facing;
    // Light entering from behind leaves through the tips with the hair's own colour.
    float back=pow(saturate(dot(V,-L)*.6+.4),4.)*(1.-saturate(nl));
    spec+=tint*back*.10*(1.-saturate(dot(N,V)));
    result.directSpecular+=spec*light.color*rlCavity*(1.-rlClay);
    float along=sqrt(max(0.,1.-pow2(dot(rlT,L))));
    float lit=mix(saturate(nl*.75+.25),along*saturate(nl*.5+.5),.35);
    result.directDiffuse+=lit*light.color*BRDF_Lambert(material.diffuseContribution);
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
    'directLight.color *= receiveShadow ? rlShade( dot( geometryNormal, directLight.direction ) < - 0.15 ? 0.0 : rlShadowMap( UNROLLED_LOOP_INDEX == 0 ? RL_KEY_TAPS : RL_SOFT_TAPS, $1 ), geometryNormal, directLight.direction, UNROLLED_LOOP_INDEX ) : vec3( 1.0 );',
  );
}

const ambient = `
  rlOpen=rlOpenSum>0.?(rlOpen-1.)/rlOpenSum:1.;
  float rlAmbient=mix(.34,1.,rlOpen)*mix(1.,rlCavity,.75);
  #if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM )
    #ifdef RL_SKIN
      iblIrradiance+=getIBLIrradiance(rlSoft)*pow(vec3(rlAmbient),vec3(.72,1.,1.1));
      radiance+=getIBLRadiance(geometryViewDir,geometryNormal,material.roughness)*rlAmbient*rlOil*.8;
      #ifdef RL_PORTRAIT
        radiance*=1.-max(rlEye,rlInk*.85);
        float wetFresnel=.035+.6*pow(1.-saturate(dot(rlEyeN,geometryViewDir)),5.);
        reflectedLight.indirectSpecular+=getIBLRadiance(geometryViewDir,rlEyeN,.07)*wetFresnel*rlEye*1.5*(1.-rlClay);
      #endif
    #elif defined( RL_HAIR )
      iblIrradiance+=getIBLIrradiance(geometryNormal)*rlAmbient;
      // Reflections stretch across the strands, not along them.
      vec3 bent=normalize(cross(cross(rlT,geometryViewDir),rlT));
      bent=normalize(mix(geometryNormal,bent,.55)+rlT*rlJitter*.35);
      radiance+=getIBLRadiance(geometryViewDir,bent,.38)*rlAmbient*rlAmbient*(.3+.8*(rlJitter+.5))*.55*sqrt(material.diffuseColor/max(.02,max(material.diffuseColor.r,max(material.diffuseColor.g,material.diffuseColor.b))))*(1.-rlClay);
    #else
      iblIrradiance+=getIBLIrradiance(rlSoftCloth)*rlAmbient;
      radiance+=getIBLRadiance(geometryViewDir,geometryNormal,material.roughness)*rlAmbient;
      float rimFuzz=pow(1.-saturate(dot(geometryNormal,geometryViewDir)),3.);
      reflectedLight.indirectSpecular+=iblIrradiance*RECIPROCAL_PI*rlFabric.y*rimFuzz*mix(vec3(.6),sqrt(material.diffuseColor),.7)*1.6;
    #endif
  #endif
  irradiance*=rlAmbient;
`;

/** Floor under the character: darker where the overhead light is blocked. */
export function groundContact(material: T.MeshStandardMaterial) {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = 'float rlContact=1.;\n' + insert(shader.fragmentShader, 'lights_fragment_begin', lightLoop())
      .replace('#include <shadowmap_pars_fragment>', () => `#include <shadowmap_pars_fragment>
        ${shadowTaps}
        vec3 rlShade(float s, vec3 N, vec3 L, int index){ if(index==2) rlContact=s; return vec3(s); }`)
      .replace('#include <opaque_fragment>', 'outgoingLight*=mix(.4,1.,rlContact);\n#include <opaque_fragment>');
  };
  material.customProgramCacheKey = () => 'morphora-realistic-floor-1';
  return material;
}

function insert(source: string, chunk: string, text: string) {
  const include = `#include <${chunk}>`;
  if (!source.includes(include)) throw Error('Unsupported shader: missing ' + chunk);
  return source.replace(include, () => text);
}

/** Bounding size in metres of the connected piece each vertex belongs to. Hair ties are far smaller than locks. */
function lockSizes(geometry: T.BufferGeometry) {
  const position = geometry.getAttribute('position'),
    index = geometry.index;
  const parent = new Uint32Array(position.count);
  const seen = new Map<string, number>();
  for (let i = 0; i < position.count; i++) {
    const key = [position.getX(i), position.getY(i), position.getZ(i)].map((c) => Math.round(c * 1e5)).join();
    parent[i] = seen.get(key) ?? i;
    if (parent[i] === i) seen.set(key, i);
  }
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

  function hook(material: T.MeshStandardMaterial, mesh: T.Mesh) {
    const kind = surfaceKind(material.name);
    const portrait = kind === 'skin' && !!material.map && !!mesh.geometry.getAttribute('uv');
    const blink = mesh.userData.blinkAtlas as string | undefined;
    const profile: PortraitProfile = root.getObjectByName('AlexBody') || blink === 'alex' ? 'alex' : 'anya';
    // The first Anya atlas is twice as tall and does not follow the shared layout.
    const mapped = portrait && blink !== 'anyaTall' && (blink !== undefined || !!mesh.geometry.getAttribute('_facezone'));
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
    if (kind === 'skin') uniforms.rlPores = detail('skin');
    if (mapped) {
      uniforms.rlRelief = own('relief-' + profile, () => dataTexture(portraitMaps(profile).relief, 'portrait_relief', false));
      uniforms.rlPigment = own('pigment-' + profile, () => dataTexture(portraitMaps(profile).pigment, 'portrait_pigment', false));
      uniforms.rlFibre = detail('strands');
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
    material.customProgramCacheKey = () => ['morphora-realistic-1', kind, mapped && profile, zone, composed, uv, hem, fray, base].join('|');
    material.onBeforeCompile = (shader, renderer) => {
      previous.call(material, shader, renderer);
      Object.assign(shader.uniforms, uniforms);
      const defines = [
        kind === 'skin' ? '#define RL_SKIN' : kind === 'hair' ? '#define RL_HAIR' : '#define RL_CLOTH',
        fray && '#define RL_FRAY',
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
  function uncomb(geometry: T.BufferGeometry) {
    geometry.dispose();
    geometry.deleteAttribute('rlStrand');
  }

  function comb(mesh: T.Mesh) {
    const geometry = mesh.geometry;
    const known = strands.get(mesh);
    if (known?.geometry === geometry) return;
    if (known) uncomb(known.geometry);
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
    },
    dispose() {
      for (const { restore } of hooked.values()) restore();
      for (const { geometry } of strands.values()) uncomb(geometry);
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
      flags.clear();
      hairCopies.clear();
      textures.clear();
    },
  };
}

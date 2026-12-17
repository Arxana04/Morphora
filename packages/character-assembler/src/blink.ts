import * as THREE from 'three';

type Side = 'left' | 'right' | 'both';
const times = [0, 25, 50, 80, 100, 130, 160, 200];
const weights = [0, 0.25, 0.7, 1, 1, 0.65, 0.25, 0];
// Hermite tangents in influence per millisecond, flat at both ends and the hold.
const slopes = [0, 0.013, 0.013, 0, 0, -0.012, -0.008, 0];
export function blinkWeight(phase: number) {
  if (!(phase > 0 && phase < 1)) return 0;
  const ms = phase * 200;
  const j = times.findIndex((t) => t >= ms),
    i = j - 1;
  const span = times[j]! - times[i]!,
    t = (ms - times[i]!) / span;
  return (
    THREE.MathUtils.lerp(weights[i]!, weights[j]!, t * t * (3 - 2 * t)) +
    span * t * (1 - t) * ((1 - t) * slopes[i]! - t * slopes[j]!)
  );
}

type Atlas = 'alex' | 'anya' | 'anyaTall';
const profiles = new Map<string, Atlas>([
  ['body_male_alex', 'alex'],
  ['body_male_alex_v2', 'alex'],
  ['body_female_anya', 'anyaTall'],
  ['body_female_anya_v2', 'anya'],
]);

// Work in the original 1024px portrait coordinates. Only the aperture changes.
// The iris, catchlights and shadow stay at their original UVs inside it.
function lids(profile: Atlas) {
  const wide = profile !== 'alex';
  return `
  #include <map_fragment>
  #ifdef USE_MAP
    float closure=vMapUv.x>.5?blinkLR.x:blinkLR.y;
    float x=min(vMapUv.x,1.-vMapUv.x)*1024.;
    float y=vMapUv.y*${profile === 'anyaTall' ? '2048.' : '1024.'};
    float feather=clamp(.55*fwidth(y),.8,6.);
    if((customEyes || closure>0.) && x>154. && x<456. && y>238. && y<456.) {
      float u=clamp((x-216.)/230.,0.,1.);
      float arch=4.*u*(1.-u);
      float corner=mix(${wide ? '315.' : '327.'},378.,u);
      float top=corner-arch*${wide ? '69.' : '42.'};
      float bottom=corner+arch*${wide ? '98.' : '76.'};
      // Keep the original cleanup mask while changing the visible aperture.
      float paintedTop=top;
      if(customEyes){
        float rise=${wide ? '66.' : '48.'};
        top=corner-rise*arch*(.78+.48*u);
        // One continuous, convex lower lid between the fixed corners.
        bottom=corner+${wide ? '94.' : '77.'}*arch;
      }
      if(sageEyes){
        top=corner-arch*${wide ? '59.' : '44.'};
        bottom=corner+arch*${wide ? '86.' : '70.'}*(1.38-.76*u);
      }
      if(emeraldEyes){
        top=corner-68.*arch*(.8+.4*u);
        bottom=corner+92.*arch*(1.42-.84*u);
      }
      if(sharedEyes.w>0.){
        top=corner-arch*sharedShape.y*62.*(.8+.4*u);
        bottom=corner+arch*sharedShape.y*83.*(1.3-.6*u);
      }
      float seam=mix(top,bottom,.87);
      float upper=mix(top,seam,closure);
      float lower=mix(bottom,seam,closure);
      float aa=feather;
      float gap=smoothstep(-aa,aa,min(y-upper,lower-y))*smoothstep(0.,2.*aa,lower-upper);
      // Leave the painted brows and cheek hatching outside the moving lids.
      float startY=${wide ? 'max(241.,paintedTop-64.)' : 'max(272.,paintedTop-55.)'};
      float endY=${wide ? 'min(454.,max(404.,470.-.006*pow(abs(x-316.),2.)))' : 'min(433.,max(394.,442.-.005*pow(abs(x-320.),2.)))'};
      // Keep the atlas fade below the rim, including the inner half.
      if(customEyes) endY=max(endY,bottom+7.);
      float region=smoothstep(startY-6.,startY,y)*(1.-smoothstep(endY,endY+6.,y));
      float taper=smoothstep(188.,224.,x)*(1.-smoothstep(380.,449.,x));
      float width=mix(${wide ? '12.' : '10.'},6.,closure)*taper;
      float lash=1.-smoothstep(width-aa,width+aa,abs(y-upper+width*.45));
      lash*=smoothstep(189.,218.,x)*(1.-smoothstep(437.,447.,x));
      // Outer lashes hinge on the outer canthus.
      float wing=clamp((x-${wide ? '165.' : '176.'})/${wide ? '58.' : '47.'},0.,1.);
      float wingY=mix(285.+closure*18.,upper-4.,wing);
      float tip=1.-smoothstep(wing*12.-aa,wing*12.+aa,abs(y-wingY));
      ${
        wide
          ? `
        float second=clamp((x-176.)/47.,0.,1.);
        float tipY=mix(260.+closure*24.,upper-12.,second);
        tip=max(tip,(1.-smoothstep(second*10.-aa,second*10.+aa,abs(y-tipY)))*smoothstep(176.,186.,x));
      `
          : ''
      }
      lash=max(lash,tip*smoothstep(164.,179.,x)*(1.-smoothstep(221.,240.,x)));
      float rim=(1.-smoothstep(2.-aa,2.+aa,abs(y-lower)))*arch*(1.-closure);
      vec3 skin=diffuse*vec3(1.,.638,.468);
      if(y>401. && x<278. && diffuseColor.b>.29*diffuse.b && diffuseColor.b<.51*diffuse.b && diffuseColor.g<.67*diffuse.g && diffuseColor.r>.84*diffuse.r) skin=diffuseColor.rgb;
      vec3 ink=diffuse*vec3(.019,.011,.032);
      float crease=(1.-smoothstep(1.,1.+aa,abs(y-upper+23.)))*arch*(1.-closure);
      vec3 lid=mix(skin,ink,.36*crease);
      lid=mix(lid,diffuseColor.rgb*(1.-.15*(1.-smoothstep(0.,20.,y-upper))),gap);
      lid=mix(lid,ink,max(lash,.78*rim));
      if(sharedEyes.w>0.){
        vec2 iris=(vec2(x,y)-vec2(338.,359.))/(vec2(57.,68.)*sharedShape);
        if(vMapUv.x>.5)iris.x=-iris.x;
        float r=length(iris);
        vec3 pigment=sharedEyes.rgb*(.38+smoothstep(-.5,.72,iris.y));
        pigment=mix(pigment,ink,1.-smoothstep(.31,.37,r)+smoothstep(.85,.94,r));
        pigment=mix(pigment,vec3(1.),1.-smoothstep(.12,.18,length(iris+vec2(.38,.36))));
        vec3 sclera=mix(vec3(.66,.63,.66),vec3(1.),smoothstep(0.,28.,y-upper));
        lid=mix(lid,mix(pigment,sclera,smoothstep(.98,1.02,r)),gap);
        lid=mix(lid,ink,max(lash,rim));
      }else if(emeraldEyes){
        vec2 iris=(vec2(x,y)-vec2(339.,359.))/vec2(59.,70.);
        if(vMapUv.x>.5) iris.x=-iris.x;
        float r=length(iris);
        float edge=aa/59.;
        ink=vec3(.002,.001,.004);
        vec3 green=mix(vec3(.025,.13,.086),vec3(.05,.27,.15),smoothstep(-.9,.6,iris.y));
        float crescent=smoothstep(.39-edge,.39+edge,r)*(1.-smoothstep(.79-edge,.79+edge,r))*smoothstep(-.13,.04,iris.y);
        green=mix(green,vec3(.16,.62,.29),crescent);
        green=mix(green,ink,max(1.-smoothstep(.22-edge,.22+edge,r),smoothstep(.89-edge,.89+edge,r)));
        float shine=min(length(iris-vec2(-.46,-.38))-.20,length(iris-vec2(.51,.37))-.12);
        shine=min(shine,length(iris-vec2(.44,-.35))-.05);
        green=mix(green,vec3(.96,1.,.97),1.-smoothstep(-edge,edge,shine));
        vec3 white=mix(vec3(.49,.45,.48),vec3(.97),smoothstep(15.-aa,15.+aa,y-upper));
        lid=mix(skin,mix(green,white,smoothstep(1.-edge,1.+edge,r)),gap);
        float lashes=max(lash,rim);
        for(int i=0;i<3;i++){
          float k=float(i);
          float t=(247.+k*19.-x)/32.;
          float d=abs(y-upper+5.+25.*t*t*(1.-closure));
          lashes=max(lashes,(1.-smoothstep(6.*(1.-t)-aa,6.*(1.-t)+aa,d))*smoothstep(0.,.24,t)*(1.-smoothstep(.9,1.,t)));
        }
        lid=mix(lid,ink,lashes);
      } else if(sageEyes){
        vec2 iris=(vec2(x,y)-vec2(333.,${wide ? '360.' : '366.'}))/vec2(55.,${wide ? '69.' : '55.'});
        if(vMapUv.x>.5) iris.x=-iris.x;
        float r=length(iris);
        float edge=aa/55.;
        ink=vec3(.016,.013,.014);
        float shade=smoothstep(-.51-edge,-.51+edge,iris.y-.31*iris.x*iris.x);
        vec3 green=mix(vec3(.065,.118,.089),vec3(.269,.392,.305),shade);
        green=mix(green,vec3(.012,.032,.019),smoothstep(.93-edge,.93+edge,r));
        green=mix(ink,green,smoothstep(.25-edge,.25+edge,r));
        green=mix(green,vec3(.98),1.-smoothstep(.052-edge,.052+edge,length(iris-vec2(.16,-.15))));
        vec3 paint=mix(green,vec3(.85,.82,.82),smoothstep(1.-edge,1.+edge,r));
        lid=mix(skin,paint,gap);
        float stroke=mix(7.,4.,closure)*(1.-smoothstep(.25,1.,u));
        float line=(1.-smoothstep(stroke-aa,stroke+aa,abs(y-upper+stroke*.7)))*smoothstep(211.,217.,x);
        float wingT=clamp((216.-x)/35.,0.,1.);
        float flick=(1.-smoothstep(aa,aa+8.*(1.-wingT),abs(y-upper+5.+18.*wingT)))*smoothstep(181.,188.,x)*(1.-smoothstep(216.,221.,x));
        lid=mix(lid,ink,max(max(line,flick),rim*.8));
      } else if(customEyes){
        // Portrait UVs run from outer to inner corner on both halves.
        // Keep the catchlight on screen left and clip all paint with the lids.
        // Fixed open-lid midpoints at x=340, independent of blink weight.
        vec2 iris=(vec2(x,y)-vec2(340.,${wide ? '362.' : '368.'}))/vec2(58.,${wide ? '67.' : '56.'});
        if(vMapUv.x>.5) iris.x=-iris.x;
        float r=length(iris);
        float edge=aa/58.;
        ink=vec3(.002,.004,.008);
        vec3 white=mix(vec3(.49,.48,.46),vec3(1.,.99,.97),smoothstep(19.-aa,19.+aa,y-upper));
        vec3 blue=mix(vec3(.005,.026,.074),vec3(.022,.106,.224),smoothstep(-.9,.7,iris.y));
        float arc=smoothstep(.42-edge,.42+edge,r)*(1.-smoothstep(.78-edge,.78+edge,r));
        arc*=smoothstep(.04-edge,.04+edge,iris.y+.12*iris.x);
        blue=mix(blue,vec3(.12,.29,.48),arc);
        blue=mix(blue,ink,max(smoothstep(.86-edge,.86+edge,r),1.-smoothstep(.17-edge,.17+edge,r)));
        blue=mix(blue,vec3(.94,1.,1.),1.-smoothstep(.14-edge,.14+edge,length(iris+vec2(.51,.29))));
        vec3 paint=mix(blue,white,smoothstep(1.-edge,1.+edge,r));
        lid=mix(skin,paint,gap);
        float stroke=mix(8.,4.,closure)*(1.-smoothstep(.67,1.,u));
        float line=1.-smoothstep(stroke-aa,stroke+aa,abs(y-upper+stroke*.55));
        line*=smoothstep(210.,218.,x)*(1.-smoothstep(437.,446.,x));
        lid=mix(lid,ink,max(line,rim));
      }
      diffuseColor.rgb=mix(diffuseColor.rgb,lid,region*(customEyes?1.:smoothstep(0.,.12,closure)));
    }
  #endif`;
}

export class FacialAnimation {
  automatic = true;
  suppressed = false;
  duration = 0.2;
  interval: [number, number] = [2.5, 6];
  doubleChance = 0.065;
  manual = { left: 0, right: 0 };
  private remaining = 0;
  private phase = 0;
  private active: Side | null = null;
  private repeat = false;
  private sharedEyes={value:new THREE.Vector4(0,0,0,0)};
  private sharedShape={value:new THREE.Vector2(1,1)};
  setSharedEyes(color:string,width:number,height:number){
    const c=new THREE.Color(color);
    this.sharedEyes.value.set(c.r,c.g,c.b,1);
    this.sharedShape.value.set(width,height);
    this.customEyes.value=true;
  }
  private customEyes = { value: false };
  private sageEyes = { value: false };
  private emeraldEyes = { value: false };
  setEyeStyle(style: 'original' | 'azure' | 'sage' | 'emerald' | 'sakuraJade' = 'original') {
    this.customEyes.value = this.sharedEyes.value.w>0 || style !== 'original' && style !== 'sakuraJade';
    this.emeraldEyes.value = style === 'emerald';
    this.sageEyes.value = style === 'sage';
  }
  private uniform = { value: new THREE.Vector2() };
  private bindings: ((left: number, right: number) => void)[] = [];
  private paints = new Map<THREE.Material, Atlas>();
  private restore: (() => void)[] = [];

  constructor(
    root: THREE.Object3D,
    assetId = '',
    private random = Math.random,
  ) {
    const atlas = profiles.get(assetId);
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const dict = mesh.morphTargetDictionary,
        values = mesh.morphTargetInfluences;
      if (dict && values && (dict.blinkLeft !== undefined || dict.blinkRight !== undefined)) {
        for (const side of ['Left', 'Right'] as const) {
          const index = dict['blink' + side];
          if (index === undefined) continue;
          const squint = dict['squint' + side];
          this.bindings.push((l, r) => {
            const residual = 1 - THREE.MathUtils.clamp(values[squint ?? -1] ?? 0, 0, 1);
            values[index] = (side === 'Left' ? l : r) * residual;
          });
        }
        return;
      }
      const profile = mesh.userData.blinkAtlas ?? mesh.parent?.userData.blinkAtlas ?? atlas;
      if (!['anya', 'anyaTall', 'alex'].includes(profile)) return;
      for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        if (mat.name !== 'mat_body_skin' || !(mat as THREE.MeshStandardMaterial).map) continue;
        mesh.userData.blinkAtlas = profile;
        this.paints.set(mat, profile);
      }
    });
    this.attachMaterials();
    this.reset();
  }
  // Reattach after a renderer installs its own material hooks.
  attachMaterials() {
    for (const restore of this.restore) restore();
    this.restore = [];
    for (const [mat, profile] of this.paints) {
      const previous = mat.onBeforeCompile,
        key = mat.customProgramCacheKey;
      const cache = key.call(mat);
      mat.customProgramCacheKey = () => cache + '-blink-' + profile;
      const compile = (
        shader: THREE.WebGLProgramParametersWithUniforms,
        renderer: THREE.WebGLRenderer,
      ) => {
        previous.call(mat, shader, renderer);
        shader.uniforms.blinkLR = this.uniform;
        shader.uniforms.emeraldEyes = this.emeraldEyes;
        shader.uniforms.sageEyes = this.sageEyes;
        shader.uniforms.sharedEyes=this.sharedEyes;
        shader.uniforms.sharedShape=this.sharedShape;
        shader.uniforms.customEyes = this.customEyes;
        shader.fragmentShader =
          'uniform vec4 sharedEyes; uniform vec2 sharedShape; uniform bool customEyes, sageEyes, emeraldEyes; uniform vec2 blinkLR;\n' +
          shader.fragmentShader.replace('#include <map_fragment>', lids(profile));
      };
      mat.onBeforeCompile = compile;
      mat.needsUpdate = true;
      this.restore.push(() => {
        if (mat.onBeforeCompile !== compile) return;
        mat.onBeforeCompile = previous;
        mat.customProgramCacheKey = key;
        mat.needsUpdate = true;
      });
    }
  }
  get closure() { return this.uniform.value; }
  get state() {
    return !this.active
      ? 'waiting'
      : this.phase < 0.4
        ? 'closing'
        : this.phase < 0.5
          ? 'closed'
          : 'opening';
  }
  private schedule() {
    const [min, max] = this.interval;
    this.remaining = Math.max(0.05, THREE.MathUtils.lerp(min, max, this.random()));
  }
  reset() {
    this.active = null;
    this.repeat = false;
    this.phase = 0;
    this.manual.left = this.manual.right = 0;
    this.schedule();
    this.apply();
  }
  blink(side: Side = 'both') {
    if (this.active) return;
    this.active = side;
    this.phase = 0;
    this.repeat = false;
  }
  private apply() {
    const weight = blinkWeight(this.phase);
    const mix = (v: number, side: Side) =>
      THREE.MathUtils.lerp(
        THREE.MathUtils.clamp(v, 0, 1),
        1,
        this.active === 'both' || this.active === side ? weight : 0,
      );
    const l = mix(this.manual.left, 'left'),
      r = mix(this.manual.right, 'right');
    this.uniform.value.set(l, r);
    for (const bind of this.bindings) bind(l, r);
  }
  update(dt: number) {
    if (!Number.isFinite(dt) || dt < 0) return;
    const duration = Math.max(0.02, this.duration);
    while (dt > 0) {
      if (!this.active) {
        if (!this.automatic || this.suppressed) break;
        if (dt < this.remaining) {
          this.remaining -= dt;
          break;
        }
        dt -= this.remaining;
        this.active = 'both';
        this.repeat = !this.repeat && this.random() < this.doubleChance;
      }
      const rest = (1 - this.phase) * duration;
      if (dt + 1e-10 < rest) {
        this.phase += dt / duration;
        break;
      }
      dt -= rest;
      this.active = null;
      this.phase = 0;
      if (this.repeat) this.remaining = 0.09 + this.random() * 0.09;
      else this.schedule();
    }
    this.apply();
  }
  dispose() {
    this.reset();
    for (const restore of this.restore) restore();
    this.restore = [];
    this.bindings = [];
    this.paints.clear();
  }
}

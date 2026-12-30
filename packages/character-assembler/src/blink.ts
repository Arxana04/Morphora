import { drawOceanEyes, oceanEyes } from './oceanEyes.js';
import { faceDesignSchema } from '@character-studio/shared-types';
import { ashEyes, ashIrisPlacement, ashIrisRadii, ashLids } from './ashEyes.js';
import * as THREE from 'three';
import type { FaceDesign, FacePose } from '@character-studio/shared-types';
import { BROW_ARCH, planFace, portraitSkin, type FacePlan } from './facePaint.js';
import { faceRigPaint, faceRigPars, faceShapes, faceUniforms, setFaceUniforms } from './faceRig.js';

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
function lids(profile: Atlas, composed: boolean) {
  const calm = composed && profile === 'alex';
  const wide = profile !== 'alex';
  return `
  #include <map_fragment>
  #ifdef USE_MAP
    float closure=vMapUv.x>.5?blinkLR.x:blinkLR.y;
    float x=min(vMapUv.x,1.-vMapUv.x)*1024.;
    float y=vMapUv.y*${profile === 'anyaTall' ? '2048.' : '1024.'};
    // A shaped face moves the painted eye. Animate the lids where it was drawn.
    float browClear=1.,lashSize=1.,wingEnd=164.;
    if(faceShift>0.) {
      vec2 p=vec2(x,y);
      lashSize=faceLash.x; wingEnd=mix(212.,164.,faceLash.y);
      vec2 b=faceBrowAt.xy+vec2(dot(faceBrow.xy,p-faceBrowAt.zw),dot(faceBrow.zw,p-faceBrowAt.zw));
      // A straightened or thicker brow reaches lower. Stay tight to it: it may sit right on the lid.
      b.y-=faceBrowReach.x*max(0.,1.-pow((b.x-318.)/136.,2.))+(faceBrowReach.y${wide ? '-13.' : ''})*smoothstep(200.,280.,b.x);
      browClear=smoothstep(-2.,4.,b.y-240.-.375*max(0.,b.x-320.));
      p=faceEyeAt.xy+vec2(dot(faceEye.xy,p-faceEyeAt.zw),dot(faceEye.zw,p-faceEyeAt.zw));
      x=p.x; y=p.y;
    }
    ${profile==='alex'?`
    if(oceanProfile>0.5){
      // Neutral ink is already in the exported portrait. During movement,
      // sample the same artwork in local eye space after the rig warp.
      if(oceanMoving>0.5 && x>150. && x<476. && y>272. && y<462.){
        vec2 uv=vec2((vMapUv.x>.5?1024.-x:x)-128.,y-272.)/vec2(768.,192.);
        float coverage=smoothstep(272.,278.,y)*(1.-smoothstep(451.,462.,y));
        diffuseColor.rgb=mix(diffuseColor.rgb,diffuse*texture2D(oceanInk,uv).rgb,coverage*browClear);
      }
    } else ${ashLids}`:''} {
    // Portrait eyes are painted. Offset only the aperture interior, keeping the lash fixed.
    vec2 iris = vec2((x-327.)/87.,(y-354.)/52.);
    float pupil = 1.-smoothstep(.54,1.,length(iris));
    if(pupil>0. && dot(eyeLook,eyeLook)>0.) {
      vec2 gazeUV=vMapUv-eyeLook*vec2(.015,.009)*pupil;
      diffuseColor.rgb=diffuse*texture2D(map,gazeUV).rgb;
    }
    float feather=clamp(.55*fwidth(y),.8,6.);
    if(closure>0. && x>154. && x<456. && y>238. && y<456.) {
      float u=clamp(${calm ? '(x-199.)/251.' : '(x-216.)/230.'},0.,1.);
      float arch=4.*u*(1.-u);
      float corner=mix(${wide ? '315.' : calm ? '317.' : '327.'},378.,u);
      float top=corner-arch*${wide ? '69.' : calm ? '19.' : '42.'};
      float bottom=corner+arch*${wide ? '98.' : calm ? '78.' : '76.'};
      // A raised cheek supports the lower lid and curves the closed seam.
      bottom-=arch*${profile === 'anyaTall' ? '0.' : 'frEye.y'}*${wide ? '15.' : '10.'};
      float joy=${profile === 'anyaTall' ? '0.' : 'frEye.y'};
      float seam=mix(mix(top,bottom,.87),mix(338.,363.,u)-arch*36.,joy);
      float upper=mix(top,seam,closure);
      float lower=mix(bottom,seam,closure);
      float aa=feather;
      float gap=smoothstep(-aa,aa,min(y-upper,lower-y))*smoothstep(0.,2.*aa,lower-upper);
      // Leave the painted brows and cheek hatching outside the moving lids.
      float startY=${wide ? 'max(241.,top-64.)' : 'max(272.,top-55.)'};
      float endY=${wide ? 'min(454.,max(404.,470.-.006*pow(abs(x-316.),2.)))' : 'min(433.,max(394.,442.-.005*pow(abs(x-320.),2.)))'};
      float region=smoothstep(startY-6.,startY,y)*(1.-smoothstep(endY,endY+6.,y));
      float taper=smoothstep(188.,224.,x)*(1.-smoothstep(380.,449.,x));
      float width=mix(${wide ? '12.' : '10.'}*lashSize,6.*mix(1.,lashSize,.5),closure)*taper;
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
      lash=max(lash,tip*smoothstep(wingEnd,wingEnd+15.,x)*(1.-smoothstep(221.,240.,x)));
      float rim=(1.-smoothstep(2.-aa,2.+aa,abs(y-lower)))*arch*(1.-closure);
      vec3 skin=diffuse*vec3(1.,.638,.468);
      if(y>401. && x<278. && diffuseColor.b>.29*diffuse.b && diffuseColor.b<.51*diffuse.b && diffuseColor.g<.67*diffuse.g && diffuseColor.r>.84*diffuse.r) skin=diffuseColor.rgb;
      vec3 ink=diffuse*vec3(.019,.011,.032);
      float crease=(1.-smoothstep(1.,1.+aa,abs(y-upper+23.)))*arch*(1.-closure);
      vec3 lid=mix(skin,ink,.36*crease);
      lid=mix(lid,diffuseColor.rgb*(1.-.15*(1.-smoothstep(0.,20.,y-upper))),gap);
      lid=mix(lid,ink,max(lash,.78*rim));
      // A scar over the eye crosses the closed lid too.
      float scarred=(vMapUv.x>.5?faceScar.x:faceScar.y)*(1.-smoothstep(5.-aa,5.+aa,abs(x-mix(320.,311.,clamp((y-262.)/200.,0.,1.)))));
      lid=mix(lid,faceScarColor,scarred*(1.-gap)*smoothstep(.6,1.,closure));
      diffuseColor.rgb=mix(diffuseColor.rgb,lid,region*browClear*smoothstep(0.,.12,closure));
    }
    }
  #endif`;
}

export class FacialAnimation {
  static supportsBlink(mesh: THREE.Mesh) {
    const dict = mesh.morphTargetDictionary;
    if (dict && mesh.morphTargetInfluences && (dict.blinkLeft !== undefined || dict.blinkRight !== undefined))
      return true;
    const atlas = mesh.userData.blinkAtlas ?? mesh.parent?.userData.blinkAtlas;
    return ['anya', 'anyaTall', 'alex'].includes(atlas) && [mesh.material].flat().some(
      mat => mat.name === 'mat_body_skin' && !!(mat as THREE.MeshStandardMaterial).map,
    );
  }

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
  readonly gaze = new THREE.Vector2();
  private expressionMeshes: THREE.Mesh[] = [];
  express(
    channel:
      | 'smile'
      | 'frown'
      | 'jawOpen'
      | 'mouthClose'
      | 'browUp'
      | 'browDown'
      | 'visemeO'
      | 'visemeM',
    value: number,
  ) {
    if (!Number.isFinite(value)) return;
    for (const mesh of this.expressionMeshes) {
      const index = mesh.morphTargetDictionary?.[channel];
      if (index !== undefined && mesh.morphTargetInfluences)
        mesh.morphTargetInfluences[index] = THREE.MathUtils.clamp(value, 0, 1);
    }
  }
  private readonly alexMeshes: THREE.Mesh[] = [];
  private uniform = { value: new THREE.Vector2() };
  private readonly rig = faceUniforms();
  private readonly held = { left: 0, right: 0 };
  private shapes: { values: number[]; index: number; name: (typeof faceShapes)[number] }[] = [];
  /** Holds an expression. Blinks still run on top of it. */
  pose(face: FacePose = {}) {
    setFaceUniforms(this.rig, face);
    this.gaze.set(face.lookX ?? 0, -(face.lookY ?? 0));
    const squint = 0.36 * (face.eyeSquint ?? 0);
    this.held.left = Math.max(squint, face.eyeCloseLeft ?? 0);
    this.held.right = Math.max(squint, face.eyeCloseRight ?? 0);
    for (const { values, index, name } of this.shapes) values[index] = face[name] ?? 0;
    if (this.expressionMeshes.length) {
      const corner = ((face.mouthSmileLeft ?? 0) + (face.mouthSmileRight ?? 0)) / 2, brow = ((face.browRaiseLeft ?? 0) + (face.browRaiseRight ?? 0)) / 2;
      this.express('smile', Math.max(0, corner));
      this.express('frown', Math.max(0, -corner));
      // The jaw bone already drops the chin. This shape only parts the lips.
      this.express('jawOpen', (face.mouthOpen ?? 0) * 0.6);
      this.express('visemeO', Math.max(0, -(face.mouthWide ?? 0)));
      this.express('browUp', Math.max(0, brow, face.browInnerUp ?? 0));
      this.express('browDown', Math.max(0, -brow, face.browFrown ?? 0));
    }
    this.apply();
  }
  private oceanDesign?: FaceDesign;
  private oceanKey = '';
  private shift = {
    oceanProfile: { value: 0 },
    oceanMoving: { value: 0 },
    oceanInk: { value: null as THREE.CanvasTexture | null },
    ashProfile: { value: 0 },
    ashPlacement: { value: new THREE.Vector3(...ashIrisPlacement({})) },
    ashRadii: { value: new THREE.Vector2(...ashIrisRadii({})) },
    faceShift: { value: 0 },
    faceEye: { value: new THREE.Vector4() },
    faceEyeAt: { value: new THREE.Vector4() },
    faceBrow: { value: new THREE.Vector4() },
    faceBrowAt: { value: new THREE.Vector4() },
    faceBrowReach: { value: new THREE.Vector2() },
    faceLash: { value: new THREE.Vector2(1, 1) },
    faceScar: { value: new THREE.Vector2() },
    faceScarColor: { value: new THREE.Color() },
  };
  /** Eyes a design keeps shut. Blinks and manual lids act on top. */
  private readonly shut = { left: 0, right: 0 };
  wear(design: FaceDesign | undefined) {
    this.oceanDesign = this.alexMeshes.length && design?.eyeStyle === oceanEyes.id ? design : undefined;
    this.shift.oceanProfile.value = Number(!!this.oceanDesign);
    this.oceanKey = '';
    const ash=this.alexMeshes.length>0 && design?.eyeStyle===ashEyes.id;
    this.shift.ashProfile.value = Number(ash);
    if (ash) {
      this.shift.ashRadii.value.set(...ashIrisRadii(design ?? {}));
      this.shift.ashPlacement.value.set(...ashIrisPlacement(design ?? {}));
    }
    for (const mesh of this.alexMeshes) {
      delete mesh.userData.oceanDesign;
      if (ash) {
        mesh.userData.eyeStyle = ashEyes.id;
        mesh.userData.ashPlacement = this.shift.ashPlacement.value.toArray();
        mesh.userData.ashRadii = this.shift.ashRadii.value.toArray();
      } else {
        delete mesh.userData.eyeStyle;
        delete mesh.userData.ashPlacement;
        delete mesh.userData.ashRadii;
        if (this.oceanDesign) {
          mesh.userData.eyeStyle = oceanEyes.id;
          mesh.userData.oceanDesign = { ...this.oceanDesign };
        }
      }
    }
    const on = (side: string | undefined, own: 'left' | 'right') => Number(side === 'both' || side === own);
    this.shut.left = on(design?.eyesClosed, 'left');
    this.shut.right = on(design?.eyesClosed, 'right');
    const scars = design?.marks?.filter((mark) => mark.kind === 'eyeScar') ?? [];
    this.shift.faceScar.value.set(Math.max(0, ...scars.map((m) => on(m.side, 'left'))), Math.max(0, ...scars.map((m) => on(m.side, 'right'))));
    if (scars.length) this.shift.faceScarColor.value.set(scars.at(-1)!.color);
    this.apply();
  }
  /** Keeps painted lids and gaze on eyes a face design has moved. */
  followFace(plan: FacePlan | null) {
    this.shift.faceShift.value = plan ? 1 : 0;
    if (!plan) {
      this.rig.frPlace.value.set(1, 1, 0, 0);
      return;
    }
    const [wide, , , tall] = plan.mouth.inverse;
    this.rig.frPlace.value.set(wide, tall, 26 * plan.mouthCurve * Math.max(1, 1 / wide), 0);
    this.shift.faceEye.value.fromArray(plan.eye.inverse);
    this.shift.faceEyeAt.value.set(...plan.eye.source, ...plan.eye.target);
    this.shift.faceBrow.value.fromArray(plan.brow.inverse);
    this.shift.faceBrowAt.value.set(...plan.brow.source, ...plan.brow.target);
    this.shift.faceLash.value.set(plan.lash, plan.wing);
    this.shift.faceBrowReach.value.set(BROW_ARCH * plan.browFlat, 13 * Math.max(0, plan.browThick - 1) - 17 * plan.browFlat);
  }
  private bindings: ((left: number, right: number) => void)[] = [];
  private paints = new Map<THREE.Material, Atlas>();
  private restore: (() => void)[] = [];

  constructor(
    root: THREE.Object3D,
    assetId = '',
    private random = Math.random,
    private composed = false,
  ) {
    const atlas = profiles.get(assetId);
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (mesh.userData.head || mesh.userData.expressions) this.expressionMeshes.push(mesh);
      for (const name of faceShapes) {
        const index = mesh.morphTargetDictionary?.[name];
        if (index !== undefined && mesh.morphTargetInfluences) this.shapes.push({ values: mesh.morphTargetInfluences, index, name });
      }
      const dict = mesh.morphTargetDictionary,
        values = mesh.morphTargetInfluences;
      if (
        dict &&
        values &&
        (dict.blinkLeft !== undefined || dict.blinkRight !== undefined)
      ) {
        for (const side of ['Left', 'Right'] as const) {
          const index = dict['blink' + side];
          if (index === undefined) continue;
          const squint = dict['squint' + side];
          this.bindings.push((l, r) => {
            const residual =
              1 - THREE.MathUtils.clamp(values[squint ?? -1] ?? 0, 0, 1);
            values[index] = (side === 'Left' ? l : r) * residual;
          });
        }
        return;
      }
      const profile =
        mesh.userData.blinkAtlas ?? mesh.parent?.userData.blinkAtlas ?? atlas;
      if (!['anya', 'anyaTall', 'alex'].includes(profile)) return;
      for (const mat of Array.isArray(mesh.material)
        ? mesh.material
        : [mesh.material]) {
        if (
          mat.name !== 'mat_body_skin' ||
          !(mat as THREE.MeshStandardMaterial).map
        )
          continue;
        mesh.userData.blinkAtlas = profile;
        if(profile==='alex'){
          this.alexMeshes.push(mesh);
          if (mesh.userData.eyeStyle === oceanEyes.id) {
            const saved = faceDesignSchema.safeParse(mesh.userData.oceanDesign);
            if (saved.success && saved.data.eyeStyle === oceanEyes.id) {
              this.oceanDesign = saved.data;
              this.shift.oceanProfile.value = 1;
              this.followFace(planFace(saved.data));
            }
          }
          if (mesh.userData.eyeStyle === ashEyes.id) {
            this.shift.ashProfile.value = 1;
            const {ashPlacement, ashRadii} = mesh.userData;
            if (Array.isArray(ashPlacement) && ashPlacement.length === 3 && ashPlacement.every(Number.isFinite))
              this.shift.ashPlacement.value.fromArray(ashPlacement);
            if (Array.isArray(ashRadii) && ashRadii.length === 2 && ashRadii.every(n => Number.isFinite(n) && n > 0))
              this.shift.ashRadii.value.fromArray(ashRadii);
          }
        }
        if (this.composed) mesh.userData.blinkComposed = true;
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
      mat.customProgramCacheKey = () => cache + '-blink-' + profile + (this.composed ? '-composed' : '') + (profile === 'anyaTall' ? '' : '-rig');
      const compile = (
        shader: THREE.WebGLProgramParametersWithUniforms,
        renderer: THREE.WebGLRenderer,
      ) => {
        previous.call(mat, shader, renderer);
        shader.uniforms.blinkLR = this.uniform;
        shader.uniforms.eyeLook = { value: this.gaze };
        Object.assign(shader.uniforms, this.shift);
        shader.fragmentShader =
          (profile === 'alex' ? 'uniform sampler2D oceanInk; uniform float oceanProfile, oceanMoving;\n' : '') +
          'uniform vec2 eyeLook; uniform vec2 blinkLR; uniform float ashProfile; uniform vec2 ashRadii; uniform vec3 ashPlacement; uniform float faceShift; uniform vec4 faceEye,faceEyeAt,faceBrow,faceBrowAt; uniform vec2 faceBrowReach,faceLash,faceScar; uniform vec3 faceScarColor;\n' +
          shader.fragmentShader.replace(
            '#include <map_fragment>',
            lids(profile, this.composed) + (profile === 'anyaTall' ? '' : faceRigPaint),
          );
        if (profile === 'anyaTall') return;
        Object.assign(shader.uniforms, this.rig);
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <uv_pars_fragment>', '#include <uv_pars_fragment>\n' + faceRigPars(profile))
          .replace(/void main\(\)\s*\{/, (main) => main + '\n#ifdef USE_MAP\n  frUv=frWarp(frSource());\n#endif\n');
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
    this.remaining = Math.max(
      0.05,
      THREE.MathUtils.lerp(min, max, this.random()),
    );
  }
  reset() {
    this.pose();
    for (const channel of [
      'smile',
      'frown',
      'jawOpen',
      'mouthClose',
      'browUp',
      'browDown',
      'visemeO',
      'visemeM',
    ] as const)
      this.express(channel, 0);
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
  // A small, lazily allocated portrait strip uses the existing blink weights.
  // No per-frame painting or texture uploads while the expression is held.
  private paintOcean(left: number, right: number) {
    const design = this.oceanDesign;
    const { x: gazeX, y: gazeY } = this.gaze;
    const wide = this.rig.frEye.value.x;
    const smile = Math.max(0, (this.rig.frMouth.value.x + this.rig.frMouth.value.y) / 2);
    const moving = !!(left || right || gazeX || gazeY || wide || smile);
    this.shift.oceanMoving.value = 0;
    if (!design || !moving || typeof document === 'undefined') return;
    let map = this.shift.oceanInk.value;
    if (!map) {
      const canvas = document.createElement('canvas');
      canvas.width = 768;
      canvas.height = 192;
      map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      map.flipY = false;
      map.generateMipmaps = false;
      map.minFilter = THREE.LinearFilter;
      this.shift.oceanInk.value = map;
    }
    this.shift.oceanMoving.value = 1;
    const key = [left,right,gazeX,gazeY,wide,smile].join(',');
    if (key === this.oceanKey) return;
    const ctx = (map.image as HTMLCanvasElement).getContext('2d')!;
    ctx.setTransform(1,0,0,1,-128,-272);
    ctx.fillStyle = portraitSkin;
    ctx.fillRect(128,272,768,192);
    drawOceanEyes(ctx,design,{left,right,gazeX,gazeY,wide,smile});
    map.needsUpdate = true;
    this.oceanKey = key;
  }
  private apply() {
    const weight = blinkWeight(this.phase);
    const mix = (v: number, side: Side) =>
      THREE.MathUtils.lerp(
        THREE.MathUtils.clamp(v, 0, 1),
        1,
        this.active === 'both' || this.active === side ? weight : 0,
      );
    const l = Math.max(this.shut.left, mix(Math.max(this.held.left, this.manual.left), 'left')),
      r = Math.max(this.shut.right, mix(Math.max(this.held.right, this.manual.right), 'right'));
    this.uniform.value.set(l, r);
    this.paintOcean(l, r);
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
    this.expressionMeshes = [];
    this.shapes = [];
    this.shift.oceanInk.value?.dispose();
    this.shift.oceanInk.value = null;
    this.oceanDesign = undefined;
    this.alexMeshes.length=0;
    this.paints.clear();
  }
  get performanceSupport() {
    return {
      blink: this.bindings.length >= 2 || this.paints.size > 0,
      smile: this.paints.size > 0 || this.shapes.some(s => s.name === 'mouthSmileLeft') ||
        this.expressionMeshes.some(m => m.morphTargetDictionary?.smile !== undefined),
    };
  }
}

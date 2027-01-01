import { eyeContours, resolveContour } from './eyeContours.js';
import { resolveEyelids } from './eyelids.js';
import * as THREE from 'three';
import type { FaceAnatomy } from './facialBinding.js';
import { drawOceanEyes, oceanEyes } from './oceanEyes.js';
import { faceDesignSchema, resolveFacialActions, type FaceDesign, type FacePose } from '@character-studio/shared-types';
import { ashEyes, ashIrisPlacement, ashIrisRadii, ashLids } from './ashEyes.js';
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
        // Keep the painted cheek and scar ends outside the animated aperture.
        float bottom=mix(400.,440.,smoothstep(220.,320.,x));
        float coverage=smoothstep(302.,310.,y)*(1.-smoothstep(bottom-6.,bottom,y));
        diffuseColor.rgb=mix(diffuseColor.rgb,diffuse*texture2D(oceanInk,uv).rgb,coverage*browClear);
      }
    } else ${ashLids}`:''} {
    float feather=clamp(.55*fwidth(y),.8,6.);
    float activity=max(max(lidActivity,closure),abs(eyeLook.x));
    if(activity>0. && x>154. && x<465. && y>238. && y<456.) {
      float u=clamp((x-lidSpan.x)/lidSpan.y,0.,1.);
      int start=vMapUv.x>.5?0:17;
      int i=min(15,int(u*16.));
      vec4 margins=mix(lidPoints[start+i],lidPoints[start+i+1],u*16.-float(i));
      float arch=4.*u*(1.-u);
      float top=margins.x, bottom=margins.y, seam=margins.z;
      float corner=mix(lidPoints[start].x,lidPoints[start+16].x,u);
      // Move the sampled pigment rigidly. The resolved margins mask it afterwards.
      vec3 pigment=diffuseColor.rgb;
      vec2 delta=eyeLook*vec2(.015,.009);
      if(dot(delta,delta)>0.) pigment=diffuse*texture2D(map,vMapUv-delta).rgb;
      // Do not drag the neutral lash into a widened or sideways-looking eye.
      ${calm ? `
      float sourceU=clamp(u-(vMapUv.x>.5?-1.:1.)*delta.x*1024./lidSpan.y,0.,1.);
      int j=min(15,int(sourceU*16.));
      float sourceTop=mix(lidPoints[start+j].w,lidPoints[start+j+1].w,sourceU*16.-float(j));
      if(y-delta.y*1024.<sourceTop+1.) pigment=diffuse*vec3(1.,.96,.925);
      ` : ''}
      float upper=mix(top,seam,closure);
      float lower=mix(bottom,seam,closure);
      float aa=feather;
      float gap=smoothstep(-aa,aa,min(y-upper,lower-y))*smoothstep(0.,2.*aa,lower-upper);
      // Leave the painted brows and cheek hatching outside the moving lids.
      float startY=${calm ? 'max(277.,285.+.32*max(x-340.,0.))' : wide ? 'max(241.,top-64.)' : 'max(272.,top-55.)'};
      float endY=${calm ? '422.' : wide ? 'min(454.,max(404.,470.-.006*pow(abs(x-316.),2.)))' : 'min(433.,max(394.,442.-.005*pow(abs(x-320.),2.)))'};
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
      lid=mix(lid,pigment*(1.-.15*(1.-smoothstep(0.,20.,y-upper))),gap);
      lid=mix(lid,ink,max(lash,.78*rim));
      // A scar over the eye crosses the closed lid too.
      float scarred=(vMapUv.x>.5?faceScar.x:faceScar.y)*(1.-smoothstep(5.-aa,5.+aa,abs(x-mix(320.,311.,clamp((y-262.)/200.,0.,1.)))));
      lid=mix(lid,faceScarColor,scarred*(1.-gap)*smoothstep(.6,1.,closure));
      diffuseColor.rgb=mix(diffuseColor.rgb,lid,region*browClear*smoothstep(0.,.12,activity));
    }
    }
    ${profile === 'alex' ? `
    if ((ashProfile>.5 || oceanProfile>.5) && y>291. && y<450.) {
      float distanceToScar=abs(x-mix(320.,311.,clamp((y-262.)/200.,0.,1.)));
      float scarWeight=(vMapUv.x>.5?faceScar.x:faceScar.y)*(1.-smoothstep(4.,6.,distanceToScar));
      diffuseColor.rgb=mix(diffuseColor.rgb,faceScarColor,scarWeight*smoothstep(.6,1.,closure));
    }` : ''}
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

  anatomy?: FaceAnatomy;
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
  private intent = resolveEyelids({});
  private style?: string;
  private lastError?: string;
  /** Read only on demand by the anatomy inspector. */
  get eyeDiagnostics() {
    const {x, y} = this.uniform.value;
    return { ...this.intent, error: this.lastError, eyeCloseLeft: x, eyeCloseRight: y };
  }
  private readonly points = { value: new Float32Array(34*4) };
  private readonly span = { value: new THREE.Vector2() };
  private readonly activity = { value: 0 };
  private updateMargins() {
    const profile = this.paints.values().next().value;
    if (!profile) return;
    const base = eyeContours(profile !== 'alex', this.composed, this.style);
    this.span.value.set(base[0]!.x, base[16]!.x-base[0]!.x);
    const {relax, tilt, gaze} = this.intent;
    let activity = this.composed ? 1 : Math.max(relax, Math.abs(tilt), Math.abs(gaze));
    for (const side of ['Left','Right'] as const) {
      const {opening, cheek, tilt: inclination} = this.intent[side];
      activity = Math.max(activity, opening, cheek, Math.abs(inclination));
      resolveContour(base, {...this.intent, opening, cheek, tilt: inclination}, this.points.value, side === 'Left' ? 0 : 68);
    }
    this.activity.value = activity;
  }
  /** Holds an expression. Blinks still run on top of it. */
  pose(intent: FacePose = {}) {
    const face = resolveFacialActions(intent);
    try {
      this.intent = resolveEyelids(intent, face);
      this.lastError = undefined;
    } catch (error) {
      this.lastError = String(error);
      console.warn('Retaining last valid eyelids', error);
      return;
    }
    this.updateMargins();
    const lids = this.intent;
    setFaceUniforms(this.rig, { ...face, eyeWideLeft: lids.Left.opening, eyeWideRight: lids.Right.opening, eyeRelax: lids.relax });
    this.gaze.set(lids.look, lids.gaze);
    this.held.left = face.eyeCloseLeft ?? 0;
    this.held.right = face.eyeCloseRight ?? 0;
    for (const { values, index, name } of this.shapes) {
      // Bilateral channels already contain the common contribution.
      if (name === 'cheekLift' || name === 'noseSneer' || name === 'cheekPuff') values[index] = 0;
      else values[index] = face[name] ?? 0;
    }
    for (const mesh of this.expressionMeshes) {
      const dict = mesh.morphTargetDictionary,
        weights = mesh.morphTargetInfluences;
      if (!dict || !weights) continue;
      const put = (key: string, value: number) => {
        const i = dict[key];
        if (i !== undefined) weights[i] = THREE.MathUtils.clamp(value, 0, 1);
      };
      // V2 head swaps retain legacy export targets. Their jaw and smile are
      // already driven by rigFace, so never add the old symmetric movement.
      if (mesh.userData.head) continue;
      if (dict.mouthFrownLeft !== undefined) {
        for (const side of ['Left', 'Right'] as const) {
          const corner = face[`mouthSmile${side}`] ?? 0;
          put('mouthSmile' + side, corner);
          put('mouthFrown' + side, -corner);
          for (const key of ['browInner', 'browOuter'] as const) {
            const amount = face[`${key}${side}`] ?? 0;
            put(key + 'Up' + side, amount);
            put(key + 'Down' + side, -amount);
          }
        }
      } else {
        const corner = ((face.mouthSmileLeft ?? 0) + (face.mouthSmileRight ?? 0)) / 2;
        put('smile', corner);
        put('frown', -corner);
        const brow = ((face.browInnerLeft ?? 0) + (face.browInnerRight ?? 0)) / 2;
        put('browUp', brow);
        put('browDown', -brow);
      }
      // The authored V3 jawOpen stream parts lips only.
      put('jawOpen', 0.6 * (face.mouthOpen ?? 0));
      put('visemeO', -(face.mouthWide ?? 0));
      put('visemeM', face.lipPress ?? 0);
      put('tongue', face.tongue ?? 0);
      if (dict.cheekPuffLeft === undefined) put('cheekPuff', face.cheekPuff ?? 0);
      if (dict.noseSneerLeft === undefined) put('noseSneer', face.noseSneer ?? 0);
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
    ashUpper: { value: new THREE.Color(0x343535) },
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
  private tintAsh(color?: string) {
    const upper = this.shift.ashUpper.value.setHex(0x343535);
    if (!color || typeof document === 'undefined') return;
    // Match the canvas color blend used by drawAshEyes.
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#343535';
    ctx.fillRect(0, 0, 1, 1);
    ctx.globalCompositeOperation = 'color';
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 1, 1);
    const rgb = ctx.getImageData(0, 0, 1, 1).data;
    upper.setRGB(rgb[0]! / 255, rgb[1]! / 255, rgb[2]! / 255, THREE.SRGBColorSpace);
  }
  wear(design: FaceDesign | undefined) {
    this.style = design?.eyeStyle;
    this.updateMargins();
    this.oceanDesign = this.alexMeshes.length && design?.eyeStyle === oceanEyes.id ? design : undefined;
    this.shift.oceanProfile.value = Number(!!this.oceanDesign);
    this.oceanKey = '';
    const ash=this.alexMeshes.length>0 && design?.eyeStyle===ashEyes.id;
    this.shift.ashProfile.value = Number(ash);
    if (ash) {
      this.tintAsh(design?.irisColor);
      this.shift.ashRadii.value.set(...ashIrisRadii(design ?? {}));
      this.shift.ashPlacement.value.set(...ashIrisPlacement(design ?? {}));
    }
    for (const mesh of this.alexMeshes) {
      delete mesh.userData.oceanDesign;
      delete mesh.userData.ashDesign;
      if (ash) {
        mesh.userData.eyeStyle = ashEyes.id;
        mesh.userData.ashDesign = { ...design };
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
      this.rig.frNoseAt.value.set(512, 540, 1, 1);
      return;
    }
    this.rig.frNoseAt.value.set(...plan.nose.target, plan.nose.inverse[0], plan.nose.inverse[3]);
    this.rig.frContact.value.fromArray(plan.mouth.target);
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
          const squint = dict['squint' + side],
            wide = dict['eyeWide' + side];
          this.bindings.push((l, r) => {
            const residual = 1 - THREE.MathUtils.clamp(values[squint ?? -1] ?? 0, 0, 1);
            const closure = side === 'Left' ? l : r;
            values[index] = closure * residual;
            if (wide !== undefined)
              values[wide] =
                (1 - closure) * (side === 'Left' ? this.rig.frEye.value.x : this.rig.frEye.value.y);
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
            const saved = faceDesignSchema.safeParse(mesh.userData.ashDesign);
            if (saved.success && saved.data.eyeStyle === ashEyes.id) this.followFace(planFace(saved.data));
            this.tintAsh(saved.success ? saved.data.irisColor : undefined);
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
      mat.customProgramCacheKey = () =>
        cache + '-blink-' + profile + (this.composed ? '-composed' : '') + '-rig';
      const compile = (shader: THREE.WebGLProgramParametersWithUniforms, renderer: THREE.WebGLRenderer) => {
        previous.call(mat, shader, renderer);
        shader.uniforms.lidPoints = this.points;
        shader.uniforms.lidSpan = this.span;
        shader.uniforms.lidActivity = this.activity;
        shader.uniforms.blinkLR = this.uniform;
        shader.uniforms.eyeLook = { value: this.gaze };
        Object.assign(shader.uniforms, this.shift, this.rig);
        // A renderer may retain our earlier hook when wrapping the same material.
        // Refresh the uniforms above, but install the atlas code only once.
        if (shader.fragmentShader.includes('uniform vec2 blinkLR;')) return;
        shader.fragmentShader =
          'uniform float ashProfile; uniform vec2 ashRadii; uniform vec3 ashPlacement,ashUpper; uniform vec4 lidPoints[34]; uniform vec2 lidSpan; uniform float lidActivity; uniform float frRelax; uniform vec2 eyeLook; uniform vec2 blinkLR; uniform float faceShift; uniform vec4 faceEye,faceEyeAt,faceBrow,faceBrowAt; uniform vec2 faceBrowReach,faceLash,faceScar; uniform vec3 faceScarColor;\n' +
          (profile === 'alex' ? 'uniform sampler2D oceanInk; uniform float oceanProfile, oceanMoving;\n' : '') +
          shader.fragmentShader.replace(
            '#include <map_fragment>',
            lids(profile, this.composed) + faceRigPaint,
          );

        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <uv_pars_fragment>',
            '#include <uv_pars_fragment>\n' +
              faceRigPars(profile === 'alex' ? 'alex' : 'anya', profile === 'anyaTall'),
          )
          .replace(
            /void main\(\)\s*\{/,
            (main) => main + '\n#ifdef USE_MAP\n  frUv=frWarp(frSource());\n#endif\n',
          );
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
    const { x: wideLeft, y: wideRight, z: cheekLeft, w: cheekRight } = this.rig.frEye.value;
    const relax = this.intent.relax;
    const moving = !!(left || right || gazeX || gazeY || wideLeft || wideRight || cheekLeft || cheekRight || relax);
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
    const frame = { left, right, gazeX, gazeY, wideLeft, wideRight, cheekLeft, cheekRight, relax };
    const key = Object.values(frame).join(',');
    if (key === this.oceanKey) return;
    const ctx = (map.image as HTMLCanvasElement).getContext('2d')!;
    ctx.setTransform(1,0,0,1,-128,-272);
    ctx.fillStyle = portraitSkin;
    ctx.fillRect(128,272,768,192);
    drawOceanEyes(ctx, design, frame);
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
    // Native blink targets have their own calibrated travel and skinning.
    const rest = this.intent.contact;
    for (const bind of this.bindings) bind(rest + (1 - rest) * l, rest + (1 - rest) * r);
    this.paintOcean(l, r);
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
    this.anatomy = undefined;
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

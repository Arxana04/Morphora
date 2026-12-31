import * as THREE from 'three';
import type { FacePose } from '@character-studio/shared-types';

import { addTarget, morphNormals, type FaceAnatomy } from './facialBinding.js';

const { smoothstep } = THREE.MathUtils;

/** Shapes the face rig adds to the body mesh. They export as ordinary morph targets. */
export const faceShapes = [
  'noseSneer',
  'cheekPuff',
  'mouthSmileLeft',
  'mouthSmileRight',
  'mouthWide',
  'cheekLift',
  'chinRaise',
  'chinCompress',
  'lipPress',
  'noseFlareLeft',
  'noseFlareRight',
  'cheekLiftLeft',
  'cheekLiftRight',
  'cheekCompressLeft',
  'cheekCompressRight',
  'cheekPuffLeft',
  'cheekPuffRight',
  'noseSneerLeft',
  'noseSneerRight',
] as const;

/**
 * The V2 bodies ship a jaw bone that no skin follows. This hands it the chin and
 * lower lip and adds relative expression shapes. At rest every vertex stays where it was.
 */
export function rigFace(root: THREE.Object3D, owned: THREE.BufferGeometry[]): void {
  root.updateMatrixWorld(true);
  root.traverse((node) => {
    const mesh = node as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh || Array.isArray(mesh.material) || mesh.material.name !== 'mat_body_skin') return;
    const head = mesh.skeleton.bones.findIndex((b) => b.name === 'Head'),
      jaw = mesh.skeleton.bones.findIndex((b) => b.name === 'Jaw');
    const { uv, position, skinIndex, skinWeight } = mesh.geometry.attributes;
    if (head < 0 || jaw < 0 || !uv || !position || !skinIndex || !skinWeight) return;
    const toHead = mesh.skeleton.boneInverses[head]!.clone().multiply(mesh.bindMatrix);
    const points = Array.from({ length: position.count }, (_, i) =>
      new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(toHead),
    );
    // Portrait coordinates say where the features are painted on this head.
    const height = (v: number, reach: number) => {
      let sum = 0,
        n = 0;
      points.forEach((p, i) => {
        if (p.z < 0.04 || Math.abs(uv.getX(i) - 0.5) > 0.09 || Math.abs(uv.getY(i) - v) > reach) return;
        sum += p.y;
        n++;
      });
      return n ? sum / n : NaN;
    };
    const mouth = height(0.68, 0.035),
      nose = height(0.535, 0.03);
    if (!Number.isFinite(mouth) || !Number.isFinite(nose)) return;

    let geometry = mesh.geometry;
    if (!owned.includes(geometry)) owned.push((geometry = geometry.clone()));
    const joints = geometry.attributes.skinIndex!.clone(),
      weights = geometry.attributes.skinWeight!.clone();
    points.forEach((p, i) => {
      let slot = -1,
        free = 0;
      for (let k = 0; k < 4; k++) {
        if (weights.getComponent(i, k) > 0 && joints.getComponent(i, k) === head) slot = k;
        if (weights.getComponent(i, k) < weights.getComponent(i, free)) free = k;
      }
      if (slot < 0) return;
      const own = weights.getComponent(i, slot);
      const reach = Math.abs(nose - mouth);
      const share =
        own *
        (1 - smoothstep(p.y, mouth - reach * 1.28, mouth + 0.19 * reach)) *
        smoothstep(p.z, -0.3 * reach, 1.9 * reach);
      if (share > 0.002 && free !== slot && weights.getComponent(i, free) < 0.002) {
        weights.setComponent(i, slot, own - share);
        joints.setComponent(i, free, jaw);
        weights.setComponent(i, free, share);
      }
    });
    geometry.setAttribute('skinIndex', joints);
    geometry.setAttribute('skinWeight', weights);
    mesh.geometry = geometry;
    mesh.morphTargetDictionary = { ...mesh.morphTargetDictionary };
    mesh.morphTargetInfluences = mesh.morphTargetInfluences?.slice() ?? [];
  });
}

/** Rebuild compact, local falloffs on the private neutral surface. Only the jaw
 * bone moves the chin down. Mouth opening drives the distinct lip aperture. */
export function bindActions(mesh: THREE.Mesh, anatomy: FaceAnatomy, vertices: number[]) {
  const { surface: g, mouth, nose, cheeks, jaw, eyes } = anatomy;
  if (!g.morphTargetsRelative) return;
  const modeled = anatomy.oral.kind === 'modeled';
  const names = faceShapes.filter(
    (key) => !modeled || !['noseSneer', 'cheekPuff', 'mouthSmileLeft', 'mouthSmileRight'].includes(key),
  );
  const streams = new Map(names.map((key) => [key, addTarget(mesh, g, key)]));
  const position = g.getAttribute('position'),
    p = new THREE.Vector3();
  const height = eyes.Left.center.y - mouth.center.y;
  const width = mouth.corners[0]!.distanceTo(mouth.corners[1]!) * 0.5;
  if (!(width > 0 && height > 0)) throw Error('Degenerate neutral mouth or eye landmarks');
  const noseWidth = Math.max(0.09 * height, nose.nostrils[0]!.distanceTo(nose.nostrils[1]!) * 0.5);
  for (const i of vertices) {
    p.fromBufferAttribute(position, i);
    const left = smoothstep(p.x, -width * 0.8, width * 0.8);
    const local = (origin: THREE.Vector3, x: number, y: number, z: number) =>
      Math.exp(-(((p.x - origin.x) / x) ** 2 + ((p.y - origin.y) / y) ** 2 + ((p.z - origin.z) / z) ** 2));
    // Blend the two fields through the midline. A hard sign switch bends
    // the narrow triangles crossing the lip seam and separates split UVs.
    const paired = (a: THREE.Vector3, b: THREE.Vector3, x: number, y: number, z: number) =>
      THREE.MathUtils.lerp(local(a, x, y, z), local(b, x, y, z), left);
    const corner =
      paired(mouth.corners[0]!, mouth.corners[1]!, width * 1.28, height * 0.4, height * 0.61) *
      smoothstep(p.y, mouth.center.y - 0.35 * height, mouth.center.y - 0.1 * height);
    const lip = local(mouth.center, width * 1.55, height * 0.24, height * 0.56);
    const cheek = paired(cheeks.Right, cheeks.Left, height * 0.55, height * 0.48, height * 0.6);
    const chin = local(jaw.chin, height * 0.47, height * 0.35, height * 0.54);
    const bridge = local(nose.tip, noseWidth * 1.95, height * 0.25, height * 0.39);
    const flare = paired(nose.nostrils[0]!, nose.nostrils[1]!, noseWidth * 1.45, height * 0.15, height * 0.23);

    const set = (key: (typeof faceShapes)[number], x: number, y: number, z: number) =>
      streams.get(key)?.setXYZ(i, x, y, z);
    for (const hand of ['Left', 'Right'] as const) {
      const f = hand === 'Left' ? left : 1 - left;
      set(
        `mouthSmile${hand}`,
        p.x * 0.067 * corner * f,
        height * 0.059 * corner * f,
        height * 0.012 * corner * f,
      );
      set(`cheekLift${hand}`, 0, height * 0.052 * cheek * f, height * 0.018 * cheek * f);
      set(
        `cheekCompress${hand}`,
        -p.x * 0.044 * cheek * f,
        height * 0.024 * cheek * f,
        -height * 0.035 * cheek * f,
      );
      set(`cheekPuff${hand}`, p.x * 0.095 * cheek * f, 0, height * 0.085 * cheek * f);
      set(`noseSneer${hand}`, 0, height * 0.049 * bridge * f, height * 0.012 * bridge * f);
      // Lift the wing as it opens. Lateral travel alone is nearly invisible head-on.
      const outward = hand === 'Left' ? noseWidth : -noseWidth;
      set(
        `noseFlare${hand}`,
        (p.x * 0.13 + outward * 0.17) * flare * f,
        height * 0.029 * flare * f,
        height * 0.017 * flare * f,
      );
    }
    set('mouthWide', p.x * 0.14 * lip, 0, -height * 0.026 * lip);
    set('lipPress', 0, -(p.y - mouth.center.y) * 0.21 * lip, height * 0.012 * lip);
    set('chinRaise', 0, height * 0.044 * chin, height * 0.018 * chin);
    set('chinCompress', -p.x * 0.06 * chin, height * 0.026 * chin, -height * 0.02 * chin);
    set('noseSneer', 0, height * 0.049 * bridge, height * 0.012 * bridge);
    set('cheekPuff', p.x * 0.095 * cheek, 0, height * 0.085 * cheek);
    set('cheekLift', 0, height * 0.052 * cheek, height * 0.018 * cheek);
  }
  if (!modeled) stabilize(g, vertices, streams.values());
  morphNormals(
    g,
    names.map((name) => mesh.morphTargetDictionary![name]!),
  );
}

/** Keep narrow triangles on the lip and jaw from folding. Interpolate the
 * displacement at a nearly collinear vertex along its opposite edge. This
 * constrains curvature, leaving the customized rest shape untouched. */
function stabilize(
  g: THREE.BufferGeometry,
  vertices: number[],
  streams: Iterable<THREE.BufferAttribute | THREE.InterleavedBufferAttribute>,
) {
  const index = g.index,
    position = g.getAttribute('position');
  if (!index) return;
  const head = new Set(vertices),
    fields = [...streams];
  const a = new THREE.Vector3(),
    edge = a.clone(),
    offset = a.clone();
  for (let t = 0; t < index.count; t += 3) {
    if (!head.has(index.getX(t))) continue;
    for (let k = 0; k < 3; k++) {
      const i = index.getX(t + k),
        j = index.getX(t + ((k + 1) % 3)),
        v = index.getX(t + ((k + 2) % 3));
      if (!head.has(j) || !head.has(v)) continue;
      a.fromBufferAttribute(position, i);
      edge.fromBufferAttribute(position, j).sub(a);
      offset.fromBufferAttribute(position, v).sub(a);
      const length = edge.lengthSq();
      if (length < 1e-12) continue;
      const u = offset.dot(edge) / length;
      if (u <= 0 || u >= 1) continue;
      const aspect = offset.addScaledVector(edge, -u).lengthSq() / length;
      if (aspect > 0.02) continue;
      const mix = 1 - smoothstep(aspect, 0.005, 0.02);
      for (const field of fields) {
        for (let c = 0; c < 3; c++) {
          const ideal = THREE.MathUtils.lerp(field.getComponent(i, c), field.getComponent(j, c), u);
          field.setComponent(v, c, THREE.MathUtils.lerp(field.getComponent(v, c), ideal, mix));
        }
      }
    }
  }
}

export const faceUniforms = () => ({
  frRelax: { value: 0 },
  frOn: { value: 0 },
  frBrow: { value: new THREE.Vector4() },
  frMouth: { value: new THREE.Vector4() },
  frMore: { value: new THREE.Vector4() },
  frEye: { value: new THREE.Vector4() },
  frNose: { value: new THREE.Vector4() },
  frNoseAt: { value: new THREE.Vector4(512, 540, 1, 1) },
  frContact: { value: new THREE.Vector2(512, 684) },
  /** Inverse scale of a designed mouth, and its curve in pixels. */
  frPlace: { value: new THREE.Vector4(1, 1, 0, 0) },
});

export function setFaceUniforms(u: ReturnType<typeof faceUniforms>, face: FacePose): void {
  const at = (key: keyof FacePose) => face[key] ?? 0;
  u.frBrow.value.set(at('browInnerLeft'), at('browInnerRight'), at('browOuterLeft'), at('browOuterRight'));
  u.frMouth.value.set(at('mouthSmileLeft'), at('mouthSmileRight'), at('mouthWide'), at('mouthOpen'));
  u.frRelax.value = at('eyeRelax');
  u.frMore.value.set(at('jawOpen'), at('tongue'), at('browFrown'), at('lipPress'));
  u.frEye.value.set(at('eyeWideLeft'), at('eyeWideRight'), at('cheekLiftLeft'), at('cheekLiftRight'));
  u.frNose.value.set(at('noseSneerLeft'), at('noseSneerRight'), at('noseFlareLeft'), at('noseFlareRight'));
  const { frBrow, frMouth, frMore, frEye } = u;
  u.frOn.value = Number(
    u.frRelax.value > 0 || [frBrow, frMouth, frMore, u.frNose].some(({ value }) => value.lengthSq() > 0) || frEye.value.lengthSq() > 0,
  );
}

/**
 * The V2 faces are drawn on one 1024 px portrait. Bending the coordinates it is read
 * with moves the drawn features, in every look, without repainting the texture. All
 * numbers are portrait pixels. The character's left is on the right.
 */
export const faceRigPars = (profile: 'alex' | 'anya', tall = false) => `
#ifdef USE_MAP
uniform float frOn;
uniform vec4 frBrow, frMouth, frMore, frPlace;
uniform vec4 frEye,frNose,frNoseAt;
uniform vec2 frContact;
vec2 frUv;
float frGap=0., frTeeth=0., frTongue=0., frWrinkle=0., frNostril=0.;
vec2 frSource(){ return vMapUv; }
float frSeam(float t){ return ${profile === 'alex' ? '691.+8.*t*t' : '690.-22.*t*t'}; }
vec2 frWarp(vec2 uv) {
  vec2 atlas=vec2(1024.,${tall ? '2048.' : '1024.'});
  vec2 p=uv*atlas;
  float aa=max(fwidth(p.y),.6);
  if(frOn<.5) return uv;
  vec2 s=p;
  float side=p.x>512.?1.:0.;
  float x=mix(p.x,1024.-p.x,side);

  // Brows slide over the blank forehead. The lid below them stays put.
  vec2 b=vec2(x,p.y);
  if(faceShift>0.) b=faceBrowAt.xy+vec2(dot(faceBrow.xy,b-faceBrowAt.zw),dot(faceBrow.zw,b-faceBrowAt.zw));
  float raise=side>.5?frBrow.x:frBrow.y, tail=side>.5?frBrow.z:frBrow.w;
  float inner=smoothstep(225.,408.,b.x);
  float lift=mix(tail*(tail>0.?34.:13.),raise*(raise>0.?39.:26.),inner);
  float outer=1.-smoothstep(190.,330.,b.x);
  lift+=frRelax*(23.*inner-2.*outer+4.*(1.-inner)*(1.-outer));
  float edge=240.+max(0.,b.x-320.)*.375+max(0.,-lift)+faceBrowReach.y;
  float brow=(1.-smoothstep(edge-3.,edge+18.,b.y))*smoothstep(20.,110.,p.y)*smoothstep(90.,150.,x)*(1.-smoothstep(476.,508.,x));
  // Below the brow lies a strip of plain skin. Reading past it would drag the lashes up.
  float skin=${profile === 'alex' ? '242.+.3' : '238.+.22'}*max(0.,b.x-330.);
  s.y+=lift>0.?min(lift*brow,max(0.,skin-b.y)):lift*brow;
  s.x-=(side>.5?-1.:1.)*12.*frMore.z*inner*brow;

  // Nostrils.
  vec2 np=(p-frNoseAt.xy)*frNoseAt.zw;
  float sneer=mix(frNose.y,frNose.x,smoothstep(-24.,24.,np.x));
  float flare=mix(frNose.w,frNose.z,smoothstep(-14.,14.,np.x));
  float nose=1.-smoothstep(.55,1.,length(np/vec2(105.,86.)));
  s.x-=(p.x-512.)*(1.-1./(1.+.4*flare+.15*sneer))*nose;
  s.y+=(9.*sneer+7.*flare)*nose;
  vec2 w=vec2(abs(np.x)-25.-.22*(np.y+70.),np.y+53.);
  frWrinkle=sneer*(1.-smoothstep(1.4,1.4+aa,abs(w.x)))*(1.-smoothstep(9.,17.,abs(w.y)));

  // A drawn nose has no nostrils until they flare.
  vec2 n=vec2(abs(np.x)-${profile === 'alex' ? '17.' : '14.'},np.y-${profile === 'alex' ? '20.' : '16.'}-.25*abs(np.x))/vec2(12.*flare+.01,5.5);
  frNostril=flare*(1.-smoothstep(.55,1.,length(n)));

  // The mouth: corners, width, then the lips part along their own line.
  vec2 q=(p-frContact)*frPlace.xy+vec2(0.,684.);
  float wide=1.+(frMouth.z>0.?.34:.46)*frMouth.z+.1*max(0.,.5*(frMouth.x+frMouth.y));
  float halfway=${profile === 'alex' ? '64.' : '69.'};
  float near=(1.-smoothstep(halfway*wide+26.,halfway*wide+90.,abs(q.x)))*smoothstep(606.,646.,q.y);
  float mx=q.x/mix(1.,wide,near);
  float t=mx/halfway, t2=min(t*t,1.35);
  float smile=mix(frMouth.y,frMouth.x,smoothstep(-.45,.45,t));
  float seam=frSeam(sqrt(t2))-frPlace.z*(min(1.44,mx*mx/4356.)-.35);
  // The neutral Anya seam already turns up. Keep its corners attached
  // as the jaw opens, and let lip rounding take precedence over lateral pull.
  float mid=seam-smile*(smile>0.?${profile === 'alex' ? '24.' : '13.'}:${profile === 'alex' ? '22.' : '44.'})*(t2-.18);
  // Compensate the authored downturn without pulling the open speech seam.
  mid-=frRelax*(1.-frMouth.w)*${profile === 'alex' ? '14.' : '0.'}*(t2-.18);
  // Release the painted neutral curvature during speech or an opposing
  // expression. Preserve authored customization and asymmetry at each corner.
  float speaking=smoothstep(0.,.42,frMouth.w);
  float engaged=smoothstep(0.,.48,abs(smile));
  float bias=${profile === 'alex' ? '-8.' : '22.'};
  float release=max(speaking*(1.-smoothstep(0.,.6,smile)),engaged*step(0.,-smile*bias));
  mid+=bias*release*(1.-frRelax)*(t2-.18);
  float part=max(0.,1.-t*t);
  // A tall, narrow painted mouth has less room for vertical travel.
  float aperture=frMouth.w*min(1.,sqrt(wide*frPlace.y/frPlace.x)+.21);
  float top=mid-8.*aperture*part, low=mid+aperture*(34.+14.*frMore.x)*pow(part,.82);
  float to=q.y;
  if(q.y<top) to=q.y+(seam-top)*(1.-smoothstep(16.,58.,top-q.y));
  else if(q.y>low) { float gap=low-seam; to=q.y-gap*(1.-smoothstep(26.,60.+1.8*abs(gap),q.y-low)); }
  else to=seam;
  if(q.y>600.) {
    // Compress just the painted contact line, fading out before the lower lip.
    float fromLip=q.y-mid;
    to+=frRelax*(1.-smoothstep(0.,.2,frMouth.w))*fromLip*.62
      *(1.-smoothstep(4.,19.,abs(fromLip)))*(1.-smoothstep(.55,1.,abs(t)));
    float my=mix(q.y,to+frMore.w*.26*(to-seam)*(1.-smoothstep(0.,26.,abs(to-seam))),near);
    s+=vec2(mx-q.x,my-q.y)/frPlace.xy;
    float deep=low-top;
    frGap=smoothstep(2.,2.+aa,min(q.y-top,low-q.y))*step(abs(t),1.)*smoothstep(2.,7.,deep);
    float bite=min(8.,.27*deep);
    frTeeth=(1.-smoothstep(bite-aa,bite+aa,q.y-top))*smoothstep(12.,22.,deep)*(1.-smoothstep(.8,.9,abs(t)));
    float reach=(.3+.45*frMore.y)*deep;
    frTongue=(1.-smoothstep(.93,1.03,length(vec2(mx/(halfway*(.5+.12*frMore.y)),(q.y-low)/max(reach,1.)))))*smoothstep(14.,26.,deep);
  }
  return s/atlas;
}
#define vMapUv frUv
#endif
`;

/** Runs after the portrait and the lids are drawn. */
export const faceRigPaint = `
#ifdef USE_MAP
  if(frOn>.5) {
    diffuseColor.rgb=mix(diffuseColor.rgb,diffuse*vec3(.5,.2,.15),.7*max(frWrinkle,frNostril));
    vec3 inside=mix(vec3(.17,.028,.045),vec3(.62,.17,.19),frTongue);
    inside=mix(inside,vec3(.95,.9,.86),frTeeth);
    diffuseColor.rgb=mix(diffuseColor.rgb,inside,frGap);
  }
#endif
`;

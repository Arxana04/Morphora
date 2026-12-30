import * as THREE from 'three';
import type { FacePose } from '@character-studio/shared-types';

const { smoothstep } = THREE.MathUtils;

/** Shapes the face rig adds to the body mesh. They export as ordinary morph targets. */
export const faceShapes = ['noseSneer', 'cheekPuff', 'mouthSmileLeft', 'mouthSmileRight', 'mouthWide', 'cheekLift'] as const;

/**
 * The V2 bodies ship a jaw bone that no skin follows. This hands it the chin and
 * lower lip and adds relative expression shapes. At rest every vertex stays where it was.
 */
export function rigFace(root: THREE.Object3D, owned: THREE.BufferGeometry[]): void {
  root.updateMatrixWorld(true);
  root.traverse((node) => {
    const mesh = node as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh || Array.isArray(mesh.material) || mesh.material.name !== 'mat_body_skin') return;
    const head = mesh.skeleton.bones.findIndex((b) => b.name === 'Head'), jaw = mesh.skeleton.bones.findIndex((b) => b.name === 'Jaw');
    const { uv, position, skinIndex, skinWeight } = mesh.geometry.attributes;
    if (head < 0 || jaw < 0 || !uv || !position || !skinIndex || !skinWeight) return;
    const toHead = mesh.skeleton.boneInverses[head]!.clone().multiply(mesh.bindMatrix);
    const points = Array.from({ length: position.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(toHead));
    // Portrait coordinates say where the features are painted on this head.
    const height = (v: number, reach: number) => {
      let sum = 0, n = 0;
      points.forEach((p, i) => {
        if (p.z < 0.04 || Math.abs(uv.getX(i) - 0.5) > 0.09 || Math.abs(uv.getY(i) - v) > reach) return;
        sum += p.y;
        n++;
      });
      return n ? sum / n : NaN;
    };
    const mouth = height(0.68, 0.035), nose = height(0.535, 0.03);
    if (!Number.isFinite(mouth) || !Number.isFinite(nose)) return;

    let geometry = mesh.geometry;
    if (!owned.includes(geometry)) owned.push((geometry = geometry.clone()));
    const joints = geometry.attributes.skinIndex!.clone(), weights = geometry.attributes.skinWeight!.clone();
    const shapes = faceShapes.map((name) => {
      const delta = new THREE.Float32BufferAttribute(new Float32Array(position.count * 3), 3);
      delta.name = name;
      return delta;
    });
    const toMesh = new THREE.Matrix3().setFromMatrix4(toHead).invert(), d = new THREE.Vector3();
    points.forEach((p, i) => {
      let slot = -1, free = 0;
      for (let k = 0; k < 4; k++) {
        if (weights.getComponent(i, k) > 0 && joints.getComponent(i, k) === head) slot = k;
        if (weights.getComponent(i, k) < weights.getComponent(i, free)) free = k;
      }
      if (slot < 0) return;
      const own = weights.getComponent(i, slot);
      const share = own * (1 - smoothstep(p.y, mouth - 0.02, mouth + 0.002)) * smoothstep(p.z, -0.005, 0.045);
      if (share > 0.002 && free !== slot && weights.getComponent(i, free) < 0.002) {
        weights.setComponent(i, slot, own - share);
        joints.setComponent(i, free, jaw);
        weights.setComponent(i, free, share);
      }
      // Lift each lip corner into the adjoining cheek in head space. Use the
      // same portrait landmarks as the jaw, independent of vertex ordering.
      const front = own * smoothstep(p.z, 0.04, 0.075);
      const corner = front * (1 - smoothstep(Math.hypot(Math.abs(p.x) - 0.022, p.y - mouth), 0.004, 0.033));
      if (corner) {
        const left = smoothstep(p.x, -0.012, 0.012);
        d.set(Math.sign(p.x)*0.0014, 0.0036, 0.0009).multiplyScalar(corner).applyMatrix3(toMesh);
        shapes[2]!.setXYZ(i, d.x*left, d.y*left, d.z*left);
        shapes[3]!.setXYZ(i, d.x*(1-left), d.y*(1-left), d.z*(1-left));
      }
      const lip = front * (1 - smoothstep(Math.hypot(p.x, 1.6*(p.y-mouth)), 0.01, 0.04));
      if (lip) shapes[4]!.setXYZ(i, ...d.set(p.x*0.15*lip,0,-0.0018*lip).applyMatrix3(toMesh).toArray());
      const bridge = own * (1 - smoothstep(Math.abs(p.x), 0.004, 0.018)) * (1 - smoothstep(Math.abs(p.y - nose), 0.006, 0.02)) * smoothstep(p.z, 0.05, 0.09);
      if (bridge) shapes[0]!.setXYZ(i, ...d.set(0, 0.0032 * bridge, 0.0008 * bridge).applyMatrix3(toMesh).toArray());
      const cheek = own * (1 - smoothstep(Math.hypot(Math.abs(p.x) - 0.047, p.y - mouth - 0.004, (p.z - 0.07) * 0.5), 0.004, 0.034));
      // Separate upward malar motion from outward inflation. Bind to the
      // customized head frame, including its own mouth-to-nose spacing.
      const lift = front * (1-smoothstep(Math.hypot(Math.abs(p.x)-.044,p.y-(mouth+nose)*.5),.005,.036));
      if (lift) shapes[5]!.setXYZ(i,...d.set(0,Math.abs(nose-mouth)*.115*lift,.0012*lift).applyMatrix3(toMesh).toArray());
      if (cheek) shapes[1]!.setXYZ(i, ...d.set(Math.sign(p.x) * 0.0062 * cheek, 0, 0.0045 * cheek).applyMatrix3(toMesh).toArray());
    });
    geometry.setAttribute('skinIndex', joints);
    geometry.setAttribute('skinWeight', weights);
    mesh.geometry = geometry;
    const targets = geometry.morphAttributes.position, names = mesh.morphTargetDictionary, values = mesh.morphTargetInfluences;
    if (!geometry.morphTargetsRelative || !targets || !names || !values) return;
    for (const shape of shapes) {
      if (names[shape.name] !== undefined) continue;
      names[shape.name] = targets.length;
      targets.push(shape);
      geometry.morphAttributes.normal?.push(new THREE.Float32BufferAttribute(new Float32Array(shape.count * 3), 3));
      values.push(0);
    }
  });
}

export const faceUniforms = () => ({
  frRelax: { value: 0 },
  frOn: { value: 0 },
  frBrow: { value: new THREE.Vector4() },
  frMouth: { value: new THREE.Vector4() },
  frMore: { value: new THREE.Vector4() },
  frEye: { value: new THREE.Vector2() },
  /** Inverse scale of a designed mouth, and its curve in pixels. */
  frPlace: { value: new THREE.Vector4(1, 1, 0, 0) },
});

export function setFaceUniforms(u: ReturnType<typeof faceUniforms>, face: FacePose): void {
  const at = (key: keyof FacePose) => face[key] ?? 0;
  u.frBrow.value.set(at('browRaiseLeft'), at('browRaiseRight'), at('browInnerUp'), at('browFrown'));
  u.frMouth.value.set(at('mouthSmileLeft'), at('mouthSmileRight'), at('mouthWide'), at('mouthOpen'));
  u.frMore.value.set(at('jawOpen'), at('tongue'), at('noseSneer'), at('noseFlare'));
  u.frRelax.value = at('eyeRelax');
  u.frEye.value.set(at('eyeWide'), at('cheekLift'));
  const { frBrow, frMouth, frMore, frEye } = u;
  u.frOn.value = Number(u.frRelax.value > 0 || [frBrow, frMouth, frMore].some(({ value }) => value.lengthSq() > 0) || frEye.value.lengthSq() > 0);
}

/**
 * The V2 faces are drawn on one 1024 px portrait. Bending the coordinates it is read
 * with moves the drawn features, in every look, without repainting the texture. All
 * numbers are portrait pixels. The character's left is on the right.
 */
export const faceRigPars = (profile: 'alex' | 'anya') => `
#ifdef USE_MAP
uniform float frOn;
uniform vec4 frBrow, frMouth, frMore, frPlace;
uniform vec2 frEye;
vec2 frUv;
float frGap=0., frTeeth=0., frTongue=0., frWrinkle=0., frNostril=0.;
vec2 frSource(){ return vMapUv; }
float frSeam(float t){ return ${profile === 'alex' ? '691.+8.*t*t' : '690.-22.*t*t'}; }
vec2 frWarp(vec2 uv) {
  vec2 p=uv*1024.;
  float aa=max(fwidth(p.y),.6);
  if(frOn<.5) return uv;
  vec2 s=p;
  float side=p.x>512.?1.:0.;
  float x=mix(p.x,1024.-p.x,side);

  // Brows slide over the blank forehead. The lid below them stays put.
  vec2 b=vec2(x,p.y);
  if(faceShift>0.) b=faceBrowAt.xy+vec2(dot(faceBrow.xy,b-faceBrowAt.zw),dot(faceBrow.zw,b-faceBrowAt.zw));
  float raise=side>.5?frBrow.x:frBrow.y;
  float inner=smoothstep(250.,440.,b.x), outer=1.-smoothstep(190.,330.,b.x);
  float lift=raise*(raise>0.?34.:13.)+frBrow.z*(30.*inner-9.*outer)-frBrow.w*(30.*inner-10.*outer);
  lift+=frRelax*(23.*inner-2.*outer+4.*(1.-inner)*(1.-outer));
  float edge=240.+max(0.,b.x-320.)*.375+max(0.,-lift);
  float brow=(1.-smoothstep(edge-3.,edge+18.,b.y))*smoothstep(20.,110.,p.y)*smoothstep(90.,150.,x)*(1.-smoothstep(476.,508.,x));
  // Below the brow lies a strip of plain skin. Reading past it would drag the lashes up.
  float skin=${profile === 'alex' ? '242.+.3' : '238.+.22'}*max(0.,b.x-330.);
  s.y+=lift>0.?min(lift*brow,max(0.,skin-b.y)):lift*brow;
  s.x-=(side>.5?-1.:1.)*12.*frBrow.w*inner*brow;

  // Release the inward slant in portrait space, before sampling both ink and aperture.
  vec2 localEye=vec2(x,p.y);
  if(faceShift>0.) localEye=faceEyeAt.xy+vec2(dot(faceEye.xy,localEye-faceEyeAt.zw),dot(faceEye.zw,localEye-faceEyeAt.zw));
  float support=smoothstep(130.,219.,localEye.x)*(1.-smoothstep(415.,490.,localEye.x))
    *smoothstep(230.,310.,localEye.y)*(1.-smoothstep(411.,500.,localEye.y));
  s.y+=frRelax*support*(localEye.x-312.)*${profile === 'alex' ? '.23' : '.06'};

  // Wide eyes open around their middle.
  vec2 eye=faceShift>0.?faceEyeAt.zw:vec2(305.,354.);
  vec2 e=vec2(x,p.y)-eye;
  float open=frEye.x*(1.-smoothstep(120.,185.,abs(e.x)))*(1.-smoothstep(78.,128.,abs(e.y)))*(1.-brow);
  s.y-=e.y*(1.-1./(1.+.17*open));

  // Nostrils.
  float nose=1.-smoothstep(.55,1.,length((p-vec2(512.,540.))/vec2(105.,98.)));
  s.x-=(p.x-512.)*(1.-1./(1.+.4*frMore.w+.15*frMore.z))*nose;
  s.y+=9.*frMore.z*nose;
  vec2 w=vec2(abs(p.x-512.)-25.-.22*(p.y-470.),p.y-487.);
  frWrinkle=frMore.z*(1.-smoothstep(1.4,1.4+aa,abs(w.x)))*(1.-smoothstep(9.,17.,abs(w.y)));

  // A drawn nose has no nostrils until they flare.
  vec2 n=vec2(abs(p.x-512.)-${profile === 'alex' ? '17.' : '14.'},p.y-${profile === 'alex' ? '560.' : '556.'}-.25*abs(p.x-512.))/vec2(10.*frMore.w+.01,4.5);
  frNostril=frMore.w*(1.-smoothstep(.55,1.,length(n)));

  // The mouth: corners, width, then the lips part along their own line.
  vec2 q=vec2((p.x-512.)*frPlace.x,(p.y-684.)*frPlace.y+684.);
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
  float part=max(0.,1.-t*t);
  float top=mid-7.*frMouth.w*part, low=mid+frMouth.w*(30.+12.*frMore.x)*pow(part,.82);
  float to=q.y;
  if(q.y<top) to=q.y+(seam-top)*(1.-smoothstep(16.,58.,top-q.y));
  else if(q.y>low) { float gap=low-seam; to=q.y-gap*(1.-smoothstep(26.,60.+1.8*abs(gap),q.y-low)); }
  else to=seam;
  if(q.y>600.) {
    // Compress just the painted contact line, fading out before the lower lip.
    float fromLip=q.y-mid;
    to+=frRelax*(1.-smoothstep(0.,.2,frMouth.w))*fromLip*.62
      *(1.-smoothstep(4.,19.,abs(fromLip)))*(1.-smoothstep(.55,1.,abs(t)));
    float my=mix(q.y,to,near);
    s+=vec2(mx-q.x,my-q.y)/frPlace.xy;
    float deep=low-top;
    frGap=smoothstep(2.,2.+aa,min(q.y-top,low-q.y))*step(abs(t),1.)*smoothstep(2.,7.,deep);
    float bite=min(8.,.27*deep);
    frTeeth=(1.-smoothstep(bite-aa,bite+aa,q.y-top))*smoothstep(12.,22.,deep)*(1.-smoothstep(.8,.9,abs(t)));
    float reach=(.3+.45*frMore.y)*deep;
    frTongue=(1.-smoothstep(.93,1.03,length(vec2(mx/(halfway*(.5+.12*frMore.y)),(q.y-low)/max(reach,1.)))))*smoothstep(14.,26.,deep);
  }
  return s/1024.;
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

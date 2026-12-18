import * as T from 'three';

// Ink colour, width in CSS pixels, shadow, half-tone, transition, gloss, gloss threshold.
export const ramps = {
  skin: ['#572f3c', 1.45, 0.52, 0.79, 0.023, 0.035, 0.88],
  eyes: ['#23192f', 0.85, 0.9, 0.97, 0.018, 0.1, 0.96],
  hair: ['#1b102b', 1.28, 0.39, 0.73, 0.025, 0.44, 0.68],
  cotton: ['#353047', 1.42, 0.4, 0.66, 0.022, 0.035, 0.87],
  knitwear: ['#302738', 1.35, 0.49, 0.73, 0.04, 0.025, 0.92],
  denim: ['#181a2c', 1.25, 0.42, 0.68, 0.025, 0.08, 0.84],
  leather: ['#1c1421', 1.2, 0.32, 0.63, 0.025, 0.32, 0.81],
  metal: ['#242033', 0.92, 0.21, 0.56, 0.014, 0.88, 0.74],
  accessories: ['#281d36', 1, 0.46, 0.7, 0.022, 0.14, 0.85],
  effects: ['#6541af', 0.5, 0.83, 0.94, 0.06, 0.85, 0.55],
} as const;
type Kind = keyof typeof ramps;
function profile(name: string): Kind {
  const matches: [RegExp, Kind][] = [
    [/hair/i, 'hair'],
    [/skin/i, 'skin'],
    [/eye/i, 'eyes'],
    [/metal|button|zip/i, 'metal'],
    [/hood|knit|sweater/i, 'knitwear'],
    [/denim|trouser/i, 'denim'],
    [/leather/i, 'leather'],
    [/effect/i, 'effects'],
    [/accessor/i, 'accessories'],
  ];
  return matches.find(([pattern]) => pattern.test(name))?.[1] ?? 'cotton';
}

const hullVertex = `
#include <common>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
uniform vec2 viewportPx;
uniform float widthPx;
void main(){
 #include <morphinstance_vertex>
 #include <beginnormal_vertex>
 #include <morphnormal_vertex>
 #include <skinbase_vertex>
 #include <skinnormal_vertex>
 #include <begin_vertex>
 #include <morphtarget_vertex>
 #include <skinning_vertex>
 #include <project_vertex>
 vec3 n=normalize(normalMatrix*objectNormal);
 vec2 dir=n.xy/max(.27,length(n.xy));
 float w=clamp(.65+0.42/max(.3,gl_Position.w),.7,1.7);
 gl_Position.xy+=dir*(2.0*widthPx*w/viewportPx)*gl_Position.w;
 gl_Position.z+=.00004*gl_Position.w;
}`;
const hullFragment = `
uniform vec3 ink;
void main(){
 gl_FragColor=vec4(ink,1.);
 #include <colorspace_fragment>
}`;
function paint(
  mat: T.MeshStandardMaterial,
  kind: Kind,
  spring: { value: number },
) {
  const [, , low, mid, soft, spec, threshold] = ramps[kind];
  const previous = mat.onBeforeCompile,
    key = mat.customProgramCacheKey;
  mat.customProgramCacheKey = () => 'morphora-anime-v2-' + kind + mat.name;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.sway = spring;
    shader.vertexShader =
      'varying vec3 bindPoint; varying vec2 atlas; uniform float sway;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
    bindPoint=position; atlas=uv;
    ${kind === 'hair' ? 'transformed.x+=sway*pow(uv.y,3.)*smoothstep(.05,.1,length(position.xz));' : ''}`,
      );
    shader.fragmentShader =
      'varying vec3 bindPoint; varying vec2 atlas;\n' +
      shader.fragmentShader
        .replace(
          '#include <opaque_fragment>',
          `
    vec3 N=normalize(normal);
    vec3 V=normalize(vViewPosition);
    vec3 L=normalize(vec3(0.4,0.6,0.7));
    vec3 lightTint=vec3(1.);
    #if NUM_DIR_LIGHTS > 0
      L=directionalLights[0].direction;
      vec3 keyRGB=directionalLights[0].color;
      lightTint=mix(vec3(1.),keyRGB/max(.01,max(keyRGB.r,max(keyRGB.g,keyRGB.b))),.43)
        *clamp(.75+.15*length(keyRGB),.75,1.08);
    #endif
    vec3 base=diffuseColor.rgb;
    float tone=dot(N,L);
    float edge=abs(dot(N,V));
    float gloss=max(0.,dot(N,normalize(V+L)));
    float aa=clamp(.6*fwidth(tone),${soft},.085);
    float face=0.;
    float eye=0.;
    float inkMark=0.;
    vec3 shade=vec3(1.);
    ${
      kind === 'skin'
        ? `
      face=smoothstep(1.343,1.37,bindPoint.y)*smoothstep(.018,.07,bindPoint.z);
      vec2 q=vec2(abs(atlas.x-.5),atlas.y);
      eye=face*smoothstep(.045,.079,q.x)*(1.-smoothstep(.30,.37,q.x))*(1.-smoothstep(.069,.091,abs(q.y-.35)));
      // The atlas carries the lashes and iris. Keep their contrast in side light.
      tone=mix(tone,tone*.58+.21,face);
      tone-=face*.42*smoothstep(1.445,1.465,bindPoint.y+.004*sin(190.*bindPoint.x));
      tone=mix(tone,.84,eye);
      shade=vec3(1.,.74,.79);
      float nose=abs(bindPoint.x+.003+(1.418-bindPoint.y)*.10);
      inkMark+=face*(1.-smoothstep(.001,.004,nose*2.8))*smoothstep(.476,.53,atlas.y)*(1.-smoothstep(.53,.55,atlas.y))*step(bindPoint.x,0.)*.47;
      float joint=min(abs(bindPoint.y-.472),abs(bindPoint.y-.995));
      tone-=.12*(1.-smoothstep(.002,.015,joint));
      if(bindPoint.y<.705 && abs(bindPoint.x)>.19){
        float crease=min(abs(bindPoint.y-.668),abs(bindPoint.y-.65));
        inkMark+=.32*(1.-smoothstep(.0004,.0015,crease));
      }
    `
        : ''
    }
    float halfBand=smoothstep(-.25-aa,-.25+aa,tone);
    float lit=smoothstep(.25-aa,.25+aa,tone);
    vec3 bands=mix(${low}*shade,mix(vec3(${mid}),shade,.22),halfBand);
    bands=mix(bands,vec3(1.),lit);
    vec3 pigment=base*bands;
    ${
      kind === 'hair'
        ? `
      float streak=sin(19.*atlas.x+4.*atlas.y);
      float stripe=abs(bindPoint.y-.157+.007*streak+.04*bindPoint.x);
      float glint=(1.-smoothstep(.005,.009,stripe))*smoothstep(.15,.54,tone);
      pigment*=1.23;
      pigment+=vec3(.092,.045,.16)*glint;
      inkMark+=.54*(1.-smoothstep(.04,.14,edge));
      inkMark+=.20*(1.-smoothstep(.01,.09,abs(streak)))*smoothstep(.28,.6,atlas.y);
    `
        : ''
    }
    ${
      ['cotton', 'knitwear', 'denim'].includes(kind)
        ? `
      float y=bindPoint.y;
      ${
        /^mat_outfit_(tshirt|shorts)$/.test(mat.name)
          ? `
      float hem=atlas.x;
      float width=y>1.24?.012:.008;
      float border=clamp(fwidth(hem),.0006,.003);
      inkMark+=.55*(1.-smoothstep(.00065,.00065+border,abs(hem-width)));
      inkMark+=.21*(1.-smoothstep(width-border,width+border,hem));
      `
          : ''
      }
      inkMark+=.24*(1.-smoothstep(.03,.14,edge));
      if(y<.9) pigment+=vec3(.008,.010,.019)*lit;
    `
        : ''
    }
    pigment+=base*${spec}*smoothstep(${threshold}-.022,${threshold}+.022,gloss)*(1.-eye);
    outgoingLight=mix(pigment*lightTint,base*.17,clamp(inkMark,0.,.88));
    #include <opaque_fragment>
  `,
        )
        .replace('#include <tonemapping_fragment>', '');
  };
  mat.needsUpdate = true;
  return () => {
    mat.onBeforeCompile = previous;
    mat.customProgramCacheKey = key;
    mat.needsUpdate = true;
  };
}

// Outlines live outside the asset subtree so bounds, saves and exports stay clean.
export function illustrate(root: T.Object3D, parent: T.Object3D) {
  const lines = new T.Group(),
    size = new T.Vector2(1, 1),
    spring = { value: 0 };
  const restore = new Map<T.MeshStandardMaterial, () => void>();
  const pairs: [T.Mesh, T.Mesh][] = [];
  const head = root.getObjectByName('Head'),
    q = new T.Quaternion(),
    prev = new T.Quaternion();
  let speed = 0,
    prior = 0,
    ready = false;
  root.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const hulls = mats.map((mat: T.MeshStandardMaterial) => {
      const kind = profile(mat.name);
      if (!restore.has(mat)) restore.set(mat, paint(mat, kind, spring));
      const [ink, width] = ramps[kind];
      return new T.ShaderMaterial({
        side: T.BackSide,
        depthWrite: false,
        uniforms: {
          ink: { value: new T.Color(ink) },
          viewportPx: { value: size },
          widthPx: { value: width },
          sway: spring,
        },
        vertexShader:
          kind === 'hair'
            ? 'uniform float sway;\n' +
              hullVertex.replace(
                '#include <begin_vertex>',
                '#include <begin_vertex>\n transformed.x+=sway*pow(uv.y,3.)*smoothstep(.05,.1,length(position.xz));',
              )
            : hullVertex,
        fragmentShader: hullFragment,
      });
    });
    const hull = obj.clone(false) as T.Mesh;
    hull.material = Array.isArray(obj.material) ? hulls : hulls[0]!;
    hull.morphTargetInfluences = obj.morphTargetInfluences;
    hull.castShadow = false;
    hull.receiveShadow = false;
    hull.renderOrder = 4;
    hull.matrixAutoUpdate = false;
    hull.frustumCulled = false;
    lines.add(hull);
    pairs.push([obj, hull]);
  });
  parent.add(lines);
  const inverse = new T.Matrix4();
  return {
    update(width: number, height: number, dt: number, wire = false) {
      size.set(width, height);
      lines.visible = !wire;
      root.updateWorldMatrix(true, true);
      inverse.copy(parent.matrixWorld).invert();
      if (head) {
        head.getWorldQuaternion(q);
        const step = Math.min(0.033, Math.max(0.001, dt));
        const yaw = ready ? prev.invert().multiply(q).y : 0;
        prior =
          0.72 * prior +
          0.28 * T.MathUtils.clamp((-yaw * 0.06) / step, -0.0025, 0.0025);
        speed += ((prior - spring.value) * 145 - speed * 19) * step;
        spring.value = T.MathUtils.clamp(
          spring.value + speed * step,
          -0.0025,
          0.0025,
        );
        prev.copy(q);
        ready = true;
      }
      for (const [mesh, hull] of pairs) {
        hull.visible = mesh.visible;
        hull.matrix.multiplyMatrices(inverse, mesh.matrixWorld);
        hull.matrixWorldNeedsUpdate = true;
      }
    },
    dispose() {
      lines.removeFromParent();
      for (const [, hull] of pairs)
        for (const m of [hull.material].flat()) m.dispose();
      for (const reset of restore.values()) reset();
    },
  };
}

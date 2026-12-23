import * as T from 'three';

export const inspectionModes = [
  'Composite',
  'Unlit',
  'Normals',
  'Diffuse',
  'Cel only',
  'Face planes',
  'Eye protection',
  'Outline only',
  'Neutral',
  'Face mask',
  'Atlas detail',
  'Composite without ink',
] as const;
export type FaceMode = (typeof inspectionModes)[number];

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

// Conservative bind-space interiors for the V2 tee, hoodie and shorts.
// This affects only the composite preview. Keep garment edges, collision
// geometry, inspection views and exported skin untouched.
const covered = `
uniform vec3 outfit;
bool coveredInterior(vec3 p) {
  float x=abs(p.x);
  if (outfit.z>.5 && x<.15 && p.y>.64 && p.y<.851) return true;
  if (outfit.x>.5 && x<.176 && p.y>.904 && p.y<1.176) return true;
  return outfit.y>.5 && x>.155 && x<.403 && p.y>.92 && p.y<1.21;
}
`;

const hullVertex = `
#include <common>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#ifdef FACE_HULL
 varying vec3 hullBind;
 #ifndef ANYA_FACE
 attribute float _facezone;
 #endif
 varying float faceFacing;
 #endif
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
 float w=clamp(.75+.26/max(.35,gl_Position.w),.78,1.36);
 #ifdef FACE_HULL
   // Thin triangles can reverse winding during projected extrusion.
   // Only silhouette-facing fragments should contribute facial ink.
   vec3 toEye=isOrthographic?vec3(0.,0.,1.):normalize(-mvPosition.xyz);
   #ifdef ANYA_FACE
     float _facezone=anyaPortrait(position,uv);
   #endif
   hullBind=position;
   faceFacing=_facezone*dot(n,toEye);
   w*=mix(1.,.77,_facezone);
   mvPosition.z-=.0007*_facezone;
   gl_Position=projectionMatrix*mvPosition;
 #endif
 gl_Position.xy+=dir*(2.0*widthPx*w/viewportPx)*gl_Position.w;
 gl_Position.z+=.00004*gl_Position.w;
}`;
const hullFragment = `
uniform vec3 ink;
#ifdef ANYA_FACE
 varying vec3 hullBind;
 ${covered}
#endif
#ifdef FACE_HULL
 varying float faceFacing;
#endif
void main(){
 #ifdef FACE_HULL
   if(faceFacing>.65)discard;
   #ifdef ANYA_FACE
     if(coveredInterior(hullBind))discard;
   #endif
 #endif
 gl_FragColor=vec4(ink,1.);
 #include <colorspace_fragment>
}`;
// Anya's portrait is in the same atlas layout as Alex's. Her body cage
// samples one flat skin swatch. Derive the mask without editing shared GLBs.
const anyaPortrait = `
float anyaPortrait(vec3 p, vec2 st) {
  return step(.001,distance(st,vec2(.032,.05))) *
         smoothstep(1.279,1.300,p.y) * smoothstep(-.02,.045,p.z);
}
`;

function paint(
  mat: T.MeshStandardMaterial,
  kind: Kind,
  inspection: { value: number },
  anya: boolean,
  outfit: { value: T.Vector3 },
) {
  const [, , low, mid, soft, spec, threshold] = ramps[kind];
  // The Shinobi set shares one charcoal fabric across the waist. Use the
  // trousers' cool highlight on the shirt too, excluding the zip and badges.
  const fabricLight = mat.name === 'ShinobiCharcoal'
    ? '1.0 - smoothstep(0.04, 0.10, max(base.r, max(base.g, base.b)))'
    : anya
      ? (mat.name === 'mat_outfit_shorts' ? '1.0' : '0.0')
      : '1.0 - step(0.9, y)';
  const twins = mat.name === 'mat_hair_violet_twins';
  const previous = mat.onBeforeCompile,
    key = mat.customProgramCacheKey;
  const baseKey = key.call(mat);
  mat.customProgramCacheKey = () =>
    'morphora-anime-v2.1-' + (anya ? 'anya-' : '') + kind + mat.name + baseKey;
  mat.onBeforeCompile = (shader, renderer) => {
    // Keep fitted skin masks. Classic Lambert actors have a competing toon pass.
    if (mat.isMeshStandardMaterial) previous.call(mat, shader, renderer);
    shader.uniforms.inspection = inspection;
    shader.uniforms.outfit = outfit;
    const skin = kind === 'skin';
    shader.vertexShader =
      (skin
        ? (anya ? anyaPortrait : 'attribute float _facezone;') +
          ' varying float portraitMask;\n'
        : '') +
      'varying vec3 bindPoint; varying vec2 atlas;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
    bindPoint=position; atlas=uv;
    ${skin ? (anya ? 'portraitMask=anyaPortrait(position,uv);' : 'portraitMask=_facezone;') : ''}
`,
      );
    shader.fragmentShader =
      (skin && anya ? covered : '') +
      (skin ? 'varying float portraitMask;\n' : '') +
      'uniform int inspection; varying vec3 bindPoint; varying vec2 atlas;\n' +
      shader.fragmentShader
        .replace(
          '#include <opaque_fragment>',
          `
    ${anya && skin ? 'if(inspection==0 && coveredInterior(bindPoint))discard;' : ''}
    // Three transforms skinned normals and directional lights to view space.
    vec3 N=normalize(normal);
    vec3 V=normalize(vViewPosition);
    vec3 L=normalize(mat3(viewMatrix)*vec3(0.4,0.6,0.7));
    vec3 lightTint=vec3(1.);
    #if NUM_DIR_LIGHTS > 0
      L=normalize(directionalLights[0].direction);
      vec3 keyRGB=directionalLights[0].color;
      lightTint=mix(vec3(1.),keyRGB/max(.01,max(keyRGB.r,max(keyRGB.g,keyRGB.b))),.43)
        *clamp(.75+.15*length(keyRGB),.75,1.08);
    #endif
    vec3 base=diffuseColor.rgb;
    float diffuse=dot(N,L);
    float tone=diffuse;
    float edge=abs(dot(N,V));
    float gloss=max(0.,dot(N,normalize(V+L)));

    float face=0.;
    float eye=0.;
    float inkMark=0.;
    vec3 shade=vec3(1.);
    ${
      kind === 'skin'
        ? `
      face=clamp(portraitMask,0.,1.);
      // Keep the original painted bridge, lip and lashes. Lift the eye ink
      // after quantization so the boundary cannot generate extra shadow bands.
      vec2 q=vec2(abs(atlas.x-.5),atlas.y);
      vec2 orbit=(q-vec2(.19,.35))/vec2(.158,.115);
      eye=face*(1.-smoothstep(.63,1.07,length(orbit)));
      tone=mix(diffuse,diffuse*.74+.18,face);
      ${anya ? 'tone=max(tone,mix(-1.,-.16,face));' : ''}
      shade=mix(vec3(1.,.74,.79),vec3(1.,.85,.88),face);
      float joint=min(abs(bindPoint.y-.472),abs(bindPoint.y-.995));
      tone-=.12*(1.-smoothstep(.002,.015,joint));
      if(${anya ? 'false' : 'true'} && bindPoint.y<.705 && abs(bindPoint.x)>.19){
        float crease=min(abs(bindPoint.y-.668),abs(bindPoint.y-.65));
        inkMark+=.32*(1.-smoothstep(.0004,.0015,crease));
      }
    `
        : ''
    }
    if(inspection==4)tone=diffuse;
    float aa=clamp(.68*fwidth(tone),mix(${soft},.045,face),.085);
    float halfBand=smoothstep(-.25-aa,-.25+aa,tone);
    float lit=smoothstep(.25-aa,.25+aa,tone);
    vec3 bands=mix(${low}*shade,mix(vec3(${mid}),shade,.22),halfBand);
    bands=mix(bands,vec3(1.),lit);
    if(inspection!=4 && inspection!=5)
      bands=mix(bands,vec3(1.),eye*.78);
    vec3 pigment=base*bands;
    ${
      kind === 'hair'
        ? `
      float streak=sin(19.*atlas.x+4.*atlas.y);
      // The twins use a baked crown and two tail highlights in UV1.
      float stripe=abs(bindPoint.y-.157+.007*streak+.04*bindPoint.x);
      float glint=(1.-smoothstep(.005,.009,stripe))*smoothstep(.15,.54,tone);
      pigment*=1.23;
      ${twins ? '' : 'pigment+=vec3(.092,.045,.16)*glint;'}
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
      float hem=${
        anya
          ? mat.name === 'mat_outfit_shorts'
            ? 'abs(y-.602)'
            : '(abs(bindPoint.x)>.18 ? abs(dot(vec2(abs(bindPoint.x)-.14,y-1.188),vec2(.806,-.592))-.138) : abs(y-.87))'
          : 'atlas.x'
      };
      float width=y>1.24?.012:.008;
      float border=clamp(fwidth(hem),.0006,.003);
      inkMark+=.55*(1.-smoothstep(.00065,.00065+border,abs(hem-width)));
      inkMark+=.21*(1.-smoothstep(width-border,width+border,hem));
      `
          : ''
      }
      inkMark+=.24*(1.-smoothstep(.03,.14,edge));
      pigment+=vec3(.008,.010,.019)*lit*(${fabricLight});
    `
        : ''
    }
    pigment+=base*${spec}*smoothstep(${threshold}-.022,${threshold}+.022,gloss)*(1.-face);
    outgoingLight=mix(pigment*lightTint,base*.17,clamp(inkMark,0.,.88));
    outgoingLight+=totalEmissiveRadiance;
    if(inspection==1)outgoingLight=base;
    if(inspection==2)outgoingLight=.5+.5*(transpose(mat3(viewMatrix))*N);
    if(inspection==3)outgoingLight=base*(.24+.76*max(0.,diffuse));
    if(inspection>=4 && inspection<=6)outgoingLight=base*bands;
    if(inspection==7)outgoingLight=mix(vec3(.96),vec3(.045),inkMark);
    if(inspection==8)outgoingLight=vec3(.64)*(.38+.62*max(0.,diffuse));
    if(inspection==9)outgoingLight=vec3(eye,face,.08);
    if(inspection==10)outgoingLight=mix(base,base*.17,inkMark);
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
  const anya = Boolean(root.getObjectByName('AnyaBody'));
  const inspection = { value: 0 };
  const outfit = { value: new T.Vector3() };
  const tee = root.getObjectByName('AnyaCrewTee');
  const hoodie = root.getObjectByName('AnyaBasicHoodie');
  const shorts = root.getObjectByName('AnyaShorts');
  const lines = new T.Group(),
    size = new T.Vector2(1, 1);
  const restore = new Map<T.MeshStandardMaterial, () => void>();
  const hairCopies = new Map<T.Mesh, T.Material>();
  const pairs: [T.Mesh, T.Mesh][] = [];
  root.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return;
    // Skip pre-baked portable studio ink hull meshes/primitives so GLBs with baked outlines are never double-outlined.
    if (obj.userData.morphoraStudioInk || /_StudioInk$/i.test(obj.name)) return;
    const rawMats = Array.isArray(obj.material) ? obj.material : [obj.material];
    if (rawMats.every((m) => m?.userData?.morphoraStudioInk || /_StudioInk$/i.test(m?.name ?? ''))) return;
    // Classic actors share one unnamed material across hair and clothes.
    if (obj.userData.layer === 'hair' && !Array.isArray(obj.material) && !/hair/i.test(obj.material.name)) {
      hairCopies.set(obj, obj.material);
      obj.material = obj.material.clone();
      obj.material.name = 'studio_hair';
    }
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const hulls = mats.map((mat: T.MeshStandardMaterial) => {
      const kind = profile(mat.name);
      if (!restore.has(mat))
        restore.set(mat, paint(mat, kind, inspection, anya, outfit));
      const [ink, width] = ramps[kind];
      return new T.ShaderMaterial({
        defines: kind === 'skin' ? { FACE_HULL: 1, ANYA_FACE: anya } : {},
        side: T.BackSide,
        depthTest: true,
        depthWrite: false,
        uniforms: {
          outfit,
          ink: { value: new T.Color(ink) },
          viewportPx: { value: size },
          widthPx: { value: width },
        },
        vertexShader: anya && kind === 'skin' ? anyaPortrait + hullVertex : hullVertex,
        fragmentShader: hullFragment,
      });
    });
    const hull = obj.clone(false) as T.Mesh;
    hull.material = Array.isArray(obj.material) ? hulls : hulls[0]!;
    hull.morphTargetInfluences = obj.morphTargetInfluences;
    hull.raycast = () => {};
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
    inspect(mode: FaceMode) {
      inspection.value = inspectionModes.indexOf(mode);
    },
    update(width: number, height: number, _dt: number, hideOutline = false) {
      if (anya) {
        const composite = !hideOutline && inspection.value === 0;
        outfit.value.set(composite && (tee?.visible || hoodie?.visible) ? 1:0,
          composite && hoodie?.visible ? 1:0, composite && shorts?.visible ? 1:0);
      }
      size.set(width, height);
      lines.visible =
        root.parent === parent && !hideOutline && (inspection.value === 0 || inspection.value === 7);
      if (!lines.visible) return;
      root.updateWorldMatrix(true, true);
      inverse.copy(parent.matrixWorld).invert();
      for (const [mesh, hull] of pairs) {
        hull.geometry = mesh.geometry;
        // Outlines are siblings of the model and do not inherit hidden layers.
        hull.visible = mesh.visible;
        for (let node = mesh.parent; node && node !== parent && hull.visible; node = node.parent)
          hull.visible = node.visible;
        hull.matrix.multiplyMatrices(inverse, mesh.matrixWorld);
        hull.matrixWorldNeedsUpdate = true;
      }
    },
    dispose() {
      lines.removeFromParent();
      for (const [, hull] of pairs)
        for (const m of [hull.material].flat()) m.dispose();
      for (const reset of restore.values()) reset();
      for (const [mesh, original] of hairCopies) {
        (mesh.material as T.Material).dispose();
        mesh.material = original;
      }
    },
  };
}

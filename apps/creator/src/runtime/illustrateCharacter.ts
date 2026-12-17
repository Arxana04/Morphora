import * as T from 'three';
import { illustrate as illustrateBase } from './anime';
import { sakuraEyes } from '../animeModels/sakuraEyes';

// Keep the shared renderer independent of development-only donor materials.
// Install the Sakura overrides only on those materials, even in a mixed look.
export function illustrate(root:T.Object3D,parent:T.Object3D){
 const before=parent.children.length;
 const renderer=illustrateBase(root,parent);
 const eyes=root.getObjectByName('Sakura_face')?.userData.sakuraJade?sakuraEyes():undefined;
 const lines=parent.children[before];
 const seen=new Set<T.Material>();
 root.traverse(node=>{
   if(!(node instanceof T.Mesh))return;
   for(const mat of [node.material].flat() as T.Material[]){
     if(seen.has(mat)||!['Sakura_face','Sakura_hair'].includes(mat.name))continue;
     seen.add(mat);
     const jade=mat.name==='Sakura_face'?eyes:undefined;
     const paint=mat.onBeforeCompile,key=mat.customProgramCacheKey();
     mat.customProgramCacheKey=()=>key+(jade?'-jade':'-rose');
     mat.onBeforeCompile=(shader,gl)=>{
       paint.call(mat,shader,gl);
       shader.fragmentShader=shader.fragmentShader.replace('outgoingLight=mix(pigment',`
         pigment=base*mix(vec3(.52,.36,.41),vec3(1.03,1.,1.),smoothstep(-.78,.55,tone));
         outgoingLight=mix(pigment`);
       if(jade){
         shader.uniforms.sakuraPortrait={value:jade.texture};
         shader.fragmentShader='uniform sampler2D sakuraPortrait;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
          vec2 eyeUV=vec2(.5+sign(bindPoint.x)*(.27+(abs(bindPoint.x)-.031)/.125),.504-(bindPoint.y-1.34925)/.0365);
          eyeUV.y += (.031-abs(bindPoint.x))*2.1;
          if(bindPoint.z>.022 && all(greaterThan(eyeUV,vec2(0.))) && all(lessThan(eyeUV,vec2(1.)))){
            vec4 paint=texture2D(sakuraPortrait,eyeUV);
            outgoingLight=mix(outgoingLight,paint.rgb,paint.a);
          }
          #include <opaque_fragment>`);
       }
     };
     const hull=lines?.getObjectByName(node.name);
     if(hull instanceof T.Mesh&&hull.material instanceof T.ShaderMaterial){
       const hair=mat.name==='Sakura_hair';
       hull.material.uniforms.ink!.value.set(hair?'#843953':'#663334');
       hull.material.uniforms.widthPx!.value=hair?1.05:.62;
     }
   }
 });
 return {...renderer,eyes,dispose(){eyes?.texture.dispose();renderer.dispose()}};
}

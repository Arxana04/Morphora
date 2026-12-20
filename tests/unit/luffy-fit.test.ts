import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { AnimationMixer, SkinnedMesh, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { fitMotion, maskCoveredSkin } from '../../apps/creator/src/animeModels/CastPreview'
import { parseMotionClips } from '../../apps/creator/src/runtime/alexMotion'

const bytes = (path: string) => Uint8Array.from(readFileSync(path)).buffer

it('keeps skin beneath both cuffs and the waistband attached through every Luffy clip', async () => {
 const {scene}=await new GLTFLoader().parseAsync(bytes('review/anime/one-piece/v2/Luffy.glb'),'')
 const shorts=scene.getObjectByName('Luffy_trousers') as SkinnedMesh
 const body=scene.getObjectByName('AlexBody') as SkinnedMesh
 maskCoveredSkin(scene)
 const shader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <clipping_planes_fragment>'}
 const material=Array.isArray(body.material)?body.material[0]!:body.material
 material.onBeforeCompile(shader as never, {} as never)
 const cut=Number(shader.fragmentShader.match(/restPosition.y > ([0-9.]+) && restPosition.y </)?.[1])
 const pos=shorts.geometry.attributes.position!
 const indices=Array.from({length:pos.count},(_,i)=>i)
 const cuffs=[-1,1].map(side=>indices.filter(i=>pos.getX(i)*side>0&&pos.getY(i)<.50))
 for(const cuff of cuffs){
   expect(cuff.length).toBeGreaterThan(10)
   expect(cut).toBeGreaterThan(Math.max(...cuff.map(i=>pos.getY(i)))+.025)
 }
 const clips=fitMotion(scene,await parseMotionClips(bytes('review/alex-v2/creator-dev/Alex-motion.glb')))
 expect(clips.map(c=>c.name)).toEqual(['Idle','Walk_Forward','Run_Forward','Sprint_Forward','Jump'])
 const mixer=new AnimationMixer(scene)
 scene.updateMatrixWorld(true)
 const hips=scene.getObjectByName('Hips')!
 const vertex=(m:SkinnedMesh,i:number)=>m.getVertexPosition(i,new Vector3()).applyMatrix4(m.matrixWorld)
 const waist=indices.filter(i=>pos.getY(i)>.81).map(i=>({i,p:hips.worldToLocal(vertex(shorts,i))}))
 expect(waist.length).toBeGreaterThan(0)
 const skin=body.geometry.attributes.position!
 const knees=[-1,1].map(side=>Array.from({length:skin.count},(_,i)=>i).filter(i=>skin.getX(i)*side>0&&skin.getY(i)<cut&&skin.getY(i)>.46))
 for(const clip of clips){
   mixer.clipAction(clip).play()
   let drift=0,gap=0
   for(let frame=0;frame<32;frame++){
     mixer.setTime(clip.duration*frame/32)
     scene.updateMatrixWorld(true)
     for(const {i,p} of waist)drift=Math.max(drift,hips.worldToLocal(vertex(shorts,i)).distanceTo(p))
     cuffs.forEach((ring,k)=>{
       const center=ring.reduce((v,i)=>v.add(vertex(shorts,i)),new Vector3()).divideScalar(ring.length)
       gap=Math.max(gap,Math.min(...knees[k]!.map(i=>center.distanceTo(vertex(body,i)))))
     })
   }
   expect(drift,clip.name).toBeLessThan(.0001)
   expect(gap,clip.name).toBeLessThan(.085)
   mixer.stopAllAction()
 }
})

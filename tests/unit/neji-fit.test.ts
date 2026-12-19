import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { AnimationMixer, SkinnedMesh, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { fitNejiLayers } from '../../apps/creator/src/animeModels/nejiFit'
import { fitMotion } from '../../apps/creator/src/animeModels/CastPreview'
import { parseMotionClips } from '../../apps/creator/src/runtime/alexMotion'

const bytes = (path: string) => Uint8Array.from(readFileSync(path)).buffer

it('keeps both Neji waistlines attached to the sash during run and jump', async () => {
  const {scene} = await new GLTFLoader().parseAsync(bytes('review/studio-cast/Neji.glb'), '')
  const hips = scene.getObjectByName('Hips')!
  fitNejiLayers(scene)
  const clips = fitMotion(scene, await parseMotionClips(bytes('review/alex-v2/creator-dev/Alex-motion.glb')))
  const motions = clips.filter(c => /^(Run_Forward|Jump)$/i.test(c.name))
  expect(motions).toHaveLength(2)
  const mixer = new AnimationMixer(scene)
  scene.updateMatrixWorld(true)
  const anchors = ['Neji_outerwear','Neji_trousers'].flatMap(name => {
    const mesh = scene.getObjectByName(name) as SkinnedMesh
    const points = []
    const { position, skinWeight } = mesh.geometry.attributes
    for (let i=0; i<position!.count; i++) {
      const sum = skinWeight!.getX(i) + skinWeight!.getY(i) + skinWeight!.getZ(i)
      expect(sum).toBeCloseTo(1, 6)
      if (position!.getY(i) >= .79) {
        points.push({mesh, i, rest: hips.worldToLocal(mesh.localToWorld(mesh.getVertexPosition(i,new Vector3())))})
      }
    }
    expect(points.length).toBeGreaterThan(0)
    return points
  })
  for (const clip of motions) {
    mixer.clipAction(clip).play()
    let drift = 0
    for (let frame=0; frame<24; frame++) {
      mixer.setTime(clip.duration * frame / 24)
      scene.updateMatrixWorld(true)
      for (const {mesh,i,rest} of anchors) {
        const p = mesh.localToWorld(mesh.getVertexPosition(i,new Vector3()))
        drift = Math.max(drift, hips.worldToLocal(p).distanceTo(rest))
      }
    }
    expect(drift).toBeLessThan(.0001)
    mixer.stopAllAction()
  }
})

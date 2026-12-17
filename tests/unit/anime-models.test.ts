import { expect, it } from 'vitest'
import { SkinnedMesh, Vector3 } from 'three'
import { writeFileSync } from 'node:fs'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { names } from '../../apps/creator/src/animeModels/source/models.js'
import { editedModel, meshes } from '../../apps/creator/src/animeModels/edits'
import { bindModel, exportPreview } from '../../apps/creator/src/animeModels/rig'

it('includes the entire episode lineup', () => {
  expect(names).toEqual(['Naruto','Sasuke','Kakashi','Sakura','Itachi','Hinata','Tsunade','Annie'])
})

it.each(names)('preserves edited %s geometry and joints through GLB', async name => {
  const original = editedModel(name, [])
  if (process.env.CAST_EVIDENCE_DIR) {
    writeFileSync(process.env.CAST_EVIDENCE_DIR + '/' + name + '.glb', new Uint8Array(await exportPreview(bindModel(original))))
  }
  const first = meshes(original)[0]!
  const point = new Vector3().fromBufferAttribute(first.geometry.getAttribute('position'),0)
  const actor = editedModel(name, [
    {kind:'pose', joint:'arm-l', axis:'z', value:20},
    {kind:'scale', joint:'head', value:1.05},
    {kind:'brush', part:0, point:point.toArray(), delta:[0,0,0.004], radius:0.03}
  ])
  const source = meshes(actor)
  expect(source[0]!.geometry.getAttribute('position').getZ(0)).toBeCloseTo(point.z+0.004,6)
  expect(first.geometry.getAttribute('position').getZ(0)).toBe(point.z)
  const model = bindModel(actor)
  const bytes = await exportPreview(model)
  if (!(bytes instanceof ArrayBuffer)) throw Error('Invalid GLB')
  const {scene} = await new GLTFLoader().parseAsync(bytes,'')
  scene.updateMatrixWorld(true)
  const loaded = meshes(scene)
  expect(loaded.length).toBe(source.length)
  expect(scene.getObjectByName('arm-l')?.rotation.z).toBeCloseTo(20*Math.PI/180)
  const a = new Vector3(), b = new Vector3()
  let maximum = 0
  loaded.forEach((mesh,i)=>{
    if (!(mesh instanceof SkinnedMesh)) throw Error('Missing skin')
    const input = source[i]!
    const n = input.geometry.getAttribute('position').count
    expect(mesh.geometry.getAttribute('position').count).toBe(n)
    for (let j=0;j<n;j++) {
      input.getVertexPosition(j,a).applyMatrix4(input.matrixWorld)
      mesh.getVertexPosition(j,b).applyMatrix4(mesh.matrixWorld)
      maximum = Math.max(maximum,a.distanceTo(b))
    }
  })
  expect(maximum).toBeLessThan(0.00001)
}, 15000)

it.each(names)('separates %s hair, costume regions and body geometry', async name => {
  const layers = ['hair','upper','lower','shoes'] as const
  for (const layer of layers) {
    const visible = meshes(editedModel(name,[{kind:'layer',layer,visible:false}]))
    expect(visible.some(m=>m.userData.layer==='hair')).toBe(layer!=='hair')
    for (const region of ['upper','lower','shoes']) {
      const group = visible.filter(m=>m.userData.region===region)
      expect(group.length).toBeGreaterThan(0)
      expect(group.every(m=>m.userData.layer===(region===layer?'anatomy':'costume'))).toBe(true)
    }
  }
  const body = editedModel(name,layers.map(layer=>({kind:'layer',layer,visible:false})))
  expect(body.getObjectByName('hand-r')).toBeTruthy()
  expect(body.getObjectByName('toes-l')).toBeTruthy()
  const data = await exportPreview(bindModel(body))
  if (!(data instanceof ArrayBuffer)) throw Error('Invalid body GLB')
  const {scene} = await new GLTFLoader().parseAsync(data,'')
  expect(meshes(scene).every(m=>/^(face|anatomy)_/.test(m.name))).toBe(true)
},20000)

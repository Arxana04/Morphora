// Evaluate the fitted claw tips and soles at every stride key before baking root clearance.
import { readFileSync } from 'node:fs'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { AnimationMixer, Vector3 } from 'three'
const bytes = readFileSync(0)
const { scene, animations } = await new GLTFLoader().parseAsync(
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
  '',
)
const mixer = new AnimationMixer(scene)
const offsets = {}
const p = new Vector3()
const soles = ['beast_fur_v1', 'toeClaws'].map((name) => {
  const mesh = scene.getObjectByName(name)
  const positions = mesh.geometry.attributes.position
  const ids = Array.from({ length: positions.count }, (_, i) => i).filter(
    (i) => positions.getY(i) < 0.18,
  )
  return { mesh, ids }
})
for (const clip of animations) {
  if (
    !['Walk_Forward', 'Run_Forward', 'Sprint', 'Crouch', 'Land'].includes(
      clip.name,
    )
  )
    continue
  const track = clip.tracks.find((t) => t.name === 'Hips.position')
  mixer.clipAction(clip).play()
  function lowest(t) {
    mixer.setTime(t)
    scene.updateMatrixWorld(true)
    let min = Infinity
    for (const { mesh, ids } of soles)
      for (const i of ids) {
        mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld)
        min = Math.min(p.y, min)
      }
    return min
  }
  const keys = Array.from(track.times)
  const lifts = keys.map((t) => 0.0005 - lowest(t))
  // Quaternion interpolation can lower a claw between two planted keys.
  const margins = keys.map(() => 0)
  for (let i = 1; i < keys.length; i++) {
    for (const alpha of [0.25, 0.5, 0.75]) {
      const y =
        lowest(keys[i - 1] * (1 - alpha) + keys[i] * alpha) +
        lifts[i - 1] * (1 - alpha) +
        lifts[i] * alpha
      for (const k of [i - 1, i]) margins[k] = Math.max(margins[k], 0.0003 - y)
    }
  }
  margins[0] = margins[keys.length - 1] = Math.max(margins[0], margins.at(-1))
  offsets[clip.name] = lifts.map((v, i) => v + margins[i])
  mixer.stopAllAction()
}
process.stdout.write(JSON.stringify(offsets))

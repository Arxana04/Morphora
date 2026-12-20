import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { AnimationMixer, Vector3 } from 'three'
import assert from 'node:assert/strict'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import {
  beastBinding,
  revision,
} from '../../packages/cloth-engine/dist/index.js'
const dir = 'review/lucci-hybrid/'
const read = (name) => JSON.parse(readFileSync(dir + name))
const recipe = read('recipe.json')
function checked(path, hash) {
  const data = readFileSync(path)
  assert.equal(createHash('sha256').update(data).digest('hex'), hash)
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)
}
for (const [name, item] of Object.entries(read('baseline.json')))
  checked('submissions/cp9/' + name + '.glb', item.sha256)
const loader = new GLTFLoader()
const { scene, animations } = await loader.parseAsync(
  checked(dir + recipe.id + '.glb', recipe.sha256),
  '',
)
const { scene: base } = await loader.parseAsync(
  checked('assets/bodies/beast/beast_hybrid_v1.glb', recipe.foundation.sha256),
  '',
)
const body = base.getObjectByName('BeastHybridSkin')
const binding = beastBinding(base, recipe.foundation.sha256)
for (const [name, value] of Object.entries(recipe.morphs)) {
  const index = body.morphTargetDictionary[name]
  assert.ok(Number.isInteger(index), name)
  body.morphTargetInfluences[index] = value
}
const profile = JSON.parse(
  readFileSync('styleguard/standards/beast-hybrid.standard.json'),
)
assert.equal(profile.id, recipe.foundation.id)
assert.equal(profile.version, recipe.foundation.version)
assert.equal(profile.extension, recipe.foundation.rig)
assert.equal(profile.tail, false)
for (const side of ['Left', 'Right']) {
  for (const part of profile.leg)
    assert(scene.getObjectByName(side + part)?.isBone, side + part)
  for (const digit of profile.digits)
    assert(scene.getObjectByName(side[0] + digit + '2')?.isBone, digit)
}
let vertices = 0,
  meshes = 0
scene.traverse((m) => {
  if (!m.isMesh) return
  assert(m.isSkinnedMesh && m.skeleton.bones.length === 80)
  meshes++
  const { position, skinWeight, skinIndex } = m.geometry.attributes
  assert(
    position.array.every(Number.isFinite) &&
      skinIndex.array.every((i) => i < 80),
  )
  vertices += position.count
  for (let i = 0; i < position.count; i++)
    assert(
      Math.abs(
        skinWeight.getX(i) +
          skinWeight.getY(i) +
          skinWeight.getZ(i) +
          skinWeight.getW(i) -
          1,
      ) < 0.0001,
    )
})
assert(!base.getObjectByName('Tail00'))
for (let i = 1; i < 12; i++)
  assert.equal(
    scene.getObjectByName('Tail' + String(i).padStart(2, '0')).parent.name,
    'Tail' + String(i - 1).padStart(2, '0'),
  )
for (const clip of animations)
  assert(clip.validate() && clip.tracks.some((t) => t.name.includes('Tail')))
// Sample the exported skin, including the joint extensions. Distances are in metres.
const mixer = new AnimationMixer(scene)
const sample = new Vector3()
function minimum(name) {
  const m = scene.getObjectByName(name)
  let low = Infinity
  for (let i = 0; i < m.geometry.attributes.position.count; i += 1) {
    m.getVertexPosition(i, sample).applyMatrix4(m.matrixWorld)
    assert(sample.toArray().every(Number.isFinite))
    low = Math.min(low, sample.y)
  }
  return +low.toFixed(5)
}
const ground = []
for (const clip of animations) {
  mixer.clipAction(clip).play()
  for (const phase of Array.from({ length: 48 }, (_, i) => i / 48)) {
    mixer.setTime(phase * clip.duration)
    scene.updateMatrixWorld(true)
    ground.push({
      clip: clip.name,
      phase,
      claws: minimum('toeClaws'),
      feet: minimum('beast_fur_v1'),
      tail: Math.min(minimum('beast_tail_v1'), minimum('tailTip')),
    })
  }
  mixer.stopAllAction()
}
const articulation = {}
for (const [joint, part] of [
  ['Head', 'muzzle'],
  ['Jaw', 'jaw'],
  ['LeftUpperArm', 'jacket'],
  ['LIndex2', 'handClaws'],
  ['Tail00', 'tailTip'],
]) {
  const bone = scene.getObjectByName(joint)
  const mesh = scene.getObjectByName(part)
  const saved = bone.quaternion.clone()
  function points() {
    scene.updateMatrixWorld(true)
    return Array.from(
      { length: mesh.geometry.attributes.position.count },
      (_, i) => mesh.getVertexPosition(i, new Vector3()),
    )
  }
  const rest = points()
  bone.rotateZ(0.4)
  const delta = Math.max(...points().map((p, i) => p.distanceTo(rest[i])))
  assert(delta > 0.0001, joint)
  articulation[joint] = { part, maxDisplacementM: delta }
  bone.quaternion.copy(saved)
}
const clothing = {}
for (const id of ['jacket', 'trousers']) {
  const positions = scene
    .getObjectByName(id)
    .geometry.attributes.position.array.slice()
  // The collar reaches the neck and the hem overlaps the upper thighs. Trouser cuffs extend past the calf to the hock.
  const jacket = id === 'jacket'
  const limbRegions = jacket
    ? ['Shoulder', 'UpperArm', 'Forearm', 'Thigh']
    : ['Calf', 'Thigh', 'Hock']
  const regions = [
    'waist',
    'pelvis',
    ...(jacket ? ['chest', 'neck'] : []),
    ...['Left', 'Right'].flatMap((side) =>
      limbRegions.map((region) => side + region),
    ),
  ]
  const garment = binding.bind({
    id,
    assetRevision: recipe.sha256,
    positions,
    regions,
    maxDistanceM: 0.12,
  })
  const index = body.morphTargetDictionary.chestDepth
  body.morphTargetInfluences[index] = 0.95
  const target = binding.read()
  const preview = garment.preview(target, revision(target).shape)
  body.morphTargetInfluences[index] = recipe.morphs.chestDepth
  clothing[id] = {
    vertices: positions.length / 3,
    bound: garment.bound,
    unresolved: preview.unresolved.length,
    reliableSign: preview.reliableSign,
  }
}
for (const sample of ground)
  assert(
    Math.min(sample.feet, sample.claws, sample.tail) >= 0,
    JSON.stringify(sample),
  )
for (const fit of Object.values(clothing)) assert.equal(fit.unresolved, 0)
const report = {
  profile: profile.id,
  pendingReview: profile.requiresReview,
  sha256: recipe.sha256,
  meshes,
  vertices,
  clips: animations.map((a) => a.name),
  clothing,
  ground,
  articulation,
  status: 'In review',
  chestDepthPreview: 0.95,
}
console.log(report)
writeFileSync(dir + 'styleguard.json', JSON.stringify(report, null, 2) + '\n')

import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { MathUtils, Vector3 } from 'three'
import { scene, deform } from './packages/physics-validator/scene.ts'
import { suite, duration } from './packages/physics-validator/clips.ts'
import { resolvePreset } from './packages/shared-types/preset.ts'
import { contacts } from './packages/compatibility-validator/contacts.ts'
import { HairAnimation } from '../packages/character-assembler/src/hair.ts'

const id = process.argv[2] ?? 'female_slim'
resolvePreset(id, '2.0.0', 'anya_low_twins')
const ref = resolvePreset(id, '2.0.0').ref
const parts = await Promise.all(
  [
    'bodies/female/female_base_v2',
    'clothing/female/crew_tee',
    'clothing/female/shorts',
    'clothing/female/hoodie',
    'hair/anya_low_twins',
  ].map((p) => scene(readFileSync('../assets/' + p + '.glb'), ref)),
)
const [base, tee, shorts, hood, twins] = parts
const mesh = (part) => part.group.children.find((m) => m.isSkinnedMesh)
const hair = mesh(twins)
const motion = new HairAnimation(twins.group)
motion.wind = {
  sample(_position, output) {
    output.set(0.18, 0, -0.045)
  },
}
const rest = hair.geometry.attributes.position.array.slice()
let first
for (const fps of [30, 60, 120]) {
  motion.reset()
  for (let i = 0; i < fps; i++) motion.update(1 / fps)
  const after = hair.geometry.attributes.position.array
  const changed = after.map((x, i) => Math.abs(x - rest[i]))
  assert(changed.every(Number.isFinite))
  assert(Math.max(...changed) > 0)
  if (first) assert.deepEqual(after, first, 'Constant wind diverged at ' + fps + ' fps')
  else first = after.slice()
  console.log({
    fps,
    maxComponentMm: 1000 * Math.max(...changed),
    fixed: changed.filter((x) => x === 0).length,
  })
  motion.reset()
  assert.deepEqual(after, rest)
}
// Verify that gravity and damping act independently of the wind provider.
const wind = motion.wind
motion.wind = undefined
function response(gravity, damping) {
  motion.reset()
  motion.gravity = gravity
  motion.damping = damping
  for (let i = 0; i < 30; i++) motion.update(1 / 60)
  return hair.geometry.attributes.position.array.slice()
}
// Gravity is compensated in the authored upright pose. Tilt the head
// so the world down vector differs from the strand frame.
const head = hair.skeleton.getBoneByName('Head')
const upright = head.quaternion.clone()
head.rotateZ(0.4)
const loaded = response(true, 1)
assert.notDeepEqual(loaded, response(false, 1))
assert.notDeepEqual(loaded, response(true, 0.5))
head.quaternion.copy(upright)
motion.damping = 1
motion.wind = wind
const axis = new Vector3()
function sample(part) {
  const m = mesh(part)
  for (const side of ['Left', 'Right']) {
    const index = m.morphTargetDictionary?.['raise' + side]
    if (index === undefined) continue
    const joint = (key) => m.skeleton.getBoneByName(side + key).quaternion
    axis.set(0, -1, 0).applyQuaternion(joint('UpperArm')).applyQuaternion(joint('Shoulder'))
    m.morphTargetInfluences[index] = MathUtils.smoothstep(axis.y, -0.56, 0.65)
  }
  return deform(part.group, (name) => part !== base || name === 'mat_body_skin').items
}
for (const top of [tee, hood]) {
  hair.morphTargetInfluences[hair.morphTargetDictionary.hoodClearance] = Number(top === hood)
  for (const { clip, samples } of suite(id)) {
    motion.reset()
    const maxima = {}
    let last = 0
    for (let i = 0; i < samples; i++) {
      const time = (duration(clip) * i) / (samples - 1)
      do {
        last = Math.min(time, last + 1 / 60)
        for (const p of [base, top, shorts, twins]) {
          p.animate(clip, last)
          p.group.updateMatrixWorld(true)
        }
        motion.update(1 / 60)
      } while (last < time)
      const [b, t, s, h] = [base, top, shorts, twins].map(sample)
      for (const [key, a, z] of [
        ['hairTop', h, t],
        ['skinTop', b, t],
        ['skinShorts', b, s],
        ['layers', t, s],
        ['hairSkin', h, b],
      ]) {
        const c = contacts(a, z, id, (p) => String(Math.floor(10 * p.y)))
        assert(c.complete, 'Inconclusive ' + key)
        if (c.pairs) process.exitCode = 1
        if (!maxima[key] || c.pairs > maxima[key].pairs)
          maxima[key] = { pairs: c.pairs, time, regions: c.regions }
      }
    }
    console.log(JSON.stringify({ top: mesh(top).name, clip: clip.name, samples, maxima }))
  }
}
motion.dispose()

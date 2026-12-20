import { applySculpt } from './sculpt.mjs'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import {
  beastBinding,
  Surface,
} from '../../packages/cloth-engine/dist/index.js'
const config = JSON.parse(readFileSync('review/lucci-hybrid/project.json'))
const data = readFileSync('assets/bodies/beast/beast_hybrid_v1.glb')
assert.equal(
  createHash('sha256').update(data).digest('hex'),
  config.foundation.sha256,
)
const { scene } = await new GLTFLoader().parseAsync(
  data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
  '',
)
const binding = beastBinding(scene, config.foundation.sha256)
const body = scene.getObjectByName('BeastHybridSkin')
applySculpt(body)
for (const [key, value] of Object.entries(config.morphs))
  body.morphTargetInfluences[body.morphTargetDictionary[key]] = value
const surface = new Surface(binding.read(), true)
assert(surface.reliable)
const points = JSON.parse(readFileSync(0))
for (let p of points) {
  for (let i = 0; i < 6; i++) {
    const hit = surface.closestSurfacePoint(p)
    if (hit.distance >= 0.0015 && surface.occupancy(p) !== 'inside') break
    for (let j = 0; j < 3; j++) p[j] = hit.point[j] + 0.003 * hit.normal[j]
  }
}
surface.dispose()
process.stdout.write(JSON.stringify(points))

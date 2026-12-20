import { it, expect } from 'vitest'
import { AnimationMixer, Box3, Vector3, Group } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { previewReader } from '../../scripts/runtime-assets'
import {
  agents,
  forms,
  residents,
  copyActor,
  releaseActor,
  modelRecord,
} from '../../apps/creator/src/animeModels/onePiece'
import { resident } from '../../apps/creator/src/animeModels/source/sea/resident.js'

const read = previewReader(process.cwd())
const roster = agents.flatMap((name) => forms(name).map(([, id]) => id))
it('keeps fifteen unique CP9 appearances and both Naruto collections', () => {
  expect(agents).toHaveLength(9)
  expect(new Set(roster).size).toBe(15)
  expect(Object.keys(residents)).toHaveLength(15)
  expect(read('/assets/studio-cast/Naruto.glb')).toBeDefined()
  expect(read('/assets/studio-cast/Rob_Lucci.glb')).toBeDefined()
  expect(read('/assets/studio-cast/Unknown.glb')).toBeUndefined()
})
function check(source: Group, npc = false) {
  const actor = copyActor(source)
  const mixer = new AnimationMixer(actor)
  expect(actor.animations.map((a) => a.name)).toEqual([
    'Idle',
    'Walk_Forward',
    'Run_Forward',
    'Sprint_Forward',
    'Jump',
    ...(npc ? ['Talk', 'Work'] : []),
  ])
  for (const clip of actor.animations) {
    expect(clip.validate()).toBe(true)
    for (const track of clip.tracks)
      expect(actor.getObjectByName(track.name.split('.')[0]!)).toBeDefined()
    const action = mixer.clipAction(clip).play()
    const poses = new Set<string>()
    for (const phase of [0, 0.25, 0.5, 0.75]) {
      mixer.setTime(phase * clip.duration)
      actor.updateMatrixWorld(true)
      const size = new Box3().setFromObject(actor, true).getSize(new Vector3())
      expect(size.toArray().every((n) => n > 0 && Number.isFinite(n))).toBe(true)
      poses.add(size.toArray().join(','))
    }
    expect(poses.size, clip.name).toBeGreaterThan(1)
    action.stop()
  }
  mixer.uncacheRoot(actor)
  releaseActor(actor)
  releaseActor(source)
}
it.each(roster)('loads and animates %s from the pinned preview', async (id) => {
  const bytes = read(modelRecord(id).url)!
  const gltf = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '')
  gltf.scene.animations = gltf.animations
  check(gltf.scene)
})
it.each(Object.keys(residents))('plays the %s resident clips', (name) =>
  check(resident(...residents[name]!), true),
)

import { readFileSync } from 'node:fs'
import { Box3, Group } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { expect, it } from 'vitest'
import { collections } from '../../apps/creator/src/animeModels/collections'
import { corps, makeCorps } from '../../apps/creator/src/animeModels/slayers/corps.js'
import { exercise } from '../../apps/creator/src/animeModels/slayers/alex-rig.js'
import { NON_HUMAN_MODELS } from '../../apps/creator/src/nonHuman/library'

it('links the entire Swordsmith roster to working pose builders', () => {
  const names = collections['demon-slayer/v1'].roster
  expect(names).toEqual(Object.values(corps).map(([name]) => name))
  expect(names).toHaveLength(13)
  for (const id of Object.keys(corps)) {
    const actor = new Group()
    const pose = makeCorps(actor, id)
    pose(1, 0, 0, 1)
    const standing = new Box3().setFromObject(actor)
    expect(standing.max.y).toBeGreaterThan(1.4)
    pose(1.4, 0, 0, 0, 1.4, 0, exercise(1.4))
    const strike = new Box3().setFromObject(actor)
    expect(strike.equals(standing)).toBe(false)
    expect([...strike.min.toArray(), ...strike.max.toArray()].every(Number.isFinite)).toBe(true)
  }
})

it('loads the registered Female Titan GLB and retains Orbit', async () => {
  expect(NON_HUMAN_MODELS.some(m => m.id === 'orbit')).toBe(true)
  const titan = NON_HUMAN_MODELS.find(m => m.id === 'annie-female-titan')!
  const bytes = readFileSync('apps/creator/public/' + titan.model)
  const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '')
  expect(new Box3().setFromObject(scene).max.y).toBeGreaterThan(8)
})

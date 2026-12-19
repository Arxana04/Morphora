import { expect, it } from 'vitest'
import { Bone, Group } from 'three'
import { jointAnimator, jointSuite } from '../packages/physics-validator/jointPoses.ts'
import { suite } from '../packages/physics-validator/clips.ts'
it('retains isolated probes and adds coordinated motion with optional finger tracks', () => {
  const runs = jointSuite('male_lean', true)
  expect(runs.slice(0, 10)).toEqual(suite('male_lean'))
  expect(runs).toHaveLength(26)
  const root = new Group()
  const finger = new Bone()
  finger.name = 'LIndex1'
  root.add(finger)
  const animate = jointAnimator(root)
  animate(runs.find((r) => r.clip.name === 'Fist')!.clip, 0.5)
  expect(finger.rotation.z).toBeCloseTo(-1.05)
  animate()
  expect(finger.rotation.z).toBeCloseTo(0)
})

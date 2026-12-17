import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { it, expect } from 'vitest'

const root = new URL('../../', import.meta.url)
const read = (file: string) => readFileSync(new URL(file, root))
const evidence = (name: string) =>
  JSON.parse(read('review/alex-v2/creator-dev/face-review/' + name + '.json').toString())
const report = evidence('checks')
const jaw = evidence('jaw')

it('binds the review to the measured meshes, generator and both shaders', () => {
  for (const [path, digest] of Object.entries(report.hashes)) {
    expect(createHash('sha256').update(read(path)).digest('hex')).toBe(digest)
  }
})
it('restores mandibular width without changing skull scale or introducing a chin spike', () => {
  const { original, before, after } = jaw
  for (const y of [1370, 1375, 1380, 1390]) {
    expect(after.widthMm[y]).toBeGreaterThan(before.widthMm[y])
    expect(Math.abs(after.widthMm[y] - original.widthMm[y])).toBeLessThan(2.5)
  }
  expect(after.widthMm[1470]).toBe(before.widthMm[1470])
  expect(after.chinYmm).toBeGreaterThan(before.chinYmm)
  expect(after.chinYmm).toBeLessThan(original.chinYmm)
  for (const region of ['nose', 'mouth', 'chin']) {
    expect(after.normalDegreesMedianP95Max[region][1]).toBeLessThan(
      before.normalDegreesMedianP95Max[region][1],
    )
  }
})
it('preserves hair overlap counts and prevents central hull intrusion at both resolutions', () => {
  const overlap = evidence('overlap')
  expect(overlap.after).toEqual(overlap.before)
  expect(overlap.after['0'].lower).toBe(0)
  expect(report.intrusion[1]).toBe(0)
  expect(report.hull).toHaveLength(6)
  for (const probe of report.hull) {
    expect(probe.changed).toBeGreaterThan(0)
    expect(probe.central).toBe(0)
  }
})
it('separates fixed-light camera orbit from a turning model', () => {
  const views = [0, 30, 45, 60, 90, 120, 150, 180, 210, 240, 270, 300, 315, 330]
  expect(report.orbitFrames).toEqual(views)
  expect(report.worldFrames).toEqual(views)
  expect(report.anchorDelta[1].range).toBeLessThan(4)
  expect(report.worldDelta[1].range).toBeGreaterThan(report.anchorDelta[1].range)
  expect(report.worldDelta[1].range).toBeLessThan(45)
  expect(report.clips).toHaveLength(5)
})
it('checks lower-face channel variation and the directional response across all nine lights', () => {
  const lights = report.brightness
  for (const key of ['front', 'left', 'right', 'overhead', 'back', 'studio', 'day', 'warm', 'night']) {
    const [p05, mid, p95] = lights[key]
    expect(mid).toBeGreaterThan(110)
    expect(p95 - p05).toBeLessThan(62)
  }
  expect(lights.front[1]).toBeGreaterThan(lights.back[1])
  expect(lights.left[1]).toBeCloseTo(lights.right[1], 0)
  expect(report.performance[1].draws).toBe(report.performance[0].draws)
  expect(report.performance[1].triangles).toBe(report.performance[0].triangles)
})

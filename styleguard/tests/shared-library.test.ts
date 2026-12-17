import { it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
const catalog = JSON.parse(readFileSync('../assets/registry.json', 'utf8')).assets
type Component = {
  id: string
  category: string
  donor: string
  part: string
  targets: string[]
  requires: string[]
  excludes: string[]
  occupies: string[]
}
const components: Component[] = catalog.flatMap((a: { shared?: Component }) => (a.shared ? [a.shared] : []))
it('resolves shared dependencies and target bodies independently of donor gender', () => {
  const ids = new Set(components.map((c) => c.id))
  expect(ids.size).toBe(components.length)
  const recipients = new Set(
    catalog.filter((a: { category: string }) => a.category === 'body').map((a: { id: string }) => a.id),
  )
  const bridge = readFileSync('../apps/creator/src/runtime/runtimeBridge.ts', 'utf8')
  expect(bridge).toContain("'body_male_alex_v2', 'male_base_v2'")
  expect(readFileSync('../review/alex-v2/creator-dev/male_base_v2.glb').toString('ascii', 0, 4)).toBe('glTF')
  recipients.add('body_male_alex_v2')
  for (const c of components) {
    if (c.part === 'hair' && c.id.startsWith('cast_')) recipients.add(c.id.replace(/_hair$/, '_body'))
  }
  for (const c of components) {
    expect(c.occupies).toContain(c.part)
    for (const key of [...c.requires, ...c.excludes]) expect(ids.has(key) && key !== c.id).toBe(true)
    expect(c.targets).toEqual(expect.arrayContaining(['body_male_alex_v2', 'body_female_anya_v2']))
    for (const t of c.targets) expect(recipients.has(t), t).toBe(true)
  }
})

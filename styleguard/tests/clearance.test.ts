import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { layerCoverage, validateClearance } from '../packages/physics-validator/clearance.ts'

describe('Dressed animation clearance', () => {
  it('requires motion evidence for dressed rigs even above the physics budget', () => {
    expect(layerCoverage([{ extras: { layer: 'lowerClothing' } }])[0].status).toBe('review_required')
    expect(layerCoverage([])).toHaveLength(0)
  })
  it('rejects incomplete, invalid or penetrating samples', () => {
    const row = { slot: 'upperClothing', samples: 10, penetrations: 0, residualMm: 0, singular: 0 }
    const frames = Array.from({ length: 7 }, (_, i) => ({ f: i / 6, result: [{ ...row }] }))
    const check = () => validateClearance({ jump: frames }, ['jump'], [row.slot]).status
    expect(check()).toBe('pass')
    frames[2].result[0].penetrations = 1
    expect(check()).toBe('fail')
    frames[2].result[0] = { ...row, residualMm: NaN }
    expect(check()).toBe('fail')
    frames[2].result = []
    expect(check()).toBe('fail')
  })
  it('checks the exact Naruto V2 export and every recorded layer and motion', () => {
    const read = (name: string) =>
      readFileSync(new URL('../../review/anime/naruto/v2/' + name, import.meta.url))
    expect(createHash('sha256').update(read('Naruto.glb')).digest('hex')).toBe(
      read('evidence/after/sha256.txt').toString().trim(),
    )
    const { contacts } = JSON.parse(read('evidence/after/motions.json').toString())
    const result = validateClearance(
      contacts,
      [
        'Idle',
        'Walk_Forward',
        'Run_Forward',
        'Sprint_Forward',
        'Jump',
        'Ninja_Sprint',
        'Ninja_Jump_Landing',
        'Shinobi_Idle_Alert',
        'Shinobi_Idle_Combat',
        'Shinobi_Idle_Casual',
        'Shinobi_Idle_Relaxed',
        'attack',
      ],
      ['upperClothing', 'lowerClothing', 'patches', 'wraps', 'pouch'],
    )
    expect(result.status, JSON.stringify(result.measuredValue)).toBe('pass')
  })
})

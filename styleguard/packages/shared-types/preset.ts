import type { Ref } from './index.ts'

// Apply the same neutral-pose bone offsets to the inspected skin and the preview.
// Keep bind-space metres. Uniform display-height scaling does not change contact.
export function presetOffset(name: string, ref: Ref, legDrop: number) {
  const p = ref.proportions
  const translation = ['Spine', 'Chest', 'UpperChest'].includes(name)
    ? p.torsoProportion
    : ['Neck', 'Head'].includes(name)
      ? p.neckProportion
      : /^(Left|Right)(LowerLeg|Foot)$/.test(name)
        ? p.legProportion
        : /^(Left|Right)(LowerArm|Hand)$/.test(name)
          ? p.armProportion
          : 1
  const scale = /^(Left|Right)Hand$/.test(name)
    ? p.handSize
    : /^(Left|Right)Foot$/.test(name)
      ? p.footSize
      : 1
  const arm = /^(Left|Right)UpperArm$/.test(name) && ref.shoulders
  const morphs = (ref.jointMorphs ?? ref.morphs) as Record<string, number>
  return {
    scale,
    translation,
    spread: arm ? arm.width * morphs.shoulderWidth : 0,
    lift: arm ? arm.slope * morphs.shoulderSlope : name === 'Hips' ? legDrop * (p.legProportion - 1) : 0,
  }
}

import catalog from '../../reference-assets/base-bodies/catalog.json' with { type: 'json' }

type Revision = {
  id: string
  parameters: { key: string; target: string; min: number; max: number; neutral: number }[]
  slots: Record<string, readonly string[]>
  slotPresets: Record<string, readonly string[]>
  shoulders?: { width: number; slope: number }
}

export function resolvePreset(id: string, version: string, slot?: string) {
  const group = Object.values(catalog).find((g) => g.presets.some((p) => p.id === id))
  const source = group?.presets.find((p) => p.id === id)
  if (!group || !source) throw Error('Unknown preset ' + id)
  const revision: Revision | undefined = Object.entries(group.revisions).find(
    ([key]) => key === version,
  )?.[1]
  if (!revision) throw Error('Unsupported body revision ' + version)
  if (slot !== undefined && !revision.slotPresets[slot]?.includes(id))
    throw Error('Incompatible slot ' + slot + ' on ' + id)
  const fields = revision.parameters
  const targets = slot === undefined ? fields.map((f) => f.target) : revision.slots[slot]
  if (!Array.isArray(targets)) throw Error('Incompatible slot ' + slot + ' on ' + revision.id)
  const morphs: Record<string, number> = {}
  for (const { key, target, neutral } of fields) {
    if (targets.includes(target))
      morphs[target] = (source.morphs as Record<string, number>)[key] ?? neutral
  }
  const inactive = Object.keys(source.morphs).filter((k) => !Object.hasOwn(morphs, k))
  // Even partial garments follow the full body skeleton.
  const ref = { ...source, morphs, shoulders: revision.shoulders, jointMorphs: source.morphs } as Ref
  return { ref, inactive, revision, targets }
}

// Validate both the requested values and the actual exported target dictionary.
// Corrective and motion channels are not user controls.
export function verifyTargets(
  spec: ReturnType<typeof resolvePreset>,
  bodyId: string,
  names: string[],
  weights: Record<string, number>,
) {
  if (bodyId !== spec.revision.id) throw Error('Wrong body revision ' + bodyId)
  if (new Set(names).size !== names.length) throw Error('Duplicate morph target')
  for (const key of Object.keys(weights))
    if (!spec.targets.includes(key)) throw Error('Unknown morph ' + key)
  for (const target of spec.targets) {
    const param = spec.revision.parameters.find((f) => f.target === target)
    if (!param || !names.includes(target) || !Object.hasOwn(weights, target))
      throw Error('Missing morph ' + target)
    const value = weights[target]
    if (!Number.isFinite(value) || value < param.min || value > param.max)
      throw Error('Invalid weight ' + target)
    if (value !== (spec.ref.morphs as Record<string, number>)[target])
      throw Error('Preset mismatch ' + target)
  }
}

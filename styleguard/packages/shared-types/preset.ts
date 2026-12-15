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
  return { scale, translation, lift: name === 'Hips' ? legDrop * (p.legProportion - 1) : 0 }
}

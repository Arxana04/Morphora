import type { Indexed } from './spatial.ts'
import { reference } from './spatial.ts'
import {
  issue,
  type Model,
  type Ref,
  type Metadata,
  type ValidationIssue,
} from '../shared-types/index.ts'
import { fittingBody } from '../garment-fitting/body.ts'
import { sections } from '../garment-fitting/sections.ts'
import { clearance, topology } from '../compatibility-validator/layers.ts'
import { defaults, fabric, shoulders, sleeves, zone } from './fabric.ts'
import standard from '../../standards/fitting.standard.json'

export function garmentChecks(
  meta: Metadata,
  body: Model,
  ref: Ref,
  skin: Indexed,
  asset: Indexed,
  existing: ValidationIssue[],
) {
  const id = ref.id,
    fit = meta.fit ?? defaults,
    upper = meta.category === 'upper-clothing'
  const model = fittingBody(body, ref, skin),
    audit = topology(model.items[0].geometry)
  const { available, measurements } = reference(body, model.items)
  const sectionsMm = sections(body, model, asset)
  const valid =
    audit.closed &&
    Object.values(available).every(Boolean) &&
    sectionsMm.every((v) => v.circumferenceMm !== null)
  const out = [
    issue(
      'anatomy.fitting-reference',
      valid ? 'pass' : 'review_required',
      'Reconstructed fitting mesh. Covered dimensions require review.',
      {
        preset: id,
        source: standard.source,
        review: standard.review,
        audit,
        available,
        shoulders: measurements.shoulders,
        sectionsMm,
      },
      'Closed and sampled',
      'Check the modeled contours against the design reference.',
      'warning',
      id,
    ),
  ]
  const data = clearance(asset, model.items, id, zone(body), [valid])
  out.push(
    issue(
      'compatibility.fitting',
      !valid || data.crossings.pairs || data.penetrating || !data.crossings.complete || !data.sampled
        ? 'review_required'
        : 'pass',
      'Sampled garment clearance against modeled anatomy',
      { ...data, cut: fit.cut },
      standard.fits[fit.cut],
      'Check the marked triangles against the unmasked body. Add local ease or correct the corresponding garment morph.',
      'warning',
      id,
    ),
  )
  if (meta.category !== 'footwear') out.push(...fabric(asset, body, id, fit, upper))
  if (upper)
    out.push(
      shoulders(asset, body, model, id, fit),
      sleeves(
        asset,
        body,
        model,
        id,
        fit,
        existing.find((x) => x.ruleId === 'anatomy.openings' && x.affectedObject === id)
          ?.measuredValue ?? {},
      ),
    )
  return out
}

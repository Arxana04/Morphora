import { garmentChecks } from '../anatomy-validator/garments.ts'
import { fit } from '../anatomy-validator/fit.ts'
import { reference, surfaces, limits } from '../anatomy-validator/spatial.ts'
import { contactIssue, contacts } from './contacts.ts'
import { Vector3 } from 'three'
import { issue, rule, preset, sha, referenceBody, genderOf, type Model } from '../shared-types/index.ts'
import { decode, measure, socketMatrix } from '../gltf-inspector/index.ts'
import { landmarks } from '../anatomy-validator/index.ts'
export function bindingDifferences(asset: Model, base: Model) {
  const ref = base.doc.getRoot().listSkins()[0],
    joints = ref.listJoints().map((b) => b.getName()),
    bind = ref.getInverseBindMatrices()!
  const errors = new Set<string>()
  const different = (a: number[], b: number[]) => a.some((v, i) => Math.abs(v - b[i]) > 0.001)
  for (const s of asset.doc.getRoot().listSkins())
    s.listJoints().forEach((j, i) => {
      const name = j.getName(),
        k = joints.indexOf(name),
        ibm = s.getInverseBindMatrices()
      if (
        k < 0 ||
        !ibm ||
        different(j.getWorldMatrix(), base.bones[name]) ||
        different(ibm.getElement(i, []), bind.getElement(k, []))
      )
        errors.add(name)
    })
  return [...errors]
}
export const compatibility = rule(
  'compatibility',
  'Pinned body geometry, bind pose and static intersections',
  async (c) => {
    if (!c.meta) return [issue('compatibility.reference', 'skipped', 'Metadata required.')]
    const out = [],
      cache = new Map<string, Model>()
    for (const id of c.meta.bodyTypes) {
      const revision = c.meta.bodyRevision,
        ref = preset(id, revision),
        entry = referenceBody(genderOf(id), revision)
      let base = entry && cache.get(entry.file)
      if (ref && entry && !base) {
        const data = await c.loadReference?.(entry.gender, entry.version)
        if (data && (await sha(data)) === entry.sha256) {
          const doc = await decode(data)
          base = measure(doc, {
            meshes: doc
              .getRoot()
              .listMeshes()
              .map((m) => ({ extras: m.getExtras() })),
          })
          cache.set(entry.file, base)
        }
      }
      if (!ref || !entry || !base) {
        out.push(
          issue(
            'compatibility.reference',
            'fail',
            'Required preset is unknown, absent or has a different digest.',
            id,
            entry?.sha256 ?? 'unknown body revision ' + revision,
            'Install the pinned body or correct the declared preset.',
            'error',
            id,
          ),
          issue('compatibility.surface', 'skipped', 'Reference unavailable.', id),
        )
        continue
      }
      c.references[id] = { version: entry.version, sha256: entry.sha256 }
      out.push(
        issue(
          'compatibility.reference',
          'pass',
          'Pinned body loaded.',
          id,
          undefined,
          undefined,
          'info',
          id,
        ),
      )
      const body = measure(base.doc, base.json, ref)
      const rigid = !c.surfaces.some((s) => s.skinned)
      const anchor = rigid ? socketMatrix(body, c.meta.sockets[0]) : undefined
      if (rigid && !anchor) {
        out.push(
          issue(
            'compatibility.socket',
            'fail',
            'Missing reference socket.',
            id,
            undefined,
            'Select a supported socket.',
          ),
        )
        continue
      }
      const model = measure(c.doc, c.json, ref, anchor)
      const different = bindingDifferences(c, base)
      out.push(
        issue(
          'compatibility.bind',
          rigid ? 'skipped' : different.length ? 'fail' : 'pass',
          rigid ? 'Rigid socket attachment.' : 'Rest matrices and inverse binds',
          { preset: id, different },
          'within 0.001',
          'Rebind to the reference skeleton.',
          'error',
          id,
        ),
        landmarks(model, body, c.category, id),
      )
      const skin = body.surfaces.filter((s) => s.material === 'mat_body_skin')
      if (!skin.length) {
        out.push(
          issue(
            'compatibility.surface',
            'fail',
            'Reference has no skin surface.',
            id,
            undefined,
            'Supply a labeled skin primitive.',
          ),
        )
        continue
      }
      const exposed = surfaces(skin),
        asset = surfaces(model.surfaces)
      const anatomy = reference(body, exposed)
      out.push(
        ...fit(
          c.category,
          id,
          model,
          body,
          anatomy,
          asset,
          exposed,
          anchor && new Vector3().setFromMatrixPosition(anchor),
        ),
      )
      if (['upper-clothing', 'lower-clothing', 'footwear'].includes(c.category))
        out.push(...garmentChecks(c.meta, body, ref, exposed, asset, out))
      if (c.category === 'body') {
        out.push(
          issue(
            'compatibility.surface',
            'skipped',
            'Replacement bodies are not layered over a base.',
            id,
            undefined,
            undefined,
            'info',
          ),
        )
        continue
      }
      out.push(contactIssue('surface', contacts(asset, exposed, id, anatomy.region)))
      const triangleCount = asset.reduce(
        (n, s) => n + (s.geometry.index?.count ?? s.geometry.getAttribute('position').count) / 3,
        0,
      )
      if (triangleCount <= limits.maxSelfTriangles)
        out.push(contactIssue('self', contacts(asset, asset, id, anatomy.region)))
      else
        out.push(
          issue(
            'compatibility.self',
            'skipped',
            'Self-contact safety budget exceeded.',
            { preset: id, triangleCount },
            limits.maxSelfTriangles,
            'Inspect the model in smaller parts.',
            'warning',
            id,
          ),
        )
      if (c.category === 'upper-clothing') {
        const layers = surfaces(body.surfaces.filter((s) => s.material === 'mat_outfit_shorts'))
        if (layers.length) out.push(contactIssue('layer', contacts(asset, layers, id, anatomy.region)))
        else
          out.push(
            issue(
              'compatibility.layer',
              'skipped',
              'No separate lower garment in this reference.',
              { preset: id },
              undefined,
              undefined,
              'info',
              id,
            ),
          )
      }
    }
    return out
  },
)
compatibility.version = limits.version

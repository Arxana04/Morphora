import { issue, rule } from '../shared-types/index.ts'

// Decoded GLB checks are independent of the author's in-editor displacement limits.
export const head = rule(
  'face.head_v1',
  'Check customized portrait streams and bind-space landmarks',
  (c) => {
    const errors: string[] = []
    let count = 0
    for (const node of c.doc.getRoot().listNodes()) {
      const data = node.getExtras().head_v1 as
        { landmarks?: Record<string, number[]>; vertexCount?: number; span?: number } | undefined
      if (data === undefined) continue
      count++
      const p = node.getMesh()?.listPrimitives()[0]
      const position = p?.getAttribute('POSITION')
      if (!data || !position || position.getCount() !== data.vertexCount) {
        errors.push('Portrait topology mismatch')
        continue
      }
      const span = data.span
      if (typeof span !== 'number' || !Number.isFinite(span) || span < 0.1 || span > 0.5)
        errors.push('Invalid bind-space height')
      for (const name of [
        'chin',
        'jaw',
        'cheek',
        'eye',
        'nose',
        'mouth',
        'ear',
        'hairline',
        'crown',
        'neck',
      ]) {
        const point = data.landmarks?.[name]
        if (
          !Array.isArray(point) ||
          point.length !== 3 ||
          !point.every((x) => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) < 4)
        )
          errors.push('Invalid landmark ' + name)
      }
      if (!errors.length) {
        const l = data.landmarks!
        if (!(l.crown![1]! > l.eye![1]! && l.eye![1]! > l.mouth![1]! && l.mouth![1]! > l.chin![1]!))
          errors.push('Inverted landmark order')
      }
      const normals = p!.getAttribute('NORMAL')
      if (!normals || normals.getCount() !== position.getCount()) errors.push('Missing matching normals')
      for (const stream of [position, normals, p!.getAttribute('TEXCOORD_0')]) {
        const values = stream?.getArray()
        if (values && !values.every(Number.isFinite)) errors.push('Non-finite head attribute')
      }
      if (
        !node
          .getSkin()
          ?.listJoints()
          .some((j) => j.getName() === 'Head')
      )
        errors.push('Missing Head joint')
    }
    if (!count) return []
    return [
      issue(
        'face.head_v1.geometry',
        errors.length ? 'fail' : 'pass',
        'Customized facial geometry and landmark order',
        { count, errors },
        undefined,
        'Restore the source topology and reduce the affected facial edit.',
        'error',
      ),
      issue(
        'face.head_v1.attachments',
        'review_required',
        'Inspect eyelid closure, ear, hair, markings, mouth and neck continuity in neutral and posed views.',
      ),
    ]
  },
  ['body', 'face', 'head'],
)

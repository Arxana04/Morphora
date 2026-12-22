import { shoulderChecks } from '../anatomy-validator/shoulders.ts'
import { Matrix4 } from 'three'
import { rule, issue, rig } from '../shared-types/index.ts'
export const skeleton = rule(
  'rig',
  'humanoid_v1 hierarchy, transforms, joint streams and attachments',
  (c) => {
    const root = c.doc.getRoot(),
      nodes = root.listNodes(),
      skins = root.listSkins(),
      out = []
    const validSockets = c.meta?.sockets.every((s) => c.standard.allowedSockets.includes(s))
    const rigid = !c.surfaces.some((s) => s.skinned)
    out.push(
      issue(
        'rig.attachment',
        !c.meta
          ? 'skipped'
          : validSockets && (!rigid || (!c.standard.skinned && c.meta.sockets.length === 1))
            ? 'pass'
            : 'fail',
        'Attachment contract',
        { rigid, sockets: c.meta?.sockets },
        { skinned: c.standard.skinned, sockets: c.standard.allowedSockets },
        'Bind required geometry or specify one supported rigid socket.',
      ),
    )
    if (rigid)
      return [
        ...out,
        issue('rig.skin', 'skipped', 'No skinned surface.', undefined, undefined, undefined, 'info'),
      ]
    const errors = new Set<string>(),
      required = Object.keys(rig.hierarchy)
    let vertices = 0,
      maxInfluences = 0
    for (const skin of skins) {
      const joints = skin.listJoints(),
        names = joints.map((b) => b.getName())
      for (const [name, parent] of Object.entries(rig.hierarchy)) {
        const bone = joints[names.indexOf(name)]
        if (!bone || names.lastIndexOf(name) !== names.indexOf(name)) {
          errors.add('Missing or ambiguous ' + name)
          continue
        }
        let ancestor = bone.getParentNode()
        while (ancestor && !required.includes(ancestor.getName())) ancestor = ancestor.getParentNode()
        if ((ancestor?.getName() ?? null) !== parent) errors.add('Unexpected parent for ' + name)
      }
      const ibm = skin.getInverseBindMatrices()
      if (!ibm || ibm.getCount() !== joints.length) errors.add('Missing inverse binds')
      for (const [i, joint] of joints.entries()) {
        const m = new Matrix4().fromArray(joint.getWorldMatrix()),
          det = m.determinant()
        if (det < 0.001 || det > 1000 || !Number.isFinite(det))
          errors.add('Unexpected orientation or scale')
        if (ibm && Math.abs(new Matrix4().fromArray(ibm.getElement(i, [])).determinant()) < 1e-10)
          errors.add('Singular inverse bind')
      }
    }
    for (const node of nodes) {
      const skin = node.getSkin()
      if (!skin) {
        if (c.standard.skinned && c.category !== 'body' && node.getMesh()) errors.add('Unbound mesh')
        continue
      }
      for (const p of node.getMesh()?.listPrimitives() ?? []) {
        const j = p.getAttribute('JOINTS_0'),
          w = p.getAttribute('WEIGHTS_0')
        if (!j || !w || p.getAttribute('WEIGHTS_1')) {
          errors.add('Expected one four-influence stream')
          continue
        }
        const count = skin.listJoints().length
        for (let i = 0; i < w.getCount(); i++) {
          const weights = w.getElement(i, []),
            indices = j.getElement(i, [])
          if (
            weights.some((x) => x < 0 || x > 1) ||
            Math.abs(weights.reduce((a, b) => a + b, 0) - 1) > 0.002 ||
            indices.some((k) => k >= count)
          )
            errors.add('Invalid joint or weight')
          maxInfluences = Math.max(maxInfluences, weights.filter((x) => x > 0).length)
          vertices++
        }
      }
    }
    out.push(
      issue(
        'rig.skin',
        errors.size ? 'fail' : 'pass',
        'Humanoid skin bindings',
        {
          errors: [...errors],
          joints: skins.map((s) => s.listJoints().length),
          vertices,
          maxInfluences,
        },
        rig.version,
        'Restore the canonical hierarchy, valid bind matrices and normalized weights.',
      ),
    )
    out.push(...shoulderChecks(nodes,root.listAnimations()))
    return out
  },
)

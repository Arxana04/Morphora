import { issue, rule } from '../shared-types/index.ts'

const review = {
  eyelidClosure:
    'Compare open, half and full closure. No iris or highlight may remain at full closure.',
  eyePenetration: 'Inspect both profiles and three-quarter views for gaps and penetration.',
  cornerStability: 'Check both canthi, brows and cheek landmarks against the open frame.',
  eyelashAttachment: 'Follow the lash roots through closing and reopening.',
  outlineConsistency: 'Check the silhouette pass and closed contour at near and far distances.',
  animationBlending:
    'Play independent winks and automatic blinks during locomotion and head turns.',
  exportCompatibility:
    'Reload the GLB independently and operate both targets or rebind the atlas driver.',
}

export const blink = rule(
  'face.blink',
  'Verify independent eyelid inputs and portrait UVs',
  (c) => {
    const errors: string[] = []
    const sides = new Set<string>()
    let painted = false
    const nodes = c.doc.getRoot().listNodes()
    for (const mesh of c.doc.getRoot().listMeshes()) {
      const names = mesh.getExtras().targetNames
      const atlas =
        mesh.getExtras().blinkAtlas ??
        nodes.find((n) => n.getMesh() === mesh)?.getExtras().blinkAtlas
      for (const prim of mesh.listPrimitives()) {
        const pos = prim.getAttribute('POSITION')
        if (!pos) continue
        if (Array.isArray(names)) {
          for (const name of ['blinkLeft', 'blinkRight']) {
            const i = names.indexOf(name)
            if (i < 0) continue
            sides.add(name)
            const delta = prim.listTargets()[i]?.getAttribute('POSITION')
            if (
              names.lastIndexOf(name) !== i ||
              !delta ||
              delta.getType() !== 'VEC3' ||
              delta.getCount() !== pos.getCount()
            ) {
              errors.push(mesh.getName() + ' invalid ' + name)
              continue
            }
            const values = delta.getArray()
            if (!values || !values.every(Number.isFinite) || !values.some((x) => x !== 0))
              errors.push(mesh.getName() + ' empty or non-finite ' + name)
          }
        }
        const material = prim.getMaterial()
        if (material?.getName() !== 'mat_body_skin') continue
        const legacy = ['AlexBodyMesh', 'AnyaBodyMesh'].includes(mesh.getName())
        if (!atlas && !legacy) continue
        const uv = prim.getAttribute('TEXCOORD_0')
        const size = material.getBaseColorTexture()?.getSize()
        const tall =
          atlas === 'anyaTall' ||
          (!atlas && mesh.getName() === 'AnyaBodyMesh' && size?.[1] === 2048)
        if (
          (atlas && !['anyaTall', 'anya', 'alex'].includes(String(atlas))) ||
          !uv ||
          uv.getCount() !== pos.getCount() ||
          size?.[0] !== 1024 ||
          size[1] !== (tall ? 2048 : 1024)
        ) {
          errors.push('Invalid blinkAtlas, portrait texture dimensions or UV stream')
          continue
        }
        const orbits = new Set<number>()
        const pair: number[] = []
        for (let i = 0; i < uv.getCount(); i++) {
          uv.getElement(i, pair)
          if (
            Math.abs(Math.abs(pair[0] - 0.5) - 0.19) < 0.11 &&
            Math.abs(pair[1] * size[1] - 360) < 70
          )
            orbits.add(Math.sign(pair[0] - 0.5))
        }
        if (orbits.size !== 2) errors.push('Missing portrait UV coverage on one or both eyes')
        else painted = true
      }
    }
    if (sides.size === 1) errors.push('Missing paired blink target')
    const missing = !painted && !sides.size
    return [
      issue(
        'face.blink.morphIntegrity',
        errors.length ? 'fail' : missing ? 'review_required' : 'pass',
        'Provide paired blinkLeft and blinkRight position targets or a supported painted portrait.',
        { targets: [...sides], painted, errors },
        undefined,
        'Repair the blink targets or declare a compatible blinkAtlas on the skin mesh.',
      ),
      issue(
        'face.blink.shaderConsistency',
        'review_required',
        'Check the open atlas against the original and verify moving eyelid masks under opposite lighting.',
      ),
      ...Object.entries(review).map(([id, message]) =>
        issue('face.blink.' + id, 'review_required', message),
      ),
    ]
  },
  ['body', 'face', 'head'],
)

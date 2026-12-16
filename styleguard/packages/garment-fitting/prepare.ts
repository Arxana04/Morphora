import { relaxWeights } from './weights.ts'
import { contacts } from '../compatibility-validator/contacts.ts'
import { clearance } from '../compatibility-validator/layers.ts'
import { WebIO, type Primitive, type Skin } from '@gltf-transform/core'
import { Matrix4, Triangle, Vector3 } from 'three'
import { decode, measure, preflight, integrity, socketMatrix } from '../gltf-inspector/index.ts'
import { bindingDifferences } from '../compatibility-validator/index.ts'
import { inside, triangle } from '../compatibility-validator/layers.ts'
import { surfaces, vertices } from '../anatomy-validator/spatial.ts'
import { catalog, sha, type Ref, type Metadata } from '../shared-types/index.ts'
import { fittingBody, type FittingBody } from './body.ts'
import settings from '../../standards/fitting.standard.json'

export async function mannequin(bytes: Uint8Array, ref: Ref) {
  const source = ref.id.startsWith('male_') ? catalog.male : catalog.female
  if ((await sha(bytes)) !== source.sha256) throw Error('Reference digest mismatch')
  const doc = await decode(bytes)
  const json = {
    meshes: doc
      .getRoot()
      .listMeshes()
      .map((m) => ({ extras: m.getExtras() })),
  }
  const base = measure(doc, json),
    body = measure(doc, json, ref)
  const skin = surfaces(body.surfaces.filter((s) => s.material === 'mat_body_skin'))
  return { base, body, skin, fit: fittingBody(body, ref, skin), ref }
}
export type Mannequin = Awaited<ReturnType<typeof mannequin>>
export async function wearable(bytes: Uint8Array, meta: Metadata, m: Mannequin) {
  const json = preflight(bytes)
  if (
    !meta.bodyTypes.includes(m.ref.id) ||
    !['upper-clothing', 'lower-clothing', 'footwear', 'accessory'].includes(meta.category)
  )
    throw Error('Incompatible category or preset')
  const result = await integrity(bytes)
  if (result.issues.numErrors || result.issues.truncated)
    throw Error('Repair glTF errors before preparing')
  const doc = await decode(bytes)
  const rest = measure(doc, json)
  if (bindingDifferences(rest, m.base).length) throw Error('Canonical binding required')
  const rigid = rest.surfaces.every((s) => !s.skinned)
  const anchor = rigid ? socketMatrix(m.body, meta.sockets[0]) : undefined
  if (rigid && !anchor) throw Error('Missing socket')
  return measure(doc, json, m.ref, anchor)
}
// Interpolate weights in the nearest modeled triangle, then retain four
// canonical influences. Weight transfer is opt-in for artist-bound garments.
export function transfer(f: FittingBody, face: number, p: Vector3) {
  const g = f.items[0].geometry,
    idx = g.index!
  const bary = triangle(g, face).getBarycoord(p, new Vector3())!
  const weights: Record<string, number> = {}
  for (let j = 0; j < 3; j++) {
    const w = f.weights[idx.getX(3 * face + j)]
    for (const [name, value] of Object.entries(w))
      weights[name] = (weights[name] ?? 0) + Math.max(0, bary.getComponent(j)) * value
  }
  const sorted = Object.entries(weights)
    .filter(([, w]) => w > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
  const sum = sorted.reduce((a, b) => a + b[1], 0)
  return sorted.map(([name, w]) => ({ name, weight: w / sum }))
}
export async function fitVariant(
  bytes: Uint8Array,
  meta: Metadata,
  m: Mannequin,
  mode: 'preserve' | 'relax' | 'transfer' = 'preserve',
) {
  const reweight = mode === 'transfer'
  const model = await wearable(bytes, meta, m)
  const { doc, json } = model,
    root = doc.getRoot()
  if (json.extensionsUsed?.length || model.surfaces.some((s) => !s.skinned))
    throw Error('Preparation requires plain skinned GLB. Preserve extensions in the authoring tool.')
  const source = m.fit.items[0],
    ease = settings.fits[meta.fit?.cut ?? 'regular'].ease / 1000
  const draws: { prim: Primitive; skin: Skin }[] = []
  const scene = root.getDefaultScene() ?? root.listScenes()[0]
  scene.traverse((n) =>
    n
      .getMesh()
      ?.listPrimitives()
      .forEach((prim) => draws.push({ prim, skin: n.getSkin()! })),
  )
  if (new Set(draws.map((d) => d.prim.getAttribute('POSITION'))).size !== draws.length)
    throw Error('Separate shared position accessors before fitting')

  const shorts = surfaces(m.body.surfaces.filter((s) => s.material === 'mat_outfit_shorts'))
  function risk(asset: ReturnType<typeof surfaces>) {
    const region = () => '-'
    const checks = [asset, m.skin, shorts].map((other) => contacts(asset, other, m.ref.id, region))
    const gaps = clearance(asset, m.fit.items, m.ref.id, region, [true])
    if (!checks.every((c) => c.complete) || !gaps.crossings.complete)
      throw Error('Correction exceeds contact budget')
    return {
      self: checks[0].pairs,
      skin: checks[1].pairs,
      shorts: checks[2].pairs,
      area: gaps.estimatedAreaMm2!,
      depth: gaps.depthMm!,
      crossings: gaps.crossings.pairs,
    }
  }
  const before = risk(surfaces(model.surfaces))
  const updates: ((amount: number) => void)[] = []
  let moved = 0,
    limited = 0
  for (const [draw, { prim, skin }] of draws.entries()) {
    const g = model.surfaces[draw].geometry
    const pos = prim.getAttribute('POSITION')!,
      weights = prim.getAttribute('WEIGHTS_0')!,
      joints = prim.getAttribute('JOINTS_0')!
    if (
      !weights ||
      !joints ||
      prim.getAttribute('JOINTS_1') ||
      prim.getAttribute('TANGENT') ||
      prim.listTargets().some((t) => t.getAttribute('NORMAL'))
    )
      throw Error('Use four weights and regenerate tangent or normal targets in the authoring tool')
    const names = skin.listJoints().map((j) => j.getName())
    const palette = names.map((name, i) =>
      new Matrix4()
        .fromArray(model.bones[name])
        .multiply(new Matrix4().fromArray(skin.getInverseBindMatrices()!.getElement(i, []))),
    )
    function matrix(i: number) {
      const j = joints.getElement(i, []),
        w = weights.getElement(i, []),
        out = new Matrix4().multiplyScalar(0)
      for (let k = 0; k < 4; k++)
        if (w[k]) palette[j[k]].elements.forEach((v, t) => (out.elements[t] += w[k] * v))
      if (Math.abs(out.determinant()) < 1e-9) throw Error('Singular skin blend')
      return out
    }
    const t = new Triangle()
    const rest = new Float32Array(pos.getArray()!)
    let changes = new Float64Array(rest.length)
    vertices(g, (p, i) => {
      const hit = source.tree.closestPointToPoint(p)!
      const within = inside(source, p)
      if (!within && hit.distance >= ease && !reweight) return
      const direction = p.clone().sub(hit.point)
      if (within) direction.negate()
      if (direction.lengthSq() < 1e-15) triangle(source.geometry, hit.faceIndex, t).getNormal(direction)
      const correction = Math.max(0, ease + (within ? hit.distance : -hit.distance))
      if (correction > settings.maxCorrection / 1000) limited++
      const target = p
        .clone()
        .addScaledVector(direction.normalize(), Math.min(correction, settings.maxCorrection / 1000))
      const oldLocal = p.clone().applyMatrix4(matrix(i).invert())
      if (reweight) {
        const influences = transfer(m.fit, hit.faceIndex, hit.point)
        const ids = [0, 0, 0, 0],
          ws = [0, 0, 0, 0]
        influences.forEach(({ name, weight }, k) => {
          ids[k] = names.indexOf(name)
          if (ids[k] < 0) throw Error('Absent transfer joint ' + name)
          ws[k] = weight
        })
        joints.setElement(i, ids)
        weights.setElement(i, ws)
      }
      const delta = target.applyMatrix4(matrix(i).invert()).sub(oldLocal)
      if (delta.lengthSq() > 1e-15) {
        delta.toArray(changes, i * 3)
        moved++
      }
    })
    // Diffuse offsets (never positions) across welded neighbours. This
    // prevents opposite projections on either side of the axillary crease
    // from folding fabric back onto itself. Preserve split UVs in the GLB.
    const ids = new Map<string, number>(),
      alias = new Map<number, number>()
    vertices(g, (p, i) => {
      const key = p
        .toArray()
        .map((n) => Math.round(n * 1e6))
        .join('/')
      if (!ids.has(key)) ids.set(key, i)
      alias.set(i, ids.get(key)!)
    })
    const neighbours = new Map<number, Set<number>>()
    for (const id of ids.values()) neighbours.set(id, new Set())
    const n = g.index?.count ?? g.attributes.position.count
    for (let k = 0; k < n; k += 3)
      for (let j = 0; j < 3; j++) {
        const a = alias.get(g.index?.getX(k + j) ?? k + j)!,
          b = alias.get(g.index?.getX(k + ((j + 1) % 3)) ?? k + ((j + 1) % 3))!
        neighbours.get(a)!.add(b)
        neighbours.get(b)!.add(a)
      }
    if (!reweight)
      for (let pass = 0; pass < 10; pass++) {
        const next = changes.slice()
        for (const [a, nbs] of neighbours)
          for (let k = 0; k < 3; k++) {
            let sum = 0
            for (const b of nbs) sum += changes[b * 3 + k]
            next[a * 3 + k] = 0.42 * changes[a * 3 + k] + (0.58 * sum) / nbs.size
          }
        changes = next
      }
    // Limit the local displacement gradient. A small absolute movement can
    // otherwise halve the length of a short edge and amplify animated strain.
    const gradient = new Vector3(),
      edge = new Vector3(),
      tmp = new Vector3()
    if (!reweight)
      for (let pass = 0; pass < 32; pass++) {
        for (const [a, nbs] of neighbours)
          for (const b of nbs) {
            if (a >= b) continue
            gradient.fromArray(changes, 3 * a).sub(tmp.fromArray(changes, 3 * b))
            const limit = edge.fromArray(rest, 3 * a).distanceTo(tmp.fromArray(rest, 3 * b)) * 0.065
            const length = gradient.length()
            if (length <= limit) continue
            gradient.multiplyScalar(0.5 * (1 - limit / length))
            for (let k = 0; k < 3; k++) {
              changes[3 * a + k] -= gradient.getComponent(k)
              changes[3 * b + k] += gradient.getComponent(k)
            }
          }
      }
    if (mode === 'relax') {
      if (weights.getComponentType() !== 5126) throw Error('Weight relaxation requires float weights')
      const prior = new Map<number, Vector3>()
      for (const i of alias.keys())
        prior.set(
          i,
          new Vector3().fromBufferAttribute(g.attributes.position, i).applyMatrix4(matrix(i).invert()),
        )
      relaxWeights(joints, weights, alias, neighbours, rest)
      // Compensate for the new skin blend in the selected preset.
      for (const i of alias.keys()) {
        const local = new Vector3()
          .fromBufferAttribute(g.attributes.position, i)
          .applyMatrix4(matrix(i).invert())
        local.sub(prior.get(i)!)
        for (let k = 0; k < 3; k++) rest[3 * i + k] += local.getComponent(k)
      }
    }
    updates.push((amount) => {
      const arr = rest.slice()
      for (const [i, id] of alias)
        for (let k = 0; k < 3; k++) arr[3 * i + k] += changes[3 * (reweight ? i : id) + k] * amount
      pos.setArray(arr)
      if (prim.getAttribute('NORMAL')) {
        const normals = g.clone()
        normals.attributes.position.array.set(arr)
        normals.computeVertexNormals()
        prim.getAttribute('NORMAL')!.setArray(new Float32Array(normals.attributes.normal.array))
        normals.dispose()
      }
    })
    const mesh = root.listMeshes().find((mesh) => mesh.listPrimitives().includes(prim))!
    const namesOfTargets = (mesh.getExtras().targetNames ?? []) as string[]
    for (const key of meta.requiredMorphs)
      if (!prim.listTargets()[namesOfTargets.indexOf(key)]?.getAttribute('POSITION'))
        throw Error('Missing garment morph ' + key)
  }

  let after,
    amount = 1
  while (amount >= 1 / 64) {
    for (const update of updates) update(amount)
    after = risk(surfaces(measure(doc, json, m.ref).surfaces))
    if (
      after.self <= before.self &&
      after.skin <= before.skin &&
      after.shorts <= before.shorts &&
      after.area <= before.area &&
      after.depth <= before.depth &&
      after.crossings <= before.crossings
    )
      break
    if (reweight) throw Error('Weight transfer regressed fit. Retain artist weights.')
    amount /= 2
  }
  if (amount < 1 / 64) throw Error('No non-regressing fit found. Edit the reported regions manually.')
  const output = await new WebIO().writeBinary(doc)
  const variant = {
    ...meta,
    bodyTypes: [m.ref.id],
    version: meta.version.replace(/\d+$/, (v) => String(Number(v) + 1)),
  }
  await wearable(output, variant, m)
  return {
    output,
    variant,
    mode,
    moved,
    limited,
    before,
    after,
    amount,
    sourceHash: await sha(bytes),
    outputHash: await sha(output),
  }
}

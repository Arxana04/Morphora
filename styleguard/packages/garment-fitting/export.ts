import { Document, WebIO, type Node } from '@gltf-transform/core'
import { Matrix4 } from 'three'
import { rig, type Model, type Ref } from '../shared-types/index.ts'
import { integrity } from '../gltf-inspector/index.ts'
import { topology } from '../compatibility-validator/layers.ts'
import type { FittingBody } from './body.ts'
import standard from '../../standards/fitting.standard.json'

// Each GLB bakes a single preset in bind space. Recreate just the canonical
// hierarchy and inverse binds. No source render meshes, textures or outfits.
export async function exportFittingBody(body: Model, fit: FittingBody, ref: Ref) {
  const geometry = fit.items[0].geometry
  if (!topology(geometry).closed) throw Error('Incomplete fitting body')
  const doc = new Document(),
    scene = doc.createScene(),
    buffer = doc.createBuffer()
  const skin = doc.createSkin('humanoid_v1')
  const names = Object.keys(rig.hierarchy)
  const nodes = new Map<string, Node>()
  const inverse = new Float32Array(16 * names.length)
  for (const [i, name] of names.entries()) {
    const world = new Matrix4().fromArray(body.bones[name])
    world
      .clone()
      .invert()
      .toArray(inverse, 16 * i)
    const parent = rig.hierarchy[name as keyof typeof rig.hierarchy]
    if (parent) world.premultiply(new Matrix4().fromArray(body.bones[parent]).invert())
    const node = doc.createNode(name).setMatrix(world.toArray())
    nodes.set(name, node)
    skin.addJoint(node)
  }
  for (const [name, parent] of Object.entries(rig.hierarchy)) {
    const node = nodes.get(name)!
    if (parent) nodes.get(parent)!.addChild(node)
    else {
      scene.addChild(node)
      skin.setSkeleton(node)
    }
  }
  skin.setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(inverse).setBuffer(buffer))
  const joints = new Uint16Array(fit.weights.length * 4),
    weights = new Float32Array(joints.length)
  fit.weights.forEach((w, i) => {
    let sum = 0
    Object.entries(w)
      .filter(([, t]) => t > 0)
      .forEach(([name, t], j) => {
        const index = names.indexOf(name)
        if (index < 0 || j >= 4) throw Error('Noncanonical fitting influence')
        joints[i * 4 + j] = index
        weights[i * 4 + j] = t
        sum += t
      })
    if (Math.abs(sum - 1) > 1e-6) throw Error('Invalid weight sum')
  })
  geometry.computeVertexNormals()
  const primitive = doc
    .createPrimitive()
    .setIndices(
      doc
        .createAccessor()
        .setType('SCALAR')
        .setArray(new Uint16Array(geometry.index!.array))
        .setBuffer(buffer),
    )
  for (const key of ['position', 'normal'])
    primitive.setAttribute(
      key.toUpperCase(),
      doc
        .createAccessor()
        .setType('VEC3')
        .setArray(new Float32Array(geometry.attributes[key].array))
        .setBuffer(buffer),
    )
  primitive.setAttribute(
    'JOINTS_0',
    doc.createAccessor().setType('VEC4').setArray(joints).setBuffer(buffer),
  )
  primitive.setAttribute(
    'WEIGHTS_0',
    doc.createAccessor().setType('VEC4').setArray(weights).setBuffer(buffer),
  )
  const mesh = doc
    .createMesh('Fitting reference')
    .addPrimitive(primitive)
    .setExtras({
      source: standard.source,
      review: standard.review,
      preset: ref.id,
      version: standard.version,
    })
  scene.addChild(doc.createNode(ref.id).setMesh(mesh).setSkin(skin))
  doc.getRoot().setDefaultScene(scene)
  const data = await new WebIO().writeBinary(doc)
  const { issues } = await integrity(data)
  if (issues.numErrors || issues.truncated)
    throw Error('Invalid fitting export ' + JSON.stringify(issues.messages.slice(0, 3)))
  return data
}

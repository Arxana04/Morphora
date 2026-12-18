import { presetOffset } from '../shared-types/preset.ts'
import { WebIO, type Document } from '@gltf-transform/core'
import { validateBytes } from 'gltf-validator'
import { Box3, BufferAttribute, BufferGeometry, Matrix4, Vector3 } from 'three'
import { maxBytes, rig, type Model, type Ref, type Surface } from '../shared-types/index.ts'

export function preflight(bytes: Uint8Array) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (
    bytes.length < 28 ||
    bytes.length > maxBytes ||
    v.getUint32(0, true) !== 0x46546c67 ||
    v.getUint32(4, true) !== 2 ||
    v.getUint32(8, true) !== bytes.length ||
    v.getUint32(16, true) !== 0x4e4f534a
  )
    throw Error('Expected a complete GLB 2.0 file up to 32 MiB.')
  const n = v.getUint32(12, true),
    bin = n + 28
  if (
    n > 2 ** 21 ||
    bin > bytes.length ||
    v.getUint32(bin - 4, true) !== 0x004e4942 ||
    v.getUint32(bin - 8, true) !== bytes.length - bin
  )
    throw Error('Invalid binary chunk or JSON over 2 MiB.')
  const g = JSON.parse(new TextDecoder('utf8', { fatal: true }).decode(bytes.subarray(20, 20 + n)))
  function inspect(x: any, d = 0) {
    if (d > 64) throw Error('JSON nesting limit exceeded')
    if (typeof x === 'number' && !Number.isFinite(x)) throw Error('Non-finite number')
    if (x && typeof x === 'object')
      for (const [k, a] of Object.entries(x)) {
        if (
          [
            'EXT_meshopt_compression',
            'KHR_draco_mesh_compression',
            'EXT_mesh_gpu_instancing',
            'KHR_texture_basisu',
          ].includes(k)
        )
          throw Error('Unsupported compressed or instanced data.')
        if (['uri', '__proto__', 'prototype', 'constructor'].includes(k))
          throw Error('Only embedded buffer views are permitted. Unsafe field: ' + k)
        inspect(a, d + 1)
      }
  }
  inspect(g)
  if (
    g.buffers?.length !== 1 ||
    g.buffers[0].byteLength > bytes.length - bin ||
    g.nodes?.length > 1024 ||
    g.meshes?.length > 256 ||
    g.materials?.length > 128 ||
    g.images?.length > 32 ||
    g.textures?.length > 64 ||
    g.accessors?.length > 4096 ||
    g.skins?.length > 16 ||
    g.animations?.length > 64
  )
    throw Error('Container resource limit exceeded.')
  if (g.skins?.some((skin: any) => skin.joints?.length > 256))
    throw Error('More than 256 joints in a skin.')
  if (g.extensionsUsed?.some((k: string) => /draco|meshopt|instancing|basisu/i.test(k)))
    throw Error('Compressed geometry, GPU instances and Basis textures are unsupported in v1.')
  let count = 0,
    expanded = 0,
    primitives = 0
  for (const a of g.accessors ?? []) {
    if (!Number.isSafeInteger(a.count) || a.count < 1 || (count += a.count) > 6e6)
      throw Error('Accessor allocation limit exceeded.')
  }
  for (const node of g.nodes ?? []) {
    for (const p of g.meshes?.[node.mesh]?.primitives ?? []) {
      const vertices = g.accessors?.[p.attributes?.POSITION]?.count ?? 0
      if (
        (p.mode ?? 4) !== 4 ||
        p.targets?.length > 32 ||
        (expanded +=
          vertices * (1 + (p.targets?.length ?? 0)) + (g.accessors?.[p.indices]?.count ?? 0)) >
          4000000 ||
        ++primitives > 512
      )
        throw Error('Use triangle lists within the expanded geometry limit.')
    }
  }
  let pixels = 0
  for (const image of g.images ?? []) {
    const bv = g.bufferViews?.[image.bufferView],
      off = bin + (bv?.byteOffset ?? 0)
    if (!bv || off < bin || off + bv.byteLength > bytes.length)
      throw Error('Invalid embedded image range.')
    const b = new DataView(bytes.buffer, bytes.byteOffset + off, bv.byteLength)
    let w = 0,
      h = 0
    if (
      image.mimeType === 'image/png' &&
      b.getUint32(0) === 0x89504e47 &&
      b.getUint32(12) === 0x49484452
    ) {
      w = b.getUint32(16)
      h = b.getUint32(20)
    }
    if (image.mimeType === 'image/jpeg' && b.getUint16(0) === 0xffd8) {
      for (let i = 2; i + 9 < b.byteLength && b.getUint8(i) === 255;) {
        const marker = b.getUint8(i + 1)
        if ([192, 193, 194].includes(marker)) {
          h = b.getUint16(i + 5)
          w = b.getUint16(i + 7)
          break
        }
        i += 2 + b.getUint16(i + 2)
      }
    }
    if (!w || !h || Math.max(w, h) > 4096 || (pixels += w * h) > 24e6)
      throw Error('Use embedded PNG/JPEG images within 4096 px and 24 MP combined.')
  }
  return g
}
export async function integrity(bytes: Uint8Array) {
  const result = await validateBytes(bytes, { maxIssues: 300, writeTimestamp: false })
  // A flood of low-severity diagnostics must not hide subsequent errors.
  if (result.issues.truncated)
    result.errorScan = await validateBytes(bytes, {
      maxIssues: 300,
      writeTimestamp: false,
      ignoredIssues: [
        ...new Set(result.issues.messages.filter((m: any) => m.severity !== 0).map((m: any) => m.code)),
      ],
    })
  return result
}
export async function decode(bytes: Uint8Array) {
  // Unknown required extensions are rejected before decoding. VRM extensions
  // are inspected separately and do not change the base accessor layout.
  const io = new WebIO().setLogger({ debug() {}, info() {}, warn() {}, error() {} })
  return io.readBinary(bytes)
}
export function measure(doc: Document, json: any, preset?: Ref, anchor?: Matrix4): Model {
  const root = doc.getRoot(),
    surfaces: Surface[] = [],
    box = new Box3()
  const bones: Record<string, number[]> = Object.create(null)
  const nodes = root.listNodes(),
    worlds = new Map<(typeof nodes)[number], Matrix4>()
  const drop = ['LeftLowerLeg', 'LeftFoot'].reduce(
    (sum, key) => sum + Math.abs(nodes.find((n) => n.getName() === key)?.getTranslation()[1] ?? 0),
    0,
  )
  function worldOf(n: (typeof nodes)[number]): Matrix4 {
    const cached = worlds.get(n)
    if (cached) return cached
    const local = new Matrix4().fromArray(n.getMatrix())
    if (preset) {
      const { scale, translation, lift, spread } = presetOffset(n.getName(), preset, drop)
      local.scale(new Vector3(scale, scale, scale))
      local.setPosition(
        new Vector3(...n.getTranslation())
          .multiplyScalar(translation)
          .add(new Vector3(Math.sign(n.getTranslation()[0]) * spread, lift, 0)),
      )
    }
    const parent = n.getParentNode()
    if (parent) local.premultiply(worldOf(parent))
    worlds.set(n, local)
    return local
  }
  for (const n of nodes) bones[n.getName()] = worldOf(n).toArray()
  const scene = root.getDefaultScene() ?? root.listScenes()[0]
  scene?.traverse((node) => {
    const mesh = node.getMesh()
    if (!mesh) return
    const skin = node.getSkin(),
      ibm = skin?.getInverseBindMatrices()
    const palette = skin?.listJoints().map((b, i) =>
      worldOf(b)
        .clone()
        .multiply(ibm ? new Matrix4().fromArray(ibm.getElement(i, [])) : new Matrix4()),
    )
    const world = worldOf(node)
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION')!,
        j = prim.getAttribute('JOINTS_0'),
        w = prim.getAttribute('WEIGHTS_0')
      const out = new Float32Array(pos.getCount() * 3),
        p = new Vector3(),
        tmp = new Vector3(),
        sum = new Vector3()
      const names = json.meshes[root.listMeshes().indexOf(mesh)].extras?.targetNames ?? []
      const morphs = prim
        .listTargets()
        .map((t, i) => ({
          a: t.getAttribute('POSITION'),
          weight:
            (preset?.morphs as any)?.[names[i]] ?? node.getWeights()[i] ?? mesh.getWeights()[i] ?? 0,
        }))
        .filter((m) => m.a && m.weight)
      const arr: number[] = [],
        joints: number[] = [],
        weights: number[] = []
      for (let i = 0; i < pos.getCount(); i++) {
        p.fromArray(pos.getElement(i, arr))
        for (const m of morphs) p.addScaledVector(tmp.fromArray(m.a!.getElement(i, arr)), m.weight)
        if (palette && j && w) {
          j.getElement(i, joints)
          w.getElement(i, weights)
          sum.set(0, 0, 0)
          for (let k = 0; k < 4; k++)
            if (weights[k]) sum.addScaledVector(tmp.copy(p).applyMatrix4(palette[joints[k]]), weights[k])
          p.copy(sum)
        } else p.applyMatrix4(world)
        if (anchor) p.applyMatrix4(anchor)
        if (!Number.isFinite(p.lengthSq())) throw Error('Invalid transformed coordinate')
        p.toArray(out, i * 3)
      }
      const geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(out, 3))
      if (j && w) {
        geometry.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(j.getArray()!), 4))
        const values = new Float32Array(w.getCount() * 4)
        for (let k = 0; k < w.getCount(); k++) values.set(w.getElement(k, weights), k * 4)
        geometry.setAttribute('skinWeight', new BufferAttribute(values, 4))
      }
      const index = prim.getIndices()?.getArray()
      if (index) geometry.setIndex(new BufferAttribute(new Uint32Array(index), 1))
      // Shared position buffers can contain vertices from unrelated primitives.
      if (index) {
        for (const i of index) box.expandByPoint(p.fromArray(out, i * 3))
      } else
        box.union(
          new Box3().setFromBufferAttribute(geometry.getAttribute('position') as BufferAttribute),
        )
      surfaces.push({
        geometry,
        name: node.getName(),
        material: prim.getMaterial()?.getName() ?? '',
        skinned: !!skin,
      })
    }
  })
  if (box.isEmpty()) throw Error('Default scene has no measurable mesh.')
  return {
    doc,
    json,
    surfaces,
    bones,
    bounds: {
      min: box.min.toArray(),
      max: box.max.toArray(),
      dimensions: box.getSize(new Vector3()).toArray(),
    },
  }
}
export function socketMatrix(model: Model, name?: string) {
  const socket = rig.sockets.find((s) => s.name === name)
  if (!socket || !model.bones[socket.parentBone]) return
  return new Matrix4()
    .fromArray(model.bones[socket.parentBone])
    .multiply(new Matrix4().makeTranslation(...(socket.localOffset as [number, number, number])))
}

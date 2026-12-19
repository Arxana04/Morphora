import { correctiveSampler } from './articulation.ts'
import {
  Bone,
  BufferAttribute,
  BufferGeometry,
  Matrix4,
  Mesh,
  Object3D,
  SkinnedMesh,
  Vector3,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { VRMSpringBoneLoaderPlugin, type VRMSpringBoneManager } from '@pixiv/three-vrm-springbone'
import { presetOffset } from '../shared-types/preset.ts'
import { rig, type Ref, type Surface } from '../shared-types/index.ts'
import { surfaces, vertices } from '../anatomy-validator/spatial.ts'
import { jointAnimator } from './jointPoses.ts'

// The input passed container, resource and integrity checks. Strip visual data
// before parsing in Node or a worker. Keep primitive order, binds and morphs.
function geometryOnly(bytes: Uint8Array) {
  const size = new DataView(bytes.buffer, bytes.byteOffset).getUint32(12, true)
  const g = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + size)))
  for (const key of ['animations', 'images', 'textures', 'samplers', 'cameras']) delete g[key]
  for (const n of g.nodes) delete n.camera
  g.materials = g.materials?.map((m: any) => ({ name: m.name }))
  const json = new TextEncoder().encode(JSON.stringify(g))
  const n = Math.ceil(json.length / 4) * 4,
    out = new Uint8Array(bytes.length - size + n)
  out.set(bytes.subarray(0, 20))
  out.fill(32, 20, 20 + n)
  out.set(json, 20)
  out.set(bytes.subarray(20 + size), 20 + n)
  const v = new DataView(out.buffer)
  v.setUint32(8, out.length, true)
  v.setUint32(12, n, true)
  return out.buffer
}
export function applyPreset(group: Object3D, ref: Ref) {
  const drop = ['LeftLowerLeg', 'LeftFoot'].reduce(
    (sum, k) => sum + Math.abs(group.getObjectByName(k)?.position.y ?? 0),
    0,
  )
  group.traverse((o) => {
    if (o instanceof Bone) {
      const { translation, lift, scale, spread } = presetOffset(o.name, ref, drop)
      o.position.multiplyScalar(translation)
      o.position.x += Math.sign(o.position.x) * spread
      o.position.y += lift
      o.scale.multiplyScalar(scale)
    }
    if (o instanceof Mesh)
      for (const [key, i] of Object.entries(o.morphTargetDictionary ?? {}) as [string, number][]) {
        const weight = (ref.morphs as Record<string, number>)[key]
        if (weight !== undefined && o.morphTargetInfluences) o.morphTargetInfluences[i] = weight
      }
  })
}
export async function scene(bytes: Uint8Array, ref: Ref, springs = false) {
  const loader = new GLTFLoader()
  if (springs) loader.register((p) => new VRMSpringBoneLoaderPlugin(p))
  const gltf = await loader.parseAsync(geometryOnly(bytes), '')
  const group = gltf.scene
  applyPreset(group, ref)
  group.updateMatrixWorld(true)
  const manager = gltf.userData.vrmSpringBoneManager as VRMSpringBoneManager | undefined
  if (manager) {
    const ext = gltf.parser.json.extensions?.VRMC_springBone
    if (
      ext &&
      manager.joints.size !== ext.springs.reduce((n: number, s: any) => n + s.joints.length - 1, 0)
    )
      throw Error('Incomplete spring import')
  }
  return { group, manager, animate: jointAnimator(group), parser: gltf.parser }
}
export function mount(base: Object3D, asset: Object3D, socketName: string) {
  const socket = rig.sockets.find((s) => s.name === socketName)!
  const parent = base.getObjectByName(socket.parentBone)!
  const anchor = new Object3D()
  anchor.position.fromArray(socket.localOffset)
  parent.add(anchor)
  anchor.add(asset)
  return anchor
}

// Bake fixed preset morphs once. Each sample rebuilds positions from local
// source vertices using the current palette, never from a previous pose.
export function deform(group: Object3D, include: (name: string) => boolean) {
  const draws: Surface[] = [],
    update: (() => void)[] = []
  group.traverse((mesh) => {
    if (!(mesh instanceof Mesh) || !include(mesh.material.name)) return
    const g = mesh.geometry as BufferGeometry
    const geometry = new BufferGeometry(),
      count = g.attributes.position.count
    const position = new BufferAttribute(new Float32Array(count * 3), 3)
    geometry.setAttribute('position', position)
    geometry.setIndex(g.index)
    const ids: number[] = [],
      local = new Float64Array(count * 3),
      p = new Vector3()
    vertices(g, (_, i) => {
      ids.push(i)
      Mesh.prototype.getVertexPosition.call(mesh, i, p).toArray(local, i * 3)
    })
    const skinned = mesh instanceof SkinnedMesh
    draws.push({ geometry, name: mesh.name, material: mesh.material.name, skinned })
    if (!skinned) {
      update.push(() => {
        for (const i of ids) {
          p.fromArray(local, i * 3).applyMatrix4(mesh.matrixWorld)
          if (!Number.isFinite(p.lengthSq())) throw Error('Non-finite rigid position')
          position.setXYZ(i, p.x, p.y, p.z)
        }
      })
      return
    }
    const sample = correctiveSampler(mesh)
    const skeleton = mesh.skeleton
    const palette = skeleton.bones.map(() => new Matrix4())
    const idx = new Uint16Array(count * 4),
      w = new Float64Array(count * 4)
    for (const i of ids) {
      p.fromArray(local, i * 3)
        .applyMatrix4(mesh.bindMatrix)
        .toArray(local, i * 3)
      for (let j = 0; j < 4; j++) {
        idx[i * 4 + j] = g.attributes.skinIndex.getComponent(i, j)
        w[i * 4 + j] = g.attributes.skinWeight.getComponent(i, j)
      }
    }
    update.push(() => {
      sample?.()
      for (let j = 0; j < palette.length; j++)
        palette[j].multiplyMatrices(skeleton.bones[j].matrixWorld, skeleton.boneInverses[j])
      for (const i of ids) {
        if (sample) {
          Mesh.prototype.getVertexPosition
            .call(mesh, i, p)
            .applyMatrix4(mesh.bindMatrix)
            .toArray(local, i * 3)
        }
        const x = local[i * 3],
          y = local[i * 3 + 1],
          z = local[i * 3 + 2]
        let a = 0,
          b = 0,
          c = 0
        for (let k = i * 4; k < i * 4 + 4; k++) {
          const weight = w[k]
          if (!weight) continue
          const m = palette[idx[k]].elements
          a += weight * (m[0] * x + m[4] * y + m[8] * z + m[12])
          b += weight * (m[1] * x + m[5] * y + m[9] * z + m[13])
          c += weight * (m[2] * x + m[6] * y + m[10] * z + m[14])
        }
        if (!Number.isFinite(a + b + c)) throw Error('Non-finite skinned position')
        position.setXYZ(i, a, b, c)
      }
    })
  })
  update.forEach((f) => f())
  const items = surfaces(draws, 3)
  return {
    items,
    refit() {
      update.forEach((f) => f())
      for (const s of items) s.tree.refit()
    },
  }
}

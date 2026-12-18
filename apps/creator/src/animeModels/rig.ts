import * as T from 'three'

// The original rigs attach each vertex batch to exactly one pivot.
// Bake the edited rest pose into model space and retain that rigid weighting.
export function bindModel(actor: T.Group) {
  actor.updateMatrixWorld(true)
  const root = new T.Group()
  root.name = actor.name
  root.userData = { source: 'anime-world', character: actor.name, revision: '6022936', rig: 'rigid-preview', layers: actor.userData.layers }
  const bones: T.Bone[] = []
  const parts: T.SkinnedMesh[] = []
  const material = new T.MeshStandardMaterial({
    vertexColors: true, side: T.DoubleSide, roughness: 0.85
  })
  function visit(node: T.Object3D, parent: T.Object3D) {
    if (!node.visible) return
    if (node instanceof T.Mesh) {
      const geometry = node.geometry.clone().applyMatrix4(node.matrixWorld)
      // glTF COLOR_0 is bounded. Preserve the source highlight multiplier in extras.
      const colors = geometry.getAttribute('color')
      let peak = 1
      for (const component of colors.array) peak = Math.max(peak, component)
      if (peak > 1) {
        geometry.userData.colorScale = peak
        for (let i = 0; i < colors.array.length; i++) colors.array[i] = colors.array[i]! / peak
      }
      const count = geometry.attributes.position.count
      const indices = new Uint16Array(count * 4)
      const weights = new Float32Array(count * 4)
      const index = bones.indexOf(parent as T.Bone)
      if (index < 0) throw new Error('Missing attachment joint')
      for (let i = 0; i < count; i++) {
        indices[4 * i] = index
        weights[4 * i] = 1
      }
      geometry.setAttribute('skinIndex', new T.Uint16BufferAttribute(indices, 4))
      geometry.setAttribute('skinWeight', new T.Float32BufferAttribute(weights, 4))
      const mesh = new T.SkinnedMesh(geometry, material)
      mesh.name = node.name + '_' + parent.name + '_mesh_' + parts.length
      mesh.userData = { layer: node.userData.layer, region: node.userData.region }
      parts.push(mesh)
      root.add(mesh)
      return
    }
    const bone = new T.Bone()
    bone.name = node.name || 'detail_' + bones.length
    bone.position.copy(node.position)
    bone.quaternion.copy(node.quaternion)
    bone.scale.copy(node.scale)
    bones.push(bone)
    parent.add(bone)
    node.children.forEach(child => visit(child, bone))
  }
  visit(actor, root)
  root.updateMatrixWorld(true)
  const skeleton = new T.Skeleton(bones)
  for (const mesh of parts) mesh.bind(skeleton, new T.Matrix4())
  return root
}

// bindModel creates one shared skeleton and identical bind matrices. Three emits
// a skin per primitive, so collapse just those equivalent references.
export async function exportPreview(model: T.Group) {
  const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js')
  const meshes = model.children.filter((o): o is T.SkinnedMesh => o instanceof T.SkinnedMesh)
  const first = meshes[0]
  if (!first || meshes.some(m => m.skeleton !== first.skeleton || !m.bindMatrix.equals(first.bindMatrix))) {
    throw Error('Expected one preview skeleton and bind pose')
  }
  const exporter = new GLTFExporter()
  exporter.register(writer => ({
    afterParse() {
      const { json } = writer as unknown as { json: { skins: { joints: number[] }[], nodes: { skin?: number }[] } }
      if (json.skins.length !== meshes.length || json.skins.some(s =>
        s.joints.join() !== json.skins[0]!.joints.join())) throw Error('Unexpected preview skin layout')
      for (const node of json.nodes) if (node.skin !== undefined) node.skin = 0
      json.skins.length = 1
    }
  }))
  const scene = new T.Scene()
  scene.name = model.name
  scene.userData = model.userData
  scene.children.push(...model.children)
  const bytes = await exporter.parseAsync(scene, { binary: true })
  if (!(bytes instanceof ArrayBuffer)) throw Error('Expected GLB')
  return bytes
}

export async function downloadModel(actor: T.Group) {
  const model = bindModel(actor)
  try {
    const bytes = await exportPreview(model)
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([bytes], {type:'model/gltf-binary'}))
    link.download = actor.name + '.glb'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 30000)
  } finally {
    model.traverse(o => {
      if (o instanceof T.SkinnedMesh) {
        o.geometry.dispose()
        o.material.dispose()
        o.skeleton.dispose()
      }
    })
  }
}

import * as T from 'three'

// The original rigs attach each vertex batch to exactly one pivot.
// Bake the edited rest pose into model space and retain that rigid weighting.
export function bindModel(actor: T.Group) {
  actor.updateMatrixWorld(true)
  const root = new T.Group()
  const bones: T.Bone[] = []
  const parts: T.SkinnedMesh[] = []
  const material = new T.MeshStandardMaterial({
    vertexColors: true, side: T.DoubleSide, roughness: 0.85
  })
  function visit(node: T.Object3D, parent: T.Object3D) {
    if (!node.visible) return
    if (node instanceof T.Mesh) {
      const geometry = node.geometry.clone().applyMatrix4(node.matrixWorld)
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

export async function downloadModel(actor: T.Group) {
  const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js')
  const animated = actor.animations.length > 0
  // Keep skinned meshes at scene level and preserve the original animation bindings.
  const model = animated ? new T.Scene() : bindModel(actor)
  if (animated) {
    const {clone} = await import('three/addons/utils/SkeletonUtils.js')
    model.userData = {...actor.userData}
    model.add(...clone(actor).children.slice())
    model.updateMatrixWorld(true)
  }
  try {
    const bytes = await new GLTFExporter().parseAsync(model, {binary:true, animations:actor.animations})
    if (!(bytes instanceof ArrayBuffer)) throw new Error('Expected GLB')
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([bytes], {type:'model/gltf-binary'}))
    link.download = actor.name + '.glb'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 30000)
  } finally {
    model.traverse(o => {
      if (o instanceof T.SkinnedMesh) {
        if (!animated) {
          o.geometry.dispose()
          o.material.dispose()
        }
        o.skeleton.dispose()
      }
    })
  }
}

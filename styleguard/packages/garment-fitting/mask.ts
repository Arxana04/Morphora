import { DoubleSide, Ray, Triangle, Vector3 } from 'three'
import type { Indexed } from '../anatomy-validator/spatial.ts'
import { count, triangle } from '../compatibility-validator/layers.ts'
import { duration, suite } from '../physics-validator/clips.ts'
import { scene, deform } from '../physics-validator/scene.ts'
import type { Metadata, Ref } from '../shared-types/index.ts'
import { validate } from '../validator-core/index.ts'
import { preflight } from '../gltf-inspector/index.ts'

// All three corners of a slightly expanded skin triangle must project into
// one opaque outward-facing cloth triangle. By convexity this covers its
// entire interior, including any cutout smaller than a sampling grid.
export function coveredFaces(skin: Indexed, cloth: Indexed, candidates?: number[][]) {
  const face = new Triangle(),
    panel = new Triangle(),
    center = new Vector3(),
    normal = new Vector3(),
    temp = new Vector3()
  const ray = new Ray()
  return skin.map(({ geometry: g }, draw) => {
    const ids = candidates?.[draw] ?? Array.from({ length: count(g) }, (_, i) => i)
    return ids.filter((i) => {
      triangle(g, i, face).getNormal(normal)
      if (!normal.lengthSq()) return false
      face.getMidpoint(center)
      for (const item of cloth) {
        const hit = item.tree.raycastFirst(ray.set(center, normal), DoubleSide, 0.0005, 0.035)
        if (hit?.faceIndex == null) continue
        triangle(item.geometry, hit.faceIndex, panel)
        if (panel.getNormal(temp).dot(normal) < 0.6) continue
        if (
          [face.a, face.b, face.c].every((p) => {
            ray.origin.copy(p).sub(center).multiplyScalar(1.15).add(center)
            if (!ray.intersectTriangle(panel.a, panel.b, panel.c, false, temp)) return false
            const d = temp.distanceTo(ray.origin)
            return d > 0.0005 && d < 0.035
          })
        )
          return true
      }
      return false
    })
  })
}
export async function buildVisibilityMask(
  base: Uint8Array,
  bytes: Uint8Array,
  meta: Metadata,
  ref: Ref,
) {
  if (
    !meta.bodyTypes.includes(ref.id) ||
    !['upper-clothing', 'lower-clothing', 'footwear'].includes(meta.category)
  )
    throw Error('Unsupported mask preset')
  const report = await validate({
    filename: 'unmasked.glb',
    category: meta.category,
    metadata: { ...meta, bodyTypes: [ref.id] },
    bytes,
    loadReference: async () => base,
    motion: true,
  })
  for (const rule of [
    'compatibility.bind',
    'compatibility.surface',
    'compatibility.self',
    'anatomy.fitting-reference',
    'compatibility.fitting',
    'physics.motion',
    ...(meta.category === 'upper-clothing' ? ['compatibility.layer'] : []),
  ]) {
    if (
      report.technicalOutcome !== 'PASS_TECHNICAL' ||
      report.checks.find((x) => x.ruleId === rule)?.status !== 'pass'
    )
      throw Error('Unmasked fitting evidence required: ' + rule)
  }
  const json = preflight(bytes)
  if (
    json.materials?.some(
      (m: any) => (m.alphaMode && m.alphaMode !== 'OPAQUE') || m.extensions?.KHR_materials_transmission,
    )
  )
    throw Error('Non-opaque garment')
  const body = await scene(base, ref),
    garment = await scene(bytes, ref)
  const skin = deform(body.group, (n) => n === 'mat_body_skin'),
    cloth = deform(garment.group, () => true)
  let faces = coveredFaces(skin.items, cloth.items)
  for (const { clip, samples } of suite(ref.id))
    for (let i = 0; i < samples; i++) {
      const t = (duration(clip) * i) / (samples - 1)
      for (const obj of [body, garment]) {
        obj.animate(clip, t)
        obj.group.updateMatrixWorld(true)
      }
      skin.refit()
      cloth.refit()
      faces = coveredFaces(skin.items, cloth.items, faces)
    }
  return {
    preset: ref.id,
    asset: meta.id,
    version: meta.version,
    bodyHash: report.references[ref.id].sha256,
    assetHash: report.assetHash,
    counts: skin.items.map((s) => count(s.geometry)),
    faces,
  }
}

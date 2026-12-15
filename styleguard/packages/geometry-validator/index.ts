import { Vector3 } from 'three'
import { rule, issue } from '../shared-types/index.ts'
export const geometry = rule('geometry', 'Inspect drawn triangle lists and attribute streams', (c) => {
  let triangles = 0,
    vertices = 0,
    degenerate = 0,
    duplicates = 0,
    components = 0
  const a = new Vector3(),
    b = new Vector3(),
    d = new Vector3()
  for (const { geometry: g } of c.surfaces) {
    const p = g.getAttribute('position'),
      index = g.index?.array,
      n = index?.length ?? p.count
    const parent = new Map<number, number>(),
      unique = new Set<string>()
    function find(i: number) {
      let r = i
      while (parent.get(r) !== r) r = parent.get(r)!
      while (i !== r) {
        const next = parent.get(i)!
        parent.set(i, r)
        i = next
      }
      return r
    }
    for (let k = 0; k < n; k += 3) {
      const i = index?.[k] ?? k,
        j = index?.[k + 1] ?? k + 1,
        l = index?.[k + 2] ?? k + 2
      for (const id of [i, j, l])
        if (!parent.has(id)) {
          parent.set(id, id)
          unique.add(a.fromBufferAttribute(p, id).toArray().join(','))
        }
      parent.set(find(j), find(i))
      parent.set(find(l), find(i))
      a.fromBufferAttribute(p, i)
      b.fromBufferAttribute(p, j)
      d.fromBufferAttribute(p, l)
      if (b.sub(a).cross(d.sub(a)).lengthSq() < 1e-22) degenerate++
    }
    triangles += n / 3
    vertices += parent.size
    duplicates += parent.size - unique.size
    components += new Set([...parent.keys()].map(find)).size
  }
  const r = c.doc.getRoot(),
    prims = r.listMeshes().flatMap((m) => m.listPrimitives())
  const metrics = {
    vertices,
    triangles,
    meshes: r.listMeshes().length,
    primitives: prims.length,
    draws: c.surfaces.length,
    materials: r.listMaterials().length,
    components,
    coincidentPositions: duplicates,
    degenerate,
    bounds: c.bounds,
    uv: prims.every((p) => p.getAttribute('TEXCOORD_0')),
    normals: prims.every((p) => p.getAttribute('NORMAL')),
    skinned: c.surfaces.filter((s) => s.skinned).length,
    morphTargets: [...new Set(c.json.meshes.flatMap((m: any) => m.extras?.targetNames ?? []))],
  }
  const missing = c.meta?.requiredMorphs.filter(
    (k) =>
      !metrics.morphTargets.includes(k) ||
      !c.json.meshes.some((m: any) =>
        m.primitives.some((p: any) => p.targets?.[m.extras?.targetNames?.indexOf(k)]?.POSITION != null),
      ),
  )
  return [
    issue('geometry.metrics', 'pass', 'Default scene • indexed vertices per draw', metrics),
    issue(
      'geometry.triangle-budget',
      triangles > c.standard.maxTriangles ? 'fail' : 'pass',
      'Provisional triangle budget',
      triangles,
      c.standard.maxTriangles,
      'Remove hidden surfaces and simplify low-curvature regions.',
      'warning',
    ),
    issue(
      'geometry.topology',
      degenerate || !metrics.normals || duplicates > vertices * 0.5 ? 'fail' : 'pass',
      'Surface quality and split positions',
      { degenerate, duplicates, components, normals: metrics.normals },
      undefined,
      'Check zero-area faces and missing normals. Preserve intentional seams and disconnected parts.',
      'warning',
    ),
    issue(
      'geometry.morphs',
      !c.meta ? 'skipped' : missing?.length ? 'fail' : 'pass',
      'Required position morphs',
      missing,
      c.meta?.requiredMorphs,
      'Export the declared named morph targets.',
    ),
  ]
})

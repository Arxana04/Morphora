import type { Accessor } from '@gltf-transform/core'

// Relax a copy of the artist's influence field on the welded garment graph.
// Short edges need closer weight agreement. Keep four normalized influences.
export function relaxWeights(
  joints: Accessor,
  weights: Accessor,
  alias: Map<number, number>,
  graph: Map<number, Set<number>>,
  rest: Float32Array,
) {
  const field = new Map<number, Map<number, number>>()
  for (const i of graph.keys()) {
    const bone = joints.getElement(i, []),
      w = weights.getElement(i, [])
    const row = new Map<number, number>()
    for (let j = 0; j < 4; j++) if (w[j] > 0) row.set(bone[j], (row.get(bone[j]) ?? 0) + w[j])
    field.set(i, row)
  }
  const neighbours = new Map<number, [number, number][]>()
  for (const [i, ids] of graph) {
    const list: [number, number][] = []
    for (const id of ids) {
      let squared = 0
      for (let k = 0; k < 3; k++) squared += (rest[3 * i + k] - rest[3 * id + k]) ** 2
      list.push([id, 1 / Math.max(1e-6, squared)])
    }
    const sum = list.reduce((s, [, w]) => s + w, 0)
    neighbours.set(
      i,
      list.map(([id, w]) => [id, (0.6 * w) / sum]),
    )
  }
  for (let pass = 0; pass < 8; pass++) {
    const previous = new Map(field)
    for (const [i, nbs] of neighbours) {
      const row = new Map<number, number>()
      function accumulate(id: number, amount: number) {
        for (const [j, w] of previous.get(id)!) row.set(j, (row.get(j) ?? 0) + w * amount)
      }
      accumulate(i, 0.4)
      for (const [id, w] of nbs) accumulate(id, w)
      const top = [...row].sort((a, b) => b[1] - a[1]).slice(0, 4)
      const total = top.reduce((s, [, w]) => s + w, 0)
      field.set(i, new Map(top.map(([id, w]) => [id, w / total])))
    }
  }
  for (const [i, id] of alias) {
    const bone = [0, 0, 0, 0],
      w = [0, 0, 0, 0]
    let k = 0
    // Retain a majority of the source influences to protect art-directed
    // behavior at the front and back of a bending shoulder.
    const source = joints.getElement(i, []),
      original = weights.getElement(i, [])
    const combined = new Map<number, number>()
    for (let k = 0; k < 4; k++)
      combined.set(source[k], (combined.get(source[k]) ?? 0) + 0.6 * original[k])
    for (const [j, value] of field.get(id)!) combined.set(j, (combined.get(j) ?? 0) + 0.4 * value)
    const selected = [...combined]
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
    const sum = selected.reduce((s, [, v]) => s + v, 0)
    for (const [j, value] of selected) {
      bone[k] = j
      w[k++] = value / sum
    }
    joints.setElement(i, bone)
    weights.setElement(i, w)
  }
}

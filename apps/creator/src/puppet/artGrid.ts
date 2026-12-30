import type { ArtLayer } from '@character-studio/puppet';

export function grid(bounds: ArtLayer['bounds'], w: number, h: number): ArtLayer['mesh'] {
  const cols = Math.min(36, Math.max(4, Math.ceil(w / 24))), rows = Math.min(48, Math.max(4, Math.ceil(h / 24)));
  const points = [], uvs = [], triangles = [];
  for (let y = 0; y <= rows; y++) for (let x = 0; x <= cols; x++) {
    const u = x / cols, v = y / rows, i = points.length;
    points.push({ x: bounds.x + u * bounds.width, y: bounds.y + v * bounds.height });
    uvs.push({ x: u, y: v });
    if (x < cols && y < rows) triangles.push(i, i + 1, i + cols + 1, i + 1, i + cols + 2, i + cols + 1);
  }
  return { points, uvs, triangles };
}

/**
 * Some outline meshes cut through the opaque edge of their artwork. Fit a regular grid
 * across the whole texture only when its original UVs still line up with the bounds.
 * Positions edited by the artist always win. Sample the original weights in UV space.
 */
export function coverEdges(layer: ArtLayer, width: number, height: number, budget: { left: number }) {
  const { mesh, bounds: b } = layer;
  if (mesh.points.some((p, i) => {
    const uv = mesh.uvs[i]!;
    return Math.abs(p.x - b.x - b.width * uv.x) > 0.000005 || Math.abs(p.y - b.y - b.height * uv.y) > 0.000005;
  })) return false;
  const result = grid(b, width, height);
  const fields = Object.entries(mesh.influences ?? {}).filter(([, values]) => !!values);
  if (fields.length) {
    const work = result.uvs.length * mesh.uvs.length;
    if (work > budget.left) return false;
    budget.left -= work;
    const values = fields.map(() => [] as number[]);
    for (const p of result.uvs) {
      let best = Infinity, next = Infinity, a = 0, b = 0;
      for (let i = 0; i < mesh.uvs.length; i++) {
        const q = mesh.uvs[i]!, d = ((q.x - p.x) * width) ** 2 + ((q.y - p.y) * height) ** 2;
        if (d < best) { next = best; b = a; best = d; a = i; }
        else if (d < next) { next = d; b = i; }
      }
      const mix = best === 0 ? 0 : best / (best + next);
      fields.forEach(([, original], j) => values[j]!.push(original[a]! * (1 - mix) + original[b]! * mix));
    }
    result.influences = Object.fromEntries(fields.map(([id], j) => [id, values[j]]));
  }
  layer.mesh = result;
  return true;
}

import type { Art, Mask } from '../puppet/picture/pixels';
import type { Chart, Ring, Surface } from './tube';

/** Sample inside the lowest visible band of the shoe, skipping the outer ink and any gap under the arch. */
export function soleColor(art: Art, mask: Mask, bottom: number, unit: number): number[] | undefined {
  const { width, data } = art;
  const inset = Math.max(1, Math.round(unit * 0.035));
  let edge: number[] | undefined;
  for (let y = bottom - 1; y >= Math.max(0, bottom - Math.ceil(0.25 * unit)); y--) {
    const row: number[] = [];
    for (let i = y * width; i < (y + 1) * width; i++)
      if (mask[i] && data[4 * i + 3]! > 200) row.push(i);
    if (!row.length) continue;
    const i = row[row.length >> 1]!;
    const color = [data[4 * i]!, data[4 * i + 1]!, data[4 * i + 2]!, 255];
    if (!edge) edge = color;
    if (y <= bottom - 1 - inset && row.length > 2 * inset) return color;
  }
  return edge;
}

/** Follow the actual chart edges, including the extra samples where the side picture meets the front. */
export function soleSurface(charts: Partial<Record<Chart, Surface>>, ring: Ring, last: number, uv: [number, number]): Surface {
  const s: Surface = { positions: [ring.x, ring.y, ring.z], uvs: [...uv], indices: [], along: [last, 0] };
  for (const key of ['front', 'right', 'back', 'left'] as const) {
    const chart = charts[key];
    if (!chart) continue;
    // The next chart starts at this chart's final vertex.
    let start = chart.positions.length / 3;
    while (start > 0 && chart.along[2 * (start - 1)] === last) start--;
    for (let i = start; i < chart.positions.length / 3 - 1; i++) {
      s.positions.push(chart.positions[3 * i]!, ring.y, chart.positions[3 * i + 2]!);
      s.uvs.push(...uv);
      s.along.push(last, 0);
    }
  }
  const count = s.positions.length / 3 - 1;
  for (let i = 1; i <= count; i++) s.indices.push(0, i, i === count ? 1 : i + 1);
  return s;
}

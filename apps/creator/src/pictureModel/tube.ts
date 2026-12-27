// Solid shapes from outlines. Every part is a stack of rounded rings: its width comes from the front, its depth from the
// side. The picture is laid straight onto it, so from the front it is the picture again.
export interface Ring { /** Middle of the ring, in pixels of the front picture; z to the front. */ x: number; y: number; z: number; /** Half width, and how far it reaches to the front and to the back. */ half: number; front: number; back: number; /** Loose strands reach out to these columns, flat. */ wing?: [number, number]; /** Share of the half width from which the flat strands begin. */ flatFrom?: number; /** Squareness of this ring, when it differs from the rest. */ power?: number; /** Angle of the side picture on this ring, in degrees. */ rim?: number; /** The same angle towards the back, when it is another one. */ rimBack?: number; /** Half width of the round that gives the depth, when it is wider than the ring. The side picture closes the gap. */ round?: number }
/** A place on a picture for a point of the surface. */
export type Look = (p: [number, number, number], ring: number, side: number, depth: number) => [number, number];
export type Chart = 'front' | 'back' | 'left' | 'right';
export interface Surface { positions: number[]; uvs: number[]; /** Ring and place around it, for the weights. */ along: number[]; indices: number[]; /** Where the flat strands begin in `indices`. */ flat?: number }

/** Rounded, a little squarer than an ellipse. */
const wave = (v: number, p: number) => Math.sign(v) * Math.abs(v) ** (2 / p);

export interface TubeOptions { /** Points around half a ring. */ steps?: number; power?: number; /** Degrees by which the back reaches round to the front. */ wrap?: number; /** Share of the rim that shows the side picture, as an angle in degrees. */ rim?: number; charts: Partial<Record<Chart, Look>>; /** Direction across, for parts that do not stand upright. */ across?: (ring: number) => [number, number] }

/** One surface per picture. Front and back share their edge when there is no side picture. */
export function tube(rings: Ring[], { steps = 24, power = 2.3, rim = 0, wrap = 0, charts, across }: TubeOptions): Partial<Record<Chart, Surface>> {
  const out: Partial<Record<Chart, Surface>> = {};
  // Angles run from the character's left (+x) over the front to the right, then over the back.
  const parts = (degrees: number, behind = degrees): [Chart, number, number, number][] => { const r = (degrees * Math.PI) / 180, q = (behind * Math.PI) / 180; return [
    ['front', charts.left ? r : 0, charts.right ? Math.PI - r : Math.PI, steps], ['back', Math.PI + (charts.right ? q : 0) - (wrap * Math.PI) / 180, 2 * Math.PI - (charts.left ? q : 0) + (wrap * Math.PI) / 180, steps],
    ['right', Math.PI - r, Math.PI + q, 12], ['left', -q, r, 12],
  ]; };
  parts(rim).forEach(([chart, a0, a1, count], part) => {
    const look = charts[chart]; if (!look || a1 - a0 < 1e-6) return;
    const s: Surface = { positions: [], uvs: [], along: [], indices: [] };
    rings.forEach((ring, k) => {
      const [ax, ay] = across?.(k) ?? [1, 0], [, from, to] = ring.rim === undefined ? [chart, a0, a1] : parts(ring.rim, ring.rimBack)[part]!;
      for (let i = 0; i <= count; i++) {
        // Points lie closer together near the edge, where the surface turns away.
        const angle = from + (to - from) * (i / count), side = wave(Math.cos(angle), ring.power ?? power), q = ring.power ?? power, sine = wave(Math.sin(angle), q), depth = ring.round && ring.round > ring.half ? Math.sign(sine) * (1 - Math.min(1, (Math.abs(side) * ring.half) / ring.round) ** q) ** (1 / q) : sine;
        const d = side * ring.half, p: [number, number, number] = [ring.x + ax * d, ring.y + ay * d, ring.z + depth * (depth > 0 ? ring.front : ring.back)];
        s.positions.push(...p); s.uvs.push(...look(p, k, side, depth)); s.along.push(k, side);
        if (k && i) { const b = k * (count + 1) + i, a = b - 1, c = a - count - 1, e = c + 1; s.indices.push(c, a, e, e, a, b); }
      }
    });
    s.flat = s.indices.length;
    if (chart === 'front' || chart === 'back') rings.forEach((ring, k) => {
      if (!k) return;
      for (const way of [1, -1] as const) {
        const reach = (r: Ring) => { const e = r.wing ? way * (r.wing[way > 0 ? 1 : 0] - r.x) : 0; return Math.max(e, r.half); }, from = rings[k - 1]!;
        if (reach(ring) <= ring.half + 1 && reach(from) <= from.half + 1 && !(ring.flatFrom && ring.flatFrom < 0.98)) continue;
        const b = s.positions.length / 3, behind = chart === 'back' ? -0.6 : 0;
        for (const [r, j] of [[from, k - 1], [ring, k]] as const) for (const d of [r.half * (r.flatFrom ?? 0.985), Math.max(reach(r), r.half * (r.flatFrom ?? 0.985))]) { const p: [number, number, number] = [r.x + way * d, r.y, r.z + behind]; s.positions.push(...p); s.uvs.push(...look(p, j, way, 0)); s.along.push(j, way); }
        s.indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    });
    out[chart] = s;
  });
  return out;
}

/** Fills missing rows from their neighbours and evens out jitter. */
export function steady(values: (number | null)[], reach: number): number[] {
  const known = values.map((v, i) => [i, v] as const).filter((p): p is readonly [number, number] => p[1] !== null);
  if (!known.length) return values.map(() => 0);
  let k = 0; const full = values.map((v, i) => { if (v !== null) return v; while (k < known.length - 1 && known[k + 1]![0] <= i) k++; const a = known[k]!, b = known[Math.min(known.length - 1, k + 1)]!; return i <= a[0] ? a[1] : i >= b[0] ? b[1] : a[1] + ((i - a[0]) / (b[0] - a[0])) * (b[1] - a[1]); });
  if (reach < 1) return full;
  return full.map((_, i) => { let sum = 0, n = 0; for (let d = -reach; d <= reach; d++) { const v = full[i + d]; if (v !== undefined) { const t = 1 - Math.abs(d) / (reach + 1); sum += t * v; n += t; } } return sum / n; });
}

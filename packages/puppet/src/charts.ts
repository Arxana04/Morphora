/** Cuts a surface into flat pieces and lays them out on one square, so every triangle has its own place in the picture. */

/** The way a piece is seen: a direction, and the two directions that become right and up in the picture. */
const VIEWS = [
  { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0], detail: 1 },
  { n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0], detail: 0.7 },
  { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0], detail: 0.7 },
  { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1], detail: 0.6 },
  { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1], detail: 0.6 },
  // The back is hardly ever in sight.
  { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0], detail: 0.3 },
] as const;

export interface ChartSource { points: Float32Array; triangles: Uint32Array; /** Pictures for small or important parts can be sharper. */ detail?: number }
export interface Charted {
  /** For each new point, the point it was copied from. */
  from: Uint32Array;
  triangles: Uint32Array;
  /** 0 to 1, with v up. */
  uvs: Float32Array;
}
interface Chart { source: number; triangles: number[]; view: number; left: number; low: number; width: number; height: number; x: number; y: number }

/** Lays rectangles on a square, lowest free spot first. Returns false when they do not fit. */
export function pack(boxes: { w: number; h: number; x: number; y: number }[], size: number): boolean {
  const line: { x: number; y: number; w: number }[] = [{ x: 0, y: 0, w: size }];
  for (const box of boxes) {
    let best = -1, low = Infinity;
    for (let i = 0; i < line.length; i++) {
      if (line[i]!.x + box.w > size) break;
      let y = 0, left = box.w;
      for (let j = i; left > 0; j++) { y = Math.max(y, line[j]!.y); left -= line[j]!.w; }
      if (y < low) { low = y; best = i; }
    }
    if (best < 0 || low + box.h > size) return false;
    box.x = line[best]!.x; box.y = low;
    line.splice(best, 0, { x: box.x, y: low + box.h, w: box.w });
    let cut = box.w;
    while (cut > 0 && best + 1 < line.length) {
      const next = line[best + 1]!;
      if (next.w <= cut) { cut -= next.w; line.splice(best + 1, 1); } else { next.x += cut; next.w -= cut; cut = 0; }
    }
  }
  return true;
}

export function chart(sources: ChartSource[], size: number, margin = 3): { parts: Charted[]; pixelsPerMetre: number } {
  const charts: Chart[] = [];
  sources.forEach(({ points: p, triangles: t }, source) => {
    const count = t.length / 3, view = new Uint8Array(count), parent = new Int32Array(count).map((_, i) => i);
    const find = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]!]!; i = parent[i]!; } return i; };
    const keys = new Map<string, number>(), weld = new Uint32Array(p.length / 3);
    for (let i = 0; i < weld.length; i++) { const k = `${Math.round(p[3 * i]! * 2e4)},${Math.round(p[3 * i + 1]! * 2e4)},${Math.round(p[3 * i + 2]! * 2e4)}`; weld[i] = keys.get(k) ?? (keys.set(k, i), i); }
    const edges = new Map<number, number>();
    for (let i = 0; i < count; i++) {
      const [a, b, c] = [t[3 * i]! * 3, t[3 * i + 1]! * 3, t[3 * i + 2]! * 3] as [number, number, number];
      const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
      const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx] as const, size = Math.hypot(...n) || 1;
      if (n[2] / size > 0.4) view[i] = 0;
      else { let most = -Infinity; VIEWS.forEach(({ n: d }, k) => { const f = d[0] * n[0] + d[1] * n[1] + d[2] * n[2]; if (f > most) { most = f; view[i] = k; } }); }
      for (let e = 0; e < 3; e++) {
        const x = weld[t[3 * i + e]!]!, y = weld[t[3 * i + ((e + 1) % 3)]!]!, key = (Math.min(x, y) * weld.length + Math.max(x, y)) * VIEWS.length + view[i]!, other = edges.get(key);
        if (other === undefined) edges.set(key, i); else parent[find(i)] = find(other);
      }
    }
    const groups = new Map<number, number[]>();
    for (let i = 0; i < count; i++) { const r = find(i), g = groups.get(r); if (g) g.push(i); else groups.set(r, [i]); }
    for (const triangles of groups.values()) {
      const { u, v } = VIEWS[view[triangles[0]!]!]!;
      let left = Infinity, right = -Infinity, low = Infinity, high = -Infinity;
      for (const i of triangles) for (let e = 0; e < 3; e++) {
        const o = 3 * t[3 * i + e]!, x = p[o]! * u[0] + p[o + 1]! * u[1] + p[o + 2]! * u[2], y = p[o]! * v[0] + p[o + 1]! * v[1] + p[o + 2]! * v[2];
        left = Math.min(left, x); right = Math.max(right, x); low = Math.min(low, y); high = Math.max(high, y);
      }
      charts.push({ source, triangles, view: view[triangles[0]!]!, left, low, width: right - left, height: high - low, x: 0, y: 0 });
    }
  });
  const scaleOf = (c: Chart) => VIEWS[c.view]!.detail * (sources[c.source]!.detail ?? 1);
  const boxes = charts.map((c) => ({ c, w: 0, h: 0, x: 0, y: 0 })).sort((a, b) => b.c.height * scaleOf(b.c) - a.c.height * scaleOf(a.c));
  const fits = (scale: number) => {
    for (const b of boxes) { const s = scale * scaleOf(b.c); b.w = Math.ceil(b.c.width * s) + 2 * margin; b.h = Math.ceil(b.c.height * s) + 2 * margin; }
    return pack(boxes, size);
  };
  let low = 1, high = 40_000;
  if (!fits(low)) throw new Error('This character has too many separate pieces for one puppet picture.');
  for (let i = 0; i < 12; i++) { const mid = Math.sqrt(low * high); if (fits(mid)) low = mid; else high = mid; }
  fits(low);
  const made = sources.map((s) => ({ from: [] as number[], uvs: [] as number[], triangles: new Uint32Array(s.triangles.length) }));
  for (const { c, x, y } of boxes) {
    const { points: p, triangles: t } = sources[c.source]!, out = made[c.source]!, { u, v } = VIEWS[c.view]!, s = low * scaleOf(c), seen = new Map<number, number>();
    for (const i of c.triangles) for (let e = 0; e < 3; e++) {
      const at = t[3 * i + e]!;
      let made = seen.get(at);
      if (made === undefined) {
        made = out.from.length; seen.set(at, made); out.from.push(at);
        const o = 3 * at;
        out.uvs.push((x + margin + (p[o]! * u[0] + p[o + 1]! * u[1] + p[o + 2]! * u[2] - c.left) * s) / size, (y + margin + (p[o]! * v[0] + p[o + 1]! * v[1] + p[o + 2]! * v[2] - c.low) * s) / size);
      }
      out.triangles[3 * i + e] = made;
    }
  }
  return { pixelsPerMetre: low, parts: made.map((m) => ({ from: Uint32Array.from(m.from), uvs: Float32Array.from(m.uvs), triangles: m.triangles })) };
}

/** Spreads colour past the edge of each piece, so smooth sampling never picks up the empty space beside it. */
export function bleed(pixels: Uint8Array | Uint8ClampedArray, covered: Uint8Array, size: number, steps: number) {
  let edge: number[] = [];
  const near = [-1, 1, -size, size];
  for (let i = 0; i < covered.length; i++) if (!covered[i] && near.some((d) => covered[i + d])) edge.push(i);
  for (let s = 0; s < steps && edge.length; s++) {
    const next: number[] = [], filled: number[] = [];
    for (const i of edge) {
      if (covered[i]) continue;
      const from = near.find((d) => covered[i + d] === 1);
      if (from === undefined) continue;
      for (let k = 0; k < 4; k++) pixels[4 * i + k] = pixels[4 * (i + from) + k]!;
      filled.push(i);
    }
    for (const i of filled) covered[i] = 1;
    for (const i of filled) for (const d of near) if (covered[i + d] === 0) next.push(i + d);
    edge = next;
  }
}

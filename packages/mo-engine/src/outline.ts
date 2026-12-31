// Draws which pixels a figure covers, and where a second part (hair) is in front of it, without a graphics card. Reading a
// picture back from WebGL makes the page wait for the card, and that wait is most of the time a fit takes.
//
// It counts edges as a card with four samples a pixel does, so the scores stay what they were. Pixels are kept as bits, 32
// to a word, so a stretch that is already covered costs almost nothing. This file is the reference for a Rust version.

/** A square window on the scene, seen from `distance` away. Angles in radians. */
export interface OutlineCamera {
  x: number; y: number; z: number;
  /** Half the width of the window, in meters at the middle. */
  half: number;
  distance: number;
  yaw: number; pitch: number;
  /** Puts corners on a grid of this many steps a pixel, as graphics cards do. Coarse cards use 16. Off by default. */
  snap?: number;
}
export interface OutlineShape { /** World space, three numbers a point. */ positions: ArrayLike<number>; triangles: ArrayLike<number> }

const NEAR = 0.1;
/**
 * Each pixel row is four rows of samples, one sample a pixel in each, as graphics cards place them: this far from the
 * pixel's left edge, at 1/8, 3/8, 5/8 and 7/8 of its height.
 */
const ACROSS = Float64Array.of(0.625, 0.125, 0.875, 0.375);

export interface OutlineRenderer {
  readonly size: number;
  clear(): void;
  /** Keeps the figure and takes the second part away. */
  clearFront(): void;
  drawSolid(shape: OutlineShape, camera: OutlineCamera): void;
  /** Marks where the shape is in front of the figure. Draw the figure first. */
  drawFront(shape: OutlineShape, camera: OutlineCamera): void;
  /** Pixels, 1 or 0, of the figure with the second part, or of the visible second part alone. `mirror` swaps left and right. */
  read(part: 'all' | 'front', mirror?: boolean): Uint8Array;
  dispose(): void;
}

export class OutlineCanvas implements OutlineRenderer {
  private readonly words: number;
  /** For each sample: is the figure there, how near is it (one over the distance), and is the second part in front. */
  private readonly solid: Int32Array; private readonly depth: Float32Array; private readonly front: Int32Array;
  /** Farthest and nearest figure in each word, so most stretches need no look at single samples. */
  private readonly far: Float32Array; private readonly close: Float32Array;
  private bounded = false;
  private points = new Float64Array(0);

  constructor(readonly size: number) {
    const words = (this.words = (size + 31) >> 5), n = 4 * size * words;
    this.solid = new Int32Array(n); this.front = new Int32Array(n); this.far = new Float32Array(n); this.close = new Float32Array(n);
    this.depth = new Float32Array(32 * n);
  }
  clear() { this.solid.fill(0); this.front.fill(0); this.depth.fill(0); this.bounded = false; }
  clearFront() { this.front.fill(0); }

  drawSolid(shape: OutlineShape, camera: OutlineCamera) { this.bounded = false; this.draw(shape, camera, false); }
  dispose() {}
  drawFront(shape: OutlineShape, camera: OutlineCamera) { this.bound(); this.draw(shape, camera, true); }

  read(part: 'all' | 'front', mirror = false, out = new Uint8Array(this.size * this.size)): Uint8Array {
    const { size, words, solid, front } = this, whole = part === 'all' ? -1 : 0;
    for (let j = 0; j < size; j++) for (let w = 0; w < words; w++) {
      const p = 4 * j * words + w, q = p + words, r = q + words, s = r + words;
      const a = front[p]! | (solid[p]! & whole), b = front[q]! | (solid[q]! & whole), c = front[r]! | (solid[r]! & whole), d = front[s]! | (solid[s]! & whole);
      // Two of the four samples are enough.
      const on = (a & b) | (c & d) | ((a | b) & (c | d)), k = j * size + 32 * w, end = Math.min(32, size - 32 * w);
      if (on === 0) out.fill(0, k, k + end);
      else if (on === -1) out.fill(1, k, k + end);
      else for (let i = 0; i < end; i++) out[k + i] = (on >>> i) & 1;
    }
    if (mirror) for (let j = 0; j < size; j++) out.subarray(j * size, (j + 1) * size).reverse();
    return out;
  }

  private bound() {
    if (this.bounded) return;
    this.bounded = true;
    const { solid, depth, far, close } = this;
    for (let o = 0; o < solid.length; o++) {
      let low = Infinity, high = 0;
      for (let m = solid[o]!; m !== 0; m &= m - 1) { const q = depth[32 * o + 31 - Math.clz32(m & -m)]!; if (q < low) low = q; if (q > high) high = q; }
      far[o] = low; close[o] = high;
    }
  }

  private draw({ positions, triangles }: OutlineShape, { x, y, z, half, distance, yaw, pitch, snap = 0 }: OutlineCamera, ahead: boolean) {
    const { size, words, solid, depth, front, far, close } = this, n = positions.length, rows = 4 * size;
    if (this.points.length < n) this.points = new Float64Array(n);
    const p = this.points, s = size / 2, scale = (s * distance) / half;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), fine = snap / 4;
    // Across in pixels, down in sample rows with the first at 0.
    for (let i = 0; i < n; i += 3) {
      const dx = positions[i]! - x, dy = positions[i + 1]! - y, dz = positions[i + 2]! - z;
      // The camera stands at (-sin yaw · cos pitch, sin pitch, cos yaw · cos pitch) and looks at the middle.
      const across = cy * dx + sy * dz, back = -sy * dx + cy * dz, up = cp * dy - sp * back, near = sp * dy + cp * back, away = distance - near;
      if (away < NEAR) { p[i + 2] = 0; continue; }
      const q = 1 / away;
      p[i] = s + across * scale * q; p[i + 1] = 4 * (s - up * scale * q) - 0.5; p[i + 2] = q;
      if (snap) { p[i] = Math.round(p[i]! * snap) / snap; p[i + 1] = Math.round((p[i + 1]! + 0.5) * fine) / fine - 0.5; }
    }
    for (let t = 0; t + 2 < triangles.length; t += 3) {
      let a = 3 * triangles[t]!, b = 3 * triangles[t + 1]!, c = 3 * triangles[t + 2]!, h = 0;
      // From top to bottom, so each row meets the long side a to c and one short side.
      if (p[a + 1]! > p[b + 1]!) { h = a; a = b; b = h; }
      if (p[b + 1]! > p[c + 1]!) { h = b; b = c; c = h; }
      if (p[a + 1]! > p[b + 1]!) { h = a; a = b; b = h; }
      const ay = p[a + 1]!, cyy = p[c + 1]!, j0 = ay > 0 ? Math.ceil(ay) : 0, j1 = cyy < rows ? Math.ceil(cyy) : rows;
      if (j0 >= j1) continue;
      const ax = p[a]!, aq = p[a + 2]!, bx = p[b]!, by = p[b + 1]!, bq = p[b + 2]!, cx = p[c]!, cq = p[c + 2]!;
      if (!(aq > 0 && bq > 0 && cq > 0)) continue;
      const area = (bx - ax) * (cyy - ay) - (cx - ax) * (by - ay);
      if (area === 0) continue;
      const qx = ((bq - aq) * (cyy - ay) - (cq - aq) * (by - ay)) / area, qy = ((cq - aq) * (bx - ax) - (bq - aq) * (cx - ax)) / area;
      const long = (cx - ax) / (cyy - ay), upper = by > ay ? (bx - ax) / (by - ay) : 0, lower = cyy > by ? (cx - bx) / (cyy - by) : 0, leftLong = area > 0;
      for (let j = j0; j < j1; j++) {
        const v0 = ax + (j - ay) * long, v1 = j < by ? ax + (j - ay) * upper : bx + (j - by) * lower, ox = ACROSS[j & 3]!;
        let i0 = Math.ceil((leftLong ? v0 : v1) - ox), i1 = Math.ceil((leftLong ? v1 : v0) - ox);
        if (i0 < 0) i0 = 0;
        if (i1 > size) i1 = size;
        if (i0 >= i1) continue;
        const last = (i1 - 1) >> 5, first = i0 >> 5, row = j * words;
        for (let w = first; w <= last; w++) {
          const o = row + w;
          let m = -1;
          if (w === first) m = -1 << (i0 & 31);
          if (w === last) m &= -1 >>> (31 - ((i1 - 1) & 31));
          const q0 = aq + qx * (32 * w + ox - ax) + qy * (j - ay);
          if (!ahead) {
            solid[o]! |= m;
            for (let i = w === first ? i0 & 31 : 0, end = w === last ? ((i1 - 1) & 31) + 1 : 32, d = 32 * o; i < end; i++) { const q = q0 + qx * i; if (q > depth[d + i]!) depth[d + i] = q; }
            continue;
          }
          m &= ~front[o]!;
          if (m === 0) continue;
          const behind = solid[o]!;
          front[o]! |= m & ~behind;
          m &= behind;
          if (m === 0) continue;
          // Compared at the precision depth is stored with, so equal surfaces count as equal.
          const qa = Math.fround(q0 + qx * (w === first ? i0 & 31 : 0)), qb = Math.fround(q0 + qx * (w === last ? (i1 - 1) & 31 : 31));
          if (qa > close[o]! && qb > close[o]!) { front[o]! |= m; continue; }
          if (qa <= far[o]! && qb <= far[o]!) continue;
          for (; m !== 0; m &= m - 1) { const i = 31 - Math.clz32(m & -m); if (Math.fround(q0 + qx * i) > depth[32 * o + i]!) front[o]! |= m & -m; }
        }
      }
    }
  }
}

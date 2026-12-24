// The same outline renderer in JavaScript, to separate the gain of Rust from the gain of the method.
export function outline(mesh, weights, { x, y, z, half }, size, pos, mask) {
  const { base, targets, index } = mesh, n = base.length;
  pos.set(base);
  for (let t = 0; t < weights.length; t++) { const w = weights[t]; if (w) for (let i = 0, o = t * n; i < n; i++) pos[i] += w * targets[o + i]; }
  const d = half / Math.tan((4 * Math.PI) / 180), s = size / 2;
  for (let i = 0; i < n; i += 3) { const k = ((d / (d + z - pos[i + 2])) / half) * s; pos[i] = (pos[i] - x) * k + s; pos[i + 1] = s - (pos[i + 1] - y) * k; }
  mask.fill(0);
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3, ay = pos[a + 1], by = pos[b + 1], cy = pos[c + 1];
    const y1 = Math.min(size, Math.ceil(Math.max(ay, by, cy) - 0.5));
    for (let j = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)); j < y1; j++) {
      const yc = j + 0.5; let l = Infinity, r = -Infinity;
      for (let e = 0; e < 3; e++) {
        const p = e === 0 ? a : e === 1 ? b : c, q = e === 0 ? b : e === 1 ? c : a, py = pos[p + 1], qy = pos[q + 1];
        if (py <= yc !== qy <= yc) { const v = pos[p] + ((yc - py) * (pos[q] - pos[p])) / (qy - py); if (v < l) l = v; if (v > r) r = v; }
      }
      const i0 = Math.max(0, Math.ceil(l - 0.5)), i1 = Math.min(size, Math.ceil(r - 0.5));
      if (i0 < i1) mask.fill(1, j * size + i0, j * size + i1);
    }
  }
  return mask;
}
export function overlap(a, b) { let both = 0, either = 0; for (let i = 0; i < a.length; i++) if (a[i] !== 2 && b[i] !== 2) { both += a[i] & b[i]; either += a[i] | b[i]; } return either ? both / either : 0; }

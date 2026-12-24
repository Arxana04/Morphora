// Loads the module and copies arrays in. Works in Node and in a page.
export async function load(bytes) {
  const { instance } = await WebAssembly.instantiate(bytes, {}), x = instance.exports;
  const put = (a) => { const p = x.alloc(a.byteLength); new Uint8Array(x.memory.buffer, p, a.byteLength).set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength)); return p; };
  const out = x.alloc(512);
  return {
    x, put,
    f64: (n) => [...new Float64Array(x.memory.buffer, out, n)], u32: (n) => [...new Uint32Array(x.memory.buffer, out, n)], out,
    mesh: ({ base, targets, index }) => x.w_mesh(put(base), base.length, put(targets), targets.length / base.length, put(index), index.length),
    target: (m) => x.w_target(put(m), m.length),
    outline(ptr, n, w, size) { const p = x.w_outline(ptr, n, w.x, w.y, w.z, w.half, size); return new Uint8Array(x.memory.buffer, p, size * size); },
    fit(n, w, size) { x.w_fit(n, w.x, w.y, w.z, w.half, size, out); const r = this.f64(n + 2); return { values: r.slice(0, n), error: r[n], tries: r[n + 1] }; },
  };
}
export async function descend(n, step, finest, error) {
  let best = Array(n).fill(0), low = error(best), tries = 1; const scale = Array(n).fill(step);
  for (;;) { let moved = false;
    for (let i = 0; i < n; i++) for (const sign of [1, -1]) { let reach = scale[i], better = false;
      for (;;) { const v = Math.min(1, Math.max(0, Math.round((best[i] + sign * reach) * 1000) / 1000)); if (v === best[i]) break;
        const next = best.slice(); next[i] = v; const e = error(next); tries++; if (!(e < low - 1e-4)) break; [best, low, better, moved] = [next, e, true, true]; reach *= 1.5; }
      if (better) break; }
    if (!moved) { if (scale.every((s) => s <= finest)) return { values: best, error: low, tries }; for (let i = 0; i < n; i++) scale[i] = Math.max(finest, scale[i] / 2); } }
}
export function time(n, f) { for (let i = 0; i < n / 5 + 1; i++) f(); const t = []; for (let i = 0; i < n; i++) { const s = performance.now(); f(); t.push(performance.now() - s); } t.sort((a, b) => a - b); return t[n >> 1]; }

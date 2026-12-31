// Reads the CC0 MakeHuman files used by the V3 bodies. Nothing here ships: only the built GLBs do.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';

/** Where the files come from. `manifest.json` lists each one with its git blob hash. */
export function openSource(dir) {
  const manifest = JSON.parse(fs.readFileSync(new URL('manifest.json', import.meta.url), 'utf8'));
  const read = (name) => {
    const want = manifest.files[name];
    if (!want) throw Error(`"${name}" is not in the source manifest`);
    const bytes = fs.readFileSync(path.join(dir, name));
    const hash = createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
    if (hash !== want) throw Error(`"${name}" differs from the pinned source`);
    return name.endsWith('.gz') ? gunzipSync(bytes) : bytes;
  };
  const text = (name) => read(name).toString('utf8');

  const positions = [], uvs = [], groups = {};
  let group = '';
  for (const line of text('mpfb2/3dobjs/base.obj').split('\n')) {
    const p = line.trim().split(/\s+/);
    if (p[0] === 'v') positions.push(+p[1], +p[2], +p[3]);
    else if (p[0] === 'vt') uvs.push([+p[1], +p[2]]);
    else if (p[0] === 'g') group = p[1];
    else if (p[0] === 'f') (groups[group] ??= []).push(p.slice(1).map((c) => c.split('/').slice(0, 2).map((n) => +n - 1)));
  }
  const count = positions.length / 3;
  const target = (name) => {
    const out = new Float64Array(count * 3);
    for (const line of text(name).split('\n')) {
      const p = line.trim().split(/\s+/);
      if (p.length !== 4 || p[0].startsWith('#')) continue;
      for (let k = 0; k < 3; k++) out[+p[0] * 3 + k] = +p[k + 1];
    }
    return out;
  };
  return {
    manifest, count, base: Float64Array.from(positions), uvs, groups, target,
    rig: JSON.parse(text('mpfb2/rigs/standard/rig.default.json')),
    weights: JSON.parse(text('mpfb2/rigs/standard/weights.default.json')).weights,
  };
}

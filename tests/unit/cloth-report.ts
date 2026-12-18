import fs from 'node:fs';
import os from 'node:os';
import { createHash } from 'node:crypto';
import type { BodyProfile } from '@character-studio/cloth-engine';

function auditCage(path: string) {
  const lines = fs.readFileSync(path, 'utf8').split('\n');
  const vertices = lines
    .filter((l) => l.startsWith('v '))
    .map((l) => l.trim().split(/\s+/).slice(1).map(Number));
  const faces = lines
    .filter((l) => l.startsWith('f '))
    .map((l) =>
      l
        .trim()
        .split(/\s+/)
        .slice(1)
        .map((i) => Number(i.split('/')[0]) - 1),
    );
  const edges = new Map<string, number>();
  for (const face of faces)
    face.forEach((a, i) => {
      const b = face[(i + 1) % face.length]!;
      if (!vertices[a] || !vertices[b]) throw Error('Invalid cage');
      const key = Math.min(a, b) + '-' + Math.max(a, b);
      edges.set(key, (edges.get(key) ?? 0) + 1);
    });
  return {
    vertices: vertices.length,
    faces: faces.length,
    quads: faces.filter((f) => f.length === 4).length,
    boundary: [...edges.values()].filter((n) => n === 1).length,
    nonManifold: [...edges.values()].filter((n) => n > 2).length,
  };
}
export function report(
  gender: string,
  p: BodyProfile,
  ms: number,
  presets: { profile: BodyProfile; time: number }[],
  changes: { id: string; before: number | null; after: number | null }[],
) {
  const male = gender === 'male',
    name = male ? 'Alex' : 'Anya',
    g = p.geometry;
  const hash = (file: string) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  const asset = male
    ? 'review/alex-v2/creator-dev/male_base_v2.glb'
    : 'assets/bodies/female/female_base_v2.glb';
  const cage = 'review/' + name.toLowerCase() + '-v2/cage.obj';
  const a = auditCage(cage);
  const lines = [
    '# ' + name + ' V2 local anatomy review',
    '',
    asset + ' · ' + p.body.bodyRevision + ' · SHA-256 `' + hash(asset) + '`',
    '',
    cage + ' · SHA-256 `' + hash(cage) + '`',
    '',
    'The OBJ has ' +
      a.vertices +
      ' vertices, ' +
      a.faces +
      ' polygons (' +
      a.quads +
      ' quads), ' +
      a.boundary +
      ' boundary edges and ' +
      a.nonManifold +
      ' edges with over two incident faces.',
    '',
    p.body.preset +
      ' skin has ' +
      g.vertices +
      ' vertices and ' +
      g.triangles +
      ' triangles. Indexed boundaries total ' +
      g.indexed.boundaries +
      ' across ' +
      g.indexed.components +
      ' components. Positional analysis finds ' +
      g.continuity.boundaries +
      ' boundaries across ' +
      g.continuity.components +
      ' components at ' +
      (g.gridM * 1e6).toFixed(3) +
      ' µm grid spacing. ' +
      g.contacts +
      ' nonadjacent triangle pairs touch or intersect after excluding shared positions. Sign is uncertain. Full-resolution BVH deviation is zero by construction.',
    '',
    '| Estimated region | Vertices | Boundary edges | Contact pairs |',
    '|---|---:|---:|---:|',
    ...p.regions.map(
      (r) =>
        '| ' +
        r.id +
        ' | ' +
        r.vertices +
        ' | ' +
        p.diagnostics.filter((d) => d.region === r.id && d.kind === 'boundary').length +
        ' | ' +
        p.diagnostics.filter((d) => d.region === r.id && d.kind === 'contact').length +
        ' |',
    ),
    '',
    '## Anatomical readiness for ' + p.body.preset,
    '',
    'Local screening only. All garments require independent validation.',
    '',
    '| Category | State | Missing | Flagged regions |',
    '|---|---|---|---|',
    ...p.readiness.map(
      (r) =>
        '| ' +
        r.category +
        ' | ' +
        r.status +
        ' | ' +
        r.missing.join(', ') +
        ' | ' +
        r.concerns.map((c) => c.id).join(', ') +
        ' |',
    ),
    '',
    '## Measurements',
    '',
    'Lengths in mm. A dash means unavailable or ambiguous. Planes and anatomical endpoints are estimates. Arm span uses the authored pose.',
    '',
    '| Metric | ' + presets.map((i) => i.profile.body.preset).join(' | ') + ' |',
    '|---|' + '---:|'.repeat(presets.length),
    ...p.measurements.map(
      (m) =>
        '| ' +
        m.id +
        ' | ' +
        presets
          .map(({ profile }) => {
            const value = profile.measurements.find((v) => v.id === m.id)?.value;
            return value == null
              ? '—'
              : (value * (m.unit === 'm' ? 1000 : 1)).toFixed(m.unit === 'm' ? 1 : 4);
          })
          .join(' | ') +
        ' |',
    ),
    '',
    '## Bind edits and Mesh Sculpt transactions',
    '',
    '| Edit | Original mm | Edited mm |',
    '|---|---:|---:|',
    ...changes.map(
      (c) =>
        '| ' +
        c.id +
        ' | ' +
        (c.before! * 1000).toFixed(2) +
        ' | ' +
        (c.after! * 1000).toFixed(2) +
        ' |',
    ),
    '',
    '## Single-run timing',
    '',
    os.cpus()[0]!.model +
      ', Node ' +
      process.version +
      '. Analysis only, excluding adapter and UI. Full audit ' +
      ms.toFixed(1) +
      ' ms. Routine presets in table order took ' +
      presets.map((i) => i.time.toFixed(1)).join(', ') +
      ' ms. Process RSS at report time was ' +
      (process.memoryUsage().rss / 1048576).toFixed(1) +
      ' MiB including Vitest and fixtures.',
    '',
  ];
  fs.writeFileSync('docs/cloth-engine/' + name.toUpperCase() + '.md', lines.join('\n'));
}

import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshBVH } from 'three-mesh-bvh';
import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
const dir = new URL('../../review/alex-v2/creator-dev/', import.meta.url);
const data = {};
for (const path of ['face-review/before/', '']) {
  const { scene } = await new GLTFLoader().parseAsync(
    Uint8Array.from(await readFile(new URL(path + 'male_base_v2.glb', dir)))
      .buffer,
    '',
  );
  scene.updateMatrixWorld(true);
  let skin, hair;
  scene.traverse((o) => {
    if (o.material?.name === 'mat_body_skin') skin = o;
    if (o.material?.name === 'mat_hair_alex') hair = o;
  });
  const g = skin.geometry.clone();
  g.setIndex(Array.from(g.index.array).filter((i) => i < 1798));
  const surface = new MeshBVH(g, { indirect: true });
  const matrix = skin.matrixWorld.clone().invert().multiply(hair.matrixWorld);
  const row = {};
  for (const sway of [-0.0025, 0, 0.0025]) {
    const h = hair.geometry.clone(),
      p = h.attributes.position;
    for (let i = 0; i < p.count; i++)
      p.setX(
        i,
        p.getX(i) +
          sway *
            h.attributes.uv.getY(i) ** 3 *
            T.MathUtils.smoothstep(Math.hypot(p.getX(i), p.getZ(i)), 0.05, 0.1),
      );
    const tree = new MeshBVH(h, { indirect: true });
    let total = 0,
      lower = 0;
    const q = new T.Line3();
    surface.bvhcast(tree, matrix, {
      intersectsTriangles(a, b) {
        if (a.intersectsTriangle(b, q)) {
          total++;
          if (
            Math.min(q.start.y, q.end.y) < 1.412 &&
            Math.max(q.start.z, q.end.z) > 0.02
          )
            lower++;
        }
        return false;
      },
    });
    row[sway] = { total, lower };
  }
  data[path ? 'before' : 'after'] = row;
}
console.log(data);
await writeFile(
  new URL('face-review/overlap.json', dir),
  JSON.stringify(data, null, 2),
);
assert.deepEqual(data.after, data.before);

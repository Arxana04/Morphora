import { MeshoptSimplifier as opt } from 'three/addons/libs/meshopt_simplifier.module.js';
import fs from 'node:fs';

await opt.ready;
const [dir, count] = process.argv.slice(2);
const read = (key, Type = Float32Array) =>
  new Type(new Uint8Array(fs.readFileSync(`${dir}/${key}`)).buffer);
const [tri] = opt.simplifyWithAttributes(
  read('f', Uint32Array),
  read('p'),
  3,
  read('a'),
  5,
  [0.1, 0.1, 0.1, 0.6, 0.6],
  null,
  3 * Number(count),
  1,
);
fs.writeFileSync(`${dir}/result`, tri);

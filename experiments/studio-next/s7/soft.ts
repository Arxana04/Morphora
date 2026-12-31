// Experiment S7. Bends any three.js material with a small grid of offsets kept in a float texture.
import * as THREE from 'three';
export interface Lattice { texture: THREE.DataTexture; data: Float32Array; size: [number, number, number]; box: THREE.Box3; amount: { value: number } }
export function lattice(size: [number, number, number], box: THREE.Box3): Lattice {
  const [x, y, z] = size, data = new Float32Array(x * y * z * 4), texture = new THREE.DataTexture(data, x, y * z, THREE.RGBAFormat, THREE.FloatType);
  texture.needsUpdate = true; return { texture, data, size, box, amount: { value: 0 } };
}
// Quadratic B-splines have a continuous slope, so shading shows no grid lines, and offsets fade
// to zero with no edge as long as the outer nodes are zero. The slope also turns the normal.
const pars = `
uniform highp sampler2D softMap; uniform ivec3 softSize; uniform vec3 softMin, softScale; uniform float softAmount;
vec3 softNode(ivec3 c){ if(any(lessThan(c,ivec3(0)))||any(greaterThanEqual(c,softSize))) return vec3(0.); return texelFetch(softMap,ivec2(c.x,c.y+c.z*softSize.y),0).xyz; }
vec3 softBend(vec3 p, out mat3 slope){
  slope=mat3(0.); vec3 u=(p-softMin)*softScale; if(softAmount==0.||any(lessThan(u,vec3(-1.5)))||any(greaterThan(u,vec3(softSize)+.5))) return vec3(0.);
  ivec3 b=ivec3(floor(u+.5)); vec3 f=u-vec3(b); vec3 w[3], d[3];
  w[0]=.5*(.5-f)*(.5-f); w[1]=.75-f*f; w[2]=.5*(.5+f)*(.5+f); d[0]=f-.5; d[1]=-2.*f; d[2]=f+.5;
  vec3 o=vec3(0.);
  for(int k=0;k<3;k++)for(int j=0;j<3;j++)for(int i=0;i<3;i++){ vec3 n=softNode(b+ivec3(i,j,k)-1);
    o+=n*(w[i].x*w[j].y*w[k].z); slope[0]+=n*(d[i].x*w[j].y*w[k].z); slope[1]+=n*(w[i].x*d[j].y*w[k].z); slope[2]+=n*(w[i].x*w[j].y*d[k].z); }
  slope[0]*=softScale.x*softAmount; slope[1]*=softScale.y*softAmount; slope[2]*=softScale.z*softAmount; return o*softAmount;
}
`;
export function soften(material: THREE.Material, { texture, size, box, amount }: Lattice) {
  const step = box.getSize(new THREE.Vector3()), scale = new THREE.Vector3(size[0] - 1, size[1] - 1, size[2] - 1).divide(step);
  const uniforms = { softMap: { value: texture }, softSize: { value: new THREE.Vector3(...size) }, softMin: { value: box.min }, softScale: { value: scale }, softAmount: amount };
  const patch = (code: string) => {
    for (const c of ['morphnormal_vertex', 'morphtarget_vertex']) if (!code.includes(`#include <${c}>`)) throw Error('missing ' + c);
    // The shadow pass has no normals to turn, it only needs the move.
    if (material instanceof THREE.MeshDepthMaterial) return pars + code.replace('#include <morphtarget_vertex>', '#include <morphtarget_vertex>\n      mat3 softSlope; transformed+=softBend(position,softSlope);');
    return pars + code.replace('#include <morphnormal_vertex>', `#include <morphnormal_vertex>
      mat3 softSlope; vec3 softMove=softBend(position,softSlope);
      if(softAmount!=0.) objectNormal=normalize(transpose(inverse(mat3(1.)+softSlope))*objectNormal);`).replace('#include <morphtarget_vertex>', '#include <morphtarget_vertex>\n      transformed+=softMove;');
  };
  if (material instanceof THREE.ShaderMaterial) { Object.assign(material.uniforms, uniforms); material.vertexShader = patch(material.vertexShader); material.needsUpdate = true; return; }
  const before = material.onBeforeCompile, key = material.customProgramCacheKey;
  material.onBeforeCompile = (shader, renderer) => { before.call(material, shader, renderer); Object.assign(shader.uniforms, uniforms); shader.vertexShader = patch(shader.vertexShader); };
  const base = key.call(material); material.customProgramCacheKey = () => base + '|soft'; material.needsUpdate = true;
}

/** The same curve on the CPU, for checking the shader's answer. */
export function sample({ data, size: [nx, ny, nz], box }: Lattice, p: THREE.Vector3) {
  const s = box.getSize(new THREE.Vector3()), scale = [(nx - 1) / s.x, (ny - 1) / s.y, (nz - 1) / s.z], u = p.clone().sub(box.min).toArray().map((v, a) => v * scale[a]!), b = u.map((v) => Math.floor(v + 0.5)), move = new THREE.Vector3(), slope = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  const w = u.map((v, a) => { const f = v - b[a]!; return [0.5 * (0.5 - f) ** 2, 0.75 - f * f, 0.5 * (0.5 + f) ** 2]; }), d = u.map((v, a) => { const f = v - b[a]!; return [f - 0.5, -2 * f, f + 0.5].map((x) => x * scale[a]!); });
  for (let k = 0; k < 3; k++) for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
    const x = b[0]! + i - 1, y = b[1]! + j - 1, z = b[2]! + k - 1; if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) continue;
    for (let r = 0; r < 3; r++) { const o = data[4 * (x + nx * (y + ny * z)) + r]!; move.setComponent(r, move.getComponent(r) + o * w[0]![i]! * w[1]![j]! * w[2]![k]!); slope[r] += o * d[0]![i]! * w[1]![j]! * w[2]![k]!; slope[3 + r] += o * w[0]![i]! * d[1]![j]! * w[2]![k]!; slope[6 + r] += o * w[0]![i]! * w[1]![j]! * d[2]![k]!; }
  }
  return { move, slope: new THREE.Matrix3().fromArray(slope) };
}

import { digits as fingerNames, type Puppet, type PuppetLayer, type Values } from './format.js';
import type { Moved } from './rig.js';

type Point = [number,number,number];
const RAD = Math.PI / 180;
const add = (a: Point, b: Point, t: number): Point => [a[0]+b[0]*t,a[1]+b[1]*t,a[2]+b[2]*t];
const mul = (v: Point, s: number): Point => [v[0]*s,v[1]*s,v[2]*s];
const norm = (v: Point) => mul(v,1/(Math.hypot(...v) || 1));
const cross = (a: Point,b: Point): Point => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const rgb = (hex: string) => [1,3,5].map((i) => parseInt(hex.slice(i,i+2),16)/255);

/** Locate the cuff inside the forearm triangles. The basis follows the actual
 * mesh through shoulder rotation, elbow flexion, depth, breath and body turns. */
export function attachHand(puppet: Puppet, layer: PuppetLayer) {
  const spec = layer.part.hand!, { wrist,side } = spec;
  const elbow = puppet.header.arms![side]![1], { points, triangles } = layer;
  const [dx,dy] = norm([wrist[0]-elbow[0],wrist[1]-elbow[1],0]);
  const distance = new Float32Array(points.length/3);
  for (let i = 0; i < distance.length; i++) {
    distance[i] = (points[i*3]!-wrist[0])*dx + (points[i*3+1]!-wrist[1])*dy;
  }
  let best = Infinity, basis: ((a: Float32Array,s: number,t: number) => Point) | undefined;
  for (let i = 0; i < triangles.length; i += 3) {
    const a = 3*triangles[i]!, b = 3*triangles[i+1]!, c = 3*triangles[i+2]!;
    const ux = points[b]!-points[a]!, uy = points[b+1]!-points[a+1]!;
    const vx = points[c]!-points[a]!, vy = points[c+1]!-points[a+1]!;
    const area = ux*vy-uy*vx;
    if (Math.abs(area) < 1e-10) continue;
    const x = wrist[0]-points[a]!, y = wrist[1]-points[a+1]!;
    const u = (x*vy-y*vx)/area, v = (y*ux-x*uy)/area;
    const score = Math.max(0,-u,-v,u+v-1);
    if (score >= best) continue;
    best = score;
    basis = (data,forward,across) => {
      const p = dx*forward+dy*across, q = dy*forward-dx*across;
      const s = u+(p*vy-q*vx)/area, t = v+(q*ux-p*uy)/area;
      const value = (k: number) => data[a+k]!*(1-s-t)+data[b+k]!*s+data[c+k]!*t;
      return [value(0),value(1),value(2)];
    };
    if (!score) break;
  }
  if (!basis || best > 2) throw Error('The wrist lies outside its sleeve.');
  const project = basis;
  const axes = ({points}: Moved, values: Required<Values>) => {
    const dir = side ? 1 : -1, key = side ? 'right' : 'left';
    const wrist = project(points,0,0);
    const along = norm(add(project(points,0.01,0),wrist,-1));
    const across = norm(add(project(points,0,dir*0.01),wrist,-1));
    const facing = mul(norm(cross(across,along)),dir);
    const a = values['wrist.'+key as keyof Values]*RAD;
    const y = add(mul(along,Math.cos(a)),across,-Math.sin(a));
    const radial = add(mul(across,Math.cos(a)),along,Math.sin(a));
    const turn = values['palm.'+key as keyof Values];
    const roll = (1-turn)*Math.PI/2;
    const x = add(mul(radial,Math.cos(roll)),facing,-Math.sin(roll));
    const z = add(mul(radial,Math.sin(roll)),facing,Math.cos(roll));
    const spread = values['spread.'+key as keyof Values], curl = values['curl.'+key as keyof Values];
    const fingers = fingerNames.map(id => Math.min(1,curl+values[(id+'.'+key) as keyof Values]));
    // Any hand edit engages the rig, even for an edge-on palm. Neutral art is preserved.
    const activity = Math.max(turn,spread,Math.abs(a),...fingers);
    return { wrist,x,y,z,turn,spread,curl,fingers,activity };
  };
  return { spec,distance,axes,skin:rgb(spec.skin),shadow:rgb(spec.shadow),ink:rgb(spec.ink) };
}

type Attachment = ReturnType<typeof attachHand>;
type Frame = ReturnType<Attachment['axes']>;
const SIDES = 16;
const rings = Array.from({ length: SIDES },(_,i) => [Math.cos(i*2*Math.PI/SIDES),Math.sin(i*2*Math.PI/SIDES)] as const);

// Thumb side is negative x. Dimensions are fractions of wrist-to-middle-tip length.
// The index, middle, ring and little fingers have different knuckle heights,
// phalanx lengths, abduction and closing order.
const digits = [
  [-0.143,0.452,0.443,0.054,-1.9,-12,0.88],
  [-0.046,0.47,0.484,0.055,-0.1,-2,0.97],
  [0.052,0.456,0.449,0.051,1.6,8.4,1.04],
  [0.141,0.420,0.344,0.045,4.3,20.2,1.15],
] as const;

/** A palm, thenar pad, thumb and four chains of three phalanges each.
 * The ring topology is fixed. Only positions and normals change during a take. */
export class HandGeometry {
  readonly data = new Float32Array(128*SIDES*7);
  readonly indices = new Uint16Array(128*SIDES*6);
  count = 0;
  vertices = 0;

  pose(frame: Frame, length: number) {
    this.count = 0; this.vertices = 0;
    const { wrist, x, y, z, spread, fingers } = frame;
    const ring = (p: Point, width: number, thickness: number, tilt = 0, bend = 0,
      fresh = false, cap = 0, shade = 0) => {
      const sa = Math.sin(tilt), ca = Math.cos(tilt), sb = Math.sin(bend), cb = Math.cos(bend);
      const base = this.vertices;
      for (let i = 0; i < SIDES; i++) {
        const [c,s] = rings[i]!;
        const u = p[0]+ca*c*width-sa*sb*s*thickness;
        const v = p[1]-sa*c*width-ca*sb*s*thickness;
        const w = p[2]+cb*s*thickness;
        const nx = ca*c-sa*sb*s+cap*sa*cb, ny = -sa*c-ca*sb*s+cap*ca*cb, nz = cb*s+cap*sb;
        const k = 7*this.vertices++;
        for (let j = 0; j < 3; j++) {
          this.data[k+j] = wrist[j]!+length*(x[j]!*u+y[j]!*v+z[j]!*w);
          this.data[k+3+j] = x[j]!*nx+y[j]!*ny+z[j]!*nz;
        }
        this.data[k+6] = shade;
        if (fresh) continue;
        const a = base+i, b = base+(i+1)%SIDES;
        this.indices[this.count++] = a-SIDES; this.indices[this.count++] = b-SIDES; this.indices[this.count++] = a;
        this.indices[this.count++] = a; this.indices[this.count++] = b-SIDES; this.indices[this.count++] = b;
      }
    };
    const palm = [
      [-0.105,0.124,0.083,0.0],[0.03,0.128,0.086,0.0],[0.11,0.143,0.084,-0.007],
      [0.22,0.182,0.087,-0.013],[0.32,0.197,0.083,-0.006],[0.412,0.19,0.069,0],
      [0.462,0.177,0.052,-0.012],[0.498,0.105,0.042,-0.038],[0.51,0.001,0.001,-0.038],
    ] as const;
    palm.forEach(([h,width,d,c],i) => ring([c,h,-0.012*h],width,d,0,0,i===0,i>=7?1:0,i<2?0.25:0));
    for (const [index,[cx,cy,len,r,angle,fan,late]] of digits.entries()) {
      const curl = fingers[index+1]!;
      const tilt = (angle+fan*spread*(1-curl*0.74))*RAD;
      const drive = Math.max(0,Math.min(1,curl*late));
      const mcp = (2+drive*53)*RAD, pip = mcp+(1.2+drive*74)*RAD, dip = pip+(1+drive*39)*RAD;
      const point: Point = [cx,cy,-0.006];
      const step = (fraction: number, bend: number, radius: number, cap = 0, shade = 0) => {
        const d = fraction*len;
        point[0] += d*Math.sin(tilt)*Math.cos(bend);
        point[1] += d*Math.cos(tilt)*Math.cos(bend);
        point[2] += d*Math.sin(bend);
        ring(point,r*radius,r*radius*0.93,tilt,bend,false,cap,shade);
      };
      ring(point,r*1.07,r*1.16,tilt,mcp,true);
      step(0.12,mcp,1.0); step(0.25,mcp,0.92); step(0.035,mcp,0.95);
      step(0.05,(mcp+pip)/2,0.92,0,0.18); step(0.055,pip,0.87);
      step(0.165,pip,0.81); step(0.038,pip,0.81); step(0.036,(pip+dip)/2,0.79,0,0.14);
      step(0.045,dip,0.74); step(0.126,dip,0.71,0,0.09);
      step(0.045,dip,0.66,0.28,0.14); step(0.034,dip,0.5,0.86,0.17);
      step(0.025,dip,0.28,2.4,0.19); step(0.007,dip,0.005,6,0.21);
    }
    // The thumb opposes the palm instead of bending parallel to the fingers.
    const curl = fingers[0]!;
    const angle = (-25-spread*28+curl*25)*RAD;
    const thumb: Point = [-0.097,0.15,0.012];
    ring(thumb,0.068,0.066,angle,0,true);
    for (const [step,r,turn,bend,tip] of [
      [0.065,0.082,0,0.13,0],[0.078,0.072,0,0.2,0],[0.079,0.055,0,0.23,0],
      [0.042,0.052,0.07,0.23,0],[0.066,0.05,0.12,0.23,0],
      [0.03,0.047,0.18,0.26,0],[0.052,0.041,0.22,0.28,0.12],
      [0.031,0.035,0.24,0.28,0.55],[0.018,0.022,0.25,0.28,1.3],[0.008,0.001,0.26,0.28,5],
    ] as const) {
      const a = angle+turn+0.5*curl, b = bend+0.36*curl;
      thumb[0] += step*Math.sin(a)*Math.cos(b); thumb[1] += step*Math.cos(a)*Math.cos(b); thumb[2] += step*Math.sin(b);
      ring(thumb,r,0.91*r,a,b,false,tip,tip?0.17:0);
    }
  }
}

const vertex = `#version 300 es
layout(location=0) in vec3 at;
layout(location=1) in vec3 normal;
layout(location=2) in float tone;
uniform vec4 view;
uniform float outline;
out vec3 n;
out float warm;
void main(){
  n=normalize(normal); warm=tone;
  vec3 p=at+n*outline;
  gl_Position=vec4((p.xy-view.xy)*view.zw,-p.z*.5,1.);
}`;
const fragment = `#version 300 es
precision highp float;
in vec3 n;
in float warm;
uniform vec3 base, shadow, ink;
uniform float outline, opacity;
out vec4 color;
void main(){
  vec3 d=normalize(n);
  float light=dot(d,vec3(-.43,.54,.72));
  float amount=.08+.52*(1.-smoothstep(.12,.24,light))+.22*(1.-light)+warm;
  vec3 skin=mix(base,shadow,clamp(amount,0.,1.));
  skin+=vec3(.044,.033,.029)*smoothstep(.80,1.,light);
  skin=mix(skin,ink,.63*(1.-smoothstep(.09,.32,d.z)));
  color=vec4((outline>0.?ink:skin)*opacity,opacity);
}`;

/** Hands have real depth even when the rest of the puppet uses painted
 * stacking order. Draw the hand before its cuff, then resume the art pass. */
export class HandRenderer {
  private readonly geometry = new HandGeometry();
  private readonly program: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private readonly data: WebGLBuffer;
  private readonly indices: WebGLBuffer;
  private readonly uniforms: Record<string,WebGLUniformLocation | null> = {};
  constructor(private readonly gl: WebGL2RenderingContext) {
    const program = this.program = gl.createProgram();
    for (const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader,source); gl.compileShader(shader); gl.attachShader(program,shader); gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error('Unable to prepare hand shading.');
    for (const id of ['view','base','shadow','ink','opacity','outline']) this.uniforms[id] = gl.getUniformLocation(program,id);
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao);
    this.data = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,this.data);
    gl.bufferData(gl.ARRAY_BUFFER,this.geometry.data.byteLength,gl.DYNAMIC_DRAW);
    for (let k = 0; k < 3; k++) {
      gl.enableVertexAttribArray(k);
      gl.vertexAttribPointer(k,k===2?1:3,gl.FLOAT,false,28,k*12);
    }
    this.indices = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,this.indices);
    this.geometry.pose({wrist:[0,0,0],x:[1,0,0],y:[0,1,0],z:[0,0,1],turn:1,spread:0,curl:0,fingers:[0,0,0,0,0],activity:1},1);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,this.geometry.indices,gl.STATIC_DRAW);
    gl.bindVertexArray(null);
  }
  draw(hand: Attachment, frame: Frame, alpha: number, view: number[]) {
    const { gl,geometry,uniforms } = this;
    const length = hand.spec.length;
    geometry.pose(frame,length);
    gl.useProgram(this.program); gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER,this.data);
    gl.bufferSubData(gl.ARRAY_BUFFER,0,geometry.data,0,geometry.vertices*7);
    gl.uniform4fv(uniforms.view!,view);
    gl.uniform3fv(uniforms.base!,hand.skin); gl.uniform3fv(uniforms.shadow!,hand.shadow); gl.uniform3fv(uniforms.ink!,hand.ink);
    gl.uniform1f(uniforms.opacity!,alpha);
    gl.depthMask(true); gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT);
    const draw = () => gl.drawElements(gl.TRIANGLES,geometry.count,gl.UNSIGNED_SHORT,0);
    gl.uniform1f(uniforms.outline!,length*0.0105);
    // At the beginning of palm rotation, blend the nearest surface only.
    const drawSurface = () => {
      if (alpha < 1) { gl.colorMask(false,false,false,false); draw(); gl.colorMask(true,true,true,true); }
      draw();
    };
    drawSurface();
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.uniform1f(uniforms.outline!,0);
    drawSurface();
    gl.disable(gl.DEPTH_TEST);
  }
  dispose() {
    const gl = this.gl;
    gl.deleteBuffer(this.data); gl.deleteBuffer(this.indices); gl.deleteVertexArray(this.vao); gl.deleteProgram(this.program);
  }
}

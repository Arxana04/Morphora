import * as T from 'three';
import { planFace } from '@character-studio/character-assembler';
import { isFacialMorph, type FaceDesign } from '@character-studio/shared-types';
import { remapGeometry } from './vrmColors.js';

const { lerp, smoothstep, clamp } = T.MathUtils;
type Attribute = T.BufferAttribute | T.InterleavedBufferAttribute;
type Hit = { vertices: number[]; weights: number[]; point: T.Vector3 };

/** A rest export must not depend on which frame of a smile, blink or idle
 * happened to be on screen. Bake the fitted dimensions into the disposable
 * copy, leaving expression channels at zero. The GLB editing route is separate. */
export function freezeFit(root: T.Object3D) {
  root.traverseVisible((mesh) => {
    if (!(mesh instanceof T.Mesh) || !mesh.morphTargetInfluences || !mesh.morphTargetDictionary) return;
    const geo: T.BufferGeometry = mesh.geometry;
    for (const [name, index] of Object.entries(mesh.morphTargetDictionary)) {
      const amount = mesh.morphTargetInfluences[index];
      if (!amount) continue;
      // The shared registry covers Morphora. Keep legacy third-party VRM names as well.
      if (isFacialMorph(name) || /^(blink|eyeBlink|squint|mouth|jawOpen|brow|smile|frown|cheekPuff|noseSneer|viseme|happy|angry|sad|surprised|relaxed|aa$|ee$|ih$|oh$|ou$)/i.test(name)) {
        mesh.morphTargetInfluences[index] = 0;
        continue;
      }
      if (!geo.morphTargetsRelative) continue;
      for (const key of ['position','normal','color'] as const) {
        const target = geo.morphAttributes[key]?.[index], base = geo.getAttribute(key);
        if (!target || !base) continue;
        for (let i = 0; i < base.count; i++) for (let j = 0; j < base.itemSize; j++) {
          base.setComponent(i,j,base.getComponent(i,j) + amount * target.getComponent(i,j));
        }
      }
      mesh.morphTargetInfluences[index] = 0;
    }
    if (geo.attributes.normal) geo.normalizeNormals();
  });
}

function read(a: Attribute, vertices: number[], weights: number[], k: number) {
  return a.getComponent(vertices[0]!,k) * weights[0]! + a.getComponent(vertices[1]!,k) * weights[1]! + a.getComponent(vertices[2]!,k) * weights[2]!;
}

/** Locate a portrait point on the actual posed skin, including any face edits.
 * The atlas has folds and coincident UVs. Choose the foremost front triangle
 * and never use the degenerate UVs that cover the rest of the body. */
function projection(geometry: T.BufferGeometry, head: T.Matrix4) {
  const { uv, position } = geometry.attributes;
  const points = Array.from({length: position!.count}, (_,i) => new T.Vector3().fromBufferAttribute(position!,i).applyMatrix4(head));
  const index = geometry.index!, bins = new Map<number, number[][]>();
  for (let i = 0; i < index.count; i += 3) {
    const tri = [index.getX(i), index.getX(i+1), index.getX(i+2)];
    if (tri.some((v) => points[v]!.z < 0.02 || points[v]!.y < -0.09 || points[v]!.y > 0.3)) continue;
    const x = tri.map((v) => uv!.getX(v)*1024), y = tri.map((v) => uv!.getY(v)*1024);
    const dx = x[0]! - x[2]!, dy = y[0]! - y[2]!, ex = x[1]! - x[2]!, ey = y[1]! - y[2]!;
    const det = dx*ey - dy*ex;
    if (Math.abs(det) < 0.001) continue;
    const entry = [...tri,x[2]!,y[2]!,ey/det,-ex/det,-dy/det,dx/det];
    for (let row = Math.floor(Math.min(...y)/32); row <= Math.floor(Math.max(...y)/32); row++) {
      for (let col = Math.floor(Math.min(...x)/32); col <= Math.floor(Math.max(...x)/32); col++) {
        const key = row*32+col;
        if (!bins.has(key)) bins.set(key,[]);
        bins.get(key)!.push(entry);
      }
    }
  }
  return (x: number, y: number): Hit | undefined => {
    const candidates = bins.get(Math.floor(y/32)*32+Math.floor(x/32));
    let best = -Infinity, hit: Hit | undefined;
    for (const v of candidates ?? []) {
      const dx = x-v[3]!, dy = y-v[4]!, a = v[5]!*dx + v[6]!*dy, b = v[7]!*dx + v[8]!*dy;
      if (Math.min(a,b,1-a-b) < -1e-5) continue;
      const z = points[v[0]!]!.z*a + points[v[1]!]!.z*b + points[v[2]!]!.z*(1-a-b);
      if (z <= best) continue;
      best = z;
      const vertices = v.slice(0,3), weights = [a,b,1-a-b];
      const p = (k: number) => read(position!,vertices,weights,k);
      hit = { vertices, weights, point: new T.Vector3(p(0),p(1),p(2)) };
    }
    return hit;
  };
}

// A small UV island for the lip interior. Keep it off the original portrait so
// the skin has the exact same appearance at rest. It retracts behind the lips.
function mouthMap(source: T.Texture) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = 1152;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(source.image as CanvasImageSource, 0, 0, 1024, 1024);
  ctx.translate(0,1024);
  ctx.fillStyle = '#25182a'; ctx.fillRect(0,0,1024,128);
  const color = ctx.createLinearGradient(0,9,0,115);
  color.addColorStop(0,'#451934'); color.addColorStop(1,'#a43854');
  ctx.fillStyle = color; ctx.fillRect(12,10,232,108);
  ctx.fillStyle = '#ea7884'; ctx.fill(new Path2D('M28 118 Q79 59 128 75 Q187 67 229 118Z'));
  ctx.fillStyle = '#fff4ed'; ctx.fill(new Path2D('M30 10H226L215 31Q124 39 41 31Z'));
  const map = new T.CanvasTexture(canvas);
  map.name = 'Portrait'; map.flipY = false; map.colorSpace = T.SRGBColorSpace;
  return map;
}

type Patch = {
  hit: Hit; u: number; v: number; point: T.Vector3; eye?: number; share?: number;
  targets: Record<string,T.Vector3>;
};

/** Convert the V2 portrait's painted lids, pupils and lips to ordinary skinned
 * surface grids. No renderer-specific shader, frame capture or topology change
 * on the authoring body. Skip unsupported atlases without guessing landmarks. */
export function preparePortrait(root: T.Object3D, design?: FaceDesign) {
  const release: (() => void)[] = [];
  const dispose = () => release.forEach((fn) => fn());
  try {
    root.traverseVisible((mesh) => {
      if (!(mesh instanceof T.SkinnedMesh) || !(mesh.material instanceof T.MeshStandardMaterial) ||
          mesh.material.name !== 'mat_body_skin' || !mesh.material.map || mesh.material.map.width !== 1024 ||
          mesh.material.map.height !== 1024 || mesh.material.map.channel !== 0 || mesh.material.map.flipY) return;
      const profile = mesh.userData.blinkAtlas;
      if (profile !== 'alex' && profile !== 'anya') return;
      const original: T.BufferGeometry = mesh.geometry, names = mesh.morphTargetDictionary, influences = mesh.morphTargetInfluences;
      if (!original.index || !original.morphTargetsRelative || !original.morphAttributes.position ||
          !original.attributes.uv || !original.attributes.normal || !names || !influences || names.blinkLeft !== undefined) return;
      const bone = (name: string) => mesh.skeleton.bones.findIndex((b) => b.name === name);
      const head = bone('Head');
      if (head < 0 || bone('LeftEye') < 0 || bone('RightEye') < 0) return;
      const toHead = mesh.skeleton.boneInverses[head]!.clone().multiply(mesh.bindMatrix);
      const at = projection(original,toHead), forward = new T.Vector3(0,0,1).applyMatrix3(new T.Matrix3().setFromMatrix4(toHead).invert());
      const plan = design && planFace(design), patches: Patch[] = [];
      const size = original.getAttribute('position').count;
      const faces = Array.from(original.index.array);
      const grid = (nx: number, ny: number, reverse: boolean, sample: (x: number, y: number) => Patch | undefined) => {
        const start = patches.length;
        for (let y = 0; y <= ny; y++) for (let x = 0; x <= nx; x++) {
          const point = sample(x/nx,y/ny);
          if (!point) { patches.length = start; return; }
          patches.push(point);
        }
        for (let i = 0; i < ny; i++) for (let j = 0; j < nx; j++) {
          const a = size+start+i*(nx+1)+j, b = a+nx+1;
          if (reverse) faces.push(a,a+1,b,b,a+1,b+1);
          else faces.push(a,b,a+1,b,b+1,a+1);
        }
      };
      const wide = profile === 'anya', calm = !!mesh.userData.blinkComposed;
      for (const side of ['Left','Right']) {
        const mirror = side === 'Left';
        const eye = bone(side+'Eye'), place = plan?.eye;
        // Transform the source coordinates with the same placement as the paint.
        const project = (x: number, y: number) => {
          if (place) {
            const [a,b,c,d] = place.inverse, det = a*d-b*c, dx = x-place.source[0], dy = y-place.source[1];
            x = place.target[0] + (d*dx-b*dy)/det;
            y = place.target[1] + (a*dy-c*dx)/det;
          }
          return [mirror ? 1024-x : x,y] as const;
        };
        grid(42,32,mirror,(s,t) => {
          const x = lerp(148,466,s), u = clamp(calm ? (x-199)/251 : (x-216)/230,0,1);
          const arch = 4*u*(1-u), corner = lerp(wide ? 315 : calm ? 317 : 327,378,u);
          const top = corner - arch*(wide ? 69 : calm ? 19 : 42);
          const low = corner + arch*(wide ? 98 : calm ? 78 : 76);
          const seam = lerp(top,low,0.87);
          const band = top - (wide ? 22 : 31);
          const y0 = Math.min(band-10,Math.max(wide ? 230 : 258,band-47)), bottom = low+9;
          const y1 = Math.max(bottom+15,wide ? 456 : 438);
          // The top edge of the lash survives closure. The aperture compresses
          // to a seam while the surrounding skin stretches down from the brow.
          const row = (a: number,b: number,c: number) => t < 0.25 ? lerp(y0,a,t*4) :
            t < 0.375 ? lerp(a,b,(t-0.25)*8) : t < 0.8125 ? lerp(b,c,(t-0.375)/0.4375) : lerp(c,y1,(t-0.8125)/0.1875);
          const y = row(band,top,bottom);
          const edge = smoothstep(x,149,194)*(1-smoothstep(x,423,460));
          const closed = lerp(y,row(seam-9,seam-1,seam+2),edge);
          const [px,py] = project(x,y), rest = at(px,py), shut = at(...project(x,closed));
          if (!rest || !shut) return;
          const iris = Math.hypot((x-316)/112,(y-354)/(wide ? 90 : 66));
          const share = (1-smoothstep(iris,0.44,1)) * smoothstep(y,top-2,top+20) * (1-smoothstep(y,low-18,low+1));
          const lift = 0.00025+0.00065*edge+0.001*share;
          const point = rest.point.clone().addScaledVector(forward,lift);
          const end = shut.point.clone().addScaledVector(forward,lift);
          const held = design?.eyesClosed === 'both' || design?.eyesClosed === side.toLowerCase();
          return { hit: rest, point: held ? end : point, u:px, v:py, eye, share: held ? 0 : share,
            targets: held ? {} : { ['blink'+side]:end.sub(point) } };
        });
      }

      // All five vowel shapes share the same lip ring and contact points.
      const mouth = plan?.mouth, sx = 1/(mouth?.inverse[0] ?? 1), sy = 1/(mouth?.inverse[3] ?? 1);
      const half = wide ? 69 : 64;
      const curve = (t: number) => 684 + ((wide ? 6-22*t*t : 7+8*t*t) - 26*(plan?.mouthCurve ?? 0)*(t*t-0.35)*Math.max(1,sx))*sy;
      grid(36,10,false,(s,v) => {
        const t = (s*2-1)*0.997, part = Math.sqrt(1-t*t);
        const mid = curve(t), rest = at(512+t*half*sx, mid+(v-0.5)*12*part*sy);
        if (!rest) return;
        const point = rest.point.clone().addScaledVector(forward,-0.00032);
        const targets: Record<string,T.Vector3> = {};
        for (const [id,width,depth] of [['aa',1,68],['ih',1.07,29],['ee',1.18,41],['ou',0.51,44],['oh',0.72,68]] as const) {
          const y = lerp(mid,curve(0),1-Math.min(1,width)) + (v-0.16)*depth*part*sy;
          const to = at(512+t*half*width*sx,y);
          if (!to) return;
          targets[id] = to.point.addScaledVector(forward,0.00085).sub(point);
        }
        return { hit:rest, u:4+s*248, v:1024+4+120*v, point, targets };
      });
      if (!patches.length) return;
      const vertices = Array.from({ length:size },(_,i) => i).concat(patches.map((p) => p.hit.vertices[0]!));
      const geometry = remapGeometry(original,vertices,faces);
      release.push(() => geometry.dispose());
      const { uv, normal, position, skinIndex, skinWeight } = geometry.attributes;
      const targets = geometry.morphAttributes.position!;
      const added = new Map<string,T.Float32BufferAttribute>();
      for (let i = 0; i < size; i++) uv!.setY(i,uv!.getY(i)*1024/1152);
      patches.forEach((p,k) => {
        const id = k+size;
        const from = (attr: Attribute) => {
          const value = (c: number) => read(attr,p.hit.vertices,p.hit.weights,c);
          return new T.Vector3(value(0),value(1),value(2));
        };
        position!.setXYZ(id,...p.point.toArray());
        uv!.setXY(id,p.u/1024,p.v/1152);
        normal!.setXYZ(id,...from(original.attributes.normal!).normalize().toArray());
        if (p.eye !== undefined) {
          skinIndex!.setXYZW(id,head,p.eye,0,0); skinWeight!.setXYZW(id,1-p.share!,p.share!,0,0);
        }
        for (const attr of targets) attr.setXYZ(id,...from(attr).toArray());
        for (const [name,delta] of Object.entries(p.targets)) {
          if (!added.has(name)) added.set(name,new T.Float32BufferAttribute(new Float32Array(3*vertices.length),3));
          added.get(name)!.setXYZ(id,...delta.toArray());
        }
      });
      for (const [name,delta] of added) {
        delta.name = name;
        names[name] = targets.length;
        targets.push(delta);
        geometry.morphAttributes.normal?.push(new T.Float32BufferAttribute(new Float32Array(delta.count*3),3));
        influences.push(0);
      }
      const map = mouthMap(mesh.material.map);
      release.push(() => map.dispose());
      mesh.material.map = map;
      mesh.geometry = geometry;
    });
    return dispose;
  } catch (e) { dispose(); throw e; }
}

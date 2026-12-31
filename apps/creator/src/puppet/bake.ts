// Turns the live 3D character into a 2D puppet. Every part is drawn alone, straight into its own place in the picture,
// with the same shading the studio shows from the front. So skin under hair and behind lids is real, not invented.
import * as T from 'three';
import { bleed, chart, writePuppet, type LayerInput, type PuppetPart, type ShapeId } from '@character-studio/puppet';
import type { CharacterInstance } from '@character-studio/character-assembler';
import { ramps } from '@character-studio/material-system';
import { getViewport } from '../agent/viewportHandle';
import { isHair } from '../photo/stage';

type Role = PuppetPart['role'];

export interface CutoutRig {
  boneNames: Map<T.Object3D, string>;
  joints: Record<string, T.Vector3>;
  roles: (mesh: T.Mesh, material: T.Material) => Role;
  shapes: (mesh: T.Mesh) => typeof shapes;
  renderer: { gl: T.WebGLRenderer; scene: T.Scene };
  credit: { authors: string[]; metadata: string };
  hasEyes: boolean;
  /** Sample the source rig where the skin and the pupils share a mesh. */
  gaze?: (yaw: number, pitch: number) => void;
}
/** Puppet values and the body's own shapes behind them. */
const shapes: Partial<Record<ShapeId, Record<string, number>>> = {
  'eye.left': { blinkLeft: 1 }, 'eye.right': { blinkRight: 1 }, 'brow.up': { browUp: 1 }, 'brow.down': { browDown: 1 },
  'mouth.open': { jawOpen: 1 }, 'mouth.smile': { smile: 1 }, 'mouth.frown': { frown: 1 }, 'mouth.o': { visemeO: 1 }, 'mouth.press': { visemeM: 1 },
};
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Shares of the body, neck and head in each bone. Hips and legs stay on the ground. */
function boneShares(bone: T.Object3D | null, names?: Map<T.Object3D, string>): [number, number, number] {
  const below: [number, number, number] | null = !bone ? null : ({ Hips: [0, 0, 0], Spine: [0.34, 0, 0], Chest: [0.67, 0, 0], UpperChest: [1, 0, 0], Neck: [0, 1, 0], Head: [0, 0, 1] } as Record<string, [number, number, number]>)[names?.get(bone) ?? (names ? '' : bone.name)] ?? null;
  return below ?? (bone ? boneShares(bone.parent, names) : [0, 0, 0]);
}

/** One drawn surface at rest in the world, with everything needed to move it. */
interface Surface {
  mesh: T.Mesh; material: T.Material; group: number; id: string; role: Role; eye?: number;
  points: Float32Array; normals: Float32Array; triangles: Uint32Array; weights: Float32Array;
  shapes: { id: ShapeId; points: Uint32Array; offsets: Float32Array }[];
}

/** Moves points with the current pose and body shape, plus `extra` shape amounts. */
function posed(mesh: T.Mesh, extra: Record<string, number> = {}): { points: Float32Array; normals: Float32Array } {
  const { position, normal, skinIndex, skinWeight } = mesh.geometry.attributes as Record<string, T.BufferAttribute>, n = position!.count;
  const points = new Float32Array(3 * n), normals = new Float32Array(3 * n), values = mesh.morphTargetInfluences ?? [], names = mesh.morphTargetDictionary ?? {};
  for (let i = 0; i < n; i++) { points.set([position!.getX(i), position!.getY(i), position!.getZ(i)], 3 * i); if (normal) normals.set([normal.getX(i), normal.getY(i), normal.getZ(i)], 3 * i); }
  const amounts = values.map((v) => v);
  for (const [name, amount] of Object.entries(extra)) if (names[name] !== undefined) amounts[names[name]!] = amount;
  amounts.forEach((amount, k) => {
    if (!amount) return;
    for (const [to, deltas] of [[points, mesh.geometry.morphAttributes.position?.[k]], [normals, mesh.geometry.morphAttributes.normal?.[k]]] as const) {
      if (!deltas) continue;
      for (let i = 0; i < n; i++) { to[3 * i]! += amount * deltas.getX(i); to[3 * i + 1]! += amount * deltas.getY(i); to[3 * i + 2]! += amount * deltas.getZ(i); }
    }
  });
  const skinned = mesh as T.SkinnedMesh, around = new T.Matrix4(), e = new Float64Array(12);
  let bones: ArrayLike<number>[] = [];
  if (skinned.isSkinnedMesh) {
    around.multiplyMatrices(mesh.matrixWorld, skinned.bindMatrixInverse);
    bones = skinned.skeleton.bones.map((b, k) => new T.Matrix4().multiplyMatrices(around, b.matrixWorld).multiply(skinned.skeleton.boneInverses[k]!).multiply(skinned.bindMatrix).elements);
  }
  const still = mesh.matrixWorld.elements;
  for (let i = 0; i < n; i++) {
    e.fill(0);
    if (bones.length) for (let k = 0; k < 4; k++) { const w = skinWeight!.getComponent(i, k); if (!w) continue; const m = bones[skinIndex!.getComponent(i, k)]!; for (let c = 0; c < 4; c++) for (let r = 0; r < 3; r++) e[3 * c + r]! += w * m[4 * c + r]!; }
    else for (let c = 0; c < 4; c++) for (let r = 0; r < 3; r++) e[3 * c + r] = still[4 * c + r]!;
    const o = 3 * i, [x, y, z] = [points[o]!, points[o + 1]!, points[o + 2]!], [a, b, c] = [normals[o]!, normals[o + 1]!, normals[o + 2]!];
    for (let r = 0; r < 3; r++) points[o + r] = e[r]! * x + e[3 + r]! * y + e[6 + r]! * z + e[9 + r]!;
    const q = [0, 1, 2].map((r) => e[r]! * a + e[3 + r]! * b + e[6 + r]! * c) as [number, number, number], long = Math.hypot(...q) || 1;
    normals[o] = q[0] / long; normals[o + 1] = q[1] / long; normals[o + 2] = q[2] / long;
  }
  return { points, normals };
}

function roleOf(mesh: T.Mesh, material: T.Material): Role {
  if (/^mat_eyes$/i.test(material.name)) return 'eyes';
  if (/^mat_lashes$/i.test(material.name)) return 'lashes';
  if (/^mat_mouth$/i.test(material.name)) return 'mouth';
  if (isHair(mesh) || mesh.userData.layer === 'hair' || /hair/i.test(material.name)) return 'hair';
  if (/skin/i.test(material.name)) return 'body';
  return (mesh as T.SkinnedMesh).isSkinnedMesh ? 'clothing' : 'prop';
}

function surfaces(root: T.Object3D, rig?: CutoutRig): Surface[] {
  const found: Surface[] = [], used = new Set<string>();
  const unique = (base: string) => { let id = base, i = 2; while (used.has(id)) id = `${base}-${i++}`; used.add(id); return id; };
  root.traverseVisible((node) => {
    const mesh = node as T.Mesh, geometry = mesh.geometry;
    if (!mesh.isMesh || node.userData.editorOnly || !geometry?.attributes.position?.count) return;
    const materials = [mesh.material].flat(), index = geometry.index;
    const groups = Array.isArray(mesh.material) && geometry.groups.length ? geometry.groups : [{ start: 0, count: Infinity, materialIndex: 0 }];
    const rest = posed(mesh), n = rest.points.length / 3, weights = new Float32Array(3 * n), skinned = mesh as T.SkinnedMesh;
    if (skinned.isSkinnedMesh) {
      const shares = skinned.skeleton.bones.map((b) => boneShares(b, rig?.boneNames)), { skinIndex, skinWeight } = geometry.attributes;
      for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { const w = skinWeight!.getComponent(i, k), s = shares[skinIndex!.getComponent(i, k)]; if (w && s) for (let j = 0; j < 3; j++) weights[3 * i + j]! += w * s[j]!; }
    } else { const s = boneShares(mesh, rig?.boneNames); for (let i = 0; i < n; i++) weights.set(s, 3 * i); }
    const moved = (Object.entries(rig ? rig.shapes(mesh) : shapes) as [ShapeId, Record<string, number>][]).flatMap(([id, amounts]) => {
      if (!Object.keys(amounts).some((name) => mesh.morphTargetDictionary?.[name] !== undefined)) return [];
      const to = posed(mesh, amounts).points, index: number[] = [], offsets: number[] = [];
      for (let i = 0; i < n; i++) {
        const d = [0, 1, 2].map((k) => to[3 * i + k]! - rest.points[3 * i + k]!) as [number, number, number];
        if (Math.hypot(...d) > 2e-5) { index.push(i); offsets.push(...d); }
      }
      return index.length ? [{ id, points: Uint32Array.from(index), offsets: Float32Array.from(offsets) }] : [];
    });
    for (const [g, { start, count, materialIndex = 0 }] of groups.entries()) {
      const material = materials[materialIndex]!, total = index?.count ?? n, from = Math.max(start, geometry.drawRange.start), end = Math.min(total, start + count, geometry.drawRange.start + geometry.drawRange.count);
      if ((material as T.Material & { isOutline?: boolean }).isOutline || !material.visible || (material.transparent && material.opacity < 0.05)) continue;
      const triangles = Uint32Array.from({ length: Math.max(0, Math.floor((end - from) / 3) * 3) }, (_, i) => index ? index.getX(from + i) : from + i);
      if (!triangles.length) continue;
      const role = (rig?.roles ?? roleOf)(mesh, material), base = { mesh, material, group: g, ...rest, weights, shapes: moved };
      const label = (mesh.name || material.name || role).replace(/^Adult(Fem|M)ale_?/, '').replace(/([a-z])([A-Z])/g, '$1 $2').slice(0, 48) || role;
      if (role === 'body') {
        // The face is a layer of its own, cut along whole triangles.
        const head: number[] = [], body: number[] = [];
        for (let i = 0; i < triangles.length; i += 3) { const t = triangles.subarray(i, i + 3), all = [...t].every((v) => weights[3 * v + 2]! > 0.5); (all ? head : body).push(...t); }
        if (body.length) found.push({ ...base, id: unique('Body'), role: 'body', triangles: Uint32Array.from(body) });
        if (head.length) found.push({ ...base, id: unique('Face'), role: 'face', triangles: Uint32Array.from(head) });
      } else if (role === 'eyes' && rig) {
        const pieces: [number[], number[]] = [[], []];
        for (let i = 0; i < triangles.length; i += 3) {
          const tri = triangles.subarray(i, i + 3);
          const x = (rest.points[tri[0]! * 3]! + rest.points[tri[1]! * 3]! + rest.points[tri[2]! * 3]!) / 3;
          pieces[x < rig.joints.Head!.x ? 0 : 1].push(...tri);
        }
        pieces.forEach((indices, i) => {
          if (indices.length) found.push({ ...base, id: unique(label + (i ? ' R' : ' L')), role,
            triangles: Uint32Array.from(indices), eye: rig.hasEyes ? i : undefined });
        });
      } else if (role === 'eyes') {
        const left = /left/i.test(mesh.name);
        found.push({ ...base, id: unique(left ? 'Left eye' : 'Right eye'), role, triangles, eye: left ? 0 : 1 });
      } else if (role === 'hair') {
        // Locks behind the head are a layer of their own, or a layered picture would lay them over the shoulders.
        const [front, back] = splitHair(rest.points, triangles, (rig?.joints.Head ?? root.getObjectByName('Head')!.getWorldPosition(new T.Vector3())).z + 0.015);
        if (back.length) found.push({ ...base, id: unique(label + ' back'), role, triangles: back });
        if (front.length) found.push({ ...base, id: unique(label + ' front'), role, triangles: front });
      } else found.push({ ...base, id: unique(label), role, triangles });
    }
  });
  return found;
}

/** Whole locks, by the depth of their middle. */
function splitHair(points: Float32Array, triangles: Uint32Array, depth: number): [Uint32Array, Uint32Array] {
  const parent = new Int32Array(points.length / 3).map((_, i) => i), find = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]!]!; i = parent[i]!; } return i; };
  for (let i = 0; i < triangles.length; i += 3) { parent[find(triangles[i + 1]!)] = find(triangles[i]!); parent[find(triangles[i + 2]!)] = find(triangles[i]!); }
  const sums = new Map<number, [number, number]>();
  for (const v of triangles) { const r = find(v), s = sums.get(r) ?? [0, 0]; s[0] += points[3 * v + 2]!; s[1]++; sums.set(r, s); }
  const sides: [number[], number[]] = [[], []];
  for (let i = 0; i < triangles.length; i += 3) { const [z, count] = sums.get(find(triangles[i]!))!; sides[z / count < depth ? 1 : 0].push(triangles[i]!, triangles[i + 1]!, triangles[i + 2]!); }
  return [Uint32Array.from(sides[0]), Uint32Array.from(sides[1])];
}

/** Draws each surface into its place in one square picture. Rows run from the top, as in a PNG. */
function paint(items: { surface: Surface; from: Uint32Array; uvs: Float32Array; triangles: Uint32Array }[], size: number, spot: T.Vector3, renderer?: CutoutRig['renderer']): ImageData {
  const view = renderer ?? getViewport();
  if (!view) throw new Error('Open the studio first.');
  const { gl, scene } = view, made: T.Mesh[] = [], bin: { dispose(): void }[] = [], undo: (() => void)[] = [];
  const target = new T.WebGLRenderTarget(size, size, { type: T.UnsignedByteType, colorSpace: T.SRGBColorSpace, depthBuffer: true, generateMipmaps: false });
  // Three applies the screen's colour and tone settings to such a target, so the puppet matches what the studio shows.
  (target as T.WebGLRenderTarget & { isXRRenderTarget?: boolean }).isXRRenderTarget = true;
  // The shader already encodes the colour. An sRGB format would do it a second time.
  target.texture.internalFormat = 'RGBA8';
  const flat = new T.ShaderMaterial({ vertexShader: 'attribute vec2 atlasAt; void main(){ gl_Position=vec4(atlasAt*2.-1.,0.,1.); }', fragmentShader: 'void main(){ gl_FragColor=vec4(1.); }', depthTest: false });
  bin.push(target, flat);
  for (const { surface, from, uvs, triangles } of items) {
    const { mesh, material } = surface, geometry = new T.BufferGeometry(), pick = (a: T.BufferAttribute | T.InterleavedBufferAttribute) => {
      const out = new Float32Array(from.length * a.itemSize);
      from.forEach((v, i) => { for (let k = 0; k < a.itemSize; k++) out[a.itemSize * i + k] = a.getComponent(v, k); });
      return new T.BufferAttribute(out, a.itemSize);
    };
    for (const [name, a] of Object.entries(mesh.geometry.attributes)) geometry.setAttribute(name, pick(a));
    for (const [name, list] of Object.entries(mesh.geometry.morphAttributes)) geometry.morphAttributes[name as 'position'] = list!.map(pick) as T.BufferAttribute[];
    geometry.morphTargetsRelative = mesh.geometry.morphTargetsRelative;
    geometry.setAttribute('atlasAt', new T.BufferAttribute(uvs, 2)); geometry.setIndex(new T.BufferAttribute(triangles, 1));
    const copy = material.clone();
    Object.assign(copy, { side: T.FrontSide, blending: T.NoBlending, depthTest: false, depthWrite: false });
    copy.onBeforeCompile = (shader, renderer) => {
      material.onBeforeCompile(shader, renderer);
      const end = shader.vertexShader.lastIndexOf('}');
      shader.vertexShader = 'attribute vec2 atlasAt;\n' + shader.vertexShader.slice(0, end) + '\ngl_Position=vec4(atlasAt*2.-1.,0.,1.);\n}';
    };
    copy.customProgramCacheKey = () => 'puppet-' + material.customProgramCacheKey();
    const skinned = mesh as T.SkinnedMesh, twin = skinned.isSkinnedMesh ? new T.SkinnedMesh(geometry, copy) : new T.Mesh(geometry, copy);
    if (twin instanceof T.SkinnedMesh) { twin.bindMode = skinned.bindMode; twin.bind(skinned.skeleton, skinned.bindMatrix); twin.bindMatrixInverse.copy(skinned.bindMatrixInverse); twin.updateMatrixWorld = () => {}; }
    if (mesh.morphTargetInfluences) { twin.morphTargetInfluences = mesh.morphTargetInfluences; twin.morphTargetDictionary = mesh.morphTargetDictionary; }
    twin.matrixAutoUpdate = twin.matrixWorldAutoUpdate = twin.frustumCulled = false;
    twin.matrix.copy(mesh.matrixWorld); twin.matrixWorld.copy(mesh.matrixWorld);
    twin.receiveShadow = mesh.receiveShadow;
    made.push(twin); bin.push(geometry, copy);
  }
  // From the front, far enough away that every point is seen straight on.
  const camera = new T.OrthographicCamera(-1.5, 1.5, 1.5, -1.5, 0.1, 20);
  camera.position.set(spot.x, spot.y, spot.z + 8); camera.updateMatrixWorld();
  const color = gl.getClearColor(new T.Color()), alpha = gl.getClearAlpha(), { background, fog } = scene, before = gl.getRenderTarget(), shadows = gl.shadowMap.autoUpdate;
  const pixels = new Uint8Array(size * size * 4), mask = new Uint8Array(size * size * 4);
  try {
    scene.traverse((node) => { if (!node.visible || node === scene || (node as T.Light).isLight) return; if ((node as T.Mesh).isMesh || (node as T.Line).isLine || (node as T.Points).isPoints || (node as T.Sprite).isSprite) { node.visible = false; undo.push(() => { node.visible = true; }); } });
    scene.background = null; scene.fog = null; gl.shadowMap.autoUpdate = false;
    // Hidden meshes also hide what hangs on them, but never a light: lights sit beside the character.
    scene.add(...made);
    gl.setRenderTarget(target); gl.setClearColor(0, 0); gl.clear(); gl.render(scene, camera);
    gl.readRenderTargetPixels(target, 0, 0, size, size, pixels);
    for (const m of made) m.material = flat;
    gl.clear(); gl.render(scene, camera);
    gl.readRenderTargetPixels(target, 0, 0, size, size, mask);
  } finally {
    scene.remove(...made);
    for (const back of undo) back();
    Object.assign(scene, { background, fog }); gl.shadowMap.autoUpdate = shadows;
    gl.setRenderTarget(before); gl.setClearColor(color, alpha);
    for (const b of bin) b.dispose();
  }
  const covered = new Uint8Array(size * size);
  for (let i = 0; i < covered.length; i++) covered[i] = mask[4 * i]! > 127 ? 1 : 0;
  bleed(pixels, covered, size, 6);
  const image = new ImageData(size, size);
  for (let y = 0; y < size; y++) image.data.set(pixels.subarray((size - 1 - y) * size * 4, (size - y) * size * 4), y * size * 4);
  return image;
}

async function png(image: ImageData): Promise<Uint8Array> {
  const canvas = new OffscreenCanvas(image.width, image.height);
  canvas.getContext('2d')!.putImageData(image, 0, 0);
  return new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer());
}

export interface BakeOptions { name: string; /** Side of the body picture. The head has its own at half this size. */ size?: number; progress?: (step: string) => void }

export const supportsPuppet = (root: T.Object3D) => {
  let lids = false, eyes = 0;
  root.traverse((node) => { const mesh = node as T.Mesh; if (!mesh.isMesh) return; lids ||= mesh.morphTargetDictionary?.blinkLeft !== undefined; eyes += Number([mesh.material].flat().some((m) => m.name === 'mat_eyes')); });
  return lids && eyes >= 2;
};

export async function bakePuppet(instance: CharacterInstance, { name, size = 4096, progress = () => {} }: BakeOptions): Promise<Uint8Array<ArrayBuffer>> {
  const root = instance.object3D, bone = (id: string) => { const b = root.getObjectByName(id); if (!b) throw new Error(`This body has no ${id} joint.`); return b.getWorldPosition(new T.Vector3()); };
  if (!supportsPuppet(root)) throw new Error('A puppet needs a body with modeled eyelids. Make one from a picture instead.');
  const { face, hair } = instance, automatic = face.automatic, swinging = hair.enabled;
  progress('Reading the parts');
  let all: Surface[], images: ImageData[], layers: LayerInput[];
  const joints: Record<string, T.Vector3> = {};
  try {
    // A resting face and hair. Setting the face also ends a blink that has started.
    face.automatic = false; face.reset(); hair.enabled = false;
    root.updateMatrixWorld(true);
    for (const id of ['Hips', 'Neck', 'Head', 'LeftEye', 'RightEye']) joints[id] = bone(id);
    all = surfaces(root);
    const near = (s: Surface) => ['face', 'eyes', 'lashes', 'mouth'].includes(s.role), sets = [all.filter(near), all.filter((s) => !near(s))], sizes = [size / 2, size];
    images = []; layers = [];
    for (const [k, set] of sets.entries()) {
      if (!set.length) throw new Error('This character has no head to draw.');
      progress(k ? 'Drawing the body, hair and clothes' : 'Drawing the face');
      await new Promise((r) => setTimeout(r));
      const { parts } = chart(set.map((s) => ({ points: s.points, triangles: s.triangles, detail: s.role === 'eyes' ? 1.6 : s.role === 'lashes' ? 1.3 : s.role === 'hair' ? 1.25 : 1 })), sizes[k]!);
      images.push(paint(set.map((surface, i) => ({ surface, ...parts[i]! })), sizes[k]!, joints.Hips!));
      set.forEach((s, i) => layers.push(layer(s, parts[i]!, k, joints)));
    }
  } finally {
    face.automatic = automatic; hair.enabled = swinging;
    instance.pose(instance.config.pose);
  }
  progress('Packing the pictures');
  return packSurfaces(name, joints, layers, images);
}

// Separate eyeballs already turn about their pivots. For pupils embedded in
// a face, use the avatar's own skin weights and range maps in both directions.
function sampleGaze(all: Surface[], gaze: NonNullable<CutoutRig['gaze']>) {
  const surfaces = all.filter((s) => s.role === 'face' && s.eye === undefined);
  if (!surfaces.length) return;
  const pose = (yaw: number, pitch: number) => {
    gaze(yaw,pitch);
    return surfaces.map((s) => posed(s.mesh).points);
  };
  try {
    for (const [id,x,y] of [['gaze.x',45,0],['gaze.y',0,-35]] as const) {
      const a = pose(x,y), b = pose(-x,-y);
      surfaces.forEach((s,k) => {
        const points: number[] = [], offsets: number[] = [];
        for (const i of new Set(s.triangles)) {
          const delta = [0,1,2].map((c) => (a[k]![3*i+c]! - b[k]![3*i+c]!) / 2);
          if (Math.hypot(...delta) > 0.00002) { points.push(i); offsets.push(...delta); }
        }
        if (points.length) s.shapes = [...s.shapes,{ id, points: Uint32Array.from(points), offsets: Float32Array.from(offsets) }];
      });
    }
  } finally { gaze(0,0); }
}

/** Uses the avatar's own skinned surfaces and bound expressions. */
export async function bakeCutout(root: T.Object3D, rig: CutoutRig, { name, size = 2048, progress = () => {} }: BakeOptions) {
  progress('Sampling the posed rig');
  root.updateMatrixWorld(true);
  const all = surfaces(root, rig);
  if (rig.gaze) sampleGaze(all,rig.gaze);
  if (!all.length) throw Error('This avatar has no visible surfaces.');
  const near = (s: Surface) => ['face', 'eyes', 'lashes', 'mouth'].includes(s.role);
  const images: ImageData[] = [], layers: LayerInput[] = [];
  let vertices = 0;
  for (const set of [all.filter(near), all.filter((s) => !near(s))]) {
    if (!set.length) continue;
    progress(images.length ? 'Rendering the body and hair' : 'Rendering avatar surfaces');
    await new Promise((resolve) => setTimeout(resolve));
    const { parts } = chart(set.map((s) => ({ points: s.points, triangles: s.triangles, detail: s.role === 'eyes' ? 1.5 : 1 })), size);
    vertices += parts.reduce((n, part) => n + part.from.length, 0);
    if (vertices > 400000) throw Error('The unfolded avatar exceeds the 400,000 point puppet limit.');
    const index = images.length;
    const picture = paint(set.map((surface, i) => ({ surface, ...parts[i]! })), size, rig.joints.Hips!, rig.renderer);
    if (!picture.data.some((v, i) => i % 4 === 3 && v > 16)) throw Error('Could not render the avatar materials.');
    images.push(picture);
    set.forEach((s, i) => layers.push(layer(s, parts[i]!, index, rig.joints)));
  }
  progress('Packing the cutout');
  return packSurfaces(name, rig.joints, layers, images, rig.credit);
}

async function packSurfaces(name: string, joints: Record<string, T.Vector3>, layers: LayerInput[], images: ImageData[], vrmCredit?: CutoutRig['credit']) {
  const box = new T.Box3(), p = new T.Vector3();
  for (const { points } of layers) for (let i = 0; i < points.length; i += 3) box.expandByPoint(p.fromArray(points, i));
  const wide = 0.08, eye = (v: T.Vector3) => v.toArray() as [number, number, number];
  return writePuppet({
    name: name.trim().slice(0, 64) || 'Puppet', vrmCredit,
    canvas: { left: box.min.x - wide, right: box.max.x + wide, bottom: box.min.y - wide / 2, top: box.max.y + wide },
    joints: [eye(joints.Hips!), eye(joints.Neck!), eye(joints.Head!)], eyes: [eye(joints.LeftEye!), eye(joints.RightEye!)],
    limits: { yaw: 30, pitch: 20 }, layers,
    pictures: await Promise.all(images.map(async (image) => ({ type: 'image/png' as const, bytes: await png(image), size: image.width }))),
  });
}

function layer(s: Surface, { from, uvs, triangles }: { from: Uint32Array; uvs: Float32Array; triangles: Uint32Array }, texture: number, joints: Record<string, T.Vector3>): LayerInput {
  const n = from.length, points = new Float32Array(3 * n), normals = new Int8Array(3 * n), weights = new Uint8Array(3 * n), flipped = Float32Array.from(uvs, (v, i) => (i % 2 ? 1 - v : v));
  const sway = s.role === 'hair' ? new Uint8Array(n) : undefined, head = joints.Head!, centre = { x: head.x, y: head.y + 0.09, z: head.z + 0.015 };
  const copies = new Map<number, number[]>();
  from.forEach((v, i) => {
    const list = copies.get(v); if (list) list.push(i); else copies.set(v, [i]);
    const at = s.points.subarray(3 * v, 3 * v + 3), w = Array.from(s.weights.subarray(3 * v, 3 * v + 3)) as [number, number, number];
    points.set(at, 3 * i);
    for (let k = 0; k < 3; k++) normals[3 * i + k] = Math.round(127 * s.normals[3 * v + k]!);
    if (sway) {
      // Roots stay on the head. The further a lock hangs from it, the freer it swings, and long hair rests on the shoulders.
      const far = Math.hypot(at[0]! - centre.x, at[1]! - centre.y, at[2]! - centre.z);
      sway[i] = Math.round(255 * smooth(0.13, 0.42, far));
      const low = 0.85 * smooth(0.03, 0.3, head.y - at[1]!) * w[2]; w[2] -= low; w[0] += low;
    }
    for (let k = 0; k < 3; k++) weights[3 * i + k] = Math.round(255 * w[k]!);
  });
  const moved = s.shapes.map(({ id, points: index, offsets }) => {
    const at: number[] = [], by: number[] = [];
    index.forEach((v, i) => { for (const c of copies.get(v) ?? []) { at.push(c); by.push(offsets[3 * i]!, offsets[3 * i + 1]!, offsets[3 * i + 2]!); } });
    return { id, points: Uint32Array.from(at), offsets: Float32Array.from(by) };
  }).filter((m) => m.points.length);
  // Breath lifts the ribs a little: 5 mm forward and up at the breastbone, nothing at the neck or the waist.
  if (s.role === 'body' || s.role === 'clothing') {
    const at: number[] = [], by: number[] = [], high = joints.Neck!.y, low = joints.Hips!.y, middle = low + 0.72 * (high - low), half = 0.5 * (high - low);
    for (let i = 0; i < n; i++) {
      const t = Math.max(0, 1 - Math.abs(points[3 * i + 1]! - middle) / half) * (weights[3 * i]! / 255) * smooth(0.24, 0.15, Math.abs(points[3 * i]! - joints.Hips!.x));
      if (t > 0.02) { at.push(i); by.push(0.0025 * t * (normals[3 * i]! / 127), 0.0045 * t, 0.005 * t * Math.max(0, normals[3 * i + 2]! / 127)); }
    }
    if (at.length) moved.push({ id: 'body.breath', points: Uint32Array.from(at), offsets: Float32Array.from(by) });
  }
  const kind = s.role === 'hair' ? 'hair' : s.role === 'clothing' ? 'cotton' : s.role === 'prop' ? 'accessories' : 'skin', [color, width] = ramps[kind];
  return { id: s.id, role: s.role, texture, ...(s.eye !== undefined && { eye: s.eye }), points, normals, uvs: flipped, triangles, weights, ...(sway && { sway }), shapes: moved, ...(!['eyes', 'lashes', 'mouth'].includes(s.role) && { ink: { color, width } }) };
}

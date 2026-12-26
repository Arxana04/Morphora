// Puts the pieces on the studio's own skeleton, so every studio movement plays on them, and writes one GLB file.
import * as T from 'three';
import { paceClips } from './paces';
import { addSwing, bakeSwing } from './swing';
import { JOINTS, type Joint, type PictureModel, type Texture, type Vec } from './build';

export const PARENT: Partial<Record<Joint, Joint>> = { Spine: 'Hips', Chest: 'Spine', UpperChest: 'Chest', Neck: 'UpperChest', Head: 'Neck', LeftShoulder: 'UpperChest', LeftUpperArm: 'LeftShoulder', LeftLowerArm: 'LeftUpperArm', LeftHand: 'LeftLowerArm', RightShoulder: 'UpperChest', RightUpperArm: 'RightShoulder', RightLowerArm: 'RightUpperArm', RightHand: 'RightLowerArm', LeftUpperLeg: 'Hips', LeftLowerLeg: 'LeftUpperLeg', LeftFoot: 'LeftLowerLeg', LeftToes: 'LeftFoot', RightUpperLeg: 'Hips', RightLowerLeg: 'RightUpperLeg', RightFoot: 'RightLowerLeg', RightToes: 'RightFoot' };
/** Where the arms of the studio's bodies rest: the joint's turn and the direction of its bone, for the left side. */
export const REST: Partial<Record<Joint, { turn: [number, number, number, number]; to: Vec }>> = {
  LeftUpperArm: { turn: [0.045, -0.056, 0.451, 0.89], to: [0.181, -0.133, -0.007] },
  LeftLowerArm: { turn: [-0.073, -0.069, 0.002, 0.995], to: [0.163, -0.126, 0.023] },
  LeftHand: { turn: [-0.018, -0.028, -0.009, 0.999], to: [0.163, -0.126, 0.03] },
};
const NEXT: Partial<Record<Joint, Joint>> = { LeftUpperArm: 'LeftLowerArm', LeftLowerArm: 'LeftHand', RightUpperArm: 'RightLowerArm', RightLowerArm: 'RightHand', LeftUpperLeg: 'LeftLowerLeg', LeftLowerLeg: 'LeftFoot', RightUpperLeg: 'RightLowerLeg', RightLowerLeg: 'RightFoot' };

/** Smooth cut edges. The part of an edge that is left out must not make the view itself see-through, so its opacity stays. */
export function smoothEdges(m: T.Material): void {
  m.alphaToCoverage = true; m.blending = T.CustomBlending; m.blendSrc = T.OneFactor; m.blendDst = T.ZeroFactor; m.blendSrcAlpha = T.ZeroFactor; m.blendDstAlpha = T.OneFactor;
}

export interface Rig { bones: Record<Joint, T.Bone>; /** Turn of every joint when the arms hang as on the studio's bodies. */ rest: Record<Joint, T.Quaternion>; hips: number }
/** Joints stand in the pose of the picture. Their resting turns are those of the studio's skeleton. */
export function makeRig(model: Pick<PictureModel, 'joints' | 'hands'>): Rig {
  const bones = {} as Rig['bones'], rest = {} as Rig['rest'], turns = {} as Record<Joint, T.Quaternion>, studio = {} as Record<Joint, T.Quaternion>;
  for (const name of JOINTS) {
    const parent = PARENT[name], leftName = name.replace(/^Right/, 'Left') as Joint, side = name.startsWith('Right') ? -1 : 1, given = REST[leftName], own = given ? new T.Quaternion(given.turn[0], side * given.turn[1], side * given.turn[2], given.turn[3]).normalize() : new T.Quaternion();
    rest[name] = own; studio[name] = parent ? studio[parent]!.clone().multiply(own) : own.clone();
    const at = new T.Vector3(...model.joints[name]), next = NEXT[name], end = name === 'LeftHand' ? model.hands.left : name === 'RightHand' ? model.hands.right : next && model.joints[next];
    const to = end && new T.Vector3(...end).sub(at), from = given ? new T.Vector3(side * given.to[0], given.to[1], given.to[2]) : new T.Vector3(0, -1, 0);
    // In the picture the bone points elsewhere. Turning it there keeps the twist of the resting pose.
    turns[name] = to && to.lengthSq() > 1e-8 ? new T.Quaternion().setFromUnitVectors(from.normalize(), to.normalize()).multiply(studio[name]!) : studio[name]!.clone();
    const bone = new T.Bone(); bone.name = name; bones[name] = bone;
    if (!parent) { bone.position.copy(at); bone.quaternion.copy(turns[name]!); continue; }
    const back = turns[parent]!.clone().invert(); bone.position.copy(at.sub(new T.Vector3(...model.joints[parent])).applyQuaternion(back)); bone.quaternion.copy(back.multiply(turns[name]!)); bones[parent]!.add(bone);
  }
  return { bones, rest, hips: model.joints.Hips[1] };
}

/** The studio's movements, with steps in proportion to these legs. */
export function fitClips(clips: T.AnimationClip[], rig: Rig): T.AnimationClip[] {
  const idle = clips.find((c) => c.name === 'Idle')?.tracks.find((t) => t.name === 'Hips.position'), usual = idle?.values[1] || 0.88, k = rig.hips / usual;
  return clips.map((clip) => {
    const c = clip.clone(), moved = new Set(c.tracks.filter((t) => t.name.endsWith('.quaternion')).map((t) => t.name.split('.')[0]!));
    c.tracks = c.tracks.filter((t) => (JOINTS as readonly string[]).includes(t.name.split('.')[0]!));
    for (const t of c.tracks) if (t.name === 'Hips.position') t.values = t.values.map((v) => v * k);
    // Joints that a movement leaves out go to rest, not to the pose of the picture.
    for (const name of JOINTS) if (!moved.has(name)) c.tracks.push(new T.QuaternionKeyframeTrack(`${name}.quaternion`, [0], rig.rest[name].toArray()));
    return c;
  });
}

const SHAPES = ['blinkLeft', 'blinkRight', 'mouthOpen', 'mouthSmile', 'mouthFrown', 'mouthO', 'mouthPress', 'browUp', 'browDown'];
/** Blinks now and then. */
function blinkTrack(meshes: T.SkinnedMesh[], seconds: number): T.KeyframeTrack[] {
  const at = Math.max(0.3, 0.62 * seconds); return meshes.flatMap((mesh) => { const d = mesh.morphTargetDictionary!; return ['blinkLeft', 'blinkRight'].filter((n) => n in d).map((n) => new T.NumberKeyframeTrack(`${mesh.name}.morphTargetInfluences[${n}]`, [0, at, at + 0.07, at + 0.12, at + 0.25, Math.max(seconds, at + 0.3)], [0, 0, 1, 1, 0, 0])); });
}

/** 1 when the normals point away from the middle of the piece, -1 when they point inwards. */
function outward(g: T.BufferGeometry): 1 | -1 {
  const p = g.attributes.position!, n = g.attributes.normal!, mid = [0, 0, 0]; for (let i = 0; i < p.count; i++) for (let k = 0; k < 3; k++) mid[k]! += p.array[3 * i + k]! / p.count;
  let sum = 0; for (let i = 0; i < p.count; i++) for (let k = 0; k < 3; k++) sum += (p.array[3 * i + k]! - mid[k]!) * n.array[3 * i + k]!; return sum >= 0 ? 1 : -1;
}
/** Tells whether the picture is there all over a triangle, also between its corners: next to a finger there may be ground. */
function solidParts(g: T.BufferGeometry, t: Texture): (a: number, b: number, c: number) => boolean {
  const uv = g.attributes.uv!, clear = (u: number, v: number) => t.data[4 * (Math.min(t.height - 1, Math.max(0, Math.floor(v * t.height))) * t.width + Math.min(t.width - 1, Math.max(0, Math.floor(u * t.width)))) + 3]! <= 127, N = 4;
  return (a, b, c) => { for (let i = 0; i <= N; i++) for (let k = 0; k <= N - i; k++) { const p = i / N, q = k / N, r = 1 - p - q; if (clear(p * uv.getX(a) + q * uv.getX(b) + r * uv.getX(c), p * uv.getY(a) + q * uv.getY(b) + r * uv.getY(c))) return false; } return true; };
}

export function assemble(model: PictureModel, clips: T.AnimationClip[], textureOf: (t: Texture) => T.Texture): { root: T.Group; clips: T.AnimationClip[]; rig: Rig } {
  const root = new T.Group(); root.name = 'Character'; const rig = makeRig(model), list: T.Bone[] = JOINTS.map((n) => rig.bones[n]); root.add(rig.bones.Hips); root.updateMatrixWorld(true); const swing = addSwing(model.pieces, rig, model.height); list.push(...swing.bones); root.updateMatrixWorld(true);
  const skeleton = new T.Skeleton(list), materials = model.textures.map((t, i) => { const map = textureOf(t); map.colorSpace = T.SRGBColorSpace; map.flipY = false; map.name = `Picture ${i + 1}`; const mat = new T.MeshBasicMaterial({ map, alphaTest: 0.5, side: T.DoubleSide, toneMapped: false }); smoothEdges(mat); mat.name = `Picture ${i + 1}`; return mat; });
  // A slightly larger copy turned inside out shows only as a line around the shape, from every side.
  const inks = new Map<number, T.MeshBasicMaterial>(), [r, g0, b0] = model.ink.color;
  const outlineOf = (mesh: T.SkinnedMesh, texture: number, count: number): T.SkinnedMesh => {
    let ink = inks.get(texture); if (!ink) { ink = new T.MeshBasicMaterial({ color: new T.Color().setRGB(r / 255, g0 / 255, b0 / 255, T.SRGBColorSpace), alphaMap: null, side: T.FrontSide, toneMapped: false }); ink.name = 'Ink'; inks.set(texture, ink); }
    const from = mesh.geometry, g = new T.BufferGeometry(), at = from.attributes.position!, normal = from.attributes.normal!, points = new Float32Array(3 * at.count), index = from.index!, flipped: number[] = [], out = outward(from);
    for (let i = 0; i < at.count; i++) for (let k = 0; k < 3; k++) points[3 * i + k] = at.array[3 * i + k]! + out * model.ink.width * normal.array[3 * i + k]!;
    const solid = solidParts(from, model.textures[texture]!);
    for (let i = 0; i < count; i += 3) { const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]; if (solid(a, b, c)) flipped.push(...(out > 0 ? [a, c, b] : [a, b, c])); }
    g.setAttribute('position', new T.BufferAttribute(points, 3)); for (const key of ['skinIndex', 'skinWeight'] as const) g.setAttribute(key, from.attributes[key]!); g.setIndex(flipped);
    const line = new T.SkinnedMesh(g, ink); line.name = `${mesh.name}_line`; line.frustumCulled = false; line.bind(skeleton, new T.Matrix4()); return line;
  };
  const faces: T.SkinnedMesh[] = [], used = new Set<string>();
  for (const p of model.pieces) {
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p.positions, 3)); g.setAttribute('uv', new T.BufferAttribute(p.uvs, 2)); g.setAttribute('skinIndex', new T.BufferAttribute(p.joints, 4)); g.setAttribute('skinWeight', new T.BufferAttribute(p.weights, 4)); g.setIndex(p.indices); g.computeVertexNormals();
    if (p.shapes.length) { g.morphTargetsRelative = true; g.morphAttributes.position = p.shapes.map((s) => { const a = new Float32Array(p.positions.length); s.points.forEach((v, k) => { for (let j = 0; j < 3; j++) a[3 * v + j] = s.offsets[3 * k + j]!; }); const b = new T.BufferAttribute(a, 3); b.name = s.name; return b; }); }
    const mesh = new T.SkinnedMesh(g, materials[p.texture]); let name = p.name.replace(/[^A-Za-z0-9]+/g, '_'); while (used.has(name)) name += '_2'; used.add(name); mesh.name = name; mesh.frustumCulled = false;
    if (p.shapes.length) { mesh.morphTargetDictionary = Object.fromEntries(p.shapes.map((s, i) => [s.name, i])); mesh.morphTargetInfluences = p.shapes.map(() => 0); faces.push(mesh); }
    root.add(mesh); mesh.bind(skeleton, new T.Matrix4());
    if (p.outline) root.add(outlineOf(mesh, p.texture, p.outline));
  }
  // The computed paces take the place of recorded walking and running, which was made for longer legs.
  const fitted = fitClips(clips.filter((c) => !/^(Walk|Run|Sprint)/.test(c.name)), rig), paces = paceClips(rig); for (const c of fitted) bakeSwing(c, root, rig, swing);
  for (const p of paces) { bakeSwing(p.clip, root, rig, swing, p.speed); fitted.push(p.clip); }
  // A blink with every step would look nervous.
  for (const c of fitted) if (c.duration > 1.5) c.tracks.push(...blinkTrack(faces, c.duration));
  return { root, clips: fitted, rig };
}

/** Sets one move of the face on every part that knows it. */
export function setShape(root: T.Object3D, name: (typeof SHAPES)[number], value: number): void {
  root.traverse((o) => { if (o instanceof T.SkinnedMesh && o.morphTargetDictionary && name in o.morphTargetDictionary) o.morphTargetInfluences![o.morphTargetDictionary[name]!] = value; });
}
export { SHAPES };

export async function writeGlb(root: T.Group, clips: T.AnimationClip[]): Promise<ArrayBuffer> {
  const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js'), bytes = await new GLTFExporter().parseAsync(root, { binary: true, animations: clips, onlyVisible: false });
  if (!(bytes instanceof ArrayBuffer)) throw new Error('The model file could not be written.'); return bytes;
}
